#!/usr/bin/env python3
"""dashboard — Selbstenthaltendes HTML-Lagebild (Inline-SVG, 0 externe Deps).

Eingang: out/analysis.json + out/districts_scored.geojson (aus analyze.py).
        + data/haltestellen.geojson (Punkte für die Karten-Overlay).
Ausgang: out/dashboard.html — eine Datei, offline lauffähig, kein CDN/JS-Framework.

Karte: Choroplethe der 26 Ortsbezirke nach ÖPNV-Schattenanteil (600 m), mit den
echten Haltestellen-Punkten als Overlay (man SIEHT die Lücken). WGS84 → SVG per
equirektangularer Projektion mit cos(lat)-Korrektur. Grün/Gelb/Rot nach Schatten.
Dazu: KPI-Kacheln, Hotspot-Ranking (Schatten × Dichte × Kfz), Quellen/Stand/Methodik.

Ehrlichkeit: illustrative Einwohnerverteilung, Luftlinien-Näherung, NUTS2-Kfz-Kontext
und "keine Kausalaussage" stehen sichtbar im Dashboard (nicht nur im Code).
"""
import json
import math
import os

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "out")
DATA = os.path.join(HERE, "data")

AMPEL_FILL = {"gruen": "#2e9e5b", "gelb": "#e6a417", "rot": "#d1495b"}
AMPEL_LABEL = {"gruen": "gut erschlossen", "gelb": "teilweise", "rot": "Schatten"}


def _iter_polys(geom):
    """GeoJSON-Geometrie → Liste von Außenringen [[lon,lat],…] (Polygon/MultiPolygon)."""
    t = geom["type"]
    if t == "Polygon":
        return [geom["coordinates"][0]]
    if t == "MultiPolygon":
        return [poly[0] for poly in geom["coordinates"]]
    return []


def _svg(features, stops):
    """Schatten-Choroplethe + Haltestellen-Overlay als Inline-SVG."""
    all_pts = [pt for f in features for ring in _iter_polys(f["geometry"]) for pt in ring]
    lons = [p[0] for p in all_pts]
    lats = [p[1] for p in all_pts]
    minx, maxx, miny, maxy = min(lons), max(lons), min(lats), max(lats)
    lat0 = math.radians((miny + maxy) / 2)
    kx = math.cos(lat0)                       # Längengrad-Stauchung in Breite lat0
    W, H, pad = 760, 580, 24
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
        score = p.get("schatten_600m")
        rings_px = []
        biggest = None
        biggest_area = -1
        for ring in _iter_polys(f["geometry"]):
            pts = [prj(lo, la) for lo, la in ring]
            rings_px.append(pts)
            a = abs(sum(pts[i][0] * pts[i + 1][1] - pts[i + 1][0] * pts[i][1]
                        for i in range(len(pts) - 1))) / 2
            if a > biggest_area:
                biggest_area, biggest = a, pts
        for pts in rings_px:
            d = " ".join(f"{x:.1f},{y:.1f}" for x, y in pts)
            parts.append(f'<polygon points="{d}" fill="{fill}" fill-opacity="0.78" '
                         f'stroke="#fff" stroke-width="1"/>')
        if biggest and biggest_area > 220 and score is not None:
            cx = sum(x for x, _ in biggest) / len(biggest)
            cy = sum(y for _, y in biggest) / len(biggest)
            nm = (p.get("name") or "")[:13]
            labels.append(
                f'<text x="{cx:.0f}" y="{cy-2:.0f}" text-anchor="middle" '
                f'font-size="9.5" font-weight="600" fill="#12232e" '
                f'style="paint-order:stroke;stroke:#fff;stroke-width:2.4px">{nm}</text>'
                f'<text x="{cx:.0f}" y="{cy+9:.0f}" text-anchor="middle" font-size="9" '
                f'fill="#12232e" style="paint-order:stroke;stroke:#fff;stroke-width:2.4px">'
                f'{score*100:.0f}%</text>')
    # Haltestellen-Overlay: kleine Punkte (man sieht, wo KEINE sind = Schatten).
    dots = []
    for s in stops:
        g = s.get("geometry")
        if g and g.get("type") == "Point" and g.get("coordinates"):
            lo, la = g["coordinates"]
            if minx <= lo <= maxx and miny <= la <= maxy:
                x, y = prj(lo, la)
                dots.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="1.5" '
                            f'fill="#12232e" fill-opacity="0.55"/>')
    legend = (
        '<g font-size="11" fill="#3a4652">'
        f'<rect x="{pad}" y="{H-38}" width="12" height="12" fill="{AMPEL_FILL["gruen"]}"/>'
        f'<text x="{pad+16}" y="{H-28}">erschlossen &lt;20 %</text>'
        f'<rect x="{pad+140}" y="{H-38}" width="12" height="12" fill="{AMPEL_FILL["gelb"]}"/>'
        f'<text x="{pad+156}" y="{H-28}">teilw. 20–50 %</text>'
        f'<rect x="{pad+280}" y="{H-38}" width="12" height="12" fill="{AMPEL_FILL["rot"]}"/>'
        f'<text x="{pad+296}" y="{H-28}">Schatten &gt;50 %</text>'
        f'<circle cx="{pad+6}" cy="{H-12}" r="1.8" fill="#12232e"/>'
        f'<text x="{pad+16}" y="{H-8}">· Haltestelle (public_transport=platform)</text>'
        '</g>')
    return (f'<svg viewBox="0 0 {W} {H}" width="100%" style="max-width:760px" '
            f'xmlns="http://www.w3.org/2000/svg">{"".join(parts)}{"".join(dots)}'
            f'{"".join(labels)}{legend}</svg>')


