#!/usr/bin/env python3
"""analyze — ÖPNV-Schattenanalyse (geopandas, EPSG:25832 metrisch).

Eingang (aus fetch.py):
  data/ortsbezirke.geojson  — 26 Ortsbezirk-Polygone (OSM admin_level=9, WGS84)
  data/haltestellen.geojson — ÖPNV-Bahnsteige (OSM public_transport=platform)
  data/kfz.json             — Pkw je 1000 EW (Eurostat NUTS2, Kontextwert)
  data/einwohner.json       — Wiesbaden-Gesamtbevölkerung (Eurostat, amtlich)

Methode (bewusst konservativ, reproduzierbar, ehrlich beschriftet):
  1) Reprojektion 4326 → 25832 (ETRS89/UTM32N, metrisch — Meter-Distanzen korrekt).
  2) Catchment (Einzugsbereich) je Haltestelle als Luftlinien-Puffer:
       - CATCH_NEAR_M = 300 m  (komfortable Zugangsdistanz)
       - CATCH_FAR_M  = 600 m  (max. akzeptierte Zugangsdistanz, VDV-Praxis)
     Union aller Puffer = gedeckter Raum. → Euklidischer Puffer als transparente
     Näherung (keine Netz-/Fahrplan-Isochrone: welche Linie/Takt fährt bleibt
     außen vor — es geht um räumliche Nähe zum nächsten Bahnsteig, offen dokumentiert).
  3) "Schatten" (ÖPNV-Lücke) = Ortsbezirksfläche AUSSERHALB des 600-m-Catchments.
     Zusätzlich Anteil außerhalb 300 m (weichere Schwelle) als Zusatzindikator.
  4) Einwohner werden flächenproportional auf die Bezirke verteilt (Eurostat liefert
     nur die Stadtsumme je NUTS3 → illustrative Verteilung, klar gekennzeichnet).
     WICHTIG: dadurch ist die abgeleitete Einwohnerdichte je Bezirk ~konstant
     (= Stadtmittel) und differenziert NICHT — sie geht daher NICHT in den Score ein,
     sondern nur als illustrativer Kontext. Als echte kleinräumige Kennzahl wird
     zusätzlich die Haltestellendichte (Punkte-in-Polygon je km²) ausgewiesen.
  5) Hotspot-Score 0..100 = Schattenanteil(600 m) × Kfz-Gewicht, relativ zum Maximum
     auf 0..100 skaliert (Rangfolge stabil). Gewicht:
       - kfz_gewicht = 1 + (regionaler Pkw-Wert − DE-Referenz) / DE-Referenz
         → ein regionaler Konstant-Multiplikator (NUTS2, KEIN kleinräumiger Wert).
     Ampel auf dem 600-m-Schattenanteil: grün<20 %, gelb 20–50 %, rot>50 %.
     Ranking (Hotspot) = stark unterversorgte Bezirke zuerst (motorisierungsskaliert).

Ehrlichkeit (öffentliche Statistik):
  - Luftlinie ≠ reale Gehzeit; Puffer ≠ Fahrplan/Takt (keine Bedienhäufigkeit).
  - Einwohner je Bezirk flächenproportional geschätzt (illustrativ), da amtlich nur
    die Stadtsumme je NUTS3 vorliegt.
  - Pkw-Bestand nur NUTS2 (ein Regionswert) — Kontext-Multiplikator, kein Bezirkswert.
  - Keine Kausalaussage. Ein Lagebild räumlicher ÖPNV-Nähe, kein Wirkungsnachweis.
  - Quelle/Stand je Layer werden in out/analysis.json mitgeführt.
"""
import json
import os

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
CATCH_NEAR_M = 300         # komfortable Zugangsdistanz
CATCH_FAR_M = 600          # max. akzeptierte Zugangsdistanz (VDV-Praxis)
# DE-Referenz Pkw je 1000 EW (Kraftfahrt-Bundesamt, ~580/1000, bundesweit grob).
# Dient nur der Normierung des regionalen Kfz-Gewichts (transparenter Bezugswert).
KFZ_REFERENZ_DE = 580.0


def _load():
    """Lädt die vier data/-Dateien; klare Fehlermeldung wenn fetch.py fehlt."""
    p_ob = os.path.join(DATA, "ortsbezirke.geojson")
    p_h = os.path.join(DATA, "haltestellen.geojson")
    p_kfz = os.path.join(DATA, "kfz.json")
    p_ew = os.path.join(DATA, "einwohner.json")
    for p in (p_ob, p_h, p_kfz, p_ew):
        if not os.path.exists(p):
            raise SystemExit(f"Fehlt: {p} — zuerst `python fetch.py` ausführen.")
    ob = json.load(open(p_ob, encoding="utf-8"))
    hal = json.load(open(p_h, encoding="utf-8"))
    kfz = json.load(open(p_kfz, encoding="utf-8"))
    ew = json.load(open(p_ew, encoding="utf-8"))
    return ob, hal, kfz, ew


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


