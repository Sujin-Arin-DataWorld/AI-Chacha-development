#!/usr/bin/env python3
"""dashboard — selbst-enthaltenes HTML (Choropleth + Behörden-Lookup), 0 externe Deps.

Kein Leaflet/CDN, kein Internet zum Anzeigen nötig: GeoJSON wird inline eingebettet,
die Karte als reines Inline-SVG gerendert (equirectangular-Projektion, lokal skaliert).
Öffnet offline. Passt zur Vorgabe „selbst-enthaltenes HTML, externe Abhängigkeiten 0".

Eingabe (out/): deckung.geojson · zustaendigkeit.geojson · erreichbarkeit.geojson
                analyze_meta.json · fetch_meta.json
Ausgabe : out/dashboard.html

Elemente:
  · Choropleth der Ortsbezirke nach Fußweg-Deckungsgrad (%) — Farbskala.
  · Behörden als Punkte + Fußweg-Puffer-Union als halbtransparente Fläche.
  · Adresse→Zuständigkeit-Lookup: Klick auf Ortsbezirk → Behörden-Liste dort.
  · Kennzahlen-Kacheln + Quelle/Stand/illustrativ-Hinweis (Ehrlichkeit).
"""
import argparse
import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))
OUT_DIR = os.path.join(HERE, "out")


def _load(out_dir, name):
    p = os.path.join(out_dir, name)
    with open(p, encoding="utf-8") as f:
        return json.load(f)


def _bounds(features):
    xs, ys = [], []

    def walk(coords):
        if not coords:
            return
        if isinstance(coords[0], (int, float)):
            xs.append(coords[0]); ys.append(coords[1])
        else:
            for c in coords:
                walk(c)
    for f in features:
        g = f.get("geometry") or {}
        walk(g.get("coordinates"))
    return min(xs), min(ys), max(xs), max(ys)


def _color(pct):
    """Deckungsgrad-% → Farbe (rot=Lücke … grün=gut). Feste Stufen, farbenblind-tauglich."""
    if pct >= 75:
        return "#1a7a3c"
    if pct >= 50:
        return "#7cb342"
    if pct >= 25:
        return "#fdd835"
    if pct > 0:
        return "#fb8c00"
    return "#c62828"


