#!/usr/bin/env python3
"""dashboard — Selbstenthaltendes HTML-Lagebild (Inline-SVG-Bivariate, 0 externe Deps).

Eingang: out/analysis.json + out/districts_scored.geojson (aus analyze.py).
Ausgang: out/dashboard.html — eine Datei, offline lauffähig, kein CDN/JS-Framework.

Karte: BIVARIATE Choroplethe der Ortsbezirke (echte OSM-Geometrie, WGS84 → SVG per
equirektangularer Projektion mit lat-Korrektur). Zwei Achsen zugleich:
  x = Barrierefrei-Lücke (Fuß ∖ Rollstuhl), y = Älterendichte (65+/km²), je Terzile.
3×3-Palette: dunkelviolett = hohe Lücke UND hohe Älterendichte = Priorität.
Dazu: KPI-Kacheln, Ranking-Balken, Barriere-/Ziel-Zähler, Quellen/Stand/Methodik.

Ehrlichkeit: OSM-Tag-Lücken, illustrative Ältereverteilung und Barriere-Puffer-
Näherung stehen sichtbar im Dashboard (nicht nur im Code). Quelle & Stand im Footer.
"""
import json
import math
import os

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "out")

# Bivariate 3×3-Palette (x = Lücke 0..2, y = Dichte 0..2). Klassisch: blau→rot,
# Ecke unten-rechts (hohe Lücke & hohe Dichte) = dunkelviolett = Priorität.
BIVAR = {
    "00": "#e8e8e8", "10": "#e4acac", "20": "#c85a5a",
    "01": "#b0d5df", "11": "#ad9ea5", "21": "#985356",
    "02": "#64acbe", "12": "#627f8c", "22": "#574249",
}


def _iter_polys(geom):
    t = geom["type"]
    if t == "Polygon":
        return [geom["coordinates"][0]]
    if t == "MultiPolygon":
        return [poly[0] for poly in geom["coordinates"]]
    return []


def _svg(features):
    """Bivariate Choroplethe als Inline-SVG. Equirektangular mit cos(lat)-Korrektur."""
    all_pts = [pt for f in features for ring in _iter_polys(f["geometry"]) for pt in ring]
    lons = [p[0] for p in all_pts]
    lats = [p[1] for p in all_pts]
    minx, maxx, miny, maxy = min(lons), max(lons), min(lats), max(lats)
    lat0 = math.radians((miny + maxy) / 2)
    kx = math.cos(lat0)
    W, H, pad = 760, 560, 24
    span_x = (maxx - minx) * kx
    span_y = (maxy - miny)
    scale = min((W - 2 * pad) / span_x, (H - 2 * pad) / span_y)
    ox = (W - span_x * scale) / 2
    oy = (H - span_y * scale) / 2

    def prj(lon, lat):
        x = ox + (lon - minx) * kx * scale
        y = oy + (maxy - lat) * scale
        return x, y

    parts, labels = [], []
    for f in features:
        p = f["properties"]
        biv = p.get("bivariate")
        fill = BIVAR.get(biv, "#ccc")
        prio = p.get("prioritaet")
        rings_px = []
        biggest, biggest_area = None, -1
        for ring in _iter_polys(f["geometry"]):
            pts = [prj(lo, la) for lo, la in ring]
            rings_px.append(pts)
            a = abs(sum(pts[i][0] * pts[i + 1][1] - pts[i + 1][0] * pts[i][1]
                        for i in range(len(pts) - 1))) / 2
            if a > biggest_area:
                biggest_area, biggest = a, pts
        stroke = "#12232e" if prio else "#fff"
        sw = "2.2" if prio else "1"
        for pts in rings_px:
            d = " ".join(f"{x:.1f},{y:.1f}" for x, y in pts)
            parts.append(f'<polygon points="{d}" fill="{fill}" fill-opacity="0.9" '
                         f'stroke="{stroke}" stroke-width="{sw}"/>')
        if biggest and biggest_area > 220:
            cx = sum(x for x, _ in biggest) / len(biggest)
            cy = sum(y for _, y in biggest) / len(biggest)
            nm = (p.get("name") or "")[:13]
            sc = p.get("barriere_score")
            labels.append(
                f'<text x="{cx:.0f}" y="{cy-2:.0f}" text-anchor="middle" '
                f'font-size="9.5" font-weight="600" fill="#12232e" '
                f'style="paint-order:stroke;stroke:#fff;stroke-width:2.4px">{nm}</text>'
                f'<text x="{cx:.0f}" y="{cy+9:.0f}" text-anchor="middle" font-size="9" '
                f'fill="#12232e" style="paint-order:stroke;stroke:#fff;stroke-width:2.4px">'
                f'{sc:.0f}</text>')
    return (f'<svg viewBox="0 0 {W} {H}" width="100%" style="max-width:760px" '
            f'xmlns="http://www.w3.org/2000/svg">{"".join(parts)}{"".join(labels)}</svg>')


