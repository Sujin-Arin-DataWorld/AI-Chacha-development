#!/usr/bin/env python3
"""run — 한 방 오케스트레이션: fetch → analyze → dashboard.

세 실 오픈데이터(OSM Stadtbezirke · Herne Hitze-WFS · Eurostat 65+)를 받아
열노출×취약성 복합지수를 계산하고 자체완결 HTML 대시보드를 만든다.

예:
  python run.py                     # 캐시 사용, end-to-end
  python run.py --refresh           # 원천 재다운로드
  python run.py --w-exp 0.7         # 열노출 가중 0.7(우선순위 표 기본값)

산출: out/analysis.json · out/bezirke.geojson · out/dashboard.html
성공 판정: dashboard.html 이 실제로 생성되고 4개 Bezirk path 를 담으면 OK.
"""
import argparse
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "out")
sys.path.insert(0, HERE)

import analyze as A          # noqa: E402
import dashboard as D        # noqa: E402


def run(refresh=False, w_exp=A.DEFAULT_W_EXP, w_vul=A.DEFAULT_W_VUL):
    os.makedirs(OUT, exist_ok=True)

    print("═══ ① + ② FETCH + ANALYZE (geopandas, EPSG:4326↔25832) ═══")
    analysis, bez_gdf = A.run_analyze(refresh=refresh, w_exp=w_exp, w_vul=w_vul)
    print(f"   → {analysis['n_bezirke']} Bezirke analysiert")
    for r in analysis["records"]:
        heatpct = (r["frac_very_high"] + r["frac_heat"]) * 100
        print(f"     {r['name']:14} EXP={r['EXP']:.2f} VUL={r['VUL']:.2f} "
              f"GRE={r['GRE']:.2f} biv={r['biv']} Hitze={heatpct:.1f}%")

    print("═══ ③ DASHBOARD (self-contained HTML) ═══")
    import json
    with open(os.path.join(OUT, "bezirke.geojson"), encoding="utf-8") as f:
        bez = json.load(f)
    html_path = D.build(analysis, bez)
    size = os.path.getsize(html_path)
    npaths = open(html_path, encoding="utf-8").read().count('<path class="bez"')
    print(f"   → {os.path.relpath(html_path, HERE)}  ({size:,} B · {npaths} Bezirk-Polygone)")

    ok = npaths == analysis["n_bezirke"] and size > 5000
    print("\n" + ("✓ FERTIG — out/dashboard.html im Browser öffnen."
                  if ok else "✗ Dashboard unvollständig."))
    return 0 if ok else 1


def main(argv=None):
    ap = argparse.ArgumentParser(description="HitzeGerechtigkeit — Ein-Kommando-Pipeline")
    ap.add_argument("--refresh", action="store_true", help="Quellen neu laden (Cache ignorieren)")
    ap.add_argument("--w-exp", type=float, default=A.DEFAULT_W_EXP, help="Gewicht Hitze-Exposition")
    ap.add_argument("--w-vul", type=float, default=A.DEFAULT_W_VUL, help="Gewicht Verwundbarkeit")
    a = ap.parse_args(argv)
    return run(refresh=a.refresh, w_exp=a.w_exp, w_vul=a.w_vul)


if __name__ == "__main__":
    raise SystemExit(main())