def _bars(districts):
    rows = []
    for r in districts:                       # bereits nach Hotspot-Score sortiert
        w = r["hotspot_score"]
        col = AMPEL_FILL[r["ampel"]]
        rows.append(
            f'<div class="bar-row"><span class="bar-name">{r["name"]}</span>'
            f'<span class="bar-track"><span class="bar-fill" '
            f'style="width:{w:.0f}%;background:{col}"></span></span>'
            f'<span class="bar-val">{w:.0f}</span>'
            f'<span class="bar-cat">Schatten {r["schatten_600m"]*100:.0f}%</span></div>')
    return "".join(rows)


def build():
    a = json.load(open(os.path.join(OUT, "analysis.json"), encoding="utf-8"))
    gj = json.load(open(os.path.join(OUT, "districts_scored.geojson"), encoding="utf-8"))
    hp = os.path.join(DATA, "haltestellen.geojson")
    stops = json.load(open(hp, encoding="utf-8"))["features"] if os.path.exists(hp) else []
    q = a["quellen"]
    stand_grenzen = q["grenzen"].get("stand")
    stand_hal = q["haltestellen"].get("stand")
    stand_kfz = q["kfz"].get("stand")
    stand_ew = q["einwohner"].get("stand")
    ew_jahr = a["einwohner_jahr"]

    html = f"""<!doctype html><html lang="de"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>ÖPNV-Schattenkarte Wiesbaden — Haltestellen-Lücken × Vulnerabilität</title>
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
<h1>ÖPNV-Schattenkarte Wiesbaden</h1>
<div class="sub">Haltestellen-Einzugsbereich ({a['catch_far_m']} m Luftlinie) je Ortsbezirk ·
Schatten = Fläche ohne Haltestelle in Gehnähe · Hotspot = Schatten × Dichte × Motorisierung ·
{a['n_ortsbezirke']} Ortsbezirke, {a['n_haltestellen']:,} Haltestellen</div>

<div class="kpis">
 <div class="kpi"><div class="n">{a['schatten_600m_gewichtet']*100:.0f}%</div><div class="l">Ø Schattenanteil (einwohnergew., {a['catch_far_m']} m)</div></div>
 <div class="kpi"><div class="n">{a['ampel_counts'].get('rot',0)}</div><div class="l">Ortsbezirke im Schatten (rot &gt;50 %)</div></div>
 <div class="kpi"><div class="n">{a['einwohner_im_schatten']:,}</div><div class="l">Einwohner im Schatten (geschätzt)</div></div>
 <div class="kpi"><div class="n">{a['worst']['name']}</div><div class="l">Top-Hotspot (Score {a['worst']['score']:.0f}, Schatten {a['worst']['schatten']*100:.0f}%)</div></div>
</div>

<div class="note">⚠ Methodenhinweis: Einzugsbereich als <b>Luftlinien-Puffer</b> ({a['catch_near_m']}/{a['catch_far_m']} m),
kein Fahrplan/Takt und keine Netz-Isochrone (Bedienhäufigkeit bleibt außen vor). Einwohner je Ortsbezirk sind
<b>flächenproportional geschätzt</b> (amtliche Quelle liefert nur die Stadtsumme). Der Pkw-Bestand liegt nur auf
<b>NUTS2-Ebene</b> vor ({a['pkw_je_1000ew']}/1000 EW, {a['pkw_jahr']}) und wirkt als regionaler Kontext-Multiplikator
(kein Bezirkswert). Werte sind <b>illustrativ</b>, ein Lagebild räumlicher ÖPNV-Nähe — <b>keine Kausalaussage</b>.</div>

<div class="chips">
 <span class="chip"><b>{a['n_haltestellen']:,}</b> Haltestellen (OSM platform)</span>
 <span class="chip"><b>{a['stadt_dichte_ew_km2']:.0f}</b> EW/km² Stadtdichte</span>
 <span class="chip"><b>{a['pkw_je_1000ew']}</b> Pkw/1000 EW (NUTS2 {a['pkw_jahr']})</span>
 <span class="chip">Kfz-Gewicht <b>{a['kfz_gewicht']:.2f}</b> (vs. DE-Ref {a['kfz_referenz_de']:.0f})</span>
 <span class="chip"><b>{a['einwohner_stadt']:,}</b> Einwohner ({ew_jahr})</span>
</div>

<div class="grid">
 <div class="card"><h2>Karte — ÖPNV-Schatten je Ortsbezirk (+ Haltestellen)</h2>{_svg(gj['features'], stops)}</div>
 <div class="card"><h2>Hotspot-Ranking — Schatten × Dichte × Motorisierung</h2>{_bars(a['districts'])}</div>
</div>

<div class="foot">
<b>Pipeline:</b> fetch (OSM Overpass + Eurostat) → analyze (geopandas, EPSG:25832, {a['catch_near_m']}/{a['catch_far_m']} m-Catchment) → dashboard.<br>
<b>Quellen:</b> Grenzen &amp; Haltestellen: OpenStreetMap contributors (ODbL), Stand Grenzen {stand_grenzen}, Haltestellen {stand_hal}.
Pkw-Bestand: {q['kfz'].get('source_label') or 'Eurostat'} ({q['kfz'].get('source')}, Datensatz {q['kfz'].get('dataset')}, geo {q['kfz'].get('geo')}), Jahr {q['kfz'].get('jahr')}, Stand {stand_kfz}.
Einwohner: {q['einwohner'].get('source_label') or 'Eurostat'} ({q['einwohner'].get('source')}, Datensatz {q['einwohner'].get('dataset')}, geo {q['einwohner'].get('geo')}), Jahr {ew_jahr}, Stand {stand_ew}.<br>
Schatten = Bezirksfläche außerhalb des {a['catch_far_m']}-m-Haltestellen-Catchments. Hotspot-Score = Schatten × Dichte-Gewicht × Kfz-Gewicht, auf 0–100 skaliert.<br>
Illustrative Einwohnerverteilung · Luftlinie ≠ reale Gehzeit · Puffer ≠ Fahrplan/Takt · Pkw nur NUTS2 (Kontext) · keine Kausalaussage · OSM crowdsourced (Vollständigkeit nicht garantiert).
</div>
</div></body></html>"""
    path = os.path.join(OUT, "dashboard.html")
    with open(path, "w", encoding="utf-8") as f:
        f.write(html)
    print(f"✓ Dashboard → {path}  ({os.path.getsize(path):,} B)")
    return path


if __name__ == "__main__":
    build()
