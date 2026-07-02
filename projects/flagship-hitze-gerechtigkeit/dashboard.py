#!/usr/bin/env python3
"""dashboard — analysis.json + bezirke.geojson → 자체완결 HTML(외부 의존 0).

산출: out/dashboard.html (파일 하나, 인터넷 없이 열림 — USB·오프라인 발표 OK).

구성:
  · Bivariate Choropleth: EXP(열노출) × VUL(취약성) 3x3 색격자. 인라인 SVG(경위도→화면).
  · 가중치 슬라이더(w_exp↔w_vul): 클라이언트 JS 로 GRE 재계산 + 우선순위 표 재정렬.
    (지도 색은 EXP×VUL bivariate 라 슬라이더와 무관 — 우선순위 랭킹만 바뀜. 정직히 표기.)
  · 3x3 범례 + 지표표 + 출처/Stand/illustrativ 고지.

의존성: 표준 라이브러리만(json). 지도는 순수 SVG path(투영 없이 4326 좌표를
화면 bbox 로 선형 스케일; 소도시라 왜곡 무시 가능, 표기함).
정직성: 값이 상대 정규화·고령 배분 illustrativ 임을 대시보드 본문에 명시.
"""
import argparse
import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "out")

# 3x3 bivariate 팔레트(EXP 가로=파랑계, VUL 세로=분홍계 혼합; 표준 Stevens 스타일).
# key = "cls_exp-cls_vul" (1..3 each). 좌하 저저 → 우상 고고.
BIV_COLORS = {
    "1-1": "#e8e8e8", "2-1": "#b8d6be", "3-1": "#73ae80",
    "1-2": "#e4acac", "2-2": "#ad9ea5", "3-2": "#6c9c86",
    "1-3": "#c85a5a", "2-3": "#985356", "3-3": "#574249",
}


def _project(features):
    """모든 좌표의 4326 bbox → [minx,miny,maxx,maxy]. 화면 스케일용."""
    minx = miny = 1e18
    maxx = maxy = -1e18
    def walk(c):
        nonlocal minx, miny, maxx, maxy
        if not c:
            return
        if isinstance(c[0], (int, float)):
            x, y = c[0], c[1]
            minx = min(minx, x); maxx = max(maxx, x)
            miny = min(miny, y); maxy = max(maxy, y)
            return
        for x in c:
            walk(x)
    for f in features:
        walk(f["geometry"]["coordinates"])
    return [minx, miny, maxx, maxy]


def _rings(geom):
    """Polygon/MultiPolygon → 외곽 링 리스트(리스트 of [x,y])."""
    t, c = geom["type"], geom["coordinates"]
    if t == "Polygon":
        return [c[0]]
    if t == "MultiPolygon":
        return [poly[0] for poly in c]
    return []


def _svg(bez, W=560, H=520, pad=24):
    feats = bez["features"]
    minx, miny, maxx, maxy = _project(feats)
    dx = (maxx - minx) or 1e-9
    dy = (maxy - miny) or 1e-9
    scale = min((W - 2 * pad) / dx, (H - 2 * pad) / dy)
    ox = (W - scale * dx) / 2
    oy = (H - scale * dy) / 2

    def sx(x):
        return ox + (x - minx) * scale

    def sy(y):
        return H - (oy + (y - miny) * scale)  # y 뒤집기

    paths = []
    labels = []
    for f in feats:
        p = f["properties"]
        col = BIV_COLORS.get(str(p.get("biv", "1-1")), "#ccc")
        d = []
        cxs = cys = 0.0
        npts = 0
        for ring in _rings(f["geometry"]):
            for i, (x, y) in enumerate(ring):
                d.append(("M" if i == 0 else "L") + f"{sx(x):.1f},{sy(y):.1f}")
                cxs += sx(x); cys += sy(y); npts += 1
            d.append("Z")
        name = p.get("name", "")
        gre = p.get("GRE", 0) or 0
        paths.append(
            f'<path class="bez" data-name="{name}" data-exp="{p.get("EXP",0):.4f}" '
            f'data-vul="{p.get("VUL",0):.4f}" fill="{col}" stroke="#333" '
            f'stroke-width="1.1" d="{" ".join(d)}"><title>{name}\n'
            f'EXP {p.get("EXP",0):.2f} · VUL {p.get("VUL",0):.2f} · GRE {gre:.2f}</title></path>')
        if npts:
            labels.append(f'<text class="lbl" x="{cxs/npts:.0f}" y="{cys/npts:.0f}">{name}</text>')
    return (f'<svg id="map" viewBox="0 0 {W} {H}" xmlns="http://www.w3.org/2000/svg">'
            + "".join(paths) + "".join(labels) + "</svg>")


def _legend():
    cells = []
    for vy in (3, 2, 1):          # 세로: 위가 취약성 높음
        for ex in (1, 2, 3):      # 가로: 오른쪽이 열노출 높음
            cells.append(f'<div class="lgc" style="background:{BIV_COLORS[f"{ex}-{vy}"]}"></div>')
    return "".join(cells)