def _bivar_legend():
    """3×3-Bivariate-Legende als kleines SVG (x=Lücke, y=Älterendichte)."""
    cell = 26
    ox, oy = 34, 6
    sq = []
    for yi in range(3):          # 0 unten … 2 oben (hohe Dichte oben)
        for xi in range(3):
            fill = BIVAR[f"{xi}{2-yi}"]
            x = ox + xi * cell
            y = oy + yi * cell
            sq.append(f'<rect x="{x}" y="{y}" width="{cell}" height="{cell}" '
                      f'fill="{fill}" stroke="#fff"/>')
    # Achsentexte
    ax = (f'<text x="{ox-6}" y="{oy+cell*1.5}" font-size="10" fill="#3a4652" '
          f'text-anchor="end" transform="rotate(-90 {ox-6} {oy+cell*1.5})">'
          f'65+ Dichte →</text>'
          f'<text x="{ox}" y="{oy+cell*3+14}" font-size="10" fill="#3a4652">'
          f'Barrierefrei-Lücke →</text>')
    return (f'<svg viewBox="0 0 {ox+cell*3+10} {oy+cell*3+22}" width="120">'
            f'{"".join(sq)}{ax}</svg>')


def _bars(districts):
    rows = []
    for r in districts[:16]:     # Top-16 nach Score (bereits sortiert)
        w = r["barriere_score"]
        col = BIVAR.get(r["bivariate"], "#888")
        flag = " ●" if r["prioritaet"] else ""
        rows.append(
            f'<div class="bar-row"><span class="bar-name">{r["name"]}{flag}</span>'
            f'<span class="bar-track"><span class="bar-fill" '
            f'style="width:{min(w,100):.0f}%;background:{col}"></span></span>'
            f'<span class="bar-val">{w:.0f}</span>'
            f'<span class="bar-cat">{r["aeltere_dichte_km2"]:.0f}/km²</span></div>')
    return "".join(rows)


def _chips(d):
    return "".join(f'<span class="chip"><b>{v:,}</b> {k}</span>' for k, v in d.items())


