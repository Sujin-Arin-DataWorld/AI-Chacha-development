#!/usr/bin/env python3
"""analyze — räumliche Analyse: Zuständigkeit + Erreichbarkeit + Deckungslücken.

Eingabe : out/ortsbezirke.geojson (Polygone), out/behoerden.geojson (Punkte)
Werkzeug: geopandas / shapely, CRS-Wechsel via pyproj EPSG:4326 ↔ 25832.
          (25832 = ETRS89 / UTM 32N, metrisch → korrekte Meter-Puffer & Flächen.)

Drei Analysebausteine:

  1. ZUSTÄNDIGKEIT (point-in-polygon)
     Jede Behörde wird per räumlichem Join dem Ortsbezirk zugeordnet, in dem
     sie liegt. Ergebnis: Lookup Behörde→Ortsbezirk und Zählung je Ortsbezirk.
     (Demonstriert die Adresse→Zuständigkeit-Logik eines Zuständigkeitsfinders:
      ein Adresspunkt fällt in genau ein Ortsbezirks-Polygon.)

  2. ERREICHBARKEIT (Fußweg-Puffer)
     Um jede Behörde ein Puffer mit Fußweg-Radius (default 800 m ≈ 10 min Gehzeit).
     WICHTIG (Ehrlichkeit): Luftlinien-Puffer, KEIN Straßennetz-Routing.
     → als `illustrativ` gekennzeichnet, überschätzt reale Gehzeit.

  3. DECKUNGSLÜCKEN je Ortsbezirk
     Anteil der Ortsbezirks-Fläche innerhalb eines Behörden-Puffers
     (= abgedeckt) vs. außerhalb (= Lücke). Ortsbezirke mit 0 % Deckung
     bzw. ohne eigene Behörde werden markiert.

Ausgabe (out/):
  zustaendigkeit.geojson   Behörden-Punkte + zugeordneter ortsbezirk
  erreichbarkeit.geojson   Union der Fußweg-Puffer (Polygon, EPSG:4326)
  deckung.geojson          Ortsbezirke + Deckungsgrad-% + Behördenzahl
  analyze_meta.json        Kennzahlen, Parameter, illustrativ-Flags, Stand

Ehrlichkeit (§ öffentliche Statistik): Puffer sind Luftlinie (illustrativ).
Kein Kausalzusammenhang behauptet. OSM crowdsourced → Vollständigkeit ungewiss.
"""
import argparse
import json
import os

import geopandas as gpd
import pandas as pd
from shapely.ops import unary_union

HERE = os.path.dirname(os.path.abspath(__file__))
OUT_DIR = os.path.join(HERE, "out")

METRIC_CRS = 25832   # ETRS89 / UTM 32N — metrisch, für DE amtlich üblich
GEO_CRS = 4326       # WGS84 lon/lat — für GeoJSON/Web
DEFAULT_WALK_M = 800  # ~10 min Fußweg (Luftlinie, illustrativ)


def _load(out_dir):
    orts = gpd.read_file(os.path.join(out_dir, "ortsbezirke.geojson"))
    beh = gpd.read_file(os.path.join(out_dir, "behoerden.geojson"))
    if orts.crs is None:
        orts = orts.set_crs(GEO_CRS)
    if beh.crs is None:
        beh = beh.set_crs(GEO_CRS)
    return orts.to_crs(GEO_CRS), beh.to_crs(GEO_CRS)


def zustaendigkeit(orts, beh):
    """point-in-polygon: jede Behörde → Ortsbezirk (räumlicher Join).

    Gibt (beh_mit_ortsbezirk_GeoDataFrame, counts_dict) zurück.
    """
    orts_j = orts[["name", "geometry"]].rename(columns={"name": "ortsbezirk"})
    joined = gpd.sjoin(beh, orts_j, how="left", predicate="within")
    # sjoin hängt index_right an → aufräumen.
    joined = joined.drop(columns=[c for c in ("index_right",) if c in joined.columns])
    counts = (joined.dropna(subset=["ortsbezirk"])
              .groupby("ortsbezirk").size().to_dict())
    return joined, counts


def erreichbarkeit(beh, walk_m=DEFAULT_WALK_M):
    """Fußweg-Puffer (Luftlinie) um jede Behörde → Union-Polygon (metrisch).

    Rückgabe: GeoSeries in METRIC_CRS mit einem Union-Polygon.
    """
    bm = beh.to_crs(METRIC_CRS)
    buffers = bm.geometry.buffer(walk_m)
    union = unary_union(buffers.values)
    return gpd.GeoSeries([union], crs=METRIC_CRS)


def deckung(orts, beh, counts, walk_m=DEFAULT_WALK_M):
    """Je Ortsbezirk: Fläche, Behördenzahl, Deckungsgrad-% (Puffer-Überlappung).

    Deckungsgrad = Fläche(Ortsbezirk ∩ Puffer-Union) / Fläche(Ortsbezirk) × 100.
    """
    om = orts.to_crs(METRIC_CRS).copy()
    bm = beh.to_crs(METRIC_CRS)
    buf_union = unary_union(bm.geometry.buffer(walk_m).values)

    om["flaeche_km2"] = (om.geometry.area / 1e6).round(3)
    om["behoerden_n"] = om["name"].map(lambda n: int(counts.get(n, 0)))

    def cov(geom):
        if geom.is_empty:
            return 0.0
        inter = geom.intersection(buf_union)
        if inter.is_empty:
            return 0.0
        return round(inter.area / geom.area * 100.0, 1)

    om["deckung_prozent"] = om.geometry.map(cov)
    om["luecke"] = om["deckung_prozent"] < 50.0  # < 50 % im Fußweg = Lücke
    om["ohne_eigene_behoerde"] = om["behoerden_n"] == 0
    return om.to_crs(GEO_CRS)


