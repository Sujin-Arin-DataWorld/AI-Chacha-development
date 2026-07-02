"""
analyze.py — Raeumliche Analyse: Entsiegelungs-Potenzial in Mainz (ALKIS Nutzung).

Idee (ehrlich, heuristisch — KEINE Kausalaussage):
  Aus der einen realen Ebene "Tatsaechliche Nutzung" (ALKIS, RLP) leiten wir zwei
  Klassen ab:
    * VERSIEGELT (Kandidaten fuer Entsiegelung): Strassen-/Wege-/Platz-/Bahn-/
      Industrie-/Gewerbe- und funktional gepraegte Flaechen.
    * KUEHLEND/GRUEN (Referenz): Sport-/Freizeit-/Erholung, Gehoelz, Wald,
      Landwirtschaft, Gewaesser, Unland/Vegetationslos.
  Eine versiegelte Flaeche ist umso eher Entsiegelungs-VORRANG, je GROESSER sie ist
  und je WENIGER kuehlendes Gruen in ihrer NACHBARSCHAFT liegt (Hitze-exponiert).
  Wir priorisieren, wir messen keine Temperatur- oder Abkuehlungs-Wirkung.

Warum kein amtlicher Hitze-Layer:
  Mainz/Wiesbaden stellen keine offene staedtische Hitzezonen-Ebene bereit
  (siehe fetch.py / README "Repointing"). Statt eine Hitzekarte zu ERFINDEN,
  nutzen wir ausschliesslich das reale Nutzungs-Signal: versiegelt ohne kuehlende
  Nachbarschaft = planerischer Hitze-Verdacht. Das ist transparent und faelschungssicher.

Vorgehen (geopandas, alles in EPSG:25832 -> metrische Flaechen):
  1. Nutzung laden; per nutzart in versiegelt (Kandidaten) und kuehlend (Gruen) teilen.
  2. Gruenflaechen zu EINER Geometrie verschmelzen (union_all).
  3. Je Kandidat: metrische Flaeche + kuehlende Gruenflaeche im NACHBARSCHAFT_M-Puffer.
  4. kuehl_defizit = 1 - min(1, gruen_naehe_m2 / flaeche_m2)  (0 = viel Gruen nebenan,
     1 = kein Gruen in Reichweite).  Score = flaeche_m2 * kuehl_defizit.
     Puffer/Formel ILLUSTRATIV, nicht amtlich kalibriert.
  5. Ausgabe: priorisierte Kandidaten als GeoJSON (WGS84 fuers Dashboard) + Kennzahlen.

CRS-Handhabung (pyproj/geopandas):
  * Analyse/Flaechen: EPSG:25832 (metrisch, korrekt fuer Flaeche).
  * Dashboard-Export: EPSG:4326 (Leaflet/Karte erwartet lon/lat).
"""
from __future__ import annotations

import json
import math
import warnings
from pathlib import Path

import geopandas as gpd

warnings.filterwarnings("ignore", "GeoSeries.notna", UserWarning)

HERE = Path(__file__).resolve().parent
RAW = HERE / "out" / "raw"
OUT = HERE / "out"

CRS_METRIC = "EPSG:25832"   # ETRS89 / UTM 32N — metrisch, fuer Flaechen
CRS_WGS84 = "EPSG:4326"     # fuer Karten-Export

# Klassifizierung ueber ALKIS-Nutzungsart (nutzart). Live aus den Daten inventarisiert
# (fetch_log.json "nutzarten_count"). Alles nicht Gelistete zaehlt als "sonstige"
# und geht NICHT in die Kandidaten ein (konservativ, keine Erfindung).
VERSIEGELT_NUTZART = {
    "Straßenverkehr",
    "Weg",
    "Platz",
    "Bahnverkehr",
    "Schiffsverkehr",
    "Industrie- und Gewerbefläche",
    "Fläche besonderer funktionaler Prägung",
    "Fläche gemischter Nutzung",
    "Hafenbecken",
}
KUEHLEND_NUTZART = {
    "Sport-, Freizeit- und Erholungsfläche",
    "Gehölz",
    "Wald",
    "Landwirtschaft",
    "Fließgewässer",
    "Stehendes Gewässer",
    "Unland, Vegetationslose Fläche",
}

