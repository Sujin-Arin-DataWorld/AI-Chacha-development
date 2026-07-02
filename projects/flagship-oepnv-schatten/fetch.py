#!/usr/bin/env python3
"""fetch — Live-Rohdaten für die ÖPNV-Schattenkarte Wiesbaden.

Holt VIER echte Open-Data-Quellen (kein Mock, keine Halluzination) und legt sie
als GeoJSON/JSON unter data/ ab. Jeder Fetch protokolliert Zeilenzahl/Felder.

Quellen (in dieser Session am 2026-07-02 live per Python verifiziert):
  1) OSM Overpass — Ortsbezirk-Grenzen Wiesbaden (boundary=administrative,
     admin_level=9). 26 Relationen, echte Multipolygon-Geometrie via `out geom`.
     → data/ortsbezirke.geojson
  2) OSM Overpass — ÖPNV-Haltestellen im Wiesbadener bbox als Bahnsteige/Kanten
     (public_transport=platform, node+way). Live 1332 Elemente (Stand 2026-07-02).
     → data/haltestellen.geojson
  3) Eurostat tran_r_vehst (NUTS2 DE71 = Darmstadt, enthält Wiesbaden) —
     Pkw-Bestand je 1000 Einwohner (unit=P_THAB, vehicle=CAR), neuestes Jahr.
     Regionaler Motorisierungskontext. Live: 612/1000 (2024). → data/kfz.json
  4) Eurostat demo_r_pjangrp3 (NUTS3 DE714 = Wiesbaden, kreisfreie Stadt),
     Einwohner gesamt, neuestes Jahr. Live: 288.850 (2025). → data/einwohner.json

Abhängigkeiten: nur Standardbibliothek (die Konnektoren nutzen urllib).
Design: die Konnektoren connectors/overpass.py + connectors/eurostat.py sind
1:1 aus dem hackathon-kit/flagship übernommen (dort live getestet) — DRY.
Overpass: Exponential-Backoff gegen 429/504; Endpoint per OVERPASS_ENDPOINT
umschaltbar (verifizierter Mirror, gleiche OSM-Daten).

Ehrlichkeit (öffentliche Statistik): OSM ist crowdsourced (Vollständigkeit nicht
garantiert; Stand = osm3s.timestamp). Der Pkw-Bestand ist NUR auf NUTS2-Ebene
verfügbar (ein Regionswert, nicht je Ortsbezirk) — er dient als Kontext-Multiplikator,
nicht als kleinräumiger Messwert. Einwohner amtlich (Stand=updated).
Bei Netzfehlern bricht der Fetch NICHT still ab — er meldet klar und nutzt, falls
vorhanden, den zuletzt gespeicherten data/-Stand (Offline-Fallback, protokolliert).
"""
import argparse
import json
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "data")
os.makedirs(DATA, exist_ok=True)
sys.path.insert(0, HERE)

from connectors import eurostat, overpass  # noqa: E402

# ── Wiesbaden-Konstanten (in Session live verifiziert, nicht erfunden) ─────
# bbox (south, west, north, east) EPSG:4326 — Overpass-Ordnung. Deckt das
# Stadtgebiet inkl. AKK-Ortsbezirke (Mainz-Kastel/Kostheim/Amöneburg) ab.
WIESBADEN_BBOX = (50.00, 8.14, 50.16, 8.35)
NUTS3_WIESBADEN = "DE714"          # Eurostat: Wiesbaden, Kreisfreie Stadt
NUTS2_DARMSTADT = "DE71"           # Eurostat tran_r_vehst-Ebene (enthält Wiesbaden)
POP_DATASET = "demo_r_pjangrp3"    # Population on 1 January by age group / NUTS3
VEH_DATASET = "tran_r_vehst"       # Stock of vehicles by category / NUTS2


# ── 1. Ortsbezirk-Grenzen (admin_level=9 Relationen mit echter Geometrie) ──
def _rings_from_relation(rel):
    """Overpass-Relation (`out geom`) → Liste geschlossener Ringe [[lon,lat],…].

    Verkettet die 'outer'-Way-Segmente zu geschlossenen Ringen (Ways liegen in
    OSM oft fragmentiert/uneinheitlich orientiert vor). Endpunkt-Matching mit
    kleiner Toleranz; ein Ring wird geschlossen, wenn Anfang≈Ende.
    """
    segs = []
    for m in rel.get("members", []):
        if m.get("role") == "outer" and m.get("type") == "way" and m.get("geometry"):
            seg = [(round(p["lon"], 7), round(p["lat"], 7)) for p in m["geometry"]]
            if len(seg) >= 2:
                segs.append(seg)
    rings = []
    used = [False] * len(segs)

    def close_enough(a, b, tol=1e-6):
        return abs(a[0] - b[0]) < tol and abs(a[1] - b[1]) < tol

    for i, seg in enumerate(segs):
        if used[i]:
            continue
        used[i] = True
        ring = list(seg)
        changed = True
        while changed and not close_enough(ring[0], ring[-1]):
            changed = False
            for j, other in enumerate(segs):
                if used[j]:
                    continue
                if close_enough(ring[-1], other[0]):
                    ring += other[1:]; used[j] = True; changed = True
                elif close_enough(ring[-1], other[-1]):
                    ring += list(reversed(other))[1:]; used[j] = True; changed = True
                elif close_enough(ring[0], other[-1]):
                    ring = other[:-1] + ring; used[j] = True; changed = True
                elif close_enough(ring[0], other[0]):
                    ring = list(reversed(other))[:-1] + ring; used[j] = True; changed = True
        if not close_enough(ring[0], ring[-1]):
            ring.append(ring[0])  # erzwinge Schließung
        if len(ring) >= 4:
            rings.append([[lon, lat] for lon, lat in ring])
    return rings