def run(out_dir=OUT_DIR, walk_m=DEFAULT_WALK_M):
    orts, beh = _load(out_dir)
    print(f"[analyze] {len(orts)} Ortsbezirke, {len(beh)} Behörden geladen "
          f"(CRS {orts.crs.to_epsg()}→{METRIC_CRS} für Meter/Flächen)")

    # 1. Zuständigkeit
    beh_z, counts = zustaendigkeit(orts, beh)
    n_assigned = int(beh_z["ortsbezirk"].notna().sum())
    print(f"[analyze] Zuständigkeit: {n_assigned}/{len(beh)} Behörden einem "
          f"Ortsbezirk zugeordnet (point-in-polygon)")

    # 2. Erreichbarkeit
    reach = erreichbarkeit(beh, walk_m)
    reach_km2 = round(float(reach.to_crs(METRIC_CRS).area.iloc[0]) / 1e6, 2)
    print(f"[analyze] Erreichbarkeit: Fußweg-Puffer {walk_m} m (illustrativ, "
          f"Luftlinie) → abgedeckte Fläche ≈ {reach_km2} km²")

    # 3. Deckung
    dk = deckung(orts, beh, counts, walk_m)
    luecken = dk[dk["luecke"]]["name"].tolist()
    ohne = dk[dk["ohne_eigene_behoerde"]]["name"].tolist()
    stadt_km2 = round(float(dk.to_crs(METRIC_CRS).geometry.area.sum()) / 1e6, 1)
    gewichtete_deckung = round(
        float((dk["deckung_prozent"] * dk["flaeche_km2"]).sum()
              / dk["flaeche_km2"].sum()), 1)
    print(f"[analyze] Deckung: Stadtfläche ≈ {stadt_km2} km², "
          f"flächengewichteter Fußweg-Deckungsgrad ≈ {gewichtete_deckung} %")
    print(f"[analyze] Lücken (<50 % im Fußweg): {len(luecken)} Ortsbezirke "
          f"→ {', '.join(luecken) if luecken else '—'}")
    print(f"[analyze] ohne eigene Behörde: {len(ohne)} → "
          f"{', '.join(ohne) if ohne else '—'}")

    # --- schreiben ---
    p_z = os.path.join(out_dir, "zustaendigkeit.geojson")
    p_r = os.path.join(out_dir, "erreichbarkeit.geojson")
    p_d = os.path.join(out_dir, "deckung.geojson")
    beh_z.to_file(p_z, driver="GeoJSON")
    gpd.GeoDataFrame(
        {"typ": ["fussweg_puffer_union"], "radius_m": [walk_m],
         "illustrativ": [True]},
        geometry=list(reach.to_crs(GEO_CRS).values), crs=f"EPSG:{GEO_CRS}",
    ).to_file(p_r, driver="GeoJSON")
    dk.to_file(p_d, driver="GeoJSON")

    # Stand aus fetch_meta (Quellen-Ehrlichkeit).
    stand = None
    fm = os.path.join(out_dir, "fetch_meta.json")
    if os.path.exists(fm):
        stand = (json.load(open(fm, encoding="utf-8"))
                 .get("ortsbezirke", {}).get("stand"))

    meta = {
        "params": {"walk_m": walk_m, "metric_crs": METRIC_CRS,
                   "geo_crs": GEO_CRS, "luecke_schwelle_prozent": 50.0},
        "n_ortsbezirke": len(orts),
        "n_behoerden": len(beh),
        "n_behoerden_zugeordnet": n_assigned,
        "behoerden_je_ortsbezirk": {k: int(v) for k, v in sorted(
            counts.items(), key=lambda kv: -kv[1])},
        "stadtflaeche_km2": stadt_km2,
        "erreichbarkeit_km2_illustrativ": reach_km2,
        "flaechengewichteter_deckungsgrad_prozent": gewichtete_deckung,
        "luecken_ortsbezirke": luecken,
        "ortsbezirke_ohne_eigene_behoerde": ohne,
        "quelle": "OpenStreetMap contributors (ODbL) via Overpass",
        "stand_osm": stand,
        "hinweis_illustrativ": ("Fußweg-Puffer = Luftlinie, kein Netz-Routing; "
                                "überschätzt Erreichbarkeit. Kein Kausalschluss. "
                                "OSM crowdsourced, Vollständigkeit ungewiss."),
    }
    p_m = os.path.join(out_dir, "analyze_meta.json")
    with open(p_m, "w", encoding="utf-8") as f:
        json.dump(meta, f, ensure_ascii=False, indent=2)
    print(f"✓ {p_z}\n✓ {p_r}\n✓ {p_d}\n✓ {p_m}")
    return meta


def _cmd(argv=None):
    ap = argparse.ArgumentParser(description="Zuständigkeitsfinder — räumliche Analyse")
    ap.add_argument("--out", default=OUT_DIR)
    ap.add_argument("--walk-m", type=int, default=DEFAULT_WALK_M,
                    help="Fußweg-Radius in Metern (illustrativ, Luftlinie)")
    a = ap.parse_args(argv)
    run(out_dir=a.out, walk_m=a.walk_m)


if __name__ == "__main__":
    _cmd()
