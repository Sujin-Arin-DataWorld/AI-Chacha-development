#!/usr/bin/env python3
"""fetch — Zuständigkeitsfinder Rohdaten aus OpenStreetMap (Overpass API).

Zwei Live-Quellen, beide über Overpass (keine schweren Raster/GDAL — nur Vektor):

  1. Ortsbezirk-GRENZEN (Polygone)   admin_level=9 innerhalb der Stadt Wiesbaden
     area(admin_level=6, name=Wiesbaden) → relation(admin_level=9)  `out geom;`
     → aus den member-ways (role=outer/inner) werden Polygonringe zusammengesetzt.

  2. BEHÖRDEN (Punkte)               amenity=townhall · office=government
     · office=administrative innerhalb derselben Stadtfläche  `out center tags;`

Live verifiziert (2026-07-02, echte Netzabfrage mit python):
  · admin_level=9 (area-gefiltert) → 26 Ortsbezirke (Biebrich, Sonnenberg, …)
  · Behörden im Stadtgebiet → ~45 Elemente (Jugendamt, Kultusministerium, …)
  Overpass antwortet gelegentlich 429/504 → exponentielles Backoff-Retry.

Ausgabe (out/):
  ortsbezirke.geojson   FeatureCollection[Polygon/MultiPolygon]  (EPSG:4326)
  behoerden.geojson     FeatureCollection[Point]                 (EPSG:4326)
  fetch_meta.json       Quellen, Stand (osm3s.timestamp_osm_base), Zeilenzahlen

Ehrlichkeit (§ öffentliche Statistik): Quelle = OpenStreetMap contributors (ODbL),
Stand = OSM-Basiszeit. OSM ist crowdsourced → keine Vollständigkeitsgarantie.
Es sind Standort-/Klassifikationsdaten, KEINE amtlichen Werte.
"""
import argparse
import json
import os
import ssl
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

ENDPOINT = "https://overpass-api.de/api/interpreter"
_CTX = ssl.create_default_context()
_UA = "flagship-zustaendigkeitsfinder/1.0 (civic-tech practice; +opendata.wiesbaden.de)"

OUT_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")

DEFAULT_CITY = "Wiesbaden"
# Behörden-Filter: Rathaus + Regierungs-/Verwaltungsbüros.
BEHOERDEN_TAGS = [
    ("amenity", "townhall"),
    ("office", "government"),
    ("office", "administrative"),
]


class OverpassError(RuntimeError):
    """Overpass gab keinen gültigen JSON-Body zurück (remark/HTML/leer)."""


def _post(query, timeout=180, retries=5):
    """Overpass QL per POST(data=…) senden → bytes. Exponentielles Backoff."""
    data = urllib.parse.urlencode({"data": query}).encode("utf-8")
    last = None
    for i in range(retries):
        try:
            req = urllib.request.Request(
                ENDPOINT, data=data,
                headers={"User-Agent": _UA,
                         "Content-Type": "application/x-www-form-urlencoded"},
            )
            with urllib.request.urlopen(req, timeout=timeout, context=_CTX) as r:
                body = r.read()
            if not body:
                raise IOError("leere Antwort")
            return body
        except urllib.error.HTTPError as e:
            last = e
            wait = 5 * (i + 1)  # 429 braucht spürbare Pause
            print(f"  ↻ Overpass HTTP {e.code} Versuch {i+1}/{retries}; "
                  f"warte {wait}s …", file=sys.stderr)
            if i < retries - 1:
                time.sleep(wait)
        except Exception as e:  # noqa: BLE001 — Netzrobustheit
            last = e
            wait = 5 * (i + 1)
            print(f"  ↻ Overpass Versuch {i+1}/{retries} ({type(e).__name__}); "
                  f"warte {wait}s …", file=sys.stderr)
            if i < retries - 1:
                time.sleep(wait)
    raise last


def _parse(body):
    try:
        doc = json.loads(body)
    except ValueError as e:
        snip = body[:200].decode("utf-8", "replace")
        raise OverpassError(f"Overpass-Antwort ist kein JSON: {e} — {snip!r}") from e
    if doc.get("remark"):
        print(f"  ⚠ Overpass remark: {doc['remark']}", file=sys.stderr)
    return doc