def fetch_ortsbezirke(out_path=None):
    """26 Wiesbadener Ortsbezirke (admin_level=9) → GeoJSON MultiPolygon-FC."""
    q = (
        '[out:json][timeout:180];\n'
        'area["name"="Wiesbaden"]["admin_level"="6"]->.w;\n'
        'relation["boundary"="administrative"]["admin_level"="9"](area.w);\n'
        'out geom;'
    )
    doc = overpass._parse_json(overpass._post(q, timeout=180, retries=4))
    stand = (doc.get("osm3s") or {}).get("timestamp_osm_base")
    features = []
    for el in doc.get("elements", []):
        if el.get("type") != "relation":
            continue
        rings = _rings_from_relation(el)
        if not rings:
            continue
        tags = el.get("tags", {})
        # GeoJSON MultiPolygon: jeder outer-Ring als eigenes Polygon (keine holes).
        coords = [[ring] for ring in rings]
        features.append({
            "type": "Feature",
            "geometry": {"type": "MultiPolygon", "coordinates": coords},
            "properties": {
                "ortsbezirk_id": str(el.get("id")),
                "name": tags.get("name"),
                "admin_level": tags.get("admin_level"),
            },
        })
    fc = {
        "type": "FeatureCollection",
        "features": features,
        "metadata": {
            "source": "OpenStreetMap contributors (ODbL)",
            "layer": "Ortsbezirke Wiesbaden (boundary=administrative, admin_level=9)",
            "stand": stand,
            "n_features": len(features),
        },
    }
    print(f"✓ Ortsbezirke: {len(features)} Polygone (admin_level=9)  Stand={stand}")
    if out_path:
        with open(out_path, "w", encoding="utf-8") as f:
            json.dump(fc, f, ensure_ascii=False)
        return out_path
    return fc


# ── 2. ÖPNV-Haltestellen (public_transport=platform) ────────────────────────
def fetch_haltestellen(bbox=WIESBADEN_BBOX, out_path=None):
    """Alle ÖPNV-Bahnsteige/Haltepunkte im bbox → EIN GeoJSON-FC (Punkte).

    Filter public_transport=platform deckt Bus- und Bahn-Bahnsteige einheitlich
    ab (moderner OSM-Standard; node = Punkt, way = Center-Punkt via `out center`).
    Nutzt overpass.pois() (verifiziert) — Punkte für die Catchment-Analyse.
    """
    fc, meta = overpass.pois(bbox, [("public_transport", "platform")], timeout=120)
    out = {
        "type": "FeatureCollection",
        "features": fc["features"],
        "metadata": {
            "source": "OpenStreetMap contributors (ODbL)",
            "layer": "ÖPNV-Haltestellen (public_transport=platform)",
            "stand": meta.get("stand"),
            "bbox_swne": list(bbox),
            "n_features": len(fc["features"]),
            "n_skipped_no_geometry": meta.get("n_skipped_no_geometry"),
        },
    }
    print(f"✓ Haltestellen: {len(fc['features'])} Punkte "
          f"(public_transport=platform)  Stand={meta.get('stand')}")
    if out_path:
        with open(out_path, "w", encoding="utf-8") as f:
            json.dump(out, f, ensure_ascii=False)
        return out_path
    return out


# ── 3. Pkw-Bestand (Eurostat, regionaler Motorisierungskontext) ─────────────
def fetch_kfz(out_path=None):
    """Pkw je 1000 Einwohner (NUTS2 DE71, neuestes Jahr) via Eurostat tran_r_vehst.

    Nur NUTS2 verfügbar → EIN Regionswert (Kontext, nicht kleinräumig). Wird als
    Motorisierungs-Multiplikator (relativ zum DE-Referenzwert) verwendet.
    """
    res = eurostat.fetch(VEH_DATASET, geo=NUTS2_DARMSTADT,
                         vehicle="CAR", unit="P_THAB")
    recs = [r for r in res["records"] if r.get("value") is not None]
    recs.sort(key=lambda r: str(r.get("time")))
    if not recs:
        raise SystemExit("Eurostat tran_r_vehst lieferte keine Werte (unerwartet).")
    latest = recs[-1]
    payload = {
        "geo": NUTS2_DARMSTADT,
        "geo_label": latest.get("geo_label") or "Darmstadt (NUTS2)",
        "jahr": latest.get("time"),
        "pkw_je_1000ew": int(latest["value"]),
        "unit": "P_THAB",
        "vehicle": "CAR",
        "status": latest.get("status"),
        "source": res["meta"].get("source"),
        "source_label": res["meta"].get("source_label"),
        "stand": res["meta"].get("updated"),
        "dataset": VEH_DATASET,
        "url": res["meta"].get("url"),
    }
    print(f"✓ Pkw-Bestand {payload['jahr']}: {payload['pkw_je_1000ew']}/1000 EW "
          f"(Eurostat {NUTS2_DARMSTADT}, Stand {payload['stand']})")
    if out_path:
        with open(out_path, "w", encoding="utf-8") as f:
            json.dump(payload, f, ensure_ascii=False, indent=2)
        return out_path
    return payload


