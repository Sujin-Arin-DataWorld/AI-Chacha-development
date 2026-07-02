"""
dashboard.py — Selbst-enthaltenes HTML-Dashboard (KEINE externen Abhaengigkeiten).

Rendert eine Choropleth-Karte der priorisierten Entsiegelungs-Kandidaten (Mainz)
als reines Inline-SVG. Kein Leaflet, kein CDN, kein JS-Framework — die HTML-Datei
laeuft offline (wichtig fuer Hackathon-Demo ohne Netz).

Eingaben: out/kandidaten_priorisiert.geojson, out/metrics.json, out/fetch_log.json
Ausgabe : out/dashboard.html
"""
from __future__ import annotations

import html
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
OUT = HERE / "out"

W, H, PAD = 900, 620, 30  # SVG-Viewport


def _load_json(name: str) -> dict:
    return json.loads((OUT / name).read_text(encoding="utf-8"))


def _ring_points(coords):
    """Ein Polygon-Ring (Liste [lon,lat,...]) -> Liste (lon,lat)."""
    return [(c[0], c[1]) for c in coords]


def _iter_rings(geom):
    """GeoJSON-Geometrie -> iterierbare Aussenringe (Polygon/MultiPolygon)."""
    t = geom["type"]
    if t == "Polygon":
        yield _ring_points(geom["coordinates"][0])
    elif t == "MultiPolygon":
        for poly in geom["coordinates"]:
            yield _ring_points(poly[0])


