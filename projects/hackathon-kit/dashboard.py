#!/usr/bin/env python3
"""dashboard — analysis.json → 자체완결 HTML(외부 의존 0). 막대·표 + (옵션)SVG 코로플레스.

캡스톤의 _bars/_svg 를 '임의 값/라벨'로 일반화. geojson 이 있고 join 키로 매칭되면 지도까지.
해커톤 데모 기본은 막대+표(데이터만 있으면 즉시). 파일 하나(HTML)라 USB·오프라인 발표 OK.

CLI:  python dashboard.py [--geojson f.geojson --join-prop ortsbezirk_name]
import: from dashboard import build;  build(result, meta, geojson=..., join_prop=...)
"""
import argparse
import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "out")


def _fmt(v):
    return f"{v:,.0f}" if float(v).is_integer() else f"{v:,.1f}"


def _bars(records, mean, value_col, top=20):
    recs = records[:top]
    vmax = max((abs(r["value"]) for r in recs), default=1) or 1  # 음수만 있어도 폭 0~100(크기 기준)
    rows = []
    for r in recs:
        w = abs(r["value"]) / vmax * 100
        vs = r["vs_mean"]
        col = "#238b45" if vs >= 0 else "#c0392b"
        sign = "＋" if vs >= 0 else "−"
        name = str(r.get("label", ""))[:24]
        rows.append(
            f'<div class="bar-row"><span class="bar-name" title="{name}">{name}</span>'
            f'<span class="bar-track"><span class="bar-fill" style="width:{w:.0f}%"></span></span>'
            f'<span class="bar-val">{_fmt(r["value"])}</span>'
            f'<span class="bar-vs" style="color:{col}">{sign}{_fmt(abs(vs))}</span></div>')
    more = "" if len(records) <= top else f'<div class="foot">… {len(records)-top} weitere in der Tabelle.</div>'
    return "".join(rows) + more


def _table(records, label_col, value_col):
    head = f"<tr><th>{label_col or '#'}</th><th class='r'>{value_col}</th><th class='r'>vs Ø</th></tr>"
    body = "".join(
        f"<tr><td>{str(r.get('label',''))}</td><td class='r'>{_fmt(r['value'])}</td>"
        f"<td class='r' style='color:{'#238b45' if r['vs_mean']>=0 else '#c0392b'}'>{r['vs_mean']:+,.1f}</td></tr>"
        for r in records)
    return f"<table>{head}{body}</table>"


def _svg_choropleth(geojson, valmap, join_prop, value_col):
    """valmap: {join_value: number}. geojson feature.properties[join_prop] 로 조인."""
    feats = [f for f in geojson.get("features", []) if f.get("geometry")]
    def rings(f):
        g = f["geometry"]; t = g["type"]; c = g["coordinates"]
        if t == "Polygon":
            return [c[0]]
        if t == "MultiPolygon":
            return [poly[0] for poly in c]
        return []
    allpts = [p for f in feats for ring in rings(f) for p in ring]
    if not allpts:
        return ""
    xs = [p[0] for p in allpts]; ys = [p[1] for p in allpts]
    minx, maxx, miny, maxy = min(xs), max(xs), min(ys), max(ys)
    W, H, pad = 680, 440, 30
    def prj(lon, lat):
        x = pad + (lon - minx) / ((maxx - minx) or 1) * (W - 2 * pad)
        y = pad + (maxy - lat) / ((maxy - miny) or 1) * (H - 2 * pad)
        return x, y
    vals = [v for v in valmap.values() if v is not None]
    vmin, vmax = (min(vals), max(vals)) if vals else (0, 1)
    def color(v):
        if v is None:
            return "#e6e9ee"
        t = (v - vmin) / ((vmax - vmin) or 1)
        a, b = (229, 245, 224), (35, 139, 69)
        return "#%02x%02x%02x" % tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3))
    parts = []
    for f in feats:
        key = str(f["properties"].get(join_prop))
        v = valmap.get(key)
        for ring in rings(f):
            pts = " ".join(f"{prj(p[0],p[1])[0]:.1f},{prj(p[0],p[1])[1]:.1f}" for p in ring)  # 3D 좌표[lon,lat,z] 안전
            parts.append(f'<polygon points="{pts}" fill="{color(v)}" stroke="#fff" stroke-width="1"/>')
    legend = (f'<text x="{pad}" y="{H-8}" font-size="11" fill="#556">'
              f'{value_col}: hell {_fmt(vmin)} → dunkel {_fmt(vmax)} · grau = kein Wert</text>')
    return f'<svg viewBox="0 0 {W} {H}" width="100%" style="max-width:680px">{"".join(parts)}{legend}</svg>'


