"""원본 판매 CSV → 월별 파일(data/raw/YYYY-MM.csv)로 나눈다 — "매달 새 파일이 도착한다"를 재현.

원본: 독일식 CSV(구분자 ';', 소수점 ',', UTF-8 BOM), 컬럼
  TransaktionsID;Datum;Monat;SKU;Region;Kanal;BruttoAbsatz;Retouren;NettoAbsatz;
  ListenpreisEUR;NettoStückpreisEUR;StückkostenEUR;NettoumsatzEUR;WareneinsatzEUR;BruttogewinnEUR;Promotion

사용:
  python split_source.py --source "C:/경로/Sales.csv"               # 전체 월
  python split_source.py --source "C:/경로/Sales.csv" --until 2024-06  # 6월까지만 → 증분 적재 연습
원본 경로는 환경변수 SALES_CSV 로도 줄 수 있다.
"""
from __future__ import annotations

import argparse
import csv
import os
from collections import defaultdict
from pathlib import Path

RAW_DIR = Path(__file__).parent / "data" / "raw"


def split(source: Path, until: str | None = None, raw_dir: Path = RAW_DIR) -> dict[str, int]:
    """월별로 나눠 쓰고 {월: 행 수} 를 돌려준다. 원문 텍스트를 그대로 옮긴다(로캘 변환은 파이프라인 몫)."""
    rows: dict[str, list[list[str]]] = defaultdict(list)
    with source.open(encoding="utf-8-sig", newline="") as f:
        reader = csv.reader(f, delimiter=";")
        header = next(reader)
        monat_idx = header.index("Monat")
        for row in reader:
            if not row:
                continue
            monat = row[monat_idx]
            if until is None or monat <= until:
                rows[monat].append(row)
    raw_dir.mkdir(parents=True, exist_ok=True)
    for monat, rs in rows.items():
        with (raw_dir / f"{monat}.csv").open("w", encoding="utf-8", newline="") as f:
            w = csv.writer(f, delimiter=";", lineterminator="\n")
            w.writerow(header)
            w.writerows(rs)
    return {m: len(rs) for m, rs in sorted(rows.items())}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--source", default=os.environ.get("SALES_CSV"), help="원본 CSV 경로(또는 환경변수 SALES_CSV)")
    ap.add_argument("--until", help="이 월(YYYY-MM)까지만 내보낸다")
    args = ap.parse_args()
    if not args.source:
        ap.error("--source 또는 SALES_CSV 가 필요합니다")
    counts = split(Path(args.source), args.until)
    print(f"✓ {len(counts)}개월 · {sum(counts.values())}행 → {RAW_DIR}")


if __name__ == "__main__":
    main()
