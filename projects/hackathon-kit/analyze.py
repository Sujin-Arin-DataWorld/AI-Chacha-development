#!/usr/bin/env python3
"""analyze — 임의 데이터셋에서 빠른 KPI 를 뽑는다(라벨·수치 컬럼 자동 선택).

해커톤 데모의 '한 장짜리 인사이트'를 만든다:
  · 라벨 컬럼   = 첫 text 컬럼(구역명 등). --label 로 지정 가능.
  · 값 컬럼     = 첫 numeric 컬럼(또는 --value). 가중치=--weight(있으면 가중평균).
  · 산출: describe(합·평균·중앙·최소·최대) · Top/Bottom-N · 각 행 vs 평균 · 총합.

CLI:  python analyze.py <csv> [--label col] [--value col] [--weight col] [--top 10]
import: from analyze import analyze;  result = analyze(df, report)
"""
import argparse
import json
import os

from clean import load_clean

HERE = os.path.dirname(os.path.abspath(__file__))


def _pick(report, prefer, kind):
    cols = report[kind]
    if prefer and prefer in cols:
        return prefer
    return cols[0] if cols else None


def analyze(df, report, label=None, value=None, weight=None, top=10):
    label = _pick(report, label, "text")
    value = _pick(report, value, "numeric")
    if value is None:
        raise SystemExit("Keine numerische Spalte gefunden — Analyse braucht mindestens eine Zahl-Spalte.")

    d = df[[c for c in (label, value, weight) if c]].copy()
    d = d.dropna(subset=[value])
    s = d[value].astype(float)

    if weight and weight in df.columns:
        w = d[weight].astype(float)
        mean = float((s * w).sum() / w.sum()) if w.sum() else float(s.mean())
        mean_kind = f"gewichtet nach {weight}"
    else:
        mean = float(s.mean())
        mean_kind = "arithmetisch"

    d = d.assign(_vs=(s - mean))
    ranked = d.sort_values(value, ascending=False)

    def rec(row):
        r = {"value": float(row[value]), "vs_mean": float(row["_vs"])}
        if label:
            r["label"] = row[label]
        return r

    result = {
        "n": int(len(d)),
        "label_col": label,
        "value_col": value,
        "weight_col": weight,
        "summe": float(s.sum()),
        "mittel": round(mean, 3),
        "mittel_art": mean_kind,
        "median": float(s.median()),
        "min": float(s.min()),
        "max": float(s.max()),
        "spanne": float(s.max() - s.min()),
        "top": [rec(r) for _, r in ranked.head(top).iterrows()],
        "bottom": [rec(r) for _, r in ranked.tail(top).iloc[::-1].iterrows()],
        "records": [rec(r) for _, r in ranked.iterrows()],
    }
    return result


def main(argv=None):
    ap = argparse.ArgumentParser(description="범용 빠른 KPI")
    ap.add_argument("csv")
    ap.add_argument("--label", default=None)
    ap.add_argument("--value", default=None)
    ap.add_argument("--weight", default=None)
    ap.add_argument("--top", type=int, default=10)
    a = ap.parse_args(argv)
    df, report = load_clean(a.csv)
    r = analyze(df, report, label=a.label, value=a.value, weight=a.weight, top=a.top)
    out = os.path.join(HERE, "out")
    os.makedirs(out, exist_ok=True)
    json.dump(r, open(os.path.join(out, "analysis.json"), "w"), ensure_ascii=False, indent=2)
    print(f"✓ Analyse: {r['label_col']} × {r['value_col']} ({r['mittel_art']})")
    print(f"  n={r['n']}  Σ={r['summe']:,.0f}  Ø={r['mittel']:,.2f}  "
          f"min={r['min']:,.0f}  max={r['max']:,.0f}  Spanne={r['spanne']:,.0f}")
    print("  Top:")
    for t in r["top"][:5]:
        lab = t.get("label", "")
        print(f"    {str(lab)[:28]:28} {t['value']:>12,.1f}  ({t['vs_mean']:+,.1f} vs Ø)")


if __name__ == "__main__":
    main()
