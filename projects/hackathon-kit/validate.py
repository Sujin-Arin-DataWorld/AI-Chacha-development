#!/usr/bin/env python3
"""validate — 임의 데이터셋용 범용 품질 게이트(pandera + 구조 검사).

캡스톤/quality-gate 의 스키마는 '컬럼 고정'이었다. 해커톤은 데이터셋이 매번 다르므로
스키마를 런타임에 추론해 '무가정' 게이트를 만든다:

  HART (통과 못 하면 exit 1):
    H1 leer          — 0 Zeilen
    H2 Geisterspalte — 완전 결측 컬럼(100% NA)
    H3 Duplikate     — 완전 중복 행
    H4 Numerik-Typ   — numeric 로 추론된 컬럼이 pandera float 검증 통과(coerce)
  WEICH (경고, --strict 면 치명):
    W1 PK?           — ID류 컬럼 값 중복(후보 PK 비유일)
    W2 Lücken        — 결측 >50% 컬럼
    W3 Negativ       — 음수 포함 numeric 컬럼(공공통계 대개 ≥0)

사용:  python validate.py <csv>            # 원시 CSV → clean → gate
       python validate.py <csv> --strict  # 경고도 실패로
import:  from validate import gate;  ok, findings = gate(df, report)
"""
import argparse
import json
import os
import sys

import pandas as pd
import pandera.pandas as pa
from pandera.pandas import Check, Column, DataFrameSchema

from clean import ID_LIKE, load_clean

HERE = os.path.dirname(os.path.abspath(__file__))


def gate(df, report, strict=False):
    """(ok, findings). findings: [{'stufe','regel','spalte','detail'}]."""
    findings = []

    def hard(regel, spalte, detail):
        findings.append({"stufe": "HART", "regel": regel, "spalte": spalte, "detail": detail})

    def soft(regel, spalte, detail):
        findings.append({"stufe": "WEICH", "regel": regel, "spalte": spalte, "detail": detail})

    # H1 leer
    if len(df) == 0:
        hard("H1-leer", None, "0 Zeilen")
        return False, findings

    # H2 Geisterspalte
    for col in df.columns:
        if df[col].isna().all():
            hard("H2-Geisterspalte", col, "100% fehlend")

    # H3 Duplikate
    ndup = int(df.duplicated().sum())
    if ndup:
        hard("H3-Duplikate", None, f"{ndup} vollständig doppelte Zeile(n)")

    # H4 Numerik-Typ (pandera 동적 스키마 — numeric 컬럼만 float coerce 검증)
    num_cols = [c for c in report["numeric"] if c in df.columns]
    if num_cols:
        try:
            DataFrameSchema(
                {c: Column(float, nullable=True, coerce=True) for c in num_cols}
            ).validate(df[num_cols], lazy=True)
        except pa.errors.SchemaErrors as e:
            for _, row in e.failure_cases[["column", "failure_case"]].iterrows():
                hard("H4-Numerik-Typ", row["column"], f"nicht numerisch: {row['failure_case']!r}")

    # W1 후보 PK 유일성(ID류 컬럼)
    for col in df.columns:
        if ID_LIKE.search(col):
            nonnull = df[col].dropna()
            dup = int(nonnull.duplicated().sum())
            if dup:
                soft("W1-PK", col, f"{dup} doppelte Werte (Kandidat-Schlüssel nicht eindeutig)")

    # W2 결측 >50%
    for col in df.columns:
        q = df[col].isna().mean()
        if q > 0.5:
            soft("W2-Lücken", col, f"{q:.0%} fehlend")

    # W3 음수 numeric
    for col in num_cols:
        s = pd.to_numeric(df[col], errors="coerce")
        nneg = int((s < 0).sum())
        if nneg:
            soft("W3-Negativ", col, f"{nneg} negative Werte")

    hard_fail = any(f["stufe"] == "HART" for f in findings)
    soft_fail = any(f["stufe"] == "WEICH" for f in findings)
    ok = not hard_fail and (not (strict and soft_fail))
    return ok, findings


def write_report(csv_path, report, findings, ok):
    out = os.path.join(HERE, "out")
    os.makedirs(out, exist_ok=True)
    bericht = {
        "datei": os.path.basename(csv_path),
        "zeilen": report["rows"],
        "bestanden": ok,
        "numerisch": report["numeric"],
        "text": report["text"],
        "befunde": findings,
    }
    path = os.path.join(out, "pruefbericht.json")
    json.dump(bericht, open(path, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
    return path


def main(argv=None):
    ap = argparse.ArgumentParser(description="범용 품질 게이트")
    ap.add_argument("csv")
    ap.add_argument("--sep", default=None)
    ap.add_argument("--strict", action="store_true", help="경고도 실패로")
    a = ap.parse_args(argv)
    df, report = load_clean(a.csv, sep=a.sep)
    ok, findings = gate(df, report, strict=a.strict)
    path = write_report(a.csv, report, findings, ok)
    hart = [f for f in findings if f["stufe"] == "HART"]
    weich = [f for f in findings if f["stufe"] == "WEICH"]
    if ok:
        print(f"✓ GATE OK: {os.path.basename(a.csv)} — {report['rows']} Zeilen. "
              f"{len(weich)} Warnung(en). → {os.path.relpath(path, HERE)}")
    else:
        print(f"✗ GATE FEHLGESCHLAGEN: {len(hart)} harte, {len(weich)} weiche Befunde. "
              f"→ {os.path.relpath(path, HERE)}", file=sys.stderr)
    for f in findings:
        line = f"  [{f['stufe']}] {f['regel']} {f['spalte'] or ''}: {f['detail']}"
        print(line, file=sys.stderr if f["stufe"] == "HART" else sys.stdout)
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
