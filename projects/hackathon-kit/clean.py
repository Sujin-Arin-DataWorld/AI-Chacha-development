#!/usr/bin/env python3
"""clean — 임의의 오픈데이터 CSV 를 독일 로캘 안전하게 로드 + 타입 추론.

핵심 원칙(독일 공공통계 표준):
  · 전 컬럼을 str 로 읽는다 — 안 그러면 pandas 가 '38.000'(=38000)을 소수 38.0 으로 오해.
  · parse_de: 천단위 '.' 제거 + 소수 ',' → '.'. '35.775'→35775, '9,6'→9.6.
  · ID/PLZ/Schlüssel 류(선행0 중요)는 text 유지 — 숫자로 만들면 '00'→0 손실.
  · null ≠ 0. 빈칸·'-'·'x'·'n.v.'·'.' = 결측(None).

⚠ 로캘 함정(정직히 문서화): '52.083' 은 독일식이면 52083, 영어식이면 52.083(위경도).
   이 킷은 공공통계(천단위 '.') 를 기본 가정한다. 좌표·영어권 CSV 는 --decimal-point 로.
   컬럼별로 콤마가 보이면 확실히 독일 소수로 처리한다.

CLI:  python clean.py <csv> [--sep ';'] [--decimal-point] [--keep-text col1,col2]
import: from clean import load_clean;  df, report = load_clean(path)
"""
import argparse
import math
import os
import re
import sys

import pandas as pd

# ID처럼 다뤄 text 유지할 컬럼명 패턴(선행0 보존)
ID_LIKE = re.compile(r"(^|_)(id|plz|ags|ars|schluessel|schlüssel|code|nr|nummer|kennung)(_|$)", re.I)
# 결측 토큰
NA_TOKENS = {"", "-", "–", "x", "X", ".", "..", "...", "n.v.", "n/a", "na", "k.a.", "keine angabe"}
# 독일식 숫자: 1.234.567,89 / 1234 / 9,6 / -3
_DE_NUM = re.compile(r"^-?\d{1,3}(\.\d{3})+(,\d+)?$|^-?\d+(,\d+)?$")
# 영어식 숫자: 1234.56 / 52.083 / -3
_EN_NUM = re.compile(r"^-?\d+(\.\d+)?$")


def parse_de(s):
    """독일식 문자열 → float|None. 천단위 '.' 제거, 소수 ',' → '.'."""
    if s is None:
        return None
    t = str(s).strip()
    if t.lower() in NA_TOKENS:
        return None
    try:
        v = float(t.replace(".", "").replace(",", "."))
        return v if math.isfinite(v) else None   # 'inf'/'nan' 텍스트 오염 차단
    except ValueError:
        return None


def parse_en(s):
    """영어식 문자열 → float|None. '.'=소수, ','=천단위."""
    if s is None:
        return None
    t = str(s).strip()
    if t.lower() in NA_TOKENS:
        return None
    try:
        v = float(t.replace(",", ""))
        return v if math.isfinite(v) else None   # 'inf'/'nan' 텍스트 오염 차단
    except ValueError:
        return None


def _is_na(t):
    return t is None or str(t).strip().lower() in NA_TOKENS


def _column_kind(series, colname, force_en):
    """컬럼을 'text' | 'de_num' | 'en_num' 로 분류.

    · 이름이 ID류면 무조건 text.
    · 비결측 값의 ≥70% 가 숫자패턴이면 숫자(콤마 존재/force_en 로 로캘 결정).
    """
    if ID_LIKE.search(colname or ""):
        return "text"
    vals = [str(v).strip() for v in series if not _is_na(v)]
    if not vals:
        return "text"
    de_hits = sum(1 for v in vals if _DE_NUM.match(v))
    en_hits = sum(1 for v in vals if _EN_NUM.match(v))
    any_comma = any("," in v for v in vals)
    de_ratio = de_hits / len(vals)
    en_ratio = en_hits / len(vals)
    if max(de_ratio, en_ratio) < 0.7:
        return "text"
    if any_comma:            # 콤마 소수 = 확실한 독일식
        return "de_num"
    if force_en:
        return "en_num"
    return "de_num"          # 공공통계 기본 = 독일식(천단위 '.')


def load_clean(path, sep=None, decimal_point=False, keep_text=None):
    """CSV → (정제 DataFrame, report dict). 전 컬럼 str 로드 후 컬럼별 타입 추론."""
    keep_text = set(keep_text or [])
    # 구분자 자동 감지(; 우선 — 독일 CSV 관례)
    if sep is None:
        head = open(path, encoding="utf-8-sig", errors="replace").readline()
        sep = ";" if head.count(";") >= head.count(",") else ","
    df = pd.read_csv(path, sep=sep, dtype=str, encoding="utf-8-sig", keep_default_na=False)
    df.columns = [c.strip() for c in df.columns]

    report = {"rows": len(df), "sep": sep, "columns": {}, "numeric": [], "text": []}
    for col in df.columns:
        if col in keep_text:
            kind = "text"
        else:
            kind = _column_kind(df[col], col, force_en=decimal_point)
        if kind == "de_num":
            df[col] = df[col].map(parse_de)
            report["numeric"].append(col)
        elif kind == "en_num":
            df[col] = df[col].map(parse_en)
            report["numeric"].append(col)
        else:
            df[col] = df[col].map(lambda v: None if _is_na(v) else str(v).strip())
            report["text"].append(col)
        report["columns"][col] = {
            "kind": kind,
            "n_missing": int(df[col].isna().sum()),
        }
    return df, report


def main(argv=None):
    ap = argparse.ArgumentParser(description="독일 로캘 CSV 정제 + 타입 추론")
    ap.add_argument("csv")
    ap.add_argument("--sep", default=None, help="구분자(기본 자동감지)")
    ap.add_argument("--decimal-point", action="store_true", help="'.'=소수(영어권/좌표)")
    ap.add_argument("--keep-text", default="", help="쉼표구분 컬럼명 — text 강제")
    a = ap.parse_args(argv)
    df, rep = load_clean(a.csv, sep=a.sep, decimal_point=a.decimal_point,
                         keep_text=[c for c in a.keep_text.split(",") if c])
    print(f"✓ {os.path.basename(a.csv)} — {rep['rows']} Zeilen, sep={rep['sep']!r}")
    print(f"  numerisch: {rep['numeric']}")
    print(f"  text:      {rep['text']}")
    miss = {c: v['n_missing'] for c, v in rep['columns'].items() if v['n_missing']}
    if miss:
        print(f"  fehlend:   {miss}", file=sys.stderr)
    print(df.head(8).to_string(index=False))


if __name__ == "__main__":
    main()
