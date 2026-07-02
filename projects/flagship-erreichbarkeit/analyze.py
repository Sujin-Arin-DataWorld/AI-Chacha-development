#!/usr/bin/env python3
"""analyze — Räumliche 15-Minuten-Erreichbarkeitsanalyse (geopandas, EPSG:25832).

Eingang (aus fetch.py):
  data/ortsbezirke.geojson  — 26 Ortsbezirk-Polygone (OSM admin_level=9, WGS84)
  data/pois.geojson         — Nahversorgungs-POI, properties.kategorie
  data/einwohner.json       — Wiesbaden-Gesamtbevölkerung (Eurostat, amtlich)

Methode (bewusst konservativ, reproduzierbar, ehrlich beschriftet):
  1) Reprojektion 4326 → 25832 (ETRS89/UTM32N, metrisch — Meter-Distanzen korrekt).
  2) Für jede Kategorie: Union aller POI-Punkte, gepuffert um WALK_RADIUS_M
     (Standard 800 m ≈ 10-Min-Fußweg, Luftlinie). Das ist der "erreichbare Raum".
     → Euklidischer Puffer als Fallback (keine Straßennetz-Isochrone). networkx
     ist installiert, aber ein stadtweites Fußnetz aus OSM zu bauen wäre schwer &
     fragil; der Luftlinien-Puffer ist die transparente, robuste Näherung. Der
     Faktor Luftlinie→Weg (~1.3) wird durch bewusst kleinen Radius (800 m statt
     der ~1100 m eines 15-Min-Wegs) kompensiert und offen dokumentiert.
  3) Pro Ortsbezirk: Flächenanteil, der im Puffer JEDER Kategorie liegt
     (= "gut versorgt"), plus Deckungsgrad je Kategorie. Einwohner werden
     flächenproportional auf die Bezirke verteilt (Eurostat liefert nur die
     Stadtsumme — daher illustrative Verteilung, klar gekennzeichnet).
  4) Defizit-Score 0..100 = MITTLERER ungedeckter Flächenanteil über alle
     Kategorien (0 = jede Kategorie überall im Gehradius, 100 = nichts erreichbar).
     Gradueller als eine reine UND-Verknüpfung → differenzierteres Lagebild.
     Zusätzlich `wellserved_frac` = Fläche, die von ALLEN Kategorien gedeckt ist
     (strenge Sicht). Ampel auf dem Mittel-Score: grün<20, gelb 20–50, rot>50.

Ehrlichkeit (öffentliche Statistik):
  - Luftlinie ≠ reale Gehzeit (keine Hindernisse/Flüsse/Netz) — Näherung.
  - Einwohner je Bezirk sind flächenproportional geschätzt (illustrativ), da die
    amtliche Quelle nur die Stadtsumme je NUTS3 liefert.
  - Keine Kausalaussage. Es ist ein Lagebild der POI-Nähe, kein Wirkungsnachweis.
  - Quelle/Stand je Layer werden in out/analysis.json mitgeführt.
"""
import json
import os
import sys

import geopandas as gpd
import pandas as pd
from shapely.geometry import shape
from shapely.ops import unary_union

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "data")
OUT = os.path.join(HERE, "out")
os.makedirs(OUT, exist_ok=True)

WGS84 = "EPSG:4326"
UTM32 = "EPSG:25832"        # ETRS89 / UTM zone 32N — metrisch, korrekt für Hessen
WALK_RADIUS_M = 800         # ≈ 10-Min-Fußweg Luftlinie (konservativ, s. Docstring)

# Reihenfolge/Labels der 5 Nahversorgungs-Kategorien (15-Minuten-Stadt).
KATEGORIEN = {
    "supermarkt":  "Supermarkt",
    "apotheke":    "Apotheke",
    "kita":        "Kita",
    "arzt":        "Arztpraxis",
    "haltestelle": "ÖPNV-Haltestelle",
}


