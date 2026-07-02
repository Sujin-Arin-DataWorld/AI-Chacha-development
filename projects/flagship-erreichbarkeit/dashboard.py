#!/usr/bin/env python3
"""dashboard — Selbstenthaltendes HTML-Lagebild (Inline-SVG-Choroplethe, 0 externe Deps).

Eingang: out/analysis.json + out/districts_scored.geojson (aus analyze.py).
Ausgang: out/dashboard.html — eine Datei, offline lauffähig, kein CDN/JS-Framework.

Karte: Ampel-Choroplethe der 26 Ortsbezirke (echte OSM-Geometrie, WGS84 → SVG per
equirektangularer Projektion mit lat-Korrektur). Grün/Gelb/Rot nach Defizit-Score.
Dazu: KPI-Kacheln, Ranking-Balken, POI-Zähler, Quellen/Stand/Methodik-Fußnote.

Ehrlichkeit: illustrative Einwohner-Verteilung + Luftlinien-Näherung werden sichtbar
im Dashboard vermerkt (nicht nur im Code). Quelle & Stand je Layer stehen im Footer.
"""
import json
import math
import os

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "out")

AMPEL_FILL = {"gruen": "#2e9e5b", "gelb": "#e6a417", "rot": "#d1495b"}
AMPEL_LABEL = {"gruen": "gut versorgt", "gelb": "teilweise", "rot": "Defizit"}


def _iter_polys(geom):
    """GeoJSON-Geometrie → Liste von Außenringen [[lon,lat],…] (Polygon/MultiPolygon)."""
    t = geom["type"]
    if t == "Polygon":
        return [geom["coordinates"][0]]
    if t == "MultiPolygon":
        return [poly[0] for poly in geom["coordinates"]]
    return []


def _svg(features):
    """Ampel-Choroplethe als Inline-SVG. Equirektangular mit cos(lat)-Korrektur."""
    all_pts = [pt for f in features for ring in _iter_polys(f["geometry"]) for pt in ring]
    lons = [p[0] for p in all_pts]
    lats = [p[1] for p in all_pts]
    minx, maxx, miny, maxy = min(lons), max(lons), min(lats), max(lats)
    lat0 = math.radians((miny + maxy) / 2)
    kx = math.cos(lat0)                       # Längengrad-Stauchung in Breite lat0
    W, H, pad = 760, 560, 24
    span_x = (maxx - minx) * kx
    span_y = (maxy - miny)
    scale = min((W - 2 * pad) / span_x, (H - 2 * pad) / span_y)
    ox = (W - span_x * scale) / 2
    oy = (H - span_y * scale) / 2

    def prj(lon, lat):
        x = ox + (lon - minx) * kx * scale
        y = oy + (maxy - lat) * scale         # lat invertiert (Norden oben)
        return x, y

    parts = []
    labels = []
    for f in features:
        p = f["properties"]
        fill = AMPEL_FILL.get(p.get("ampel"), "#ccc")
        score = p.get("defizit_score")
        rings_px = []
        biggest = None
        biggest_area = -1
        for ring in _iter_polys(f["geometry"]):
            pts = [prj(lo, la) for lo, la in ring]
            rings_px.append(pts)
            # Fläche (px) grob für Label-Platzierung (größtes Teilpolygon).
            a = abs(sum(pts[i][0] * pts[i + 1][1] - pts[i + 1][0] * pts[i][1]
                        for i in range(len(pts) - 1))) / 2
            if a > biggest_area:
                biggest_area, biggest = a, pts
        for pts in rings_px:
            d = " ".join(f"{x:.1f},{y:.1f}" for x, y in pts)
            parts.append(f'<polygon points="{d}" fill="{fill}" fill-opacity="0.82" '
                         f'stroke="#fff" stroke-width="1"/>')
        if biggest and biggest_area > 220:     # nur größere Flächen beschriften
            cx = sum(x for x, _ in biggest) / len(biggest)
            cy = sum(y for _, y in biggest) / len(biggest)
            nm = (p.get("name") or "")[:13]
            labels.append(
                f'<text x="{cx:.0f}" y="{cy-2:.0f}" text-anchor="middle" '
                f'font-size="9.5" font-weight="600" fill="#12232e" '
                f'style="paint-order:stroke;stroke:#fff;stroke-width:2.4px">{nm}</text>'
                f'<text x="{cx:.0f}" y="{cy+9:.0f}" text-anchor="middle" font-size="9" '
                f'fill="#12232e" style="paint-order:stroke;stroke:#fff;stroke-width:2.4px">'
                f'{score:.0f}</text>')
    legend = (
        '<g font-size="11" fill="#3a4652">'
        f'<rect x="{pad}" y="{H-20}" width="12" height="12" fill="{AMPEL_FILL["gruen"]}"/>'
        f'<text x="{pad+16}" y="{H-10}">gut &lt;20</text>'
        f'<rect x="{pad+90}" y="{H-20}" width="12" height="12" fill="{AMPEL_FILL["gelb"]}"/>'
        f'<text x="{pad+106}" y="{H-10}">teilw. 20–50</text>'
        f'<rect x="{pad+210}" y="{H-20}" width="12" height="12" fill="{AMPEL_FILL["rot"]}"/>'
        f'<text x="{pad+226}" y="{H-10}">Defizit &gt;50</text>'
        '</g>')
    return (f'<svg viewBox="0 0 {W} {H}" width="100%" style="max-width:760px" '
            f'xmlns="http://www.w3.org/2000/svg">{"".join(parts)}{"".join(labels)}{legend}</svg>')