def _stops_gseries(hal):
    """Haltestellen-Punkte → GeoSeries (WGS84) oder None (wenn leer)."""
    pts = []
    for f in hal["features"]:
        g = f.get("geometry")
        if g and g.get("type") == "Point" and g.get("coordinates"):
            pts.append(shape(g))
    if not pts:
        return None
    return gpd.GeoSeries(pts, crs=WGS84)


def _catchments(hal):
    """Haltestellen-Punkte → (catchment_near, catchment_far) Unions in UTM32.

    Rückgabe: (geom_300m, geom_600m, n_punkte). Beide Geometrien sind die Union
    aller Einzugspuffer (der "erreichbare" Raum in Luftlinie).
    """
    gs = _stops_gseries(hal)
    if gs is None:
        return None, None, 0
    gs_utm = gs.to_crs(UTM32)
    merged = unary_union(gs_utm.values)
    return merged.buffer(CATCH_NEAR_M), merged.buffer(CATCH_FAR_M), len(gs_utm)


def analyze():
    ob, hal, kfz, ew = _load()
    districts = _districts_gdf(ob)
    catch_near, catch_far, n_stops = _catchments(hal)
    if catch_far is None:
        raise SystemExit("Keine Haltestellen-Punkte — Schattenanalyse nicht möglich.")

    stadt_ew = int(ew["einwohner"])
    flaeche_total = float(districts["flaeche_m2"].sum())
    stadt_dichte = stadt_ew / (flaeche_total / 1e6) if flaeche_total else 0.0

    # Regionales Kfz-Gewicht (NUTS2-Konstante, relativ zur DE-Referenz).
    pkw = float(kfz.get("pkw_je_1000ew") or KFZ_REFERENZ_DE)
    kfz_gewicht = 1.0 + (pkw - KFZ_REFERENZ_DE) / KFZ_REFERENZ_DE

    # Haltestellendichte je Bezirk (echte kleinräumige Kennzahl aus OSM-Punkten):
    # Zahl der Bahnsteige, die INNERHALB des Bezirks-Polygons liegen, je km².
    # Das ist – anders als die (flächenproportional geschätzte) Einwohnerdichte –
    # ein tatsächlich variierendes Bezirksmerkmal.
    stops_gs = _stops_gseries(hal)
    stops_utm = stops_gs.to_crs(UTM32) if stops_gs is not None else None

    records = []
    for _, d in districts.iterrows():
        g = d.geometry
        area = g.area
        # gedeckte Fläche (Schnitt mit Catchment), Schatten = Rest.
        covered_far = g.intersection(catch_far).area if area else 0.0
        covered_near = g.intersection(catch_near).area if area else 0.0
        schatten_far = max(0.0, 1.0 - (covered_far / area)) if area else 0.0
        schatten_near = max(0.0, 1.0 - (covered_near / area)) if area else 0.0
        # Einwohner flächenproportional (illustrativ — amtlich nur Stadtsumme).
        # HINWEIS: dadurch ist die abgeleitete Einwohnerdichte je Bezirk ~konstant
        # (= Stadtmittel); sie taugt NICHT zur Differenzierung und geht deshalb NICHT
        # in den Hotspot-Score ein. Sie wird nur als illustrativer Kontext geführt.
        ew_anteil = int(round(stadt_ew * area / flaeche_total)) if flaeche_total else 0
        dichte = ew_anteil / (area / 1e6) if area else 0.0
        # echte Haltestellendichte (Punkt-in-Polygon) — variiert je Bezirk.
        n_stops_d = int(stops_utm.within(g).sum()) if stops_utm is not None else 0
        halt_dichte = n_stops_d / (area / 1e6) if area else 0.0
        # Einwohner im Schatten (600 m) — flächenproportional innerhalb des Bezirks.
        ew_im_schatten = int(round(ew_anteil * schatten_far))
        # Hotspot-Score-Rohwert: Schatten × Kfz-Gewicht (regionaler Kontext).
        # Kein Einwohnerdichte-Faktor (s.o. — wäre zirkulär/konstant). Der Score
        # ist damit primär der ÖPNV-Schattenanteil, regional motorisierungsskaliert.
        hotspot_raw = schatten_far * kfz_gewicht
        records.append({
            "ortsbezirk_id": d["ortsbezirk_id"],
            "name": d["name"],
            "flaeche_km2": round(area / 1e6, 2),
            "einwohner_geschaetzt": ew_anteil,
            "dichte_ew_km2": round(dichte, 0),
            "n_haltestellen": n_stops_d,
            "halt_dichte_km2": round(halt_dichte, 2),
            "schatten_600m": round(schatten_far, 4),
            "schatten_300m": round(schatten_near, 4),
            "ew_im_schatten": ew_im_schatten,
            "hotspot_raw": hotspot_raw,
            "ampel": ("gruen" if schatten_far < 0.20
                      else "gelb" if schatten_far <= 0.50 else "rot"),
        })

    # Hotspot-Score auf 0..100 skalieren (relativ zum Maximum — Rangfolge stabil).
    max_raw = max((r["hotspot_raw"] for r in records), default=0.0) or 1.0
    for r in records:
        r["hotspot_score"] = round(r["hotspot_raw"] / max_raw * 100, 1)
        del r["hotspot_raw"]

    records.sort(key=lambda r: -r["hotspot_score"])
    df = pd.DataFrame(records)

    # Stadtweite Kennzahlen.
    ew_series = df["einwohner_geschaetzt"]
    schatten_gew = round(
        float((df["schatten_600m"] * ew_series).sum() / ew_series.sum()), 4
    ) if ew_series.sum() else 0.0
    ampel_counts = df["ampel"].value_counts().to_dict()
    ew_rot = int(df.loc[df["ampel"] == "rot", "einwohner_geschaetzt"].sum())
    ew_schatten_stadt = int(df["ew_im_schatten"].sum())

    analysis = {
        "stadt": "Wiesbaden",
        "catch_near_m": CATCH_NEAR_M,
        "catch_far_m": CATCH_FAR_M,
        "n_haltestellen": n_stops,
        "einwohner_stadt": stadt_ew,
        "einwohner_jahr": ew["jahr"],
        "stadt_dichte_ew_km2": round(stadt_dichte, 0),
        "pkw_je_1000ew": kfz.get("pkw_je_1000ew"),
        "pkw_jahr": kfz.get("jahr"),
        "kfz_gewicht": round(kfz_gewicht, 3),
        "kfz_referenz_de": KFZ_REFERENZ_DE,
        "n_ortsbezirke": len(records),
        "schatten_600m_gewichtet": schatten_gew,
        "ampel_counts": ampel_counts,
        "einwohner_in_rot": ew_rot,
        "einwohner_im_schatten": ew_schatten_stadt,
        "worst": {"name": records[0]["name"], "score": records[0]["hotspot_score"],
                  "schatten": records[0]["schatten_600m"]},
        "best": {"name": records[-1]["name"], "score": records[-1]["hotspot_score"]},
        "districts": records,
        "quellen": {
            "grenzen": ob.get("metadata", {}),
            "haltestellen": hal.get("metadata", {}),
            "kfz": {k: kfz.get(k) for k in
                    ("source", "source_label", "stand", "dataset", "geo", "jahr",
                     "pkw_je_1000ew")},
            "einwohner": {k: ew.get(k) for k in
                          ("source", "source_label", "stand", "dataset", "geo", "jahr")},
        },
        "hinweis": ("Luftlinien-Catchment (kein Fahrplan/Takt, keine Netz-Isochrone); "
                    "Einwohner je Bezirk flächenproportional geschätzt (illustrativ); "
                    "Pkw-Bestand nur NUTS2 (Regionskontext); keine Kausalaussage — "
                    "Lagebild räumlicher ÖPNV-Nähe."),
    }
    with open(os.path.join(OUT, "analysis.json"), "w", encoding="utf-8") as f:
        json.dump(analysis, f, ensure_ascii=False, indent=2)

    # GeoJSON in WGS84 zurück, mit Score/Ampel für die Karte anreichern.
    smap = {r["ortsbezirk_id"]: r for r in records}
    for feat in ob["features"]:
        r = smap.get(feat["properties"]["ortsbezirk_id"])
        if r:
            feat["properties"].update({
                "hotspot_score": r["hotspot_score"],
                "schatten_600m": r["schatten_600m"],
                "ampel": r["ampel"],
                "einwohner_geschaetzt": r["einwohner_geschaetzt"],
                "n_haltestellen": r["n_haltestellen"],
                "halt_dichte_km2": r["halt_dichte_km2"],
            })
    with open(os.path.join(OUT, "districts_scored.geojson"), "w", encoding="utf-8") as f:
        json.dump(ob, f, ensure_ascii=False)

    print(f"✓ Analyse: {len(records)} Ortsbezirke, {n_stops} Haltestellen")
    print(f"  Schatten-Anteil 600 m (ew-gewichtet): {schatten_gew:.1%}  Ampel={ampel_counts}")
    print(f"  Kfz-Gewicht (regional): {kfz_gewicht:.3f} "
          f"(Pkw {kfz.get('pkw_je_1000ew')}/1000 vs. DE-Ref {KFZ_REFERENZ_DE:.0f})")
    print(f"  Top-Hotspot: {analysis['worst']['name']} "
          f"(Score {analysis['worst']['score']}, Schatten {analysis['worst']['schatten']:.0%})")
    print(f"  Einwohner im 600-m-Schatten (geschätzt): {ew_schatten_stadt:,}")
    return analysis


if __name__ == "__main__":
    analyze()
