"""
fetch.py — Reale Open-Data-Geodaten laden (Herne, Klimafolgenanpassungskonzept 2019).

Quelle: GovData / GeoServer Stadt Herne (NRW)
  WFS-Basis: https://geodaten.herne.de/geoserver/klima/klimaanpassung
  Datensatz: "Klimafolgenanpassungskonzept (2019)" (via GovData CKAN gefunden)
  Layer:
    - zone1  : Zone 1 — sehr hohe Hitzebelastung und -betroffenheit  (Polygon)
    - zone2  : Zone 2 — Hitzebelastung, durchschnittliche Betroffenheit (Polygon)
    - verkehrsflaechen : Verkehrs-/versiegelte Flächen (Polygon) — Entsiegelungs-KANDIDATEN

CRS aller Layer: EPSG:25832 (ETRS89 / UTM 32N) — wird per SRSNAME angefordert.

Ehrlichkeitshinweise (öffentliche Statistik):
  * Wir erfinden nichts. Jede Zeile/Feld unten stammt aus der Live-Antwort des WFS.
  * Es wird die Feature-Anzahl protokolliert (Anti-Halluzination).
  * Kausalität wird NICHT behauptet — der spätere Score ist ein Priorisierungs-Heuristik, keine Wirkungsmessung.
"""
from __future__ import annotations

import json
import sys
import time
from pathlib import Path

import requests

HERE = Path(__file__).resolve().parent
RAW = HERE / "out" / "raw"

WFS_BASE = "https://geodaten.herne.de/geoserver/klima/klimaanpassung"

# Layer-Definitionen: interner Name -> (WFS TYPENAME, menschenlesbarer Titel)
LAYERS = {
    "zone1": ("zone1", "Zone 1 - sehr hohe Hitzebelastung und -betroffenheit"),
    "zone2": ("zone2", "Zone 2 - Hitzebelastung, durchschnittliche Betroffenheit"),
    "verkehrsflaechen": ("verkehrsflaechen", "Verkehrsflaechen (versiegelt) - Entsiegelungskandidaten"),
}

# Herkunftsangabe fuer README / Dashboard (Stand siehe Datensatztitel)
SOURCE = {
    "portal": "GovData.de (CKAN) -> GeoServer Stadt Herne",
    "dataset": "Klimafolgenanpassungskonzept (2019)",
    "wfs_base": WFS_BASE,
    "crs": "EPSG:25832 (ETRS89 / UTM 32N)",
    "stand": "Konzept 2019; Abruf-Datum siehe fetch_log.json",
    "lizenz": "siehe GovData-Datensatzseite (Datenlizenz Deutschland / GeoServer Stadt Herne)",
}


def _wfs_url(typename: str) -> str:
    return (
        f"{WFS_BASE}?SERVICE=WFS&VERSION=1.1.0&REQUEST=GetFeature"
        f"&TYPENAME={typename}&OUTPUTFORMAT=GeoJSON&SRSNAME=EPSG:25832"
    )


def fetch_layer(name: str, typename: str, retries: int = 3, timeout: int = 90) -> dict:
    """Ein WFS-Layer als GeoJSON-FeatureCollection holen. Retry bei transienten Fehlern."""
    url = _wfs_url(typename)
    last_err = None
    for attempt in range(1, retries + 1):
        try:
            resp = requests.get(url, timeout=timeout, headers={"User-Agent": "hitze-potenzial-flagship/1.0"})
            resp.raise_for_status()
            data = resp.json()
            if data.get("type") != "FeatureCollection":
                raise ValueError(f"Unerwarteter GeoJSON-Typ: {data.get('type')!r}")
            return data
        except (requests.RequestException, ValueError, json.JSONDecodeError) as e:
            last_err = e
            wait = 2 * attempt
            print(f"  [WARN] {name}: Versuch {attempt}/{retries} fehlgeschlagen ({e}); warte {wait}s", file=sys.stderr)
            time.sleep(wait)
    raise RuntimeError(f"Layer {name!r} konnte nach {retries} Versuchen nicht geladen werden: {last_err}")


def main() -> dict:
    RAW.mkdir(parents=True, exist_ok=True)
    log = {"source": SOURCE, "fetched_at": time.strftime("%Y-%m-%dT%H:%M:%S%z"), "layers": {}}

    print("== fetch.py — reale WFS-Layer laden (Herne Klimafolgenanpassung) ==")
    for name, (typename, title) in LAYERS.items():
        print(f"-> {name} ({typename}) ...")
        fc = fetch_layer(name, typename)
        n = len(fc.get("features", []))
        out_path = RAW / f"{name}.geojson"
        out_path.write_text(json.dumps(fc), encoding="utf-8")
        geom_types = sorted({f["geometry"]["type"] for f in fc.get("features", []) if f.get("geometry")})
        prop_keys = sorted(fc["features"][0]["properties"].keys()) if n else []
        log["layers"][name] = {
            "title": title,
            "typename": typename,
            "features": n,
            "geometry_types": geom_types,
            "property_keys": prop_keys,
            "saved": str(out_path.relative_to(HERE)),
        }
        print(f"   OK: {n} Features | Geom {geom_types} | Props {prop_keys}")

    (HERE / "out" / "fetch_log.json").write_text(json.dumps(log, indent=2, ensure_ascii=False), encoding="utf-8")
    total = sum(v["features"] for v in log["layers"].values())
    print(f"== fetch fertig: {total} Features gesamt, Log -> out/fetch_log.json ==")
    return log


if __name__ == "__main__":
    main()
