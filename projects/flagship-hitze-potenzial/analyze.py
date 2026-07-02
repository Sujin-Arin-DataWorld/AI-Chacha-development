"""
analyze.py — Raeumliche Analyse: Entsiegelungs-Potenzial in Hitzezonen (Herne).

Idee (ehrlich, heuristisch — KEINE Kausalaussage):
  Versiegelte Verkehrsflaechen, die INNERHALB oder in unmittelbarer NAEHE von
  Hitzebelastungs-Zonen liegen, sind bevorzugte KANDIDATEN fuer Entsiegelung:
  eine Entsiegelung dort koennte die lokale Hitzebelastung mindern.
  Wir priorisieren, wir messen keine Wirkung.

Datenbefund (ehrlich dokumentiert):
  Hitzezonen (v.a. dichte Bebauung) und Verkehrsflaechen (Strassen/Plaetze) sind
  raeumlich weitgehend KOMPLEMENTAER — direkte Ueberlappung ist daher gering.
  Planungsrelevant ist die NACHBARSCHAFT: eine versiegelte Flaeche neben einer
  Hitzezone kann diese mit-aufheizen. Deshalb bewerten wir zusaetzlich per
  Puffer (NACHBARSCHAFT_M, illustrativ), nicht nur die reine Schnittflaeche.

Vorgehen (geopandas, alles in EPSG:25832 -> metrische Flaechen):
  1. Verkehrsflaechen (Kandidaten) + Hitzezonen 1/2 laden, dissolve je Zone.
  2. Reine Ueberlappungs-Flaeche je Kandidat x Zone via overlay(intersection).
  3. Nachbarschaft: Kandidat um NACHBARSCHAFT_M puffern, Schnittflaeche mit Zone.
  4. Score = nachbar_zone1_m2 * G1 + nachbar_zone2_m2 * G2
     (G1 > G2, da Zone 1 = sehr hohe Betroffenheit). Gewichte/Puffer ILLUSTRATIV.
  5. Ausgabe: priorisierte Kandidaten als GeoJSON (WGS84 fuers Dashboard) + Kennzahlen.

CRS-Handhabung (pyproj/geopandas):
  * Analyse/Flaechen: EPSG:25832 (metrisch, korrekt fuer Flaeche).
  * Dashboard-Export: EPSG:4326 (Leaflet/Karte erwartet lon/lat).
"""
from __future__ import annotations

import json
import warnings
from pathlib import Path

import geopandas as gpd

warnings.filterwarnings("ignore", "GeoSeries.notna", UserWarning)

HERE = Path(__file__).resolve().parent
RAW = HERE / "out" / "raw"
OUT = HERE / "out"

CRS_METRIC = "EPSG:25832"   # ETRS89 / UTM 32N — metrisch, fuer Flaechen
CRS_WGS84 = "EPSG:4326"     # fuer Karten-Export

# ILLUSTRATIVE Gewichte (keine amtliche Kalibrierung):
#   Zone 1 (sehr hohe Hitzebelastung) hoeher gewichtet als Zone 2.
GEWICHT = {"zone1": 1.0, "zone2": 0.5}

# ILLUSTRATIVER Nachbarschafts-Puffer (m): wie weit "wirkt" eine versiegelte
# Flaeche in eine Hitzezone hinein bzw. umgekehrt. Planungsannahme, nicht kalibriert.
NACHBARSCHAFT_M = 25.0


def _load(name: str) -> gpd.GeoDataFrame:
    gdf = gpd.read_file(RAW / f"{name}.geojson")
    if gdf.crs is None:
        gdf = gdf.set_crs(CRS_METRIC)
    else:
        gdf = gdf.to_crs(CRS_METRIC)
    # Ungueltige Geometrien reparieren (buffer(0) ist der geopandas-Standardtrick).
    gdf["geometry"] = gdf.geometry.buffer(0)
    gdf = gdf[~gdf.geometry.is_empty & gdf.geometry.notna()].copy()
    return gdf


def _dissolve_zone(name: str) -> gpd.GeoDataFrame:
    """Eine Hitzezone zu EINER (Multi-)Flaeche verschmelzen — reduziert tausende Fragmente."""
    gdf = _load(name)
    merged = gdf.union_all()
    return gpd.GeoDataFrame({"zone": [name]}, geometry=[merged], crs=CRS_METRIC)