def _bars(districts):
    rows = []
    for r in districts:                       # bereits nach Score absteigend sortiert
        w = r["defizit_score"]
        col = AMPEL_FILL[r["ampel"]]
        rows.append(
            f'<div class="bar-row"><span class="bar-name">{r["name"]}</span>'
            f'<span class="bar-track"><span class="bar-fill" '
            f'style="width:{w:.0f}%;background:{col}"></span></span>'
            f'<span class="bar-val">{w:.0f}</span>'
            f'<span class="bar-cat">{r["schwaechste_kategorie"]}</span></div>')
    return "".join(rows)


def _poi_chips(poi_counts):
    return "".join(
        f'<span class="chip"><b>{v:,}</b> {k}</span>' for k, v in poi_counts.items())


def build():
    a = json.load(open(os.path.join(OUT, "analysis.json"), encoding="utf-8"))
    gj = json.load(open(os.path.join(OUT, "districts_scored.geojson"), encoding="utf-8"))
    q = a["quellen"]
    stand_grenzen = q["grenzen"].get("stand")
    stand_poi = q["poi"].get("stand")
    stand_ew = q["einwohner"].get("stand")
    ew_jahr = a["einwohner_jahr"]

    html = f"""<!doctype html><html lang="de"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>15-Minuten-Erreichbarkeit — Defizitkarte Wiesbaden</title>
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
 .chips{{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px}}
 .chip{{background:#eef2f6;border-radius:20px;padding:4px 11px;font-size:12px;color:#3a4652}}
 .bar-row{{display:flex;align-items:center;gap:9px;margin:5px 0;font-size:12.5px}}
 .bar-name{{width:150px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}}
 .bar-track{{flex:1;background:#eef1f4;border-radius:6px;height:14px;overflow:hidden}}
 .bar-fill{{display:block;height:100%}}
 .bar-val{{width:30px;text-align:right;font-variant-numeric:tabular-nums;font-weight:700}}
 .bar-cat{{width:110px;text-align:right;color:#66727f;font-size:11px}}
 .note{{background:#fff8e9;border:1px solid #f0e0b8;border-radius:10px;padding:11px 14px;font-size:12.5px;color:#6a5a20;margin-bottom:16px}}
 .foot{{color:#8a93a0;font-size:11.5px;line-height:1.6}}
</style></head><body><div class="wrap">
<h1>15-Minuten-Erreichbarkeit — Defizitkarte Wiesbaden</h1>
<div class="sub">Nahversorgung im Gehradius ({a['walk_radius_m']} m Luftlinie) je Ortsbezirk ·
Ampel nach mittlerem Versorgungsdefizit · {a['n_ortsbezirke']} Ortsbezirke</div>

<div class="kpis">
 <div class="kpi"><div class="n">{a['stadt_defizit_gewichtet']:.0f}</div><div class="l">Stadt-Defizit-Score (einwohnergew.)</div></div>
 <div class="kpi"><div class="n">{a['ampel_counts'].get('rot',0)}</div><div class="l">Ortsbezirke mit Defizit (rot)</div></div>
 <div class="kpi"><div class="n">{a['einwohner_in_rot']:,}</div><div class="l">Einwohner in roten Bezirken (geschätzt)</div></div>
 <div class="kpi"><div class="n">{a['worst']['name']}</div><div class="l">größtes Defizit ({a['worst']['score']:.0f}, {a['worst']['kategorie']})</div></div>
</div>

<div class="note">⚠ Methodenhinweis: Erreichbarkeit als <b>Luftlinien-Puffer</b> ({a['walk_radius_m']} m),
kein Straßennetz-Isochrone. Einwohner je Ortsbezirk sind <b>flächenproportional geschätzt</b>
(amtliche Quelle liefert nur die Stadtsumme). Werte sind ein <b>Lagebild</b> der POI-Nähe —
keine Kausalaussage.</div>

<div class="chips">{_poi_chips(a['poi_counts'])}</div>

<div class="grid">
 <div class="card"><h2>Karte — Versorgungsdefizit je Ortsbezirk (Ampel)</h2>{_svg(gj['features'])}</div>
 <div class="card"><h2>Ranking — Defizit-Score (0 = alles im Gehradius)</h2>{_bars(a['districts'])}</div>
</div>

<div class="foot">
<b>Pipeline:</b> fetch (OSM Overpass + Eurostat) → analyze (geopandas, EPSG:25832, {a['walk_radius_m']} m-Puffer) → dashboard.<br>
<b>Quellen:</b> Grenzen &amp; POI: OpenStreetMap contributors (ODbL), Stand Grenzen {stand_grenzen}, POI {stand_poi}.
Einwohner: {q['einwohner'].get('source_label') or 'Eurostat'} ({q['einwohner'].get('source')}, Datensatz {q['einwohner'].get('dataset')}, geo {q['einwohner'].get('geo')}), Jahr {ew_jahr}, Stand {stand_ew}.<br>
POI-Kategorien (15-Minuten-Stadt): {', '.join(a['kategorien'])}. Defizit-Score = mittlerer ungedeckter Flächenanteil über alle Kategorien.<br>
Illustrative Einwohnerverteilung · Luftlinie ≠ reale Gehzeit · keine Kausalaussage · OSM crowdsourced (Vollständigkeit nicht garantiert).
</div>
</div></body></html>"""
    path = os.path.join(OUT, "dashboard.html")
    with open(path, "w", encoding="utf-8") as f:
        f.write(html)
    print(f"✓ Dashboard → {path}  ({os.path.getsize(path):,} B)")
    return path


if __name__ == "__main__":
    build()
