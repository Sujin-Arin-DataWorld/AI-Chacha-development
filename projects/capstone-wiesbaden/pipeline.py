#!/usr/bin/env python3
"""캡스톤 파이프라인: 원데이터 → 검증 → 분석 → 지도 대시보드 → 3대상 산출물.
Von Rohdaten bis Vorschlag. 실행: python pipeline.py
전제: pip install pandas pandera"""
import json
import os

import pandas as pd
import pandera.pandas as pa

from schema import schema

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "out")
DELIV = os.path.join(HERE, "deliverables")
os.makedirs(OUT, exist_ok=True)
os.makedirs(DELIV, exist_ok=True)
STAND, QUELLE = "2026-04-20", "opendata.cloud.wiesbaden.de (CC BY 4.0)"


def parse_de(s):
    """독일식: 천단위 점 제거 + 소수 콤마 → 점. '35.775'→35775.0, '9,6'→9.6."""
    if s is None or str(s).strip() in ("", "-", "x", "n.v."):
        return None
    return float(str(s).replace(".", "").replace(",", "."))


# ── 1. INGEST (독일 로캘 방어적 파싱) ─────────────────────────────
# 전 컬럼을 문자열로 읽는다 — 안 그러면 pandas가 '38.000'을 소수 38.0 으로 오해(선행0·천단위 손실).
df = pd.read_csv(os.path.join(HERE, "data/kaufkraft.csv"), sep=";", dtype=str)
df["kaufkraft_pro_ew"] = df["kaufkraft_pro_ew"].map(parse_de)
df["arbeitslosenquote"] = df["arbeitslosenquote"].map(parse_de)
df["einwohner"] = df["einwohner"].astype(int)

# ── 2. VALIDATE (pandera 게이트 — 통과 못 하면 여기서 중단) ────────
schema.validate(df, lazy=True)
print(f"✓ Validierung bestanden — {len(df)} Ortsbezirke.")

# ── 3. ANALYZE (KPI: 인구가중 시평균·격차·순위·구역 vs 시평균) ─────
w_avg = round((df.kaufkraft_pro_ew * df.einwohner).sum() / df.einwohner.sum())
rank = df.sort_values("kaufkraft_pro_ew", ascending=False).reset_index(drop=True)
top, bottom = rank.iloc[0], rank.iloc[-1]
spanne = int(top.kaufkraft_pro_ew - bottom.kaufkraft_pro_ew)
pct = round((top.kaufkraft_pro_ew / bottom.kaufkraft_pro_ew - 1) * 100)
df["vs_stadt"] = (df.kaufkraft_pro_ew - w_avg).astype(int)

analysis = {
    "stand": STAND, "quelle": QUELLE,
    "stadt_kaufkraft_gewichtet": w_avg,
    "spanne_eur": spanne, "spanne_pct": pct,
    "top": {"name": top.ortsbezirk_name, "wert": int(top.kaufkraft_pro_ew)},
    "bottom": {"name": bottom.ortsbezirk_name, "wert": int(bottom.kaufkraft_pro_ew)},
    "districts": df[["ortsbezirk_id", "ortsbezirk_name", "kaufkraft_pro_ew", "vs_stadt", "einwohner"]]
                 .assign(kaufkraft_pro_ew=lambda d: d.kaufkraft_pro_ew.astype(int))
                 .to_dict("records"),
}
json.dump(analysis, open(os.path.join(OUT, "analysis.json"), "w"), ensure_ascii=False, indent=2)
print(f"✓ Analyse — Stadt(gewichtet) {w_avg} €, Spanne {spanne} € ({pct}%): {top.ortsbezirk_name} vs {bottom.ortsbezirk_name}.")

# ── 4. GEODATEN (choropleth 데이터로 GeoJSON 인리치) ──────────────
gj = json.load(open(os.path.join(HERE, "data/ortsbezirke.geojson"), encoding="utf-8"))
kmap = {r["ortsbezirk_id"]: r["kaufkraft_pro_ew"] for r in analysis["districts"]}
for f in gj["features"]:
    f["properties"]["kaufkraft"] = kmap.get(f["properties"]["ortsbezirk_id"])
json.dump(gj, open(os.path.join(OUT, "districts_enriched.geojson"), "w"), ensure_ascii=False)