def build(analysis, bez, out_path=None):
    out_path = out_path or os.path.join(OUT, "dashboard.html")
    svg = _svg(bez)
    legend = _legend()
    recs = analysis["records"]
    pop = analysis["population"]
    src = analysis["sources"]
    w = analysis["weights"]

    # 슬라이더 재계산용 데이터(EXP·VUL 는 고정, GRE 만 클라이언트 재산출).
    data_js = json.dumps([
        {"name": r["name"], "EXP": r["EXP"], "VUL": r["VUL"],
         "heatpct": round((r["frac_very_high"] + r["frac_heat"]) * 100, 1),
         "cool": round(r["frac_cooling"] * 100, 1),
         "eld": int(r["elderly_alloc"])}
        for r in recs
    ], ensure_ascii=False)

    notes = "".join(f"<li>{n}</li>" for n in analysis["method_notes"])
    html = _TEMPLATE.format(
        city=analysis["city"],
        n=analysis["n_bezirke"],
        svg=svg, legend=legend,
        w_exp=int(w["w_exp"] * 100),
        pop_total=f'{pop["total"]:,}',
        pop65=f'{pop["pop65plus"]:,}',
        eld_share=pop["elderly_share_pct"],
        pop_year=pop["year"],
        src_bez=src["bezirke"]["source"],
        src_hitze=src["hitze"]["source"],
        src_hitze_stand=src["hitze"]["stand"],
        src_pop=src["population"]["source"] or "Eurostat",
        src_pop_stand=pop["stand"],
        src_pop_geo=src["population"]["geo"],
        notes=notes,
        data_js=data_js,
    )
    with open(out_path, "w", encoding="utf-8") as f:
        f.write(html)
    return out_path


