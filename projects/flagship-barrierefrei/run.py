#!/usr/bin/env python3
"""run — Ein-Knopf-Pipeline: fetch → analyze → dashboard.

    python run.py            # alles (Live-Fetch, dann Analyse + Dashboard)
    python run.py --no-fetch # data/ wiederverwenden (offline), nur analyze+dashboard

Erzeugt out/analysis.json, out/districts_scored.geojson, out/dashboard.html.
Bei fehlgeschlagenem Live-Fetch, aber vorhandenem data/, läuft die Analyse auf dem
letzten Stand weiter (protokolliert) — statt still zu scheitern.
"""
import argparse
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "data")
sys.path.insert(0, HERE)


def _data_present():
    return all(os.path.exists(os.path.join(DATA, n)) for n in
               ("ortsbezirke.geojson", "barrieren.geojson", "ziele.geojson",
                "aeltere.json"))


def main():
    ap = argparse.ArgumentParser(description="Barrierefrei-Radar — Pipeline")
    ap.add_argument("--no-fetch", action="store_true",
                    help="Live-Fetch überspringen, data/ wiederverwenden")
    a = ap.parse_args()

    if not a.no_fetch:
        print("═══ 1) FETCH (live) ═══")
        import fetch
        res = fetch.fetch_all()
        if not _data_present():
            raise SystemExit("Fetch unvollständig und kein data/-Bestand — Abbruch.")
        if any(v is None for v in res.values()):
            print("⚠ Einzelne Live-Fetches fehlgeschlagen — nutze vorhandenen "
                  "data/-Stand für die betroffenen Ebenen.", file=sys.stderr)
    else:
        if not _data_present():
            raise SystemExit("--no-fetch, aber data/ fehlt — erst `python fetch.py`.")
        print("═══ 1) FETCH übersprungen (--no-fetch) ═══")

    print("\n═══ 2) ANALYZE (geopandas, EPSG:25832) ═══")
    import analyze
    analyze.analyze()

    print("\n═══ 3) DASHBOARD (self-contained HTML) ═══")
    import dashboard
    path = dashboard.build()

    print(f"\n✅ Fertig. Öffnen: {path}")


if __name__ == "__main__":
    main()
