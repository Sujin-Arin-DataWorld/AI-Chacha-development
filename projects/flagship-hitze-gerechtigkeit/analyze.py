#!/usr/bin/env python3
"""analyze — 열노출 × 취약성 복합지수(공간분석, geopandas).

파이프라인(hitze-potenzial · zonal-join 공유 로직):
  1) 입력 GeoJSON 3종을 GeoDataFrame 으로. 모두 EPSG:4326 → 면적계산 위해 25832 로 투영.
  2) zonal join: 각 Stadtbezirk 폴리곤에 대해
        heat_very_high(zone1) · heat(zone2) · cooling(zone4) 면적을 교차(intersection)로 산출.
  3) 열노출 지수 EXP ∈ [0,1]:
        gross_heat_frac = (매우높은 열 면적 + 열 면적) / Bezirk 면적
        cooling_frac    = 냉각(녹지) 면적 / Bezirk 면적
        heat_net        = gross_heat_frac − w_cool·cooling_frac   (냉각이 열부담 상쇄)
        EXP             = 도시 내 min-max 정규화(heat_net)         (상대 비교, 절대값 아님)
     zone1 은 zone2 보다 severity 가중(sev_very_high) 을 더 준다.
  4) 취약성 지수 VUL ∈ [0,1]:
        Eurostat 65+ 비율은 **도시 전체 1개 값**(하위 지역 지오메트리 없음).
        → 도시 65+ 인구를 각 Bezirk 의 '주거 열노출 면적'(zone1+zone2) 비중으로 배분한 뒤,
          Bezirk 면적으로 나눠 '고령자 밀도 프록시' 를 만들고 min-max 정규화.
        이 배분은 ILLUSTRATIV(모델). 도시 총계·비율만 관측값. out 에 명시·표기.
  5) 복합지수 GRE(형평 우선순위) = 가중결합:
        GRE = w_exp·EXP + w_vul·VUL     (기본 0.5/0.5; 대시보드 슬라이더로 조정)
     bivariate 3x3 분류를 위해 EXP·VUL 를 3분위(terciles)로 클래스화(1..3).

산출(out/):
  analysis.json  — Bezirk 별 지표 + bivariate 클래스 + 지수 + 가중치/방법 메타
  bezirke.geojson— 대시보드용(경계 + 지표 프로퍼티), EPSG:4326

정직성: EXP·VUL 는 상대 정규화 값(도시 내부 비교용). 절대 위험도·인과 아님.
고령자 배분은 illustrativ. 출처·Stand 는 fetch.py meta 를 그대로 실어 넘긴다.
"""
import argparse
import json
import os

import geopandas as gpd
import pandas as pd
from shapely.geometry import shape
from shapely.validation import make_valid

import fetch

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "out")

CRS_WGS84 = "EPSG:4326"
CRS_METRIC = "EPSG:25832"  # ETRS89 / UTM 32N — 독일 표준, 면적계산용(m²)

# 기본 파라미터(대시보드에서 일부 재계산). 문헌적 절대값 아님 — 튜닝 노브.
DEFAULT_W_EXP = 0.5          # 복합지수에서 열노출 가중
DEFAULT_W_VUL = 0.5          # 복합지수에서 취약성 가중
SEV_VERY_HIGH = 1.0          # zone1(매우 높은 열) severity
SEV_HEAT = 0.6               # zone2(열) severity
W_COOL = 0.5                 # 냉각(녹지)의 열부담 상쇄 계수


def _gdf_from_fc(fc, role=None):
    """GeoJSON FeatureCollection → GeoDataFrame(4326), 유효성 보정."""
    rows = []
    for f in fc.get("features", []):
        g = f.get("geometry")
        if not g:
            continue
        geom = shape(g)
        if not geom.is_valid:
            geom = make_valid(geom).buffer(0)
        if geom.is_empty:
            continue
        props = dict(f.get("properties") or {})
        if role:
            props["_role"] = role
        props["geometry"] = geom
        rows.append(props)
    gdf = gpd.GeoDataFrame(rows, geometry="geometry", crs=CRS_WGS84)
    return gdf