_TEMPLATE = """<!doctype html>
<html lang="de"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>HitzeGerechtigkeit — {city}</title>
<style>
 :root{{--bg:#fbfaf8;--fg:#1c1b19;--mut:#6b6a67;--card:#fff;--bd:#e6e3de;--accent:#c0392b}}
 *{{box-sizing:border-box}}
 body{{margin:0;font:15px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;
   background:var(--bg);color:var(--fg)}}
 .wrap{{max-width:1080px;margin:0 auto;padding:28px 20px 60px}}
 h1{{font-size:26px;margin:0 0 2px}} .sub{{color:var(--mut);margin:0 0 20px}}
 .grid{{display:grid;grid-template-columns:560px 1fr;gap:24px;align-items:start}}
 @media(max-width:900px){{.grid{{grid-template-columns:1fr}}}}
 .card{{background:var(--card);border:1px solid var(--bd);border-radius:12px;padding:18px}}
 #map{{width:100%;height:auto;background:#f2f0ec;border-radius:8px}}
 .bez{{cursor:default;transition:opacity .15s}} .bez:hover{{opacity:.82}}
 .lbl{{font-size:11px;fill:#1c1b19;paint-order:stroke;stroke:#fff;stroke-width:3px;
   text-anchor:middle;font-weight:600;pointer-events:none}}
 .legend{{display:flex;gap:14px;align-items:center;margin-top:12px}}
 .lg3{{display:grid;grid-template-columns:repeat(3,20px);grid-template-rows:repeat(3,20px);gap:2px}}
 .lgc{{width:20px;height:20px;border-radius:2px}}
 .axname{{font-size:11px;color:var(--mut)}}
 table{{border-collapse:collapse;width:100%;font-size:13.5px}}
 th,td{{padding:7px 8px;border-bottom:1px solid var(--bd);text-align:left}}
 th.r,td.r{{text-align:right}}
 .bar{{height:8px;border-radius:4px;background:linear-gradient(90deg,#f0c9c4,var(--accent))}}
 .slider{{width:100%}} .kpis{{display:flex;gap:10px;flex-wrap:wrap;margin:6px 0 16px}}
 .kpi{{background:var(--card);border:1px solid var(--bd);border-radius:10px;padding:10px 14px;flex:1;min-width:130px}}
 .kpi b{{display:block;font-size:20px}} .kpi span{{color:var(--mut);font-size:12px}}
 .note{{font-size:12.5px;color:var(--mut);background:#fff8f0;border:1px solid #f0e2cf;
   border-radius:10px;padding:12px 14px;margin-top:20px}}
 .note ul{{margin:6px 0 0;padding-left:18px}} .note b{{color:#a2571f}}
 .pill{{display:inline-block;font-size:11px;background:#f0e2cf;color:#a2571f;border-radius:20px;
   padding:2px 9px;margin-left:6px;vertical-align:middle}}
 code{{background:#eee;padding:1px 5px;border-radius:4px;font-size:12px}}
 .foot{{margin-top:26px;font-size:12px;color:var(--mut);border-top:1px solid var(--bd);padding-top:14px}}
</style></head>
<body><div class="wrap">
 <h1>HitzeGerechtigkeit — {city}<span class="pill">Übung · civic-tech</span></h1>
 <p class="sub">Wo trifft <b>Hitzebelastung</b> auf <b>soziale Verwundbarkeit</b>? Bivariate Karte
   der {n} Stadtbezirke: Hitze-Exposition (EXP) × Verwundbarkeit (VUL, Ältere 65+).</p>

 <div class="kpis">
   <div class="kpi"><b>{pop_total}</b><span>Einwohner {city} ({pop_year}, Eurostat {src_pop_geo})</span></div>
   <div class="kpi"><b>{pop65}</b><span>davon 65+ ({eld_share} %)</span></div>
   <div class="kpi"><b>{n}</b><span>Stadtbezirke (OSM)</span></div>
 </div>

 <div class="grid">
  <div class="card">
   {svg}
   <div class="legend">
     <div>
       <div class="axname">↑ Verwundbarkeit (65+)</div>
       <div class="lg3">{legend}</div>
       <div class="axname">Hitze-Exposition →</div>
     </div>
     <div class="axname">Dunkelrot = hohe Hitze <b>und</b> hohe Verwundbarkeit —<br>
       Priorität für Anpassung (Kühlung, Trinkbrunnen, Begrünung).</div>
   </div>
  </div>

  <div class="card">
   <label for="wexp"><b>Priorisierung:</b> Gewicht Hitze ↔ Verwundbarkeit</label>
   <input id="wexp" class="slider" type="range" min="0" max="100" value="{w_exp}">
   <div class="axname" id="wlabel"></div>
   <table id="tbl"><thead>
     <tr><th>#</th><th>Bezirk</th><th class="r">GRE</th><th class="r">EXP</th>
         <th class="r">VUL</th><th class="r">Hitze %</th></tr>
   </thead><tbody></tbody></table>
   <div class="axname" style="margin-top:8px">GRE = w·EXP + (1−w)·VUL. Kartenfarbe zeigt
     EXP×VUL (bivariat) und ändert sich mit dem Regler nicht — nur die <b>Rangfolge</b>.</div>
  </div>
 </div>

 <div class="note">
   <b>Ehrlichkeit (amtliche Statistik):</b>
   <ul>{notes}</ul>
 </div>

 <div class="foot">
   <b>Quellen &amp; Stand:</b><br>
   Grenzen: {src_bez}.<br>
   Hitzezonen: {src_hitze} — Stand {src_hitze_stand}.<br>
   Bevölkerung: {src_pop} <code>demo_r_pjangrp3</code>, {src_pop_geo} — Stand {src_pop_stand}.<br>
   CRS-Verarbeitung: EPSG:4326 ↔ EPSG:25832 (Flächen in m²). Kartendarstellung: lineare
   Skalierung der 4326-Koordinaten (Kleinstadt, Verzerrung vernachlässigbar).
 </div>
</div>

<script>
const DATA = {data_js};
const tb = document.querySelector('#tbl tbody');
const slider = document.getElementById('wexp');
const wlabel = document.getElementById('wlabel');
function render(){{
  const w = slider.value/100;
  wlabel.textContent = `Hitze ${{Math.round(w*100)}} % · Verwundbarkeit ${{Math.round((1-w)*100)}} %`;
  const rows = DATA.map(d => ({{...d, GRE: w*d.EXP + (1-w)*d.VUL}}));
  rows.sort((a,b)=>b.GRE-a.GRE);
  const gmax = Math.max(...rows.map(r=>r.GRE)) || 1;
  tb.innerHTML = rows.map((r,i)=>`<tr>
    <td>${{i+1}}</td><td>${{r.name}}</td>
    <td class="r"><div class="bar" style="width:${{Math.max(6,r.GRE/gmax*70)}}px;display:inline-block;vertical-align:middle"></div> ${{r.GRE.toFixed(2)}}</td>
    <td class="r">${{r.EXP.toFixed(2)}}</td><td class="r">${{r.VUL.toFixed(2)}}</td>
    <td class="r">${{r.heatpct.toFixed(1)}}</td></tr>`).join('');
}}
slider.addEventListener('input', render);
render();
</script>
</body></html>"""


def main(argv=None):
    ap = argparse.ArgumentParser(description="HitzeGerechtigkeit — Dashboard bauen")
    ap.add_argument("--analysis", default=os.path.join(OUT, "analysis.json"))
    ap.add_argument("--geojson", default=os.path.join(OUT, "bezirke.geojson"))
    a = ap.parse_args(argv)
    with open(a.analysis, encoding="utf-8") as f:
        analysis = json.load(f)
    with open(a.geojson, encoding="utf-8") as f:
        bez = json.load(f)
    path = build(analysis, bez)
    print(f"✓ Dashboard: {os.path.relpath(path, HERE)} ({os.path.getsize(path):,} B)")


if __name__ == "__main__":
    main()