def analyze() -> dict:
    print("== analyze.py — raeumliche Analyse (geopandas, EPSG:25832) ==")

    kandidaten = _load("verkehrsflaechen")
    kandidaten = kandidaten.reset_index(drop=True)
    kandidaten["cand_id"] = kandidaten.index.astype(int)
    kandidaten["flaeche_m2"] = kandidaten.geometry.area
    print(f"-> Kandidaten (Verkehrsflaechen): {len(kandidaten)} | Gesamtflaeche {kandidaten['flaeche_m2'].sum():,.0f} m2")

    zonen = {z: _dissolve_zone(z) for z in ("zone1", "zone2")}
    for z, g in zonen.items():
        print(f"-> {z} verschmolzen: Flaeche {g.geometry.area.sum():,.0f} m2")

    # Kandidaten-Puffer (Nachbarschaft) fuer die Wirk-Naehe-Bewertung.
    kandidaten["geom_puffer"] = kandidaten.geometry.buffer(NACHBARSCHAFT_M)

    for z in ("zone1", "zone2"):
        zone_geom = zonen[z].geometry.iloc[0]

        # (a) reine Ueberlappung (Kandidat schneidet Zone direkt)
        direkt = kandidaten.geometry.intersection(zone_geom).area
        kandidaten[f"ueberlapp_{z}_m2"] = direkt.fillna(0.0)

        # (b) Nachbarschaft: gepufferter Kandidat schneidet Zone
        nah = gpd.GeoSeries(kandidaten["geom_puffer"], crs=CRS_METRIC).intersection(zone_geom).area
        kandidaten[f"nachbar_{z}_m2"] = nah.fillna(0.0)

        print(f"-> Zone {z}: direkt betroffen {(kandidaten[f'ueberlapp_{z}_m2'] > 0).sum()} | "
              f"in {NACHBARSCHAFT_M:.0f} m Naehe {(kandidaten[f'nachbar_{z}_m2'] > 0).sum()} Kandidaten")

    # Score (illustrativ gewichtet) auf Basis der NACHBARSCHAFT (planungsrelevant).
    kandidaten["score"] = (
        kandidaten["nachbar_zone1_m2"] * GEWICHT["zone1"]
        + kandidaten["nachbar_zone2_m2"] * GEWICHT["zone2"]
    )
    kandidaten["hitze_ueberlapp_m2"] = (
        kandidaten["ueberlapp_zone1_m2"] + kandidaten["ueberlapp_zone2_m2"]
    )
    kandidaten["hitze_naehe_m2"] = (
        kandidaten["nachbar_zone1_m2"] + kandidaten["nachbar_zone2_m2"]
    )
    kandidaten["anteil_naehe_hitze"] = (
        kandidaten["hitze_naehe_m2"] / kandidaten["flaeche_m2"]
    ).clip(upper=1.0).round(4)

    relevante = kandidaten[kandidaten["score"] > 0].copy()
    relevante = relevante.sort_values("score", ascending=False).reset_index(drop=True)
    relevante["rang"] = relevante.index + 1

    # Runden fuer lesbare Ausgabe.
    for col in ("flaeche_m2", "ueberlapp_zone1_m2", "ueberlapp_zone2_m2",
                "nachbar_zone1_m2", "nachbar_zone2_m2", "hitze_ueberlapp_m2",
                "hitze_naehe_m2", "score"):
        relevante[col] = relevante[col].round(1)

    # Export fuers Dashboard: WGS84, nur relevante Kandidaten (Original-Geometrie, nicht gepuffert).
    export_cols = ["rang", "cand_id", "gml_id", "flaeche_m2",
                   "ueberlapp_zone1_m2", "ueberlapp_zone2_m2",
                   "nachbar_zone1_m2", "nachbar_zone2_m2",
                   "hitze_ueberlapp_m2", "hitze_naehe_m2", "anteil_naehe_hitze",
                   "score"]
    export_cols = [c for c in export_cols if c in relevante.columns]
    relevante_wgs = relevante.set_geometry("geometry")[export_cols + ["geometry"]].to_crs(CRS_WGS84)
    geojson_path = OUT / "kandidaten_priorisiert.geojson"
    relevante_wgs.to_file(geojson_path, driver="GeoJSON")

    # Kennzahlen zusammenfassen.
    metrics = {
        "kandidaten_gesamt": int(len(kandidaten)),
        "kandidaten_in_hitze_naehe": int(len(relevante)),
        "nachbarschaft_puffer_m_illustrativ": NACHBARSCHAFT_M,
        "kandidatenflaeche_gesamt_m2": round(float(kandidaten["flaeche_m2"].sum()), 1),
        "hitze_direkt_ueberlapp_gesamt_m2": round(float(kandidaten["hitze_ueberlapp_m2"].sum()), 1),
        "hitze_naehe_gesamt_m2": round(float(kandidaten["hitze_naehe_m2"].sum()), 1),
        "zone1_naehe_gesamt_m2": round(float(kandidaten["nachbar_zone1_m2"].sum()), 1),
        "zone2_naehe_gesamt_m2": round(float(kandidaten["nachbar_zone2_m2"].sum()), 1),
        "gewichte_illustrativ": GEWICHT,
        "crs_analyse": CRS_METRIC,
        "crs_export": CRS_WGS84,
        "top5": relevante.head(5)[[c for c in ["rang", "gml_id", "flaeche_m2",
                 "nachbar_zone1_m2", "nachbar_zone2_m2", "score"] if c in relevante.columns]]
                 .to_dict(orient="records"),
    }
    (OUT / "metrics.json").write_text(
        json.dumps(metrics, indent=2, ensure_ascii=False), encoding="utf-8"
    )

    print(f"-> Relevante Kandidaten (Hitze in {NACHBARSCHAFT_M:.0f} m Naehe): "
          f"{metrics['kandidaten_in_hitze_naehe']} / {metrics['kandidaten_gesamt']}")
    print(f"-> Direkte Ueberlappung gesamt: {metrics['hitze_direkt_ueberlapp_gesamt_m2']:,.0f} m2 | "
          f"Naehe gesamt: {metrics['hitze_naehe_gesamt_m2']:,.0f} m2")
    print(f"-> Export: {geojson_path.name} ({len(relevante_wgs)} Features), metrics.json")
    if metrics["top5"]:
        top = metrics["top5"][0]
        print(f"-> Top-1: {top.get('gml_id')} | Score {top.get('score'):,.0f}")
    return metrics


if __name__ == "__main__":
    analyze()