def _dissolve_area(gdf_metric, mask):
    """mask 로 고른 지오메트리들을 합쳐 하나의 (Multi)Polygon 으로. 없으면 None."""
    sub = gdf_metric[mask]
    if sub.empty:
        return None
    return sub.geometry.union_all()


def analyze(bundle, w_exp=DEFAULT_W_EXP, w_vul=DEFAULT_W_VUL,
            sev_very_high=SEV_VERY_HIGH, sev_heat=SEV_HEAT, w_cool=W_COOL):
    """bundle(fetch.fetch_all 결과) → (analysis_dict, bezirke_gdf_4326)."""
    bez = _gdf_from_fc(bundle["bezirke"]).to_crs(CRS_METRIC)

    # 열/냉각 레이어를 하나로 모아 role 태그로 구분(파이프라인 공유 형태).
    heat_layers = bundle["hitze"]
    gdf_vh = _gdf_from_fc(heat_layers["heat_very_high"], "heat_very_high").to_crs(CRS_METRIC)
    gdf_ht = _gdf_from_fc(heat_layers["heat"], "heat").to_crs(CRS_METRIC)
    gdf_cl = _gdf_from_fc(heat_layers["cooling"], "cooling").to_crs(CRS_METRIC)

    # 각 role 을 하나의 지오메트리로 미리 합쳐 교차연산 비용을 낮춘다.
    geom_vh = gdf_vh.geometry.union_all()
    geom_ht = gdf_ht.geometry.union_all()
    geom_cl = gdf_cl.geometry.union_all()

    recs = []
    for _, b in bez.iterrows():
        poly = b.geometry
        area = poly.area  # m²
        a_vh = poly.intersection(geom_vh).area if geom_vh else 0.0
        a_ht = poly.intersection(geom_ht).area if geom_ht else 0.0
        a_cl = poly.intersection(geom_cl).area if geom_cl else 0.0
        recs.append({
            "name": b.get("name"),
            "area_km2": area / 1e6,
            "a_very_high_km2": a_vh / 1e6,
            "a_heat_km2": a_ht / 1e6,
            "a_cooling_km2": a_cl / 1e6,
            "frac_very_high": a_vh / area if area else 0.0,
            "frac_heat": a_ht / area if area else 0.0,
            "frac_cooling": a_cl / area if area else 0.0,
        })
    df = pd.DataFrame(recs)

    # ── 열노출 미가공: 위험도 가중 열면적비 − 냉각 상쇄 ─────────────────────
    df["heat_net"] = (
        sev_very_high * df["frac_very_high"]
        + sev_heat * df["frac_heat"]
        - w_cool * df["frac_cooling"]
    ).clip(lower=0.0)

    # Herne 외 유출 방어: 열데이터와 사실상 교차 없는 Bezirk(잘못 붙은 이웃)는 제외.
    keep = (df["frac_very_high"] + df["frac_heat"]) > 1e-4
    dropped = df.loc[~keep, "name"].tolist()
    df = df.loc[keep].reset_index(drop=True)

    # ── 취약성: 도시 65+ 를 열노출 주거면적 비중으로 배분(illustrativ) ────────
    pop = bundle["pop"]
    resid = (df["a_very_high_km2"] + df["a_heat_km2"])
    share = resid / resid.sum() if resid.sum() > 0 else pd.Series([1 / len(df)] * len(df))
    df["elderly_alloc"] = (share * pop["pop65plus"]).round(0)
    df["elderly_density"] = df["elderly_alloc"] / df["area_km2"]  # 65+/km² 프록시

    # ── 정규화(도시 내 상대 비교) ────────────────────────────────────────────
    df["EXP"] = _minmax(df["heat_net"])
    df["VUL"] = _minmax(df["elderly_density"])
    df["GRE"] = w_exp * df["EXP"] + w_vul * df["VUL"]

    # ── bivariate 3x3 클래스(terciles) ───────────────────────────────────────
    df["cls_exp"] = _tercile(df["EXP"])
    df["cls_vul"] = _tercile(df["VUL"])
    df["biv"] = df["cls_exp"].astype(str) + "-" + df["cls_vul"].astype(str)

    df = df.sort_values("GRE", ascending=False).reset_index(drop=True)

    # 대시보드용 GeoDataFrame(4326) — 지표를 프로퍼티로.
    bez_out = bez[bez["name"].isin(df["name"])].copy().to_crs(CRS_WGS84)
    bez_out = bez_out.merge(df, on="name", how="left")

    analysis = {
        "city": "Herne (NRW)",
        "n_bezirke": len(df),
        "dropped_nonherne": dropped,
        "weights": {"w_exp": w_exp, "w_vul": w_vul,
                    "sev_very_high": sev_very_high, "sev_heat": sev_heat, "w_cool": w_cool},
        "population": {
            "total": pop["total"], "pop65plus": pop["pop65plus"],
            "elderly_share_pct": pop["elderly_share_pct"],
            "year": pop["year"], "source": pop["source"], "stand": pop["stand"],
        },
        "records": df.round(4).to_dict(orient="records"),
        "sources": {
            "bezirke": bundle["bezirke_meta"],
            "hitze": bundle["hitze_meta"],
            "population": {"source": pop["source_label"], "url": pop["url"],
                          "stand": pop["stand"], "geo": pop["geo"]},
        },
        "method_notes": [
            "EXP/VUL sind min-max-normalisierte RELATIVwerte (Vergleich innerhalb Herne), "
            "keine absoluten Risiken.",
            "Ältere (65+) sind ein stadtweiter NUTS3-Einzelwert (Eurostat); die "
            "Verteilung auf Bezirke nach Wohn-Hitzefläche ist ILLUSTRATIV/Modell.",
            "Keine Kausalaussage. Hitzezonen: Konzeptstand 2019.",
        ],
    }
    return analysis, bez_out