def build(out_dir=OUT_DIR):
    deckung = _load(out_dir, "deckung.geojson")
    zust = _load(out_dir, "zustaendigkeit.geojson")
    reach = _load(out_dir, "erreichbarkeit.geojson")
    ameta = _load(out_dir, "analyze_meta.json")
    try:
        fmeta = _load(out_dir, "fetch_meta.json")
    except FileNotFoundError:
        fmeta = {}

    minx, miny, maxx, maxy = _bounds(deckung["features"])
    W, H, PAD = 900, 760, 20
    sx = (W - 2 * PAD) / (maxx - minx)
    sy = (H - 2 * PAD) / (maxy - miny)
    s = min(sx, sy)

    def px(lon, lat):
        x = PAD + (lon - minx) * s
        y = H - PAD - (lat - miny) * s   # y invertieren (Nord oben)
        return round(x, 1), round(y, 1)

    def ring_to_path(ring):
        d = ""
        for i, (lon, lat) in enumerate(ring):
            x, y = px(lon, lat)
            d += ("M" if i == 0 else "L") + f"{x},{y}"
        return d + "Z"

    def geom_paths(geom):
        t = geom.get("type"); c = geom.get("coordinates")
        paths = []
        if t == "Polygon":
            for ring in c:
                paths.append(ring_to_path(ring))
        elif t == "MultiPolygon":
            for poly in c:
                for ring in poly:
                    paths.append(ring_to_path(ring))
        return paths

    # --- Ortsbezirks-Polygone (Choropleth) ---
    poly_svg = []
    for f in deckung["features"]:
        p = f["properties"]
        name = p.get("name")
        pct = p.get("deckung_prozent", 0) or 0
        col = _color(pct)
        for d in geom_paths(f["geometry"]):
            poly_svg.append(
                f'<path d="{d}" fill="{col}" fill-opacity="0.72" stroke="#37474f" '
                f'stroke-width="0.8" class="orts" data-name="{name}" '
                f'data-pct="{pct}" data-n="{p.get("behoerden_n",0)}" '
                f'data-km2="{p.get("flaeche_km2",0)}"><title>{name} — '
                f'{pct}% Fußweg-Deckung, {p.get("behoerden_n",0)} Behörden</title></path>')

    # --- Erreichbarkeits-Puffer (Union) ---
    reach_svg = []
    for f in reach["features"]:
        for d in geom_paths(f["geometry"]):
            reach_svg.append(
                f'<path d="{d}" fill="#1565c0" fill-opacity="0.12" '
                f'stroke="#1565c0" stroke-width="0.6" stroke-dasharray="3,2" '
                f'pointer-events="none"/>')

    # --- Behörden-Punkte ---
    beh_svg = []
    lookup = {}   # ortsbezirk -> [behörden]
    for f in zust["features"]:
        p = f["properties"]
        lon, lat = f["geometry"]["coordinates"]
        x, y = px(lon, lat)
        ob = p.get("ortsbezirk") or "(außerhalb)"
        lookup.setdefault(ob, []).append({
            "name": p.get("name"), "kind": p.get("kind"),
            "addr": p.get("addr")})
        beh_svg.append(
            f'<circle cx="{x}" cy="{y}" r="3.1" fill="#0d47a1" '
            f'stroke="#fff" stroke-width="0.7" class="beh"><title>'
            f'{p.get("name")} ({p.get("kind")}) · {ob}</title></circle>')

    params = ameta.get("params", {})
    walk_m = params.get("walk_m", 800)
    stand = ameta.get("stand_osm") or fmeta.get("ortsbezirke", {}).get("stand")
    city = fmeta.get("city", "Wiesbaden")

    tiles = [
        ("Ortsbezirke", ameta.get("n_ortsbezirke", "?")),
        ("Behörden (Punkte)", ameta.get("n_behoerden", "?")),
        ("Ø Fußweg-Deckung",
         f'{ameta.get("flaechengewichteter_deckungsgrad_prozent","?")} %'),
        ("Lücken-Ortsbezirke", len(ameta.get("luecken_ortsbezirke", []))),
        ("ohne eigene Behörde",
         len(ameta.get("ortsbezirke_ohne_eigene_behoerde", []))),
    ]
    tiles_html = "".join(
        f'<div class="tile"><div class="v">{v}</div><div class="k">{k}</div></div>'
        for k, v in tiles)

    legend = "".join(
        f'<span class="lg"><i style="background:{c}"></i>{lbl}</span>'
        for c, lbl in [("#c62828", "0 %"), ("#fb8c00", "1–24 %"),
                       ("#fdd835", "25–49 %"), ("#7cb342", "50–74 %"),
                       ("#1a7a3c", "≥75 %")])

    lookup_json = json.dumps(lookup, ensure_ascii=False)

    html = f"""<!doctype html>
<html lang="de"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Zuständigkeitsfinder + Erreichbarkeit — {city}</title>
<style>
  :root {{ --bg:#f4f6f8; --card:#fff; --ink:#1a2733; --mut:#5f7381; --line:#d9e0e6; }}
  * {{ box-sizing:border-box; }}
  body {{ margin:0; font:15px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;
         background:var(--bg); color:var(--ink); }}
  header {{ padding:20px 24px 8px; }}
  h1 {{ font-size:21px; margin:0 0 4px; }}
  .sub {{ color:var(--mut); font-size:13px; }}
  .wrap {{ display:grid; grid-template-columns: 1fr 340px; gap:18px;
           padding:12px 24px 28px; align-items:start; }}
  @media (max-width:900px) {{ .wrap {{ grid-template-columns:1fr; }} }}
  .card {{ background:var(--card); border:1px solid var(--line); border-radius:12px;
           padding:14px; }}
  .tiles {{ display:flex; flex-wrap:wrap; gap:10px; padding:0 24px 4px; }}
  .tile {{ background:var(--card); border:1px solid var(--line); border-radius:10px;
           padding:10px 14px; min-width:120px; }}
  .tile .v {{ font-size:22px; font-weight:700; }}
  .tile .k {{ font-size:12px; color:var(--mut); }}
  svg {{ width:100%; height:auto; display:block; }}
  .orts {{ cursor:pointer; transition:fill-opacity .12s; }}
  .orts:hover {{ fill-opacity:0.95; }}
  .orts.sel {{ stroke:#000; stroke-width:2.2; }}
  .legend {{ margin-top:8px; font-size:12px; color:var(--mut); display:flex;
             flex-wrap:wrap; gap:12px; }}
  .lg {{ display:inline-flex; align-items:center; gap:5px; }}
  .lg i {{ width:13px; height:13px; border-radius:3px; display:inline-block; }}
  #panel h2 {{ font-size:15px; margin:0 0 8px; }}
  #picked {{ font-weight:700; }}
  ul {{ margin:8px 0 0; padding-left:0; list-style:none; }}
  li {{ padding:7px 9px; border:1px solid var(--line); border-radius:8px;
        margin-bottom:6px; font-size:13px; }}
  li .kind {{ color:var(--mut); font-size:11px; text-transform:uppercase; }}
  .foot {{ padding:0 24px 26px; color:var(--mut); font-size:12px; max-width:900px; }}
  .flag {{ background:#fff8e1; border:1px solid #ffe082; color:#7a5b00;
           padding:8px 11px; border-radius:8px; margin-top:8px; }}
  code {{ background:#eef2f5; padding:1px 5px; border-radius:4px; }}
</style></head>
<body>
<header>
  <h1>Zuständigkeitsfinder + Erreichbarkeit — {city}</h1>
  <div class="sub">Ortsbezirke (point-in-polygon) · Behörden · Fußweg-Puffer
    {walk_m} m (illustrativ) · Stand OSM {stand}</div>
</header>
<div class="tiles">{tiles_html}</div>
<div class="wrap">
  <div class="card">
    <svg viewBox="0 0 {W} {H}" role="img" aria-label="Choropleth Fußweg-Deckung je Ortsbezirk">
      <g id="reach">{''.join(reach_svg)}</g>
      <g id="polys">{''.join(poly_svg)}</g>
      <g id="beh">{''.join(beh_svg)}</g>
    </svg>
    <div class="legend"><b>Fußweg-Deckung:</b>{legend}
      <span class="lg"><i style="background:#0d47a1;border-radius:50%"></i>Behörde</span>
      <span class="lg"><i style="background:#1565c0;opacity:.3"></i>Fußweg-Puffer</span>
    </div>
  </div>
  <div class="card" id="panel">
    <h2>Zuständigkeit-Lookup</h2>
    <div class="sub">Klick auf einen Ortsbezirk in der Karte.</div>
    <div id="picked" style="margin-top:8px;">— kein Ortsbezirk gewählt —</div>
    <div id="meta" class="sub"></div>
    <ul id="list"></ul>
  </div>
</div>
<div class="foot">
  <b>Quelle:</b> OpenStreetMap contributors (ODbL), via Overpass API · <b>Stand:</b> {stand}
  · Projektion Analyse EPSG:25832, Karte WGS84.
  <div class="flag"><b>illustrativ / Hinweis:</b> Der Fußweg-Puffer ist eine
   <b>Luftlinie</b> ({walk_m} m ≈ 10 min), <b>kein Straßennetz-Routing</b> — er
   überschätzt die reale Erreichbarkeit. Ortsbezirks-Grenzen und Behörden-Standorte
   stammen aus OpenStreetMap (crowdsourced, keine Vollständigkeitsgarantie, kein
   amtliches Verzeichnis). Kennzahlen beschreiben Standorte, kein Kausalzusammenhang.
   Bei kleinen Fallzahlen ist Geheimhaltung (n&lt;3) hier nicht betroffen, da keine
   personenbezogenen Werte dargestellt werden.</div>
</div>
<script>
  const LOOKUP = {lookup_json};
  const list = document.getElementById('list');
  const picked = document.getElementById('picked');
  const metaEl = document.getElementById('meta');
  let selected = null;
  document.querySelectorAll('.orts').forEach(el => {{
    el.addEventListener('click', () => {{
      if (selected) selected.classList.remove('sel');
      el.classList.add('sel'); selected = el;
      const name = el.dataset.name;
      picked.textContent = name;
      metaEl.textContent = el.dataset.pct + '% Fußweg-Deckung · '
        + el.dataset.n + ' Behörden · ' + el.dataset.km2 + ' km²';
      const items = (LOOKUP[name] || []);
      list.innerHTML = items.length
        ? items.map(b => '<li><div>'+ (b.name||'(ohne Name)') +'</div>'
            + '<div class="kind">'+ (b.kind||'') + (b.addr? ' · '+b.addr : '') +'</div></li>').join('')
        : '<li>Keine Behörde in diesem Ortsbezirk (OSM).</li>';
    }});
  }});
</script>
</body></html>"""

    out = os.path.join(out_dir, "dashboard.html")
    with open(out, "w", encoding="utf-8") as f:
        f.write(html)
    print(f"✓ {out}  ({os.path.getsize(out):,} B)")
    return out


def _cmd(argv=None):
    ap = argparse.ArgumentParser(description="Zuständigkeitsfinder — HTML-Dashboard")
    ap.add_argument("--out", default=OUT_DIR)
    a = ap.parse_args(argv)
    build(out_dir=a.out)


if __name__ == "__main__":
    _cmd()
