#!/usr/bin/env python3
"""run — 한 방 오케스트레이션: fetch → clean → validate → analyze → dashboard.

'새 오픈데이터 → 대시보드'를 한 명령으로. 해커톤장에서 데이터셋만 바꿔 즉시 데모.

예:
  python run.py --portal wiesbaden --q Bevölkerung
  python run.py --url https://.../data.csv --label ortsbezirk_name --value bevoelkerung
  python run.py --offline                       # 네트워크 없이 번들 샘플로 end-to-end
  python run.py --q Sozialwohnungen --geojson data/ortsbezirke.geojson --join-prop name

게이트(validate) 가 HART 로 막으면 대시보드는 만들지 않고 exit 1(정직: 불량 데이터는 발행 안 함).
--allow-dirty 로 경고를 무시하고 계속(리허설/탐색용).
"""
import argparse
import json
import os
import sys

from analyze import analyze
from clean import load_clean
from dashboard import build
from fetch import fetch_csv
from validate import gate, write_report
from portals import DEFAULT_PORTAL, PORTALS

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "out")


def run(portal=DEFAULT_PORTAL, q=None, url=None, offline=False,
        label=None, value=None, weight=None, top=15,
        geojson=None, join_prop=None, sep=None, decimal_point=False,
        keep_text=None, strict=False, allow_dirty=False):
    os.makedirs(OUT, exist_ok=True)

    print("① FETCH")
    csv_path, meta = fetch_csv(portal=portal, query=q, url=url, offline=offline)
    print(f"   → {os.path.relpath(csv_path, HERE)}  ({meta.get('title')})")

    print("② CLEAN")
    df, report = load_clean(csv_path, sep=sep, decimal_point=decimal_point, keep_text=keep_text)
    print(f"   → {report['rows']} Zeilen · numerisch={report['numeric']} · text={report['text']}")

    print("③ VALIDATE")
    ok, findings = gate(df, report, strict=strict)
    rpath = write_report(csv_path, report, findings, ok)
    hart = [f for f in findings if f["stufe"] == "HART"]
    weich = [f for f in findings if f["stufe"] == "WEICH"]
    print(f"   → {'OK' if ok else 'FEHLGESCHLAGEN'} · {len(hart)} hart · {len(weich)} weich · {os.path.relpath(rpath, HERE)}")
    for f in findings:
        print(f"     [{f['stufe']}] {f['regel']} {f['spalte'] or ''}: {f['detail']}")
    if not ok and not allow_dirty:
        print("✗ Gate blockiert — kein Dashboard. (Mit --allow-dirty trotzdem fortfahren.)", file=sys.stderr)
        return 1

    print("④ ANALYZE")
    result = analyze(df, report, label=label, value=value, weight=weight, top=top)
    json.dump(result, open(os.path.join(OUT, "analysis.json"), "w"), ensure_ascii=False, indent=2)
    json.dump(meta, open(os.path.join(OUT, "meta.json"), "w"), ensure_ascii=False, indent=2)
    print(f"   → {result['label_col']} × {result['value_col']} · Ø={result['mittel']:,.2f} ({result['mittel_art']})")

    print("⑤ DASHBOARD")
    gj = json.load(open(geojson, encoding="utf-8")) if geojson else None
    path = build(result, meta, geojson=gj, join_prop=join_prop)
    print(f"   → {os.path.relpath(path, HERE)}")
    print(f"\n✓ Fertig. Öffnen:  python3 -m http.server -d {os.path.relpath(OUT, HERE)}  → dashboard.html")
    return 0


def main(argv=None):
    ap = argparse.ArgumentParser(description="fetch→clean→validate→analyze→dashboard (한 방)")
    ap.add_argument("--portal", default=DEFAULT_PORTAL, choices=list(PORTALS))
    ap.add_argument("--q", default=None, help="검색어")
    ap.add_argument("--url", default=None, help="직접 CSV URL")
    ap.add_argument("--offline", action="store_true", help="번들 샘플로 실행")
    ap.add_argument("--label", default=None)
    ap.add_argument("--value", default=None)
    ap.add_argument("--weight", default=None)
    ap.add_argument("--top", type=int, default=15)
    ap.add_argument("--geojson", default=None)
    ap.add_argument("--join-prop", default=None)
    ap.add_argument("--sep", default=None)
    ap.add_argument("--decimal-point", action="store_true")
    ap.add_argument("--keep-text", default="")
    ap.add_argument("--strict", action="store_true")
    ap.add_argument("--allow-dirty", action="store_true")
    a = ap.parse_args(argv)
    return run(portal=a.portal, q=a.q, url=a.url, offline=a.offline,
               label=a.label, value=a.value, weight=a.weight, top=a.top,
               geojson=a.geojson, join_prop=a.join_prop, sep=a.sep,
               decimal_point=a.decimal_point,
               keep_text=[c for c in a.keep_text.split(",") if c],
               strict=a.strict, allow_dirty=a.allow_dirty)


if __name__ == "__main__":
    sys.exit(main())