def _minmax(s):
    lo, hi = s.min(), s.max()
    if hi - lo < 1e-12:
        return pd.Series([0.5] * len(s), index=s.index)
    return (s - lo) / (hi - lo)


def _tercile(s):
    """값 → 1/2/3 클래스(대략 3분위). 동률·소표본에서도 안전하게 rank 기반."""
    if len(s) == 1:
        return pd.Series([2], index=s.index)
    r = s.rank(method="first")
    q = (r - 1) / len(s)  # [0,1)
    return (q * 3).astype(int).clip(0, 2) + 1


def run_analyze(refresh=False, w_exp=DEFAULT_W_EXP, w_vul=DEFAULT_W_VUL):
    os.makedirs(OUT, exist_ok=True)
    bundle = fetch.fetch_all(refresh=refresh)
    analysis, bez_gdf = analyze(bundle, w_exp=w_exp, w_vul=w_vul)
    with open(os.path.join(OUT, "analysis.json"), "w", encoding="utf-8") as f:
        json.dump(analysis, f, ensure_ascii=False, indent=2)
    bez_gdf.to_file(os.path.join(OUT, "bezirke.geojson"), driver="GeoJSON")
    return analysis, bez_gdf


def main(argv=None):
    ap = argparse.ArgumentParser(description="HitzeGerechtigkeit — Analyse")
    ap.add_argument("--refresh", action="store_true")
    ap.add_argument("--w-exp", type=float, default=DEFAULT_W_EXP)
    ap.add_argument("--w-vul", type=float, default=DEFAULT_W_VUL)
    a = ap.parse_args(argv)
    analysis, _ = run_analyze(refresh=a.refresh, w_exp=a.w_exp, w_vul=a.w_vul)
    print(f"\n✓ ANALYZE: {analysis['n_bezirke']} Bezirke"
          + (f" (verworfen: {analysis['dropped_nonherne']})" if analysis["dropped_nonherne"] else ""))
    print(f"{'Bezirk':16} {'EXP':>5} {'VUL':>5} {'GRE':>5}  biv  Hitze%%  65+~")
    for r in analysis["records"]:
        heatpct = (r["frac_very_high"] + r["frac_heat"]) * 100
        print(f"{r['name']:16} {r['EXP']:5.2f} {r['VUL']:5.2f} {r['GRE']:5.2f}  "
              f"{r['biv']}  {heatpct:5.1f}  {r['elderly_alloc']:.0f}")


if __name__ == "__main__":
    main()