# ── 5. DASHBOARD (자체완결 HTML + 인라인 SVG 코로플레스, 외부 의존 0) ─
def _svg(features):
    xs = [p[0] for f in features for p in f["geometry"]["coordinates"][0]]
    ys = [p[1] for f in features for p in f["geometry"]["coordinates"][0]]
    minx, maxx, miny, maxy = min(xs), max(xs), min(ys), max(ys)
    W, H, pad = 680, 420, 40
    def prj(lon, lat):
        x = pad + (lon - minx) / (maxx - minx) * (W - 2 * pad)
        y = pad + (maxy - lat) / (maxy - miny) * (H - 2 * pad)   # lat 상하 반전
        return x, y
    vals = [f["properties"]["kaufkraft"] for f in features]
    vmin, vmax = min(vals), max(vals)
    def color(v):  # ColorBrewer Greens 램프(light→dark)
        t = (v - vmin) / (vmax - vmin) if vmax > vmin else 0
        a, b = (229, 245, 224), (35, 139, 69)
        return "#%02x%02x%02x" % tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3))
    polys = []
    for f in features:
        ring = f["geometry"]["coordinates"][0]
        pts = " ".join(f"{prj(lo,la)[0]:.1f},{prj(lo,la)[1]:.1f}" for lo, la in ring)
        cx = sum(prj(lo, la)[0] for lo, la in ring[:-1]) / (len(ring) - 1)
        cy = sum(prj(lo, la)[1] for lo, la in ring[:-1]) / (len(ring) - 1)
        v = f["properties"]["kaufkraft"]
        polys.append(
            f'<polygon points="{pts}" fill="{color(v)}" stroke="#fff" stroke-width="1.5"/>'
            f'<text x="{cx:.0f}" y="{cy-4:.0f}" text-anchor="middle" font-size="11" font-weight="700" fill="#14321f">'
            f'{f["properties"]["name"][:10]}</text>'
            f'<text x="{cx:.0f}" y="{cy+10:.0f}" text-anchor="middle" font-size="10" fill="#2a5">{v:,} €</text>')
    legend = (f'<text x="{pad}" y="{H-8}" font-size="11" fill="#556">구매력/명 · 밝음 {vmin:,} € → 진함 {vmax:,} €'
              f' · Stand {STAND}</text>')
    return f'<svg viewBox="0 0 {W} {H}" width="100%" style="max-width:680px">{"".join(polys)}{legend}</svg>'


def _bars(rank_records, w_avg):
    vmax = max(r["kaufkraft_pro_ew"] for r in rank_records)
    rows = []
    for r in sorted(rank_records, key=lambda x: -x["kaufkraft_pro_ew"]):
        w = r["kaufkraft_pro_ew"] / vmax * 100
        vs = r["vs_stadt"]
        sign = "＋" if vs >= 0 else "−"
        col = "#238b45" if vs >= 0 else "#c0392b"
        rows.append(
            f'<div class="bar-row"><span class="bar-name">{r["ortsbezirk_name"]}</span>'
            f'<span class="bar-track"><span class="bar-fill" style="width:{w:.0f}%"></span></span>'
            f'<span class="bar-val">{r["kaufkraft_pro_ew"]:,} €</span>'
            f'<span class="bar-vs" style="color:{col}">{sign}{abs(vs):,}</span></div>')
    return "".join(rows)


html = f"""<!doctype html><html lang="de"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Kaufkraft Wiesbaden — Lagebild (Capstone)</title>
<style>
 body{{font-family:-apple-system,"Segoe UI","Noto Sans KR",sans-serif;margin:0;background:#f6f7f9;color:#1a2230}}
 .wrap{{max-width:900px;margin:0 auto;padding:24px}}
 h1{{font-size:22px;margin:0 0 2px}} .sub{{color:#6b7480;font-size:13px;margin-bottom:18px}}
 .kpis{{display:flex;gap:14px;flex-wrap:wrap;margin-bottom:20px}}
 .kpi{{background:#fff;border:1px solid #e3e7ec;border-radius:12px;padding:14px 18px;flex:1;min-width:150px}}
 .kpi .n{{font-size:24px;font-weight:800}} .kpi .l{{font-size:12px;color:#6b7480}}
 .card{{background:#fff;border:1px solid #e3e7ec;border-radius:12px;padding:16px 18px;margin-bottom:18px}}
 .card h2{{font-size:15px;margin:0 0 10px}}
 .bar-row{{display:flex;align-items:center;gap:10px;margin:6px 0;font-size:13px}}
 .bar-name{{width:130px}} .bar-track{{flex:1;background:#eef1f4;border-radius:6px;height:16px;overflow:hidden}}
 .bar-fill{{display:block;height:100%;background:#238b45}} .bar-val{{width:78px;text-align:right;font-variant-numeric:tabular-nums}}
 .bar-vs{{width:64px;text-align:right;font-weight:700;font-variant-numeric:tabular-nums}}
 .foot{{color:#8a93a0;font-size:12px}}
</style></head><body><div class="wrap">
<h1>Kaufkraft nach Ortsbezirken — Wiesbaden</h1>
<div class="sub">Quelle: {QUELLE} · Stand: {STAND} · Kaufkraft je Einwohner (einwohnergewichtet)</div>
<div class="kpis">
 <div class="kpi"><div class="n">{w_avg:,} €</div><div class="l">Stadt-Ø (gewichtet)</div></div>
 <div class="kpi"><div class="n">{spanne:,} €</div><div class="l">Spanne ({pct}%)</div></div>
 <div class="kpi"><div class="n">{top.ortsbezirk_name}</div><div class="l">höchste ({int(top.kaufkraft_pro_ew):,} €)</div></div>
 <div class="kpi"><div class="n">{bottom.ortsbezirk_name}</div><div class="l">niedrigste ({int(bottom.kaufkraft_pro_ew):,} €)</div></div>
</div>
<div class="card"><h2>Karte — Kaufkraft je Ortsbezirk (Choroplethe)</h2>{_svg(gj["features"])}</div>
<div class="card"><h2>Ranking + Abweichung vom Stadt-Ø</h2>{_bars(analysis["districts"], w_avg)}</div>
<div class="foot">Capstone · Pipeline: Ingest(de-Locale) → pandera-Validierung → KPI → GeoJSON → Dashboard. Werte illustrativ.</div>
</div></body></html>"""
open(os.path.join(OUT, "dashboard.html"), "w", encoding="utf-8").write(html)
print("✓ Dashboard → out/dashboard.html")