# --------------------------------------------------------------------------- #
# Geometrie: OSM-Relation (member-ways mit geometry) → Polygonringe.
# --------------------------------------------------------------------------- #
def _rings_from_ways(ways):
    """Liste von way-geometry ([{lat,lon},…]) → geschlossene Ringe (Ketten stitchen).

    OSM-Relationen speichern die Außengrenze als mehrere ways, die
    end-an-end aneinandergehängt werden müssen. Wir verketten ways, deren
    Endpunkte übereinstimmen, bis ein Ring geschlossen ist (Start==Ende).
    """
    segments = []
    for w in ways:
        coords = [(round(p["lon"], 7), round(p["lat"], 7)) for p in w]
        if len(coords) >= 2:
            segments.append(coords)
    rings = []
    used = [False] * len(segments)
    for i, seg in enumerate(segments):
        if used[i]:
            continue
        used[i] = True
        chain = list(seg)
        changed = True
        while changed and chain[0] != chain[-1]:
            changed = False
            for j, other in enumerate(segments):
                if used[j]:
                    continue
                if chain[-1] == other[0]:
                    chain.extend(other[1:]); used[j] = True; changed = True
                elif chain[-1] == other[-1]:
                    chain.extend(list(reversed(other))[1:]); used[j] = True; changed = True
                elif chain[0] == other[-1]:
                    chain = other[:-1] + chain; used[j] = True; changed = True
                elif chain[0] == other[0]:
                    chain = list(reversed(other))[:-1] + chain; used[j] = True; changed = True
        if chain[0] != chain[-1]:
            chain.append(chain[0])  # notfalls schließen (Toleranz gegen Lücken)
        if len(chain) >= 4:
            rings.append(chain)
    return rings


def _relation_to_geometry(el):
    """OSM-Boundary-Relation (out geom) → GeoJSON-Geometry (Polygon/MultiPolygon).

    outer-ways → Außenringe, inner-ways → Löcher. Mehrere Außenringe → MultiPolygon.
    Zuordnung inner→outer per Bounding-Box-Enthaltensein (leichtgewichtig, kein GDAL).
    """
    members = el.get("members") or []
    outer_ways = [m["geometry"] for m in members
                  if m.get("role") == "outer" and m.get("geometry")]
    inner_ways = [m["geometry"] for m in members
                  if m.get("role") == "inner" and m.get("geometry")]
    outers = _rings_from_ways(outer_ways)
    inners = _rings_from_ways(inner_ways)
    if not outers:
        return None

    def bbox(ring):
        xs = [c[0] for c in ring]; ys = [c[1] for c in ring]
        return (min(xs), min(ys), max(xs), max(ys))

    def contains(o, i):
        ob = bbox(o); ib = bbox(i)
        return ob[0] <= ib[0] and ob[1] <= ib[1] and ob[2] >= ib[2] and ob[3] >= ib[3]

    polygons = []
    for o in outers:
        holes = [i for i in inners if contains(o, i)]
        polygons.append([o] + holes)
    if len(polygons) == 1:
        return {"type": "Polygon",
                "coordinates": [[list(pt) for pt in ring] for ring in polygons[0]]}
    return {"type": "MultiPolygon",
            "coordinates": [[[list(pt) for pt in ring] for ring in poly]
                            for poly in polygons]}


# --------------------------------------------------------------------------- #
# Fetch-Funktionen.
# --------------------------------------------------------------------------- #
def fetch_ortsbezirke(city=DEFAULT_CITY, admin_level=9, timeout=180):
    """Ortsbezirk-Polygone innerhalb der Stadt → (FeatureCollection, meta)."""
    q = (f'[out:json][timeout:{timeout}];\n'
         f'area["boundary"="administrative"]["admin_level"="6"]'
         f'["name"="{city}"]->.w;\n'
         f'relation["boundary"="administrative"]["admin_level"="{admin_level}"]'
         f'(area.w);\n'
         f'out geom;')
    doc = _parse(_post(q, timeout=timeout + 30))
    els = doc.get("elements") or []
    feats = []
    skipped = []
    for el in els:
        tags = el.get("tags") or {}
        geom = _relation_to_geometry(el)
        name = tags.get("name")
        if geom is None:
            skipped.append(name)
            continue
        feats.append({
            "type": "Feature",
            "geometry": geom,
            "properties": {
                "name": name,
                "osm_id": el.get("id"),
                "admin_level": tags.get("admin_level"),
                "de_name": name,
            },
        })
    osm3s = doc.get("osm3s") or {}
    meta = {
        "source": "OpenStreetMap contributors (ODbL) via Overpass",
        "layer": "ortsbezirke",
        "city": city,
        "admin_level": admin_level,
        "stand": osm3s.get("timestamp_osm_base"),
        "n_features": len(feats),
        "n_skipped_no_geometry": len(skipped),
        "skipped": [s for s in skipped if s],
    }
    return {"type": "FeatureCollection", "features": feats}, meta


