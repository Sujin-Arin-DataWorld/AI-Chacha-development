"""
fetch.py — Reale Open-Data-Geodaten laden (Mainz, RLP ALKIS Nutzung / Tatsächliche Nutzung).

Quelle: geoportal.rlp.de — OGC API - Features "WFS RP ALKIS Vereinfacht"
  Base    : https://www.geoportal.rlp.de/spatial-objects/519
  Collection: ave:Nutzung  (Tatsächliche Nutzung nach ALKIS)
  Attribute je Feature: gml_id, oid, timePosition (Stand), nutzart, bez, gid
  CRS der Antwort: CRS84 (EPSG:4326, lon/lat) — OGC-Default. Metrische Flächen
    werden erst in analyze.py per pyproj/geopandas nach EPSG:25832 gerechnet.

Warum Mainz statt Wiesbaden (ehrlich dokumentiert, siehe README "Repointing"):
  * Wiesbaden hat KEINE offene Hitze-/Klimazonen-Ebene (piveau-Portal: count=0),
    und die CKAN-API (opendata.cloud.wiesbaden.de) ist per WAF fuer Skripte
    gesperrt (HTTP 403 "Request blocked" — live geprueft 2026-07-02).
  * Mainz liegt in Rheinland-Pfalz; RLP stellt ALKIS "Tatsächliche Nutzung"
    landesweit als OGC-API-Features bereit (live geprueft: numberMatched ~11.4k
    im Stadtgebiet, Polygone, nutzart/bez gefuellt).

Ehrlichkeitshinweise (oeffentliche Statistik):
  * Wir erfinden nichts. Jede Zeile stammt aus der Live-Antwort der OGC-API.
  * Die Feature-Anzahl je Kachel und die Gesamtzahl werden protokolliert
    (Anti-Halluzination). Ueberlaeuft eine Kachel (numberMatched > zurueckgegeben),
    wird das als WARN geloggt, damit keine Flaeche stillschweigend fehlt.
  * KEINE amtliche Hitzezone: die "Hitze"-Naeherung ergibt sich rein aus der
    Nutzungsart (versiegelt vs. kuehlend/gruen), siehe analyze.py. Keine Kausalitaet.

Paginierung (live geprueft 2026-07-02):
  * Der Server ignoriert 'startindex' (kein Offset-Paging) und 'crs' (bleibt CRS84).
  * Deshalb kacheln wir die Stadt-BBox in ein Raster und dedupen ueber gml_id.
"""
from __future__ import annotations

import json
import ssl
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
RAW = HERE / "out" / "raw"

_CTX = ssl.create_default_context()
_UA = "hitze-potenzial-flagship/2.0 (civic-tech practice; Mainz ALKIS Nutzung)"

OGC_BASE = "https://www.geoportal.rlp.de/spatial-objects/519"
COLLECTION = "ave:Nutzung"

# Stadtgebiet Mainz — grobe Umschliessende (lon/lat, WGS84/CRS84).
# Bewusst etwas grosszuegig; Kacheln + Dedup fangen Ueberschneidungen ab.
MAINZ_BBOX = (8.20, 49.95, 8.32, 50.03)
GRID = 4            # 4x4 Kacheln → Paginierung ohne Offset-Support
TILE_LIMIT = 4000   # groesster vom Server akzeptierter Diskret-Limit-Wert

# Herkunftsangabe fuer README / Dashboard.
SOURCE = {
    "stadt": "Mainz (Rheinland-Pfalz)",
    "portal": "geoportal.rlp.de — OGC API - Features (WFS RP ALKIS Vereinfacht)",
    "dataset": "ALKIS Tatsaechliche Nutzung (Collection ave:Nutzung)",
    "base": OGC_BASE,
    "collection": COLLECTION,
    "crs_response": "CRS84 (EPSG:4326, lon/lat)",
    "stand": "ALKIS-Fortfuehrung, Feld 'timePosition' je Feature; Abruf siehe fetch_log.json",
    "lizenz": "siehe geoportal.rlp.de Nutzungsbedingungen (ALKIS/GeoBasis-DE, Datenlizenz Deutschland)",
    "hinweis_wiesbaden": (
        "Wiesbaden ohne offene Hitze-/Klimazonen-Ebene; CKAN-API per WAF gesperrt "
        "(403). Repoint auf Mainz/RLP ALKIS als reale Alternative."
    ),
}


class FetchError(RuntimeError):
    pass


def _get(url: str, timeout: int = 120) -> bytes:
    req = urllib.request.Request(
        url, headers={"User-Agent": _UA, "Accept": "application/geo+json, application/json"}
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout, context=_CTX) as r:
            return r.read()
    except urllib.error.HTTPError as e:
        body = b""
        try:
            body = e.read()
        except Exception:  # noqa: BLE001
            pass
        raise FetchError(f"HTTP {e.code} von {url}: {body[:200].decode('utf-8', 'replace')}") from e


def _items_url(bbox: tuple[float, float, float, float], limit: int) -> str:
    coll = urllib.parse.quote(COLLECTION, safe=":")
    bbox_s = ",".join(f"{v:.6f}" for v in bbox)
    return (
        f"{OGC_BASE}/collections/{coll}/items"
        f"?f=json&bbox={bbox_s}&limit={limit}"
    )


