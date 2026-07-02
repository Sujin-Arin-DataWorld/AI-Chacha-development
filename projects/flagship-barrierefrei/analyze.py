#!/usr/bin/env python3
"""analyze — Barrierefrei-Radar: Rollstuhl- vs. Fuß-Erreichbarkeit (geopandas, EPSG:25832).

Eingang (aus fetch.py):
  data/ortsbezirke.geojson  — Ortsbezirk-Polygone (OSM admin_level=9, WGS84)
  data/barrieren.geojson    — Barriere-Punkte (steps|kerb|wheelchair|barrier)
  data/ziele.geojson        — Nahziele/ÖPNV (properties.kategorie)
  data/aeltere.json         — Wiesbaden 65+ (Eurostat, amtlich, Stadtsumme)

Methode (bewusst konservativ, reproduzierbar, ehrlich beschriftet):
  1) Reprojektion 4326 → 25832 (ETRS89/UTM32N, metrisch — Meter-Distanzen korrekt).
  2) FUSS-Catchment: Union aller Ziel-Punkte, gepuffert um WALK_RADIUS_M (600 m ≈
     ~8-Min-Fußweg Luftlinie). = Raum, der zu Fuß ein Nahziel im Gehradius hat.
  3) ROLLSTUHL-Catchment: dasselbe MINUS eine Barriere-Zone. Die Barriere-Zone ist
     die Union aller Barriere-Punkte, gepuffert um BARRIER_RADIUS_M (40 m). Idee:
     eine Treppe / ein hoher Bordstein / eine Sperre macht die unmittelbare
     Umgebung für Rollstuhl-/Rollator-Nutzung unpassierbar — dieser Nahbereich
     wird aus dem erreichbaren Raum herausgeschnitten. (Transparente Näherung,
     KEINE echte Netz-Routing-Isochrone; s. Ehrlichkeit unten.)
  4) DIFFERENZ = Fuß-Catchment ∖ Rollstuhl-Catchment = "barrierefreies Sackloch":
     Raum, der zu Fuß erreichbar wäre, aber durch Barrieren für Rollstuhl entfällt.
  5) Pro Ortsbezirk:
       fuss_frac       — Flächenanteil im Fuß-Catchment
       rolli_frac      — Flächenanteil im Rollstuhl-Catchment
       luecke_frac     — fuss_frac − rolli_frac  (Barrierefrei-Lücke, 0..1)
       barriere_score  — luecke_frac × 100  (0 = keine Lücke, 100 = alles verloren)
     Ältere werden flächenproportional auf die Bezirke verteilt (Eurostat liefert
     nur die Stadtsumme → illustrative Verteilung, klar gekennzeichnet), und als
     Dichte (65+/km²) für die bivariate Karte geführt.
  6) Bivariate Klasse: Lücke (niedrig/mittel/hoch, Terzile) × Älterendichte
     (niedrig/mittel/hoch, Terzile) → 3×3-Matrix. Priorität = hohe Lücke UND hohe
     Älterendichte (dort trifft fehlende Barrierefreiheit die meisten Betroffenen).

Ehrlichkeit (öffentliche Statistik):
  - OSM-Barriere-Tags sind LÜCKENHAFT (crowdsourced). Wo niemand kartiert hat,
    erscheint der Raum fälschlich barrierefrei → die Lücke wird eher UNTERSCHÄTZT.
  - Barriere-Puffer ≠ echte Wegeunterbrechung; Luftlinie ≠ reale (rollstuhltaugl.)
    Route. Bewusst transparente geometrische Näherung statt fragilem Netz-Routing.
  - Ältere je Bezirk sind flächenproportional geschätzt (illustrativ); amtlich nur
    die Stadtsumme je NUTS3. KEINE Kausalaussage — Lagebild, kein Wirkungsnachweis.
  - Quelle/Stand je Ebene werden in out/analysis.json mitgeführt.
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
WALK_RADIUS_M = 600         # ≈ 8-Min-Fußweg Luftlinie (konservativ)
BARRIER_RADIUS_M = 40       # Nahbereich, den eine Barriere für Rollstuhl blockiert

ZIEL_LABEL = {
    "haltestelle": "ÖPNV-Haltestelle",
    "apotheke":    "Apotheke",
    "arzt":        "Arztpraxis",
    "supermarkt":  "Supermarkt",
    "amt":         "Rathaus/Amt",
}
KLASSE_LABEL = {
    "steps":      "Treppe",
    "kerb":       "hoher/kein Bordstein",
    "wheelchair": "wheelchair=no/limited",
    "barrier":    "physische Sperre",
}


def _load():
    p_ob = os.path.join(DATA, "ortsbezirke.geojson")
    p_bar = os.path.join(DATA, "barrieren.geojson")
    p_ziel = os.path.join(DATA, "ziele.geojson")
    p_ae = os.path.join(DATA, "aeltere.json")
    for p in (p_ob, p_bar, p_ziel, p_ae):
        if not os.path.exists(p):
            raise SystemExit(f"Fehlt: {p} — zuerst `python fetch.py` ausführen.")
    ob = json.load(open(p_ob, encoding="utf-8"))
    bar = json.load(open(p_bar, encoding="utf-8"))
    ziel = json.load(open(p_ziel, encoding="utf-8"))
    ae = json.load(open(p_ae, encoding="utf-8"))
    return ob, bar, ziel, ae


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


def _points_union_buffer(fc, radius, key=None, wanted=None):
    """Punkte aus FC → unary_union, gepuffert um radius (UTM32). Optionaler Filter.

    key/wanted: nur Features mit properties[key] in wanted. Zählung je Wert zurück.
    """
    pts = []
    counts = {}
    for f in fc["features"]:
        p = f["properties"]
        if key is not None:
            v = p.get(key)
            if wanted is not None and v not in wanted:
                continue
            counts[v] = counts.get(v, 0) + 1
        g = f.get("geometry")
        if g and g.get("coordinates"):
            pts.append(shape(g))
    if not pts:
        return None, counts
    gs = gpd.GeoSeries(pts, crs=WGS84).to_crs(UTM32)
    return unary_union(gs.values).buffer(radius), counts


def _terzile(values):
    """Terzil-Schwellen (33/66-Perzentil) einer Zahlenliste → (t1, t2)."""
    s = sorted(values)
    if not s:
        return 0.0, 0.0
    def q(p):
        idx = p * (len(s) - 1)
        lo = int(idx)
        frac = idx - lo
        if lo + 1 < len(s):
            return s[lo] * (1 - frac) + s[lo + 1] * frac
        return s[lo]
    return q(1 / 3), q(2 / 3)


def _klass3(v, t1, t2):
    return 0 if v <= t1 else (1 if v <= t2 else 2)   # 0=niedrig,1=mittel,2=hoch


def analyze():
    ob, bar, ziel, ae = _load()
    districts = _districts_gdf(ob)

    # Fuß-Catchment (alle Ziele) und Barriere-Zone (alle Barriere-Punkte).
    ziel_catch, ziel_counts = _points_union_buffer(ziel, WALK_RADIUS_M,
                                                   key="kategorie")
    barrier_zone, barr_counts = _points_union_buffer(bar, BARRIER_RADIUS_M,
                                                     key="klasse")
    if ziel_catch is None:
        raise SystemExit("Keine Ziele mit Geometrie — Analyse nicht möglich.")
    # Rollstuhl-Catchment = Fuß-Catchment ohne Barriere-Nahbereich.
    rolli_catch = ziel_catch.difference(barrier_zone) if barrier_zone else ziel_catch

    ae_65 = int(ae["aeltere_65plus"])
    ae_total = int(ae["einwohner_total"]) if ae.get("einwohner_total") else None
    flaeche_total = float(districts["flaeche_m2"].sum())

    records = []
    for _, d in districts.iterrows():
        g = d.geometry
        area = g.area
        # Ältere flächenproportional (illustrativ — amtlich nur Stadtsumme).
        ae_anteil = int(round(ae_65 * area / flaeche_total)) if flaeche_total else 0
        fuss = g.intersection(ziel_catch)
        rolli = g.intersection(rolli_catch)
        fuss_frac = (fuss.area / area) if area else 0.0
        rolli_frac = (rolli.area / area) if area else 0.0
        luecke_frac = max(0.0, fuss_frac - rolli_frac)
        km2 = area / 1e6
        records.append({
            "ortsbezirk_id": d["ortsbezirk_id"],
            "name": d["name"],
            "flaeche_km2": round(km2, 2),
            "aeltere_geschaetzt": ae_anteil,
            "aeltere_dichte_km2": round(ae_anteil / km2, 1) if km2 else 0.0,
            "fuss_frac": round(fuss_frac, 4),
            "rolli_frac": round(rolli_frac, 4),
            "luecke_frac": round(luecke_frac, 4),
            "barriere_score": round(luecke_frac * 100, 1),
        })

    df = pd.DataFrame(records)

    # Bivariate Terzil-Klassen: Lücke × Älterendichte.
    lt1, lt2 = _terzile(df["luecke_frac"].tolist())
    dt1, dt2 = _terzile(df["aeltere_dichte_km2"].tolist())
    for r in records:
        li = _klass3(r["luecke_frac"], lt1, lt2)
        di = _klass3(r["aeltere_dichte_km2"], dt1, dt2)
        r["luecke_klasse"] = li          # 0/1/2
        r["dichte_klasse"] = di
        r["bivariate"] = f"{li}{di}"     # z. B. '22' = hohe Lücke & hohe Dichte
        r["prioritaet"] = (li == 2 and di == 2)

    records.sort(key=lambda r: (-r["barriere_score"], -r["aeltere_dichte_km2"]))

    # Stadtweite Kennzahlen.
    ae_series = df["aeltere_geschaetzt"]
    stadt_luecke_gew = round(
        float((df["barriere_score"] * ae_series).sum() / ae_series.sum()), 1
    ) if ae_series.sum() else 0.0
    prio = [r for r in records if r["prioritaet"]]
    ae_in_prio = int(sum(r["aeltere_geschaetzt"] for r in prio))

    analysis = {
        "stadt": "Wiesbaden",
        "walk_radius_m": WALK_RADIUS_M,
        "barrier_radius_m": BARRIER_RADIUS_M,
        "ziel_kategorien": {ZIEL_LABEL.get(k, k): v for k, v in ziel_counts.items()},
        "barriere_klassen": {KLASSE_LABEL.get(k, k): v for k, v in barr_counts.items()},
        "n_ziele": sum(ziel_counts.values()),
        "n_barrieren": sum(barr_counts.values()),
        "aeltere_65plus_stadt": ae_65,
        "einwohner_total_stadt": ae_total,
        "anteil_65plus": ae.get("anteil_65plus"),
        "jahr": ae["jahr"],
        "n_ortsbezirke": len(records),
        "stadt_luecke_gewichtet": stadt_luecke_gew,
        "terzile": {"luecke": [round(lt1, 4), round(lt2, 4)],
                    "dichte": [round(dt1, 1), round(dt2, 1)]},
        "prioritaet_bezirke": [r["name"] for r in prio],
        "aeltere_in_prioritaet": ae_in_prio,
        "worst": {"name": records[0]["name"], "score": records[0]["barriere_score"],
                  "dichte": records[0]["aeltere_dichte_km2"]},
        "best": {"name": records[-1]["name"], "score": records[-1]["barriere_score"]},
        "districts": records,
        "quellen": {
            "grenzen": ob.get("metadata", {}),
            "barrieren": bar.get("metadata", {}),
            "ziele": ziel.get("metadata", {}),
            "aeltere": {k: ae.get(k) for k in
                        ("source", "source_label", "stand", "dataset", "geo",
                         "jahr", "altersgruppen", "anteil_65plus")},
        },
        "hinweis": ("Barriere-Puffer (kein Netz-Routing); OSM-Barriere-Tags "
                    "lückenhaft → Lücke eher unterschätzt; Ältere je Bezirk "
                    "flächenproportional geschätzt (illustrativ); keine Kausalaussage."),
    }
    with open(os.path.join(OUT, "analysis.json"), "w", encoding="utf-8") as f:
        json.dump(analysis, f, ensure_ascii=False, indent=2)

    # GeoJSON in WGS84 zurück, mit Score/Bivariate für die Karte anreichern.
    smap = {r["ortsbezirk_id"]: r for r in records}
    for feat in ob["features"]:
        r = smap.get(feat["properties"]["ortsbezirk_id"])
        if r:
            feat["properties"].update({
                "barriere_score": r["barriere_score"],
                "luecke_frac": r["luecke_frac"],
                "aeltere_dichte_km2": r["aeltere_dichte_km2"],
                "aeltere_geschaetzt": r["aeltere_geschaetzt"],
                "bivariate": r["bivariate"],
                "prioritaet": r["prioritaet"],
            })
    with open(os.path.join(OUT, "districts_scored.geojson"), "w", encoding="utf-8") as f:
        json.dump(ob, f, ensure_ascii=False)

    print(f"✓ Analyse: {len(records)} Ortsbezirke, Ziele={sum(ziel_counts.values())}, "
          f"Barrieren={sum(barr_counts.values())}")
    print(f"  Stadt-Barrierefrei-Lücke (ält.-gewichtet): {stadt_luecke_gew}")
    print(f"  Größte Lücke: {analysis['worst']['name']} "
          f"({analysis['worst']['score']}, Dichte {analysis['worst']['dichte']}/km²)")
    print(f"  Priorität (hohe Lücke & hohe Älterendichte): "
          f"{analysis['prioritaet_bezirke'] or '—'}")
    print(f"  Ältere in Prioritätsbezirken (geschätzt): {ae_in_prio:,}")
    return analysis


if __name__ == "__main__":
    analyze()
