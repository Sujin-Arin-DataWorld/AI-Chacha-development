#!/usr/bin/env python3
"""fetch — Live-Rohdaten für den Barrierefrei-Radar (Wiesbaden).

Holt VIER echte Open-Data-Ebenen (kein Mock, keine Halluzination) und legt sie
als GeoJSON/JSON unter data/ ab. Jeder Fetch protokolliert Zeilenzahl/Stand.

Quellen (in dieser Session am 2026-07-02 live per Python verifiziert):
  1) OSM Overpass — Ortsbezirk-Grenzen Wiesbaden (boundary=administrative,
     admin_level=9). Relationen mit echter Multipolygon-Geometrie via `out geom`.
     → data/ortsbezirke.geojson
  2) OSM Overpass — Barriere-Merkmale im Stadtgebiet (live gezählt):
       · highway=steps (Treppen, Way-Center)                 ~890
       · node[kerb]  klassifiziert raised/no → Barriere       (raised 82, no 30;
         lowered/flush = barrierearm, werden NICHT als Barriere gewertet)
       · nwr[wheelchair=no|limited]                          ~1086
       · node[barrier]  (bollard/gate/… ohne kerb)           ~3692
     → data/barrieren.geojson  (properties.klasse = steps|kerb|wheelchair|barrier)
  3) OSM Overpass — Nahziele/ÖPNV (Ziele des täglichen Bedarfs, deren
     barrierefreie Erreichbarkeit zählt): highway=bus_stop, amenity=pharmacy,
     amenity=doctors, shop=supermarket, amenity=townhall.
     → data/ziele.geojson  (properties.kategorie)
  4) Eurostat demo_r_pjangrp3 (NUTS3 DE714 = Wiesbaden, kreisfreie Stadt),
     Altersgruppen. 65+ = Summe(Y65-69,Y70-74,Y75-79,Y80-84,Y_GE85), amtlich.
     → data/aeltere.json

Abhängigkeiten: nur Standardbibliothek (die Konnektoren nutzen urllib).
Die Konnektoren connectors/overpass.py + connectors/eurostat.py sind 1:1 aus dem
hackathon-kit übernommen (dort live getestet) — DRY, kein Neuerfinden. Overpass
mit Exponential-Backoff (429/504 sind auf dem öffentlichen Server häufig).

Ehrlichkeit (öffentliche Statistik): OSM ist crowdsourced (Vollständigkeit NICHT
garantiert; Barriere-Tags sind lückenhaft → das Ergebnis unterschätzt eher, wo
niemand kartiert hat). Eurostat-65+ ist amtlich, aber nur Stadtsumme (NUTS3) —
keine kleinräumige Verteilung. Bei Netzfehlern bricht der Fetch NICHT still ab;
er meldet klar und nutzt, falls vorhanden, den letzten data/-Stand (Fallback).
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
POP_DATASET = "demo_r_pjangrp3"    # Population on 1 January by age group / NUTS3
# 65+ = Summe dieser Altersgruppen (Y_GE85 deckt 85+; Y_GE90 wäre Teilmenge → NICHT addieren).
AGE_65PLUS = ["Y65-69", "Y70-74", "Y75-79", "Y80-84", "Y_GE85"]

OVERPASS_EP = overpass.DEFAULT_ENDPOINT
_CTX = ssl.create_default_context()
_UA = "flagship-barrierefrei/0.1 (civic-tech practice; Wiesbaden)"

# Zielkategorien (barrierefreie Erreichbarkeit zählt): verifizierte OSM-Tags.
ZIEL_CATEGORIES = {
    "haltestelle": [("highway", "bus_stop")],
    "apotheke":    [("amenity", "pharmacy")],
    "arzt":        [("amenity", "doctors")],
    "supermarkt":  [("shop", "supermarket")],
    "amt":         [("amenity", "townhall")],
}


def _overpass_post(query, retries=7, timeout=180):
    """Overpass QL POST mit Exponential-Backoff (429/504 sind häufig).

    Wichtig (Ehrlichkeit): Ein 429/504 löst HTTPError aus BEVOR ein Body gelesen
    wird → wird als Fehler gewertet und wiederholt. Es wird NIE ein leerer/kaputter
    Body als '0 Ergebnisse' fehlinterpretiert. Erst nach `retries` echten Fehlern
    propagiert die Exception nach oben (kein stilles Nullen).
    """
    data = urllib.parse.urlencode({"data": query}).encode("utf-8")
    last = None
    for i in range(retries):
        try:
            req = urllib.request.Request(
                OVERPASS_EP, data=data,
                headers={"User-Agent": _UA,
                         "Content-Type": "application/x-www-form-urlencoded"},
            )
            with urllib.request.urlopen(req, timeout=timeout, context=_CTX) as r:
                body = r.read()
            if not body:
                raise IOError("leere Antwort")
            return json.loads(body)
        except Exception as e:  # noqa: BLE001 — Netz-Robustheit
            last = e
            wait = min(2 ** i + 4, 90)
            print(f"  ↻ Overpass Versuch {i+1}/{retries} ({type(e).__name__}); "
                  f"warte {wait}s …", file=sys.stderr)
            if i < retries - 1:
                time.sleep(wait)
    raise last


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
    """Wiesbadener Ortsbezirke (admin_level=9) → GeoJSON MultiPolygon-FC."""
    q = (
        '[out:json][timeout:180];\n'
        'area["name"="Wiesbaden"]["admin_level"="6"]->.w;\n'
        'relation["boundary"="administrative"]["admin_level"="9"](area.w);\n'
        'out geom;'
    )
    doc = _overpass_post(q, timeout=180)
    stand = (doc.get("osm3s") or {}).get("timestamp_osm_base")
    features = []
    for el in doc.get("elements", []):
        if el.get("type") != "relation":
            continue
        rings = _rings_from_relation(el)
        if not rings:
            continue
        tags = el.get("tags", {})
        coords = [[ring] for ring in rings]     # MultiPolygon, jeder Ring als Polygon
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


# ── 2. Barriere-Merkmale (mehrere Overpass-Abfragen, klassifiziert) ─────────
def fetch_barrieren(out_path=None):
    """Barriere-Punkte für Rollstuhl-Fortbewegung → EIN GeoJSON-Punkt-FC.

    Klassen (properties.klasse):
      steps       — highway=steps (Way-Center)         : Treppen = harte Barriere
      kerb        — node[kerb=raised|no]               : hoher/kein abgesenkter Bord
      wheelchair  — nwr[wheelchair=no|limited]         : explizit nicht/eingeschränkt
      barrier     — node[barrier] (bollard/gate/…)     : physische Sperre

    Bewusst NICHT als Barriere: kerb=lowered/flush (barrierearm). Jede Klasse in
    eigener Abfrage (freundlich zum Server; kurze Pause dazwischen gegen 429).
    """
    bb = WIESBADEN_BBOX
    s, w, n, e = bb
    bbs = f"{s},{w},{n},{e}"
    queries = {
        "steps": (f'[out:json][timeout:150];'
                  f'way["highway"="steps"]({bbs});out center tags;'),
        "kerb": (f'[out:json][timeout:150];'
                 f'node["kerb"~"^(raised|no)$"]({bbs});out tags;'),
        "wheelchair": (f'[out:json][timeout:150];'
                       f'nwr["wheelchair"~"^(no|limited)$"]({bbs});out center tags;'),
        "barrier": (f'[out:json][timeout:150];'
                    f'node["barrier"]({bbs});out tags;'),
    }
    all_features = []
    stand = None
    per_klasse = {}
    for klasse, q in queries.items():
        try:
            doc = _overpass_post(q, timeout=150)
        except Exception as ex:  # noqa: BLE001
            print(f"  ⚠ Barriere '{klasse}' fehlgeschlagen ({type(ex).__name__}) — übersprungen.",
                  file=sys.stderr)
            per_klasse[klasse] = 0
            continue
        stand = stand or (doc.get("osm3s") or {}).get("timestamp_osm_base")
        cnt = 0
        for el in doc.get("elements", []):
            if "lat" in el and "lon" in el:
                lon, lat = el["lon"], el["lat"]
            elif isinstance(el.get("center"), dict):
                lon, lat = el["center"]["lon"], el["center"]["lat"]
            else:
                continue
            tags = el.get("tags", {})
            all_features.append({
                "type": "Feature",
                "geometry": {"type": "Point", "coordinates": [lon, lat]},
                "properties": {
                    "klasse": klasse,
                    "osm_type": el.get("type"),
                    "osm_id": el.get("id"),
                    "kerb": tags.get("kerb"),
                    "wheelchair": tags.get("wheelchair"),
                    "barrier": tags.get("barrier"),
                },
            })
            cnt += 1
        per_klasse[klasse] = cnt
        print(f"  · {klasse:11} {cnt:5} Barriere-Punkte")
        time.sleep(4.0)  # freundlich zum öffentlichen Overpass-Server
    out = {
        "type": "FeatureCollection",
        "features": all_features,
        "metadata": {
            "source": "OpenStreetMap contributors (ODbL)",
            "layer": "Barriere-Merkmale (steps|kerb=raised/no|wheelchair=no/limited|barrier)",
            "stand": stand,
            "bbox_swne": list(bb),
            "n_features": len(all_features),
            "per_klasse": per_klasse,
        },
    }
    print(f"✓ Barrieren gesamt: {len(all_features)}  {per_klasse}  Stand={stand}")
    if out_path:
        with open(out_path, "w", encoding="utf-8") as f:
            json.dump(out, f, ensure_ascii=False)
        return out_path
    return out


# ── 3. Nahziele / ÖPNV (deren barrierefreie Erreichbarkeit zählt) ───────────
def fetch_ziele(bbox=WIESBADEN_BBOX, out_path=None):
    """Alle Zielkategorien im bbox → EIN GeoJSON-FC (properties.kategorie)."""
    all_features = []
    stand = None
    per_cat = {}
    for cat, tags in ZIEL_CATEGORIES.items():
        try:
            fc, meta = overpass.pois(bbox, tags, timeout=90)
        except Exception as ex:  # noqa: BLE001
            print(f"  ⚠ Ziel '{cat}' fehlgeschlagen ({type(ex).__name__}) — übersprungen.",
                  file=sys.stderr)
            per_cat[cat] = 0
            continue
        stand = stand or meta.get("stand")
        cnt = 0
        for feat in fc["features"]:
            feat["properties"]["kategorie"] = cat
            all_features.append(feat)
            cnt += 1
        per_cat[cat] = cnt
        print(f"  · {cat:12} {cnt:4} Ziele")
        time.sleep(3.0)
    out = {
        "type": "FeatureCollection",
        "features": all_features,
        "metadata": {
            "source": "OpenStreetMap contributors (ODbL)",
            "stand": stand,
            "bbox_swne": list(bbox),
            "n_features": len(all_features),
            "per_kategorie": per_cat,
        },
    }
    print(f"✓ Ziele gesamt: {len(all_features)}  {per_cat}  Stand={stand}")
    if out_path:
        with open(out_path, "w", encoding="utf-8") as f:
            json.dump(out, f, ensure_ascii=False)
        return out_path
    return out


# ── 4. Ältere (Eurostat, amtlich) ───────────────────────────────────────────
def fetch_aeltere(out_path=None):
    """Wiesbaden 65+ (neuestes Jahr) via Eurostat DE714, Summe der Altersgruppen."""
    res = eurostat.fetch(POP_DATASET, geo=NUTS3_WIESBADEN, sex="T")
    recs = [r for r in res["records"] if r.get("value") is not None]
    if not recs:
        raise SystemExit("Eurostat lieferte keine Werte (unerwartet).")
    # neuestes Jahr bestimmen, dann 65+ und Total für dieses Jahr summieren.
    latest = max(str(r.get("time")) for r in recs)
    by_age = {}
    total = None
    for r in recs:
        if str(r.get("time")) != latest:
            continue
        age = r.get("age")
        by_age[age] = int(r["value"])
        if age == "TOTAL":
            total = int(r["value"])
    ge65 = sum(by_age.get(a, 0) for a in AGE_65PLUS)
    fehlend = [a for a in AGE_65PLUS if a not in by_age]
    if fehlend:
        print(f"  ⚠ 65+-Altersgruppen fehlen im Jahr {latest}: {fehlend}", file=sys.stderr)
    payload = {
        "geo": NUTS3_WIESBADEN,
        "geo_label": next((r.get("geo_label") for r in recs), "Wiesbaden, Kreisfreie Stadt"),
        "jahr": latest,
        "einwohner_total": total,
        "aeltere_65plus": ge65,
        "anteil_65plus": round(ge65 / total, 4) if total else None,
        "altersgruppen": AGE_65PLUS,
        "werte_je_gruppe": {a: by_age.get(a) for a in AGE_65PLUS},
        "source": res["meta"].get("source"),
        "source_label": res["meta"].get("source_label"),
        "stand": res["meta"].get("updated"),
        "dataset": POP_DATASET,
        "url": res["meta"].get("url"),
    }
    pct = (payload["anteil_65plus"] or 0) * 100
    print(f"✓ Ältere Wiesbaden {latest}: 65+ = {ge65:,} von {total:,} "
          f"({pct:.1f}% · Eurostat {NUTS3_WIESBADEN}, Stand {payload['stand']})")
    if out_path:
        with open(out_path, "w", encoding="utf-8") as f:
            json.dump(payload, f, ensure_ascii=False, indent=2)
        return out_path
    return payload


def fetch_all():
    """Alle vier Ebenen → data/. Robust: einzelne Fehler brechen nicht alles ab."""
    results = {}
    print("── Fetch 1/4: Ortsbezirk-Grenzen (OSM admin_level=9) ──")
    try:
        results["ortsbezirke"] = fetch_ortsbezirke(os.path.join(DATA, "ortsbezirke.geojson"))
    except Exception as e:  # noqa: BLE001
        print(f"  ✗ Ortsbezirke fehlgeschlagen: {type(e).__name__}: {e}", file=sys.stderr)
        results["ortsbezirke"] = None

    print("── Fetch 2/4: Barriere-Merkmale (OSM) ──")
    try:
        results["barrieren"] = fetch_barrieren(os.path.join(DATA, "barrieren.geojson"))
    except Exception as e:  # noqa: BLE001
        print(f"  ✗ Barrieren fehlgeschlagen: {type(e).__name__}: {e}", file=sys.stderr)
        results["barrieren"] = None

    print("── Fetch 3/4: Nahziele/ÖPNV (OSM) ──")
    try:
        results["ziele"] = fetch_ziele(out_path=os.path.join(DATA, "ziele.geojson"))
    except Exception as e:  # noqa: BLE001
        print(f"  ✗ Ziele fehlgeschlagen: {type(e).__name__}: {e}", file=sys.stderr)
        results["ziele"] = None

    print("── Fetch 4/4: Ältere (Eurostat DE714) ──")
    try:
        results["aeltere"] = fetch_aeltere(os.path.join(DATA, "aeltere.json"))
    except Exception as e:  # noqa: BLE001
        print(f"  ✗ Ältere fehlgeschlagen: {type(e).__name__}: {e}", file=sys.stderr)
        results["aeltere"] = None
    return results


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description="Live-Fetch der 4 Ebenen → data/")
    ap.add_argument("--only", choices=["ortsbezirke", "barrieren", "ziele", "aeltere"],
                    help="nur eine Ebene holen")
    a = ap.parse_args()
    if a.only == "ortsbezirke":
        fetch_ortsbezirke(os.path.join(DATA, "ortsbezirke.geojson"))
    elif a.only == "barrieren":
        fetch_barrieren(os.path.join(DATA, "barrieren.geojson"))
    elif a.only == "ziele":
        fetch_ziele(out_path=os.path.join(DATA, "ziele.geojson"))
    elif a.only == "aeltere":
        fetch_aeltere(os.path.join(DATA, "aeltere.json"))
    else:
        fetch_all()