def _tiles(bbox, n):
    minx, miny, maxx, maxy = bbox
    dx = (maxx - minx) / n
    dy = (maxy - miny) / n
    for i in range(n):
        for k in range(n):
            yield (minx + i * dx, miny + k * dy, minx + (i + 1) * dx, miny + (k + 1) * dy)


def fetch_nutzung(retries: int = 3, timeout: int = 120) -> tuple[dict, list[dict]]:
    """Alle Nutzungs-Features der Stadt-BBox als eine GeoJSON-FeatureCollection.

    Kacheln das Stadtgebiet (GRID x GRID), dedupt ueber gml_id und protokolliert
    je Kachel numberMatched vs. zurueckgegeben (Ueberlauf-Warnung, §0).
    """
    by_id: dict[str, dict] = {}
    tile_log: list[dict] = []

    tiles = list(_tiles(MAINZ_BBOX, GRID))
    print(f"-> {COLLECTION}: {len(tiles)} Kacheln (BBox {MAINZ_BBOX}, Limit {TILE_LIMIT}) ...")
    for idx, bbox in enumerate(tiles, 1):
        url = _items_url(bbox, TILE_LIMIT)
        last_err = None
        fc = None
        for attempt in range(1, retries + 1):
            try:
                raw = _get(url, timeout=timeout)
                fc = json.loads(raw)
                if fc.get("type") != "FeatureCollection":
                    raise FetchError(f"Unerwarteter Typ: {fc.get('type')!r}")
                break
            except (FetchError, json.JSONDecodeError) as e:
                last_err = e
                wait = 2 * attempt
                print(f"  [WARN] Kachel {idx}: Versuch {attempt}/{retries} ({e}); warte {wait}s",
                      file=sys.stderr)
                time.sleep(wait)
        if fc is None:
            raise FetchError(f"Kachel {idx} nach {retries} Versuchen fehlgeschlagen: {last_err}")

        feats = fc.get("features", []) or []
        matched = fc.get("numberMatched")
        returned = len(feats)
        overflow = bool(matched is not None and matched > returned)
        for f in feats:
            gid = (f.get("properties") or {}).get("gml_id")
            if gid is None:
                gid = json.dumps(f.get("geometry"), sort_keys=True)  # Fallback-Key
            by_id[gid] = f
        tile_log.append({
            "tile": idx, "bbox": [round(v, 6) for v in bbox],
            "number_matched": matched, "returned": returned, "overflow": overflow,
        })
        flag = "  [WARN Ueberlauf!]" if overflow else ""
        print(f"   Kachel {idx:2}/{len(tiles)}: matched={matched} returned={returned}{flag}")

    features = list(by_id.values())
    n_overflow = sum(1 for t in tile_log if t["overflow"])
    if n_overflow:
        print(f"  [WARN] {n_overflow} Kachel(n) uebergelaufen — BBox/GRID ggf. verfeinern.",
              file=sys.stderr)
    merged = {"type": "FeatureCollection", "features": features}
    print(f"-> dedupliziert: {len(features)} eindeutige Features (ueber gml_id)")
    return merged, tile_log


def main() -> dict:
    RAW.mkdir(parents=True, exist_ok=True)
    print("== fetch.py — reale OGC-API laden (Mainz ALKIS Tatsaechliche Nutzung) ==")

    fc, tile_log = fetch_nutzung()
    feats = fc.get("features", [])
    n = len(feats)

    out_path = RAW / "nutzung.geojson"
    out_path.write_text(json.dumps(fc), encoding="utf-8")

    # Stand (timePosition) aus den ECHTEN Daten ableiten (nicht erfunden).
    # ALKIS-Fortfuehrung -> viele einzelne Daten. Fuer Log/Dashboard auf
    # Spanne (min/max) + Anzahl distinct verdichten, statt hunderte Werte zu drucken.
    all_stands = sorted({(f.get("properties") or {}).get("timePosition") for f in feats
                         if (f.get("properties") or {}).get("timePosition")})
    stand_span = {
        "min": all_stands[0] if all_stands else None,
        "max": all_stands[-1] if all_stands else None,
        "distinct": len(all_stands),
    }
    nutzarten: dict[str, int] = {}
    for f in feats:
        na = (f.get("properties") or {}).get("nutzart")
        nutzarten[na] = nutzarten.get(na, 0) + 1
    geom_types = sorted({f["geometry"]["type"] for f in feats if f.get("geometry")})
    prop_keys = sorted(feats[0]["properties"].keys()) if n else []

    log = {
        "source": SOURCE,
        "fetched_at": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
        "grid": GRID,
        "tile_limit": TILE_LIMIT,
        "tiles": tile_log,
        "features_total": n,
        "geometry_types": geom_types,
        "property_keys": prop_keys,
        "stand_timePosition": stand_span,
        "nutzarten_count": dict(sorted(nutzarten.items(), key=lambda kv: -kv[1])),
        "saved": str(out_path.relative_to(HERE)),
    }
    (HERE / "out" / "fetch_log.json").write_text(
        json.dumps(log, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    print(f"   OK: {n} Features | Geom {geom_types} | "
          f"Stand {stand_span['min']}..{stand_span['max']} ({stand_span['distinct']} distinct) | "
          f"{len(nutzarten)} Nutzungsarten")
    print(f"== fetch fertig: {n} Features, Log -> out/fetch_log.json ==")
    return log


if __name__ == "__main__":
    main()