# ILLUSTRATIVER Nachbarschafts-Puffer (m): Reichweite, in der kuehlendes Gruen die
# Hitze-Exposition einer versiegelten Flaeche mindert. Planungsannahme, nicht kalibriert.
NACHBARSCHAFT_M = 50.0


def _load_nutzung() -> gpd.GeoDataFrame:
    gdf = gpd.read_file(RAW / "nutzung.geojson")
    # OGC-Antwort ist CRS84/WGS84; falls kein CRS gesetzt, als WGS84 annehmen, dann metrisch.
    if gdf.crs is None:
        gdf = gdf.set_crs(CRS_WGS84)
    gdf = gdf.to_crs(CRS_METRIC)
    gdf["geometry"] = gdf.geometry.buffer(0)  # ungueltige Geometrien reparieren
    gdf = gdf[~gdf.geometry.is_empty & gdf.geometry.notna()].copy()
    return gdf


def _classify(nutzart: str | None) -> str:
    if nutzart in VERSIEGELT_NUTZART:
        return "versiegelt"
    if nutzart in KUEHLEND_NUTZART:
        return "kuehlend"
    return "sonstige"


def _json_safe(records: list[dict]) -> list[dict]:
    """pandas-NaN/NaT -> None, damit metrics.json valides JSON bleibt (kein bares NaN)."""
    out = []
    for rec in records:
        clean = {}
        for k, v in rec.items():
            if isinstance(v, float) and math.isnan(v):
                clean[k] = None
            else:
                clean[k] = v
        out.append(clean)
    return out