def build(result, meta, geojson=None, join_prop=None, out_path=None):
    os.makedirs(OUT, exist_ok=True)
    out_path = out_path or os.path.join(OUT, "dashboard.html")
    title = meta.get("title") or "Open-Data Lagebild"
    src = meta.get("url") or meta.get("source") or "—"
    fallback = " · ⚠ Offline-Sample" if meta.get("fallback") else ""
    label_col, value_col = result.get("label_col") or "", result["value_col"]

    map_card = ""
    if geojson and join_prop:
        valmap = {str(r.get("label")): r["value"] for r in result["records"]}
        svg = _svg_choropleth(geojson, valmap, join_prop, value_col)
        if svg:
            map_card = f'<div class="card"><h2>Karte — {value_col} (Choroplethe)</h2>{svg}</div>'

    html = f"""<!doctype html><html lang="de"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>{title}</title>
<style>
 body{{font-family:-apple-system,"Segoe UI","Noto Sans KR",sans-serif;margin:0;background:#f6f7f9;color:#1a2230}}
 .wrap{{max-width:900px;margin:0 auto;padding:24px}}
 h1{{font-size:21px;margin:0 0 2px}} .sub{{color:#6b7480;font-size:13px;margin-bottom:18px}}
 .kpis{{display:flex;gap:12px;flex-wrap:wrap;margin-bottom:18px}}
 .kpi{{background:#fff;border:1px solid #e3e7ec;border-radius:12px;padding:13px 16px;flex:1;min-width:135px}}
 .kpi .n{{font-size:22px;font-weight:800}} .kpi .l{{font-size:12px;color:#6b7480}}
 .card{{background:#fff;border:1px solid #e3e7ec;border-radius:12px;padding:16px 18px;margin-bottom:16px}}
 .card h2{{font-size:15px;margin:0 0 10px}}
 .bar-row{{display:flex;align-items:center;gap:10px;margin:5px 0;font-size:13px}}
 .bar-name{{width:150px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}}
 .bar-track{{flex:1;background:#eef1f4;border-radius:6px;height:15px;overflow:hidden}}
 .bar-fill{{display:block;height:100%;background:#238b45}}
 .bar-val{{width:92px;text-align:right;font-variant-numeric:tabular-nums}}
 .bar-vs{{width:74px;text-align:right;font-weight:700;font-variant-numeric:tabular-nums}}
 table{{width:100%;border-collapse:collapse;font-size:13px}}
 th,td{{padding:5px 8px;border-bottom:1px solid #eef1f4;text-align:left}} .r{{text-align:right;font-variant-numeric:tabular-nums}}
 .foot{{color:#8a93a0;font-size:12px;margin-top:8px}}
</style></head><body><div class="wrap">
<h1>{title}</h1>
<div class="sub">Quelle: {src}{fallback} · {label_col or 'Datensatz'} × {value_col} · Ø {result['mittel_art']}</div>
<div class="kpis">
 <div class="kpi"><div class="n">{result['n']:,}</div><div class="l">Datensätze</div></div>
 <div class="kpi"><div class="n">{_fmt(result['mittel'])}</div><div class="l">Ø {value_col}</div></div>
 <div class="kpi"><div class="n">{_fmt(result['summe'])}</div><div class="l">Summe</div></div>
 <div class="kpi"><div class="n">{_fmt(result['spanne'])}</div><div class="l">Spanne (max−min)</div></div>
</div>
{map_card}
<div class="card"><h2>Top nach {value_col} (Abweichung vom Ø)</h2>{_bars(result['records'], result['mittel'], value_col)}</div>
<div class="card"><h2>Vollständige Tabelle</h2>{_table(result['records'], label_col, value_col)}</div>
<div class="foot">hackathon-kit · fetch → clean(de-Locale) → validate(pandera) → analyze → dashboard. Werte wie Quelle; Interpretation eigenverantwortlich.</div>
</div></body></html>"""
    open(out_path, "w", encoding="utf-8").write(html)
    return out_path


def main(argv=None):
    ap = argparse.ArgumentParser(description="analysis.json → dashboard.html")
    ap.add_argument("--analysis", default=os.path.join(OUT, "analysis.json"))
    ap.add_argument("--meta", default=os.path.join(OUT, "meta.json"))
    ap.add_argument("--geojson", default=None)
    ap.add_argument("--join-prop", default=None)
    a = ap.parse_args(argv)
    result = json.load(open(a.analysis, encoding="utf-8"))
    meta = json.load(open(a.meta, encoding="utf-8")) if os.path.exists(a.meta) else {}
    gj = json.load(open(a.geojson, encoding="utf-8")) if a.geojson else None
    path = build(result, meta, geojson=gj, join_prop=a.join_prop)
    print(f"✓ Dashboard → {os.path.relpath(path, HERE)}")


if __name__ == "__main__":
    main()
