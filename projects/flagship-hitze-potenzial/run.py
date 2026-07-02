"""
run.py — Ein-Klick-Pipeline: fetch -> analyze -> dashboard.

Ablauf:
  1. fetch.py     : reale WFS-Layer (Herne Klimafolgenanpassung) live laden
  2. analyze.py   : raeumliche Priorisierung (geopandas, EPSG:25832)
  3. dashboard.py : selbst-enthaltenes HTML (out/dashboard.html)

Aufruf:
  .venv/bin/python run.py            # alles
  .venv/bin/python run.py --skip-fetch   # vorhandene Rohdaten wiederverwenden
"""
from __future__ import annotations

import sys
import time
from pathlib import Path

import fetch
import analyze
import dashboard

HERE = Path(__file__).resolve().parent


def main() -> int:
    skip_fetch = "--skip-fetch" in sys.argv
    t0 = time.time()

    print("################ HITZE-POTENZIAL PIPELINE ################")
    if skip_fetch and (HERE / "out" / "raw" / "verkehrsflaechen.geojson").exists():
        print("[1/3] fetch  : uebersprungen (--skip-fetch, nutze out/raw/*)")
    else:
        print("[1/3] fetch  : reale Open-Data laden ...")
        fetch.main()

    print("[2/3] analyze: raeumliche Analyse ...")
    metrics = analyze.analyze()

    print("[3/3] dashboard: HTML erzeugen ...")
    html_path = dashboard.build()

    dt = time.time() - t0
    print("################ FERTIG ################")
    print(f"Dashboard : {html_path}")
    print(f"Kandidaten in Hitze-Naehe: {metrics['kandidaten_in_hitze_naehe']} / {metrics['kandidaten_gesamt']}")
    print(f"Laufzeit  : {dt:.1f}s")
    if not html_path.exists() or html_path.stat().st_size < 1000:
        print("[FEHLER] dashboard.html fehlt oder ist zu klein.", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