def build():
    a = json.load(open(os.path.join(OUT, "analysis.json"), encoding="utf-8"))
    gj = json.load(open(os.path.join(OUT, "districts_scored.geojson"), encoding="utf-8"))
    q = a["quellen"]
    stand_grenzen = q["grenzen"].get("stand")
    stand_bar = q["barrieren"].get("stand")
    stand_ziel = q["ziele"].get("stand")
    stand_ae = q["aeltere"].get("stand")
    pct65 = (a.get("anteil_65plus") or 0) * 100
    prio = a["prioritaet_bezirke"] or ["—"]

    html = f"""<!doctype html><html lang="de"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Barrierefrei-Radar Wiesbaden — Rollstuhl- vs. Fuß-Erreichbarkeit</title>
<style>
 body{{font-family:-apple-system,"Segoe UI","Noto Sans KR",sans-serif;margin:0;background:#f5f6f8;color:#18222e}}
 .wrap{{max-width:1000px;margin:0 auto;padding:24px}}
 h1{{font-size:23px;margin:0 0 2px}} .sub{{color:#66727f;font-size:13px;margin-bottom:16px}}
 .kpis{{display:flex;gap:12px;flex-wrap:wrap;margin-bottom:16px}}
 .kpi{{background:#fff;border:1px solid #e4e8ec;border-radius:12px;padding:13px 16px;flex:1;min-width:150px}}
 .kpi .n{{font-size:23px;font-weight:800}} .kpi .l{{font-size:12px;color:#66727f}}
 .grid{{display:grid;grid-template-columns:1.15fr 1fr;gap:16px}}
 @media(max-width:820px){{.grid{{grid-template-columns:1fr}}}}
 .card{{background:#fff;border:1px solid #e4e8ec;border-radius:12px;padding:16px 18px;margin-bottom:16px}}
 .card h2{{font-size:15px;margin:0 0 10px}}
 .legwrap{{display:flex;align-items:flex-start;gap:14px;margin-top:6px}}
 .legtxt{{font-size:11.5px;color:#66727f;line-height:1.5}}
 .chips{{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px}}
 .chip{{background:#eef2f6;border-radius:20px;padding:4px 11px;font-size:12px;color:#3a4652}}
 .bar-row{{display:flex;align-items:center;gap:9px;margin:5px 0;font-size:12.5px}}
 .bar-name{{width:160px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}}
 .bar-track{{flex:1;background:#eef1f4;border-radius:6px;height:14px;overflow:hidden}}
 .bar-fill{{display:block;height:100%}}
 .bar-val{{width:30px;text-align:right;font-variant-numeric:tabular-nums;font-weight:700}}
 .bar-cat{{width:70px;text-align:right;color:#66727f;font-size:11px}}
 .note{{background:#fff8e9;border:1px solid #f0e0b8;border-radius:10px;padding:11px 14px;font-size:12.5px;color:#6a5a20;margin-bottom:16px}}
 .foot{{color:#8a93a0;font-size:11.5px;line-height:1.6}}
</style></head><body><div class="wrap">
<h1>Barrierefrei-Radar Wiesbaden</h1>
<div class="sub">Rollstuhl- vs. Fuß-Erreichbarkeit von Nahzielen · Differenz = barrierefreie Lücke ·
bivariat gegen Älterendichte (65+) · {a['n_ortsbezirke']} Ortsbezirke</div>

<div class="kpis">
 <div class="kpi"><div class="n">{a['stadt_luecke_gewichtet']:.0f}</div><div class="l">Barrierefrei-Lücke-Score (65+-gewichtet)</div></div>
 <div class="kpi"><div class="n">{len(a['prioritaet_bezirke'])}</div><div class="l">Prioritätsbezirke (hohe Lücke & 65+-Dichte)</div></div>
 <div class="kpi"><div class="n">{a['aeltere_in_prioritaet']:,}</div><div class="l">65+ in Prioritätsbezirken (geschätzt)</div></div>
 <div class="kpi"><div class="n">{a['worst']['name']}</div><div class="l">größte Lücke ({a['worst']['score']:.0f})</div></div>
</div>

<div class="note">⚠ Methodenhinweis: Erreichbarkeit als <b>Luftlinien-Puffer</b> ({a['walk_radius_m']} m),
Barriere als <b>{a['barrier_radius_m']} m-Nahbereich</b> um kartierte Barriere-Merkmale — <b>kein
Netz-Routing</b>. OSM-Barriere-Tags sind <b>crowdsourced &amp; lückenhaft</b>, wo nicht kartiert wurde
erscheint Raum fälschlich barrierefrei → die Lücke wird eher <b>unterschätzt</b>. 65+ je Ortsbezirk sind
<b>flächenproportional geschätzt</b> (amtlich nur Stadtsumme). <b>Keine Kausalaussage</b> — Lagebild,
illustrativ.</div>

<div class="chips">{_chips(a['barriere_klassen'])}</div>
<div class="chips">{_chips(a['ziel_kategorien'])}</div>

<div class="grid">
 <div class="card"><h2>Bivariate Karte — Lücke × Älterendichte</h2>
   {_svg(gj['features'])}
   <div class="legwrap">{_bivar_legend()}
     <div class="legtxt">Dunkel unten-rechts = <b>hohe Barrierefrei-Lücke UND hohe 65+-Dichte</b>
     = Priorität (dick umrandet). Achsen je in Terzilen. Zahl in der Fläche = Lücke-Score (0–100).</div>
   </div>
 </div>
 <div class="card"><h2>Ranking — Barrierefrei-Lücke-Score (Top 16)</h2>{_bars(a['districts'])}
   <div class="legtxt" style="margin-top:8px">● = Prioritätsbezirk · rechts: 65+-Dichte/km²</div>
 </div>
</div>

<div class="foot">
<b>Pipeline:</b> fetch (OSM Overpass + Eurostat) → analyze (geopandas, EPSG:25832;
Fuß-Catchment {a['walk_radius_m']} m ∖ Barriere-Zone {a['barrier_radius_m']} m) → dashboard.<br>
<b>Quellen:</b> Grenzen, Barrieren &amp; Ziele: OpenStreetMap contributors (ODbL) —
Stand Grenzen {stand_grenzen}, Barrieren {stand_bar}, Ziele {stand_ziel}.
Ältere: {q['aeltere'].get('source_label') or 'Eurostat'} ({q['aeltere'].get('source')},
Datensatz {q['aeltere'].get('dataset')}, geo {q['aeltere'].get('geo')}, 65+ = Summe {', '.join(q['aeltere'].get('altersgruppen', []))}),
Jahr {a['jahr']}, Anteil 65+ {pct65:.1f}%, Stand {stand_ae}.<br>
Barriere-Klassen: {', '.join(a['barriere_klassen'].keys())}. Score = (Fuß-Anteil − Rollstuhl-Anteil) × 100.<br>
OSM crowdsourced (Vollständigkeit nicht garantiert) · Luftlinie ≠ reale rollstuhltaugliche Route ·
illustrative Ältereverteilung · keine Kausalaussage.
</div>
</div></body></html>"""
    path = os.path.join(OUT, "dashboard.html")
    with open(path, "w", encoding="utf-8") as f:
        f.write(html)
    print(f"✓ Dashboard → {path}  ({os.path.getsize(path):,} B)")
    return path


if __name__ == "__main__":
    build()