def fetch_behoerden(city=DEFAULT_CITY, timeout=120):
    """Behörden-Punkte innerhalb der Stadtfläche → (FeatureCollection, meta)."""
    clauses = []
    for k, v in BEHOERDEN_TAGS:
        for et in ("node", "way"):
            clauses.append(f'  {et}["{k}"="{v}"](area.w);')
    body = "\n".join(clauses)
    q = (f'[out:json][timeout:{timeout}];\n'
         f'area["boundary"="administrative"]["admin_level"="6"]'
         f'["name"="{city}"]->.w;\n(\n{body}\n);\nout center tags;')
    doc = _parse(_post(q, timeout=timeout + 30))
    els = doc.get("elements") or []
    feats = []
    skipped = 0
    for el in els:
        if "lat" in el and "lon" in el:
            lon, lat = el["lon"], el["lat"]
        else:
            c = el.get("center") or {}
            if "lat" not in c:
                skipped += 1
                continue
            lon, lat = c["lon"], c["lat"]
        tags = el.get("tags") or {}
        kind = tags.get("amenity") or tags.get("office") or "?"
        feats.append({
            "type": "Feature",
            "geometry": {"type": "Point", "coordinates": [lon, lat]},
            "properties": {
                "name": tags.get("name") or "(ohne Name)",
                "osm_type": el.get("type"),
                "osm_id": el.get("id"),
                "kind": kind,
                "amenity": tags.get("amenity"),
                "office": tags.get("office"),
                "operator": tags.get("operator"),
                "addr": " ".join(x for x in [
                    tags.get("addr:street"), tags.get("addr:housenumber"),
                    tags.get("addr:postcode"), tags.get("addr:city")] if x) or None,
            },
        })
    osm3s = doc.get("osm3s") or {}
    meta = {
        "source": "OpenStreetMap contributors (ODbL) via Overpass",
        "layer": "behoerden",
        "city": city,
        "filter": "amenity=townhall | office=government | office=administrative",
        "stand": osm3s.get("timestamp_osm_base"),
        "n_features": len(feats),
        "n_skipped_no_geometry": skipped,
    }
    return {"type": "FeatureCollection", "features": feats}, meta


def _write(fc, path):
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(fc, f, ensure_ascii=False, indent=1)
    return os.path.getsize(path)


def run(city=DEFAULT_CITY, out_dir=OUT_DIR):
    """Beide Layer holen, GeoJSON + fetch_meta.json schreiben. Gibt meta zurück."""
    os.makedirs(out_dir, exist_ok=True)
    print(f"[fetch] Ortsbezirk-Grenzen für {city} (Overpass admin_level=9) …")
    orts_fc, orts_meta = fetch_ortsbezirke(city)
    print(f"        → {orts_meta['n_features']} Ortsbezirke, "
          f"Stand={orts_meta['stand']}")
    print(f"[fetch] Behörden für {city} (Overpass townhall/government) …")
    time.sleep(2)  # kleine Pause gegen 429 zwischen zwei Abfragen
    beh_fc, beh_meta = fetch_behoerden(city)
    print(f"        → {beh_meta['n_features']} Behörden, "
          f"Stand={beh_meta['stand']}")

    p_orts = os.path.join(out_dir, "ortsbezirke.geojson")
    p_beh = os.path.join(out_dir, "behoerden.geojson")
    s1 = _write(orts_fc, p_orts)
    s2 = _write(beh_fc, p_beh)
    meta = {
        "generated_from": "OpenStreetMap via Overpass API",
        "endpoint": ENDPOINT,
        "city": city,
        "ortsbezirke": orts_meta,
        "behoerden": beh_meta,
        "files": {"ortsbezirke": os.path.basename(p_orts),
                  "behoerden": os.path.basename(p_beh)},
    }
    p_meta = os.path.join(out_dir, "fetch_meta.json")
    with open(p_meta, "w", encoding="utf-8") as f:
        json.dump(meta, f, ensure_ascii=False, indent=2)
    print(f"✓ {p_orts}  ({s1:,} B)")
    print(f"✓ {p_beh}  ({s2:,} B)")
    print(f"✓ {p_meta}")
    return meta


def _cmd(argv=None):
    ap = argparse.ArgumentParser(description="Zuständigkeitsfinder — Rohdaten (Overpass)")
    ap.add_argument("--city", default=DEFAULT_CITY)
    ap.add_argument("--out", default=OUT_DIR)
    a = ap.parse_args(argv)
    run(city=a.city, out_dir=a.out)


if __name__ == "__main__":
    _cmd()