def analyze() -> dict:
    print("== analyze.py — raeumliche Analyse (geopandas, EPSG:25832) ==")

    gdf = _load_nutzung()
    gdf["klasse"] = gdf.get("nutzart").map(_classify)
    n_by_class = gdf["klasse"].value_counts().to_dict()
    print(f"-> geladen: {len(gdf)} Flaechen | Klassen {n_by_class}")

    kandidaten = gdf[gdf["klasse"] == "versiegelt"].reset_index(drop=True).copy()
    kuehlend = gdf[gdf["klasse"] == "kuehlend"].copy()
    kandidaten["cand_id"] = kandidaten.index.astype(int)
    kandidaten["flaeche_m2"] = kandidaten.geometry.area
    print(f"-> Kandidaten (versiegelt): {len(kandidaten)} | "
          f"Gesamtflaeche {kandidaten['flaeche_m2'].sum():,.0f} m2")
    print(f"-> Kuehlend (gruen/Wasser): {len(kuehlend)} | "
          f"Gesamtflaeche {kuehlend.geometry.area.sum():,.0f} m2")

    if len(kuehlend):
        gruen_geom = kuehlend.union_all()
    else:
        gruen_geom = None
        print("  [WARN] keine kuehlenden Flaechen gefunden — kuehl_defizit = 1.0 fuer alle.")

    # Kuehlende Gruenflaeche in der Nachbarschaft je Kandidat.
    kandidaten["geom_puffer"] = kandidaten.geometry.buffer(NACHBARSCHAFT_M)
    if gruen_geom is not None:
        gruen_naehe = gpd.GeoSeries(
            kandidaten["geom_puffer"], crs=CRS_METRIC
        ).intersection(gruen_geom).area.fillna(0.0)
    else:
        gruen_naehe = kandidaten["flaeche_m2"] * 0.0
    kandidaten["gruen_naehe_m2"] = gruen_naehe

    # Kuehl-Defizit: 0 = viel Gruen nebenan, 1 = kein kuehlendes Gruen in Reichweite.
    deckung = (kandidaten["gruen_naehe_m2"] / kandidaten["flaeche_m2"]).clip(upper=1.0)
    kandidaten["kuehl_defizit"] = (1.0 - deckung).clip(lower=0.0).round(4)

    # Score (illustrativ): grosse versiegelte Flaeche + wenig Gruen nebenan = hoher Vorrang.
    kandidaten["score"] = (kandidaten["flaeche_m2"] * kandidaten["kuehl_defizit"]).round(1)

    hitze_verdacht = (kandidaten["kuehl_defizit"] >= 0.999).sum()
    print(f"-> Kandidaten ganz ohne kuehlendes Gruen in {NACHBARSCHAFT_M:.0f} m: {hitze_verdacht}")

    relevante = kandidaten[kandidaten["score"] > 0].copy()
    relevante = relevante.sort_values("score", ascending=False).reset_index(drop=True)
    relevante["rang"] = relevante.index + 1
    for col in ("flaeche_m2", "gruen_naehe_m2", "score"):
        relevante[col] = relevante[col].round(1)

    # Export fuers Dashboard: WGS84, nur relevante Kandidaten (Original-Geometrie).
    export_cols = ["rang", "cand_id", "gml_id", "nutzart", "bez",
                   "flaeche_m2", "gruen_naehe_m2", "kuehl_defizit", "score"]
    export_cols = [c for c in export_cols if c in relevante.columns]
    relevante_wgs = (
        relevante.set_geometry("geometry")[export_cols + ["geometry"]].to_crs(CRS_WGS84)
    )
    geojson_path = OUT / "kandidaten_priorisiert.geojson"
    relevante_wgs.to_file(geojson_path, driver="GeoJSON")

    metrics = {
        "stadt": "Mainz (RLP)",
        "flaechen_gesamt": int(len(gdf)),
        "klassen_count": {k: int(v) for k, v in n_by_class.items()},
        "kandidaten_gesamt": int(len(kandidaten)),
        "kandidaten_mit_score": int(len(relevante)),
        "kandidaten_ohne_gruen_naehe": int(hitze_verdacht),
        "nachbarschaft_puffer_m_illustrativ": NACHBARSCHAFT_M,
        "kandidatenflaeche_gesamt_m2": round(float(kandidaten["flaeche_m2"].sum()), 1),
        "kuehlflaeche_gesamt_m2": round(float(kuehlend.geometry.area.sum()), 1) if len(kuehlend) else 0.0,
        "gruen_naehe_gesamt_m2": round(float(kandidaten["gruen_naehe_m2"].sum()), 1),
        "score_summe": round(float(kandidaten["score"].sum()), 1),
        "crs_analyse": CRS_METRIC,
        "crs_export": CRS_WGS84,
        "klassifikation_illustrativ": {
            "versiegelt_nutzart": sorted(VERSIEGELT_NUTZART),
            "kuehlend_nutzart": sorted(KUEHLEND_NUTZART),
        },
        "top5": _json_safe(relevante.head(5)[[c for c in ["rang", "gml_id", "nutzart", "bez",
                 "flaeche_m2", "gruen_naehe_m2", "kuehl_defizit", "score"]
                 if c in relevante.columns]].to_dict(orient="records")),
    }
    (OUT / "metrics.json").write_text(
        json.dumps(metrics, indent=2, ensure_ascii=False), encoding="utf-8"
    )

    print(f"-> Relevante Kandidaten (Score > 0): "
          f"{metrics['kandidaten_mit_score']} / {metrics['kandidaten_gesamt']}")
    print(f"-> Export: {geojson_path.name} ({len(relevante_wgs)} Features), metrics.json")
    if metrics["top5"]:
        top = metrics["top5"][0]
        print(f"-> Top-1: {top.get('gml_id')} ({top.get('nutzart')}) | Score {top.get('score'):,.0f}")
    return metrics


if __name__ == "__main__":
    analyze()