def build() -> Path:
    fc = _load_json("kandidaten_priorisiert.geojson")
    metrics = _load_json("metrics.json")
    fetch_log = _load_json("fetch_log.json")
    feats = fc["features"]
    if not feats:
        raise RuntimeError("Keine Features im GeoJSON — zuerst analyze.py ausfuehren.")

    # Bounding-Box ueber alle Ringe bestimmen (WGS84 lon/lat).
    xs, ys = [], []
    for f in feats:
        for ring in _iter_rings(f["geometry"]):
            for lon, lat in ring:
                xs.append(lon); ys.append(lat)
    minx, maxx, miny, maxy = min(xs), max(xs), min(ys), max(ys)
    spanx = (maxx - minx) or 1e-9
    spany = (maxy - miny) or 1e-9

    # Aspekt korrigieren (Laengengrad-Stauchung auf dieser Breite).
    import math
    lat_mid = (miny + maxy) / 2
    xscale = math.cos(math.radians(lat_mid))
    aspect = (spany) / (spanx * xscale)
    plot_w = W - 2 * PAD
    plot_h = H - 2 * PAD
    if aspect > plot_h / plot_w:
        draw_h = plot_h
        draw_w = plot_h / aspect
    else:
        draw_w = plot_w
        draw_h = plot_w * aspect

    def project(lon, lat):
        px = PAD + (lon - minx) / spanx * draw_w
        py = PAD + (maxy - lat) / spany * draw_h  # y invertiert
        return px, py

    # Score-basierte Farbskala (illustrativ) — Gelb -> Rot.
    scores = [f["properties"].get("score", 0) for f in feats]
    smax = max(scores) or 1.0

    def color(score):
        t = (score / smax) ** 0.5  # Wurzel-Skalierung fuer bessere Spreizung
        c0 = (255, 237, 160)       # hellgelb #ffeda0
        c1 = (189, 0, 38)          # dunkelrot #bd0026
        r = int(c0[0] + (c1[0] - c0[0]) * t)
        g = int(c0[1] + (c1[1] - c0[1]) * t)
        b = int(c0[2] + (c1[2] - c0[2]) * t)
        return f"#{r:02x}{g:02x}{b:02x}"

    # SVG-Polygone bauen.
    polys = []
    for f in feats:
        p = f["properties"]
        fill = color(p.get("score", 0))
        title = (f"Rang {p.get('rang')} | {p.get('nutzart')} "
                 f"({p.get('bez') or '—'}) | "
                 f"Flaeche {p.get('flaeche_m2', 0):,.0f} m2 | "
                 f"Kuehl-Defizit {p.get('kuehl_defizit', 0):.0%} | "
                 f"Score {p.get('score', 0):,.0f}")
        for ring in _iter_rings(f["geometry"]):
            pts = " ".join(f"{project(lon, lat)[0]:.1f},{project(lon, lat)[1]:.1f}"
                           for lon, lat in ring)
            polys.append(
                f'<polygon points="{pts}" fill="{fill}" fill-opacity="0.82" '
                f'stroke="#7f1d1d" stroke-width="0.4"><title>{html.escape(title)}</title></polygon>'
            )
    svg_polys = "\n".join(polys)

    # Top-10-Tabelle.
    top = sorted(feats, key=lambda f: f["properties"].get("score", 0), reverse=True)[:10]
    rows = []
    for f in top:
        p = f["properties"]
        rows.append(
            "<tr>"
            f"<td>{p.get('rang')}</td>"
            f"<td>{html.escape(str(p.get('nutzart')))}</td>"
            f"<td>{html.escape(str(p.get('bez') or '—'))}</td>"
            f"<td class='num'>{p.get('flaeche_m2', 0):,.0f}</td>"
            f"<td class='num'>{p.get('gruen_naehe_m2', 0):,.0f}</td>"
            f"<td class='num'>{p.get('kuehl_defizit', 0):.0%}</td>"
            f"<td class='num'><b>{p.get('score', 0):,.0f}</b></td>"
            "</tr>"
        )
    table_rows = "\n".join(rows)

    src = fetch_log.get("source", {})
    fetched_at = fetch_log.get("fetched_at", "?")
    puffer = metrics.get("nachbarschaft_puffer_m_illustrativ", "?")
    stand_obj = fetch_log.get("stand_timePosition", {}) or {}
    if stand_obj.get("min") and stand_obj.get("max"):
        stand = f"{stand_obj['min']} bis {stand_obj['max']} ({stand_obj.get('distinct', '?')} Fortfuehrungs-Daten)"
    else:
        stand = "?"
    features_geladen = fetch_log.get("features_total", 0)

    doc = f"""<!DOCTYPE html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Entsiegelungs-Potenzial — Mainz</title>
<style>
  :root {{ --ink:#1a1a1a; --muted:#555; --line:#e2e2e2; --accent:#bd0026; }}
  * {{ box-sizing:border-box; }}
  body {{ font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;
         color:var(--ink); margin:0; padding:24px; background:#fafafa; }}
  h1 {{ font-size:1.5rem; margin:0 0 4px; }}
  .sub {{ color:var(--muted); margin:0 0 18px; font-size:.9rem; }}
  .wrap {{ max-width:1100px; margin:0 auto; }}
  .cards {{ display:flex; flex-wrap:wrap; gap:12px; margin-bottom:18px; }}
  .card {{ background:#fff; border:1px solid var(--line); border-radius:10px;
          padding:12px 16px; min-width:160px; flex:1; }}
  .card .k {{ font-size:.72rem; color:var(--muted); text-transform:uppercase; letter-spacing:.03em; }}
  .card .v {{ font-size:1.35rem; font-weight:700; margin-top:2px; }}
  .grid {{ display:grid; grid-template-columns:1.3fr 1fr; gap:18px; align-items:start; }}
  @media (max-width:820px) {{ .grid {{ grid-template-columns:1fr; }} }}
  .panel {{ background:#fff; border:1px solid var(--line); border-radius:12px; padding:14px; }}
  svg {{ width:100%; height:auto; display:block; }}
  table {{ width:100%; border-collapse:collapse; font-size:.82rem; }}
  th,td {{ padding:6px 8px; border-bottom:1px solid var(--line); text-align:left; }}
  th {{ background:#f4f4f4; font-size:.72rem; text-transform:uppercase; letter-spacing:.02em; }}
  td.num, th.num {{ text-align:right; font-variant-numeric:tabular-nums; }}
  .legend {{ display:flex; align-items:center; gap:8px; margin-top:10px; font-size:.78rem; color:var(--muted); }}
  .bar {{ height:12px; width:220px; border-radius:6px;
          background:linear-gradient(90deg,#ffeda0,#feb24c,#f03b20,#bd0026); }}
  .note {{ font-size:.78rem; color:var(--muted); line-height:1.5; margin-top:16px;
           background:#fff8e1; border:1px solid #ffe082; border-radius:8px; padding:10px 12px; }}
  code {{ background:#eee; padding:1px 5px; border-radius:4px; font-size:.85em; }}
  footer {{ margin-top:20px; font-size:.72rem; color:var(--muted); }}
</style>
</head>
<body>
<div class="wrap">
  <h1>Entsiegelungs-Potenzial — Mainz</h1>
  <p class="sub">Priorisierung versiegelter Nutzungsflaechen nach fehlender kuehlender Gruen-Nachbarschaft.
     Datensatz: {html.escape(src.get('dataset','?'))}, Stand (timePosition) {html.escape(stand)}, Abruf {html.escape(fetched_at)}.</p>

  <div class="cards">
    <div class="card"><div class="k">Kandidaten (versiegelt)</div><div class="v">{metrics['kandidaten_gesamt']:,}</div></div>
    <div class="card"><div class="k">mit Score &gt; 0</div><div class="v">{metrics['kandidaten_mit_score']:,}</div></div>
    <div class="card"><div class="k">ohne Gruen in {puffer:.0f} m</div><div class="v">{metrics['kandidaten_ohne_gruen_naehe']:,}</div></div>
    <div class="card"><div class="k">Kandidatenflaeche</div><div class="v">{metrics['kandidatenflaeche_gesamt_m2']/10000:,.1f} ha</div></div>
  </div>

  <div class="grid">
    <div class="panel">
      <svg viewBox="0 0 {W} {H}" xmlns="http://www.w3.org/2000/svg" role="img"
           aria-label="Karte priorisierter Entsiegelungs-Kandidaten in Mainz">
        <rect x="0" y="0" width="{W}" height="{H}" fill="#f0f4f8"/>
        {svg_polys}
      </svg>
      <div class="legend"><span>niedriger Score</span><span class="bar"></span><span>hoher Score</span></div>
    </div>
    <div class="panel">
      <h2 style="font-size:1rem;margin:2px 0 10px;">Top-10 Kandidaten (Score)</h2>
      <table>
        <thead><tr>
          <th>#</th><th>Nutzungsart</th><th>Bezeichnung</th><th class="num">Flaeche m2</th>
          <th class="num">Gruen-Naehe m2</th><th class="num">Kuehl-Defizit</th><th class="num">Score</th>
        </tr></thead>
        <tbody>
        {table_rows}
        </tbody>
      </table>
    </div>
  </div>

  <div class="note">
    <b>Methodik &amp; Ehrlichkeitshinweise (oeffentliche Statistik):</b><br>
    Datenquelle: {html.escape(src.get('portal','?'))} — Datensatz
    <code>{html.escape(src.get('dataset','?'))}</code>, Antwort-CRS {html.escape(src.get('crs_response','?'))}.
    Analyse in EPSG:25832 (metrisch), Kartendarstellung in EPSG:4326.<br>
    <b>Klassifikation</b> aus der ALKIS-Nutzungsart: versiegelt (Kandidaten) vs. kuehlend/gruen
    (Referenz) — beides aus DERSELBEN realen Ebene, kein erfundener Hitze-Layer.<br>
    <b>Score</b> = Flaeche &times; Kuehl-Defizit, wobei
    Kuehl-Defizit = 1 &minus; min(1, Gruen-Flaeche im {puffer:.0f}-m-Puffer / eigene Flaeche).
    Der Puffer und die Klassifikation sind <b>illustrativ</b> (Planungsannahme, nicht amtlich kalibriert).<br>
    Der Score ist eine <b>Priorisierungs-Heuristik</b>, <b>keine</b> Messung einer Abkuehlungs-Wirkung
    und <b>keine</b> Kausalaussage. Mainz/Wiesbaden stellen keine offene amtliche Hitzezonen-Ebene bereit;
    das Hitze-Signal ist hier rein aus der Nutzung abgeleitet.
    Geheimhaltung ist nicht betroffen (Geodaten ohne Personenbezug).
  </div>

  <footer>
    Erzeugt aus Live-Open-Data ({features_geladen:,} Nutzungs-Features geladen).
    Lizenz der Rohdaten: {html.escape(src.get('lizenz','?'))}.
  </footer>
</div>
</body>
</html>"""

    out_path = OUT / "dashboard.html"
    out_path.write_text(doc, encoding="utf-8")
    print(f"== dashboard.py — {len(feats)} Kandidaten gerendert -> {out_path.relative_to(HERE)} "
          f"({out_path.stat().st_size:,} Bytes) ==")
    return out_path


if __name__ == "__main__":
    build()