# ── 6. DELIVERABLES (3 Zielgruppen) ──────────────────────────────
def w(name, text):
    open(os.path.join(DELIV, name), "w", encoding="utf-8").write(text)

w("1_oeffentlichkeit.md", f"""# Kaufkraft in Ihrem Ortsbezirk (für Bürger:innen)

Wie viel Kaufkraft pro Kopf hat Ihr Stadtteil — im Vergleich zum Stadtdurchschnitt?

- **Stadt-Durchschnitt:** {w_avg:,} € pro Einwohner:in
- **Am meisten:** {top.ortsbezirk_name} ({int(top.kaufkraft_pro_ew):,} €) · **am wenigsten:** {bottom.ortsbezirk_name} ({int(bottom.kaufkraft_pro_ew):,} €)
- Unterschied: **{spanne:,} €** ({pct} %) zwischen dem höchsten und niedrigsten Ortsbezirk.

Alle Zahlen mit Quelle und Stand auf der Karte. Quelle: {QUELLE}, Stand {STAND}.
""")

w("2_politik.md", f"""# Kurzbericht Kaufkraft (1-Pager · Politik)

**Befund:** Die Kaufkraft je Einwohner:in unterscheidet sich um **{spanne:,} € ({pct} %)** zwischen den Ortsbezirken
({top.ortsbezirk_name} {int(top.kaufkraft_pro_ew):,} € ↔ {bottom.ortsbezirk_name} {int(bottom.kaufkraft_pro_ew):,} €).
Stadt-Ø (einwohnergewichtet): **{w_avg:,} €**.

**Einordnung:** Ein Unterschied dieser Größenordnung ist ein struktureller, kein tagesaktueller Effekt.
Er hilft, Ressourcen (soziale Infrastruktur, Förderung) **gezielt** nach Ortsbezirk auszurichten.
Keine Kausalaussage — es ist ein Lagebild, kein Wirkungsnachweis.

**Belastbarkeit:** Werte aus offenen Daten, einwohnergewichtet, Stand {STAND}, Quelle {QUELLE}.
Abweichungen unter der Erhebungsunsicherheit sind nicht interpretiert.
""")

fach = "\n".join(
    f"| {r['ortsbezirk_id']} | {r['ortsbezirk_name']} | {r['kaufkraft_pro_ew']:,} | {r['vs_stadt']:+,} | {r['einwohner']:,} |"
    for r in analysis["districts"])
w("3_fachbereich.md", f"""# Bereinigte Datentabelle + Methodik (Fachbereich)

| ID | Ortsbezirk | Kaufkraft/EW (€) | vs. Stadt-Ø | Einwohner |
|---|---|---:|---:|---:|
{fach}

**Methodik:**
- Ingest: CSV `;`-getrennt, dezimal `,`, Tausenderpunkt entfernt (parse_de), `ortsbezirk_id` als Text.
- Validierung: pandera (Pflichtfelder, PK-Eindeutigkeit, FK gegen Geo-Referenz, Wertebereiche, `strict`). Nur bei Bestehen weiter.
- Stadt-Ø: **einwohnergewichtet** (Σ kaufkraft·einwohner / Σ einwohner) = {w_avg:,} €.
- Quelle/Stand: {QUELLE} / {STAND}. Werte illustrativ.
""")
print("✓ Deliverables → deliverables/ (Öffentlichkeit · Politik · Fachbereich)")
print("\n== Pipeline komplett. out/ + deliverables/ erzeugt. ==")
