#!/usr/bin/env python3
"""Audit-Gate: CSV 를 pandera 스키마로 검증 → 통과면 exit 0, 위반이면 Prüfbericht + exit 1.
Leitprinzip: 'veröffentlicht wird nur, was die Prüfung besteht.'
사용: python audit.py data/bevoelkerung_clean.csv"""
import json
import os
import sys

import pandas as pd
import pandera.pandas as pa

from schema import schema

_HERE = os.path.dirname(os.path.abspath(__file__))


def audit(path: str) -> int:
    df = pd.read_csv(path, sep=";", decimal=",", dtype={"ortsbezirk_id": str})
    try:
        schema.validate(df, lazy=True)   # lazy=True → 모든 위반을 한 번에 수집
        print(f"✓ AUDIT OK: {os.path.basename(path)} — {len(df)} Zeilen, alle Prüfungen bestanden.")
        return 0
    except pa.errors.SchemaErrors as e:
        cases = e.failure_cases[["check", "column", "failure_case"]]
        bericht = {
            "datei": os.path.basename(path),
            "geprueft": int(len(df)),
            "mit_fehler": int(len(cases)),
            "befunde": cases.to_dict("records"),
        }
        out = os.path.join(_HERE, "pruefbericht.json")
        with open(out, "w", encoding="utf-8") as f:
            json.dump(bericht, f, ensure_ascii=False, indent=2)
        print(f"✗ AUDIT FEHLGESCHLAGEN: {os.path.basename(path)} — {len(cases)} Befund(e). → pruefbericht.json")
        print(cases.to_string(index=False))
        return 1


if __name__ == "__main__":
    target = sys.argv[1] if len(sys.argv) > 1 else os.path.join(_HERE, "data/bevoelkerung_clean.csv")
    sys.exit(audit(target))