def _load():
    """Lädt die drei data/-Dateien; klare Fehlermeldung wenn fetch.py fehlt."""
    p_ob = os.path.join(DATA, "ortsbezirke.geojson")
    p_poi = os.path.join(DATA, "pois.geojson")
    p_ew = os.path.join(DATA, "einwohner.json")
    for p in (p_ob, p_poi, p_ew):
        if not os.path.exists(p):
            raise SystemExit(f"Fehlt: {p} — zuerst `python fetch.py` ausführen.")
    ob = json.load(open(p_ob, encoding="utf-8"))
    poi = json.load(open(p_poi, encoding="utf-8"))
    ew = json.load(open(p_ew, encoding="utf-8"))
    return ob, poi, ew


def _districts_gdf(ob):
    """Ortsbezirk-FeatureCollection → GeoDataFrame in UTM32 (metrisch)."""
    rows = []
    for f in ob["features"]:
        geom = shape(f["geometry"])
        if not geom.is_valid:
            geom = geom.buffer(0)          # repariere selbstschneidende Ringe
        p = f["properties"]
        rows.append({"ortsbezirk_id": p["ortsbezirk_id"], "name": p["name"],
                     "geometry": geom})
    gdf = gpd.GeoDataFrame(rows, geometry="geometry", crs=WGS84).to_crs(UTM32)
    gdf["flaeche_m2"] = gdf.geometry.area
    return gdf


def _poi_buffers(poi):
    """Pro Kategorie: unary_union der Punkte, gepuffert um WALK_RADIUS_M (UTM32).

    Rückgabe: dict kategorie -> shapely-Geometrie (erreichbarer Raum) sowie
    dict kategorie -> Punktanzahl.
    """
    by_cat = {k: [] for k in KATEGORIEN}
    for f in poi["features"]:
        cat = f["properties"].get("kategorie")
        if cat in by_cat and f["geometry"] and f["geometry"].get("coordinates"):
            by_cat[cat].append(shape(f["geometry"]))
    buffers, counts = {}, {}
    for cat, pts in by_cat.items():
        counts[cat] = len(pts)
        if not pts:
            buffers[cat] = None
            continue
        gs = gpd.GeoSeries(pts, crs=WGS84).to_crs(UTM32)
        buffers[cat] = unary_union(gs.values).buffer(WALK_RADIUS_M)
    return buffers, counts


