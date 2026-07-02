#!/usr/bin/env python3
"""run — Ein-Kommando-Pipeline: fetch → analyze → dashboard.

    python run.py [--city Wiesbaden] [--walk-m 800] [--skip-fetch]

--skip-fetch : überspringt den Netzaufruf und nutzt vorhandene out/*.geojson
               (nützlich offline oder bei Overpass-429). analyze+dashboard laufen
               dann auf den bereits geholten Rohdaten.

Erzeugt out/dashboard.html aus echten OpenStreetMap-Daten (via Overpass).
Am Ende wird eine Kurzbilanz der Kennzahlen gedruckt (Ehrlichkeit: illustrativ-Flag).
"""
import argparse
import os
import sys

import fetch
import analyze
import dashboard

HERE = os.path.dirname(os.path.abspath(__file__))
OUT_DIR = os.path.join(HERE, "out")


def main(argv=None):
    ap = argparse.ArgumentParser(description="Zuständigkeitsfinder — komplette Pipeline")
    ap.add_argument("--city", default=fetch.DEFAULT_CITY)
    ap.add_argument("--walk-m", type=int, default=analyze.DEFAULT_WALK_M,
                    help="Fußweg-Radius in Metern (illustrativ, Luftlinie)")
    ap.add_argument("--out", default=OUT_DIR)
    ap.add_argument("--skip-fetch", action="store_true",
                    help="Netzaufruf überspringen, vorhandene out/*.geojson nutzen")
    a = ap.parse_args(argv)

    print("=" * 64)
    print(f" Zuständigkeitsfinder + Erreichbarkeit — {a.city}")
    print("=" * 64)

    if a.skip_fetch:
        need = ["ortsbezirke.geojson", "behoerden.geojson"]
        missing = [n for n in need if not os.path.exists(os.path.join(a.out, n))]
        if missing:
            print(f"✗ --skip-fetch, aber es fehlen: {missing}. Erst ohne "
                  f"--skip-fetch laufen lassen.", file=sys.stderr)
            return 2
        print("· fetch übersprungen (--skip-fetch), nutze vorhandene Rohdaten.")
    else:
        fetch.run(city=a.city, out_dir=a.out)

    print("-" * 64)
    ameta = analyze.run(out_dir=a.out, walk_m=a.walk_m)
    print("-" * 64)
    html = dashboard.build(out_dir=a.out)

    print("=" * 64)
    print(" FERTIG — Kurzbilanz")
    print(f"   Ortsbezirke:               {ameta['n_ortsbezirke']}")
    print(f"   Behörden (zugeordnet):     {ameta['n_behoerden_zugeordnet']}"
          f"/{ameta['n_behoerden']}")
    print(f"   Ø Fußweg-Deckung:          "
          f"{ameta['flaechengewichteter_deckungsgrad_prozent']} % (illustrativ)")
    print(f"   Lücken-Ortsbezirke:        {len(ameta['luecken_ortsbezirke'])}")
    print(f"   ohne eigene Behörde:       "
          f"{len(ameta['ortsbezirke_ohne_eigene_behoerde'])}")
    print(f"   Stand (OSM):               {ameta.get('stand_osm')}")
    print(f"   Dashboard:                 {html}")
    print("=" * 64)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