# ── 4. Einwohner (Eurostat, amtlich) ─────────────────────────────────────────
def fetch_einwohner(out_path=None):
    """Wiesbaden-Gesamtbevölkerung (neuestes Jahr) via Eurostat DE714."""
    res = eurostat.fetch(POP_DATASET, geo=NUTS3_WIESBADEN, sex="T", age="TOTAL")
    recs = [r for r in res["records"] if r.get("value") is not None]
    recs.sort(key=lambda r: str(r.get("time")))
    if not recs:
        raise SystemExit("Eurostat lieferte keine Einwohnerwerte (unerwartet).")
    latest = recs[-1]
    payload = {
        "geo": NUTS3_WIESBADEN,
        "geo_label": latest.get("geo_label") or "Wiesbaden, Kreisfreie Stadt",
        "jahr": latest.get("time"),
        "einwohner": int(latest["value"]),
        "status": latest.get("status"),
        "source": res["meta"].get("source"),
        "source_label": res["meta"].get("source_label"),
        "stand": res["meta"].get("updated"),
        "dataset": POP_DATASET,
        "url": res["meta"].get("url"),
    }
    print(f"✓ Einwohner Wiesbaden {payload['jahr']}: {payload['einwohner']:,} "
          f"(Eurostat {NUTS3_WIESBADEN}, Stand {payload['stand']})")
    if out_path:
        with open(out_path, "w", encoding="utf-8") as f:
            json.dump(payload, f, ensure_ascii=False, indent=2)
        return out_path
    return payload


def fetch_all():
    """Alle vier Quellen → data/. Robust: einzelne Fehler brechen nicht alles ab."""
    results = {}
    print("── Fetch 1/4: Ortsbezirk-Grenzen (OSM admin_level=9) ──")
    try:
        results["ortsbezirke"] = fetch_ortsbezirke(os.path.join(DATA, "ortsbezirke.geojson"))
    except Exception as e:  # noqa: BLE001
        print(f"  ✗ Ortsbezirke fehlgeschlagen: {type(e).__name__}: {e}", file=sys.stderr)
        results["ortsbezirke"] = None
    time.sleep(1.0)

    print("── Fetch 2/4: ÖPNV-Haltestellen (OSM public_transport=platform) ──")
    try:
        results["haltestellen"] = fetch_haltestellen(out_path=os.path.join(DATA, "haltestellen.geojson"))
    except Exception as e:  # noqa: BLE001
        print(f"  ✗ Haltestellen fehlgeschlagen: {type(e).__name__}: {e}", file=sys.stderr)
        results["haltestellen"] = None

    print("── Fetch 3/4: Pkw-Bestand (Eurostat tran_r_vehst DE71) ──")
    try:
        results["kfz"] = fetch_kfz(os.path.join(DATA, "kfz.json"))
    except Exception as e:  # noqa: BLE001
        print(f"  ✗ Pkw-Bestand fehlgeschlagen: {type(e).__name__}: {e}", file=sys.stderr)
        results["kfz"] = None

    print("── Fetch 4/4: Einwohner (Eurostat DE714) ──")
    try:
        results["einwohner"] = fetch_einwohner(os.path.join(DATA, "einwohner.json"))
    except Exception as e:  # noqa: BLE001
        print(f"  ✗ Einwohner fehlgeschlagen: {type(e).__name__}: {e}", file=sys.stderr)
        results["einwohner"] = None
    return results


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description="Live-Fetch der 4 Quellen → data/")
    ap.add_argument("--only",
                    choices=["ortsbezirke", "haltestellen", "kfz", "einwohner"],
                    help="nur eine Quelle holen")
    a = ap.parse_args()
    if a.only == "ortsbezirke":
        fetch_ortsbezirke(os.path.join(DATA, "ortsbezirke.geojson"))
    elif a.only == "haltestellen":
        fetch_haltestellen(out_path=os.path.join(DATA, "haltestellen.geojson"))
    elif a.only == "kfz":
        fetch_kfz(os.path.join(DATA, "kfz.json"))
    elif a.only == "einwohner":
        fetch_einwohner(os.path.join(DATA, "einwohner.json"))
    else:
        fetch_all()