def analyze():
    ob, poi, ew = _load()
    districts = _districts_gdf(ob)
    buffers, poi_counts = _poi_buffers(poi)

    stadt_ew = int(ew["einwohner"])
    flaeche_total = float(districts["flaeche_m2"].sum())

    active_cats = [c for c in KATEGORIEN if buffers.get(c) is not None]
    if not active_cats:
        raise SystemExit("Keine POI-Kategorie mit Punkten — Analyse nicht möglich.")

    records = []
    for _, d in districts.iterrows():
        g = d.geometry
        area = g.area
        # Einwohner flächenproportional (illustrativ — amtlich nur Stadtsumme).
        ew_anteil = int(round(stadt_ew * area / flaeche_total)) if flaeche_total else 0
        cover = {}                       # kategorie -> Deckungsgrad 0..1 der Fläche
        wellserved = g                   # Schnitt: von ALLEN Kategorien gedeckt
        for cat in active_cats:
            inter = g.intersection(buffers[cat])
            frac = (inter.area / area) if area else 0.0
            cover[cat] = round(frac, 4)
            wellserved = wellserved.intersection(buffers[cat])
        # wellserved = von ALLEN Kategorien gedeckt (strenge Sicht, sekundär).
        wellserved_frac = (wellserved.area / area) if area else 0.0
        # Defizit-Score = mittlerer UNGEDECKTER Flächenanteil über alle Kategorien.
        mean_cover = sum(cover[c] for c in active_cats) / len(active_cats)
        defizit_score = round((1 - mean_cover) * 100, 1)
        # Kategorie mit der größten Lücke (kleinste Deckung) = Haupttreiber.
        worst_cat = min(active_cats, key=lambda c: cover[c])
        records.append({
            "ortsbezirk_id": d["ortsbezirk_id"],
            "name": d["name"],
            "flaeche_km2": round(area / 1e6, 2),
            "einwohner_geschaetzt": ew_anteil,
            "deckung": cover,
            "wellserved_frac": round(wellserved_frac, 4),
            "defizit_score": defizit_score,
            "schwaechste_kategorie": KATEGORIEN[worst_cat],
            "ampel": ("gruen" if defizit_score < 20
                      else "gelb" if defizit_score <= 50 else "rot"),
        })

    records.sort(key=lambda r: -r["defizit_score"])
    df = pd.DataFrame(records)

    # Stadtweite Kennzahlen (einwohnergewichtet, wo sinnvoll).
    ew_series = df["einwohner_geschaetzt"]
    stadt_defizit_gew = round(
        float((df["defizit_score"] * ew_series).sum() / ew_series.sum()), 1
    ) if ew_series.sum() else 0.0
    ampel_counts = df["ampel"].value_counts().to_dict()
    ew_rot = int(df.loc[df["ampel"] == "rot", "einwohner_geschaetzt"].sum())

    analysis = {
        "stadt": "Wiesbaden",
        "walk_radius_m": WALK_RADIUS_M,
        "kategorien": [KATEGORIEN[c] for c in active_cats],
        "kategorie_keys": active_cats,
        "poi_counts": {KATEGORIEN[c]: poi_counts[c] for c in KATEGORIEN},
        "einwohner_stadt": stadt_ew,
        "einwohner_jahr": ew["jahr"],
        "n_ortsbezirke": len(records),
        "stadt_defizit_gewichtet": stadt_defizit_gew,
        "ampel_counts": ampel_counts,
        "einwohner_in_rot": ew_rot,
        "worst": {"name": records[0]["name"], "score": records[0]["defizit_score"],
                  "kategorie": records[0]["schwaechste_kategorie"]},
        "best": {"name": records[-1]["name"], "score": records[-1]["defizit_score"]},
        "districts": records,
        "quellen": {
            "grenzen": ob.get("metadata", {}),
            "poi": poi.get("metadata", {}),
            "einwohner": {k: ew.get(k) for k in
                          ("source", "source_label", "stand", "dataset", "geo", "jahr")},
        },
        "hinweis": ("Luftlinien-Puffer (kein Straßennetz-Isochrone); "
                    "Einwohner je Bezirk flächenproportional geschätzt (illustrativ); "
                    "keine Kausalaussage — Lagebild der POI-Nähe."),
    }
    with open(os.path.join(OUT, "analysis.json"), "w", encoding="utf-8") as f:
        json.dump(analysis, f, ensure_ascii=False, indent=2)

    # GeoJSON in WGS84 zurück, mit Score/Ampel für die Karte anreichern.
    smap = {r["ortsbezirk_id"]: r for r in records}
    for feat in ob["features"]:
        r = smap.get(feat["properties"]["ortsbezirk_id"])
        if r:
            feat["properties"].update({
                "defizit_score": r["defizit_score"],
                "ampel": r["ampel"],
                "einwohner_geschaetzt": r["einwohner_geschaetzt"],
                "schwaechste_kategorie": r["schwaechste_kategorie"],
            })
    with open(os.path.join(OUT, "districts_scored.geojson"), "w", encoding="utf-8") as f:
        json.dump(ob, f, ensure_ascii=False)

    print(f"✓ Analyse: {len(records)} Ortsbezirke, Kategorien={len(active_cats)}")
    print(f"  Stadt-Defizit (ew-gewichtet): {stadt_defizit_gew}  Ampel={ampel_counts}")
    print(f"  Größtes Defizit: {analysis['worst']['name']} "
          f"({analysis['worst']['score']}, {analysis['worst']['kategorie']})")
    print(f"  Bestversorgt: {analysis['best']['name']} ({analysis['best']['score']})")
    print(f"  Einwohner in roten Bezirken (geschätzt): {ew_rot:,}")
    return analysis


if __name__ == "__main__":
    analyze()
