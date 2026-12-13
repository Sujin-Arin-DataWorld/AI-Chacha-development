"""자동화 파이프라인 — extract → validate → transform → load (Python Meisterweg ④ 로컬 캡스톤).

데이터: 가전 판매 거래(월별 파일 data/raw/YYYY-MM.csv, split_source.py 가 원본에서 만든다).
트레이너 py-06(파이프라인 자동화)에서 푼 개념을 진짜 파일 위에서 돌린다:
  * DAG: 작업 의존성을 선언하고 위상정렬 순서로 실행
  * 증분 적재: state/watermark.json 의 마지막 처리 월 이후 파일만 읽음
  * 멱등성: 같은 월을 다시 돌려도 결과가 중복되지 않음(키로 덮어쓰기)
  * 재시도: 일시적 오류(OSError)에 지수 백오프
  * 검증 게이트: 규칙 위반 거래는 격리(quarantine)하고 사유를 남김
  * 구조화 로그: 한 줄 JSON

사용:
  python pipeline.py            # 증분 실행
  python pipeline.py --full     # 워터마크 무시하고 전체 재처리(멱등 확인용)
"""
from __future__ import annotations

import argparse
import json
import logging
import os
import sys
import time
from collections.abc import Callable
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import pandas as pd

ROOT = Path(__file__).parent
RAW_DIR = Path(os.environ.get("PIPE_RAW_DIR", ROOT / "data" / "raw"))
OUT_DIR = Path(os.environ.get("PIPE_OUT_DIR", ROOT / "out"))
STATE_FILE = Path(os.environ.get("PIPE_STATE_FILE", ROOT / "state" / "watermark.json"))

REGIONEN = ["Nord", "Ost", "Süd", "West"]
KANAELE = ["Elektrofachhandel", "Küchen-/Fachhandel", "Online"]
INT_COLS = ["BruttoAbsatz", "Retouren", "NettoAbsatz"]
EUR_COLS = ["ListenpreisEUR", "NettoStückpreisEUR", "StückkostenEUR", "NettoumsatzEUR", "WareneinsatzEUR", "BruttogewinnEUR"]
KPI_KEYS = ("Monat", "Region", "Kanal", "SKU")
TOL = 0.02  # 반올림 허용 오차(€)


# ── 구조화 로그 ────────────────────────────────────────────────────────────────
class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        payload = {"ts": self.formatTime(record, "%Y-%m-%dT%H:%M:%S"), "level": record.levelname, "msg": record.getMessage()}
        payload.update(getattr(record, "extra_fields", {}))
        return json.dumps(payload, ensure_ascii=False)


log = logging.getLogger("pipeline")
_handler = logging.StreamHandler(sys.stdout)
_handler.setFormatter(JsonFormatter())
log.addHandler(_handler)
log.setLevel(logging.INFO)


def info(msg: str, **fields) -> None:
    log.info(msg, extra={"extra_fields": fields})


# ── 재시도 ────────────────────────────────────────────────────────────────────
def with_retry(fn: Callable, *, attempts: int = 3, base_delay: float = 0.5, retry_on=(OSError,)):
    def wrapper(*args, **kwargs):
        for i in range(1, attempts + 1):
            try:
                return fn(*args, **kwargs)
            except retry_on as e:
                if i == attempts:
                    raise
                delay = base_delay * 2 ** (i - 1)
                info("retry", step=fn.__name__, attempt=i, delay_s=delay, error=str(e))
                time.sleep(delay)

    wrapper.__name__ = fn.__name__
    return wrapper


# ── 워터마크(증분 적재 상태) ───────────────────────────────────────────────────
def read_watermark() -> str | None:
    if not STATE_FILE.exists():
        return None
    return json.loads(STATE_FILE.read_text(encoding="utf-8")).get("last_month")


def write_watermark(last_month: str) -> None:
    STATE_FILE.parent.mkdir(parents=True, exist_ok=True)
    STATE_FILE.write_text(json.dumps({"last_month": last_month}), encoding="utf-8")


# ── 단계(순수 함수에 가깝게 — tests/ 에서 단독 테스트) ─────────────────────────
def files_to_process(all_files: list[Path], watermark: str | None) -> list[Path]:
    """워터마크(마지막 처리 월 'YYYY-MM')보다 뒤인 파일만, 월순."""
    files = sorted(all_files, key=lambda p: p.stem)
    return [p for p in files if watermark is None or p.stem > watermark]


@with_retry
def read_raw(path: Path) -> pd.DataFrame:
    # dtype=str: 독일 로캘 숫자('1.234,56')와 ID 를 pandas 가 멋대로 바꾸지 않게 먼저 문자열로 읽는다.
    return pd.read_csv(path, sep=";", dtype=str, keep_default_na=False, encoding="utf-8-sig")


def parse_de_number(s: str) -> float | None:
    s = (s or "").strip()
    if not s:
        return None
    return float(s.replace(".", "").replace(",", "."))


def to_typed(df: pd.DataFrame) -> pd.DataFrame:
    df = df.copy()
    for c in EUR_COLS:
        df[c] = df[c].map(parse_de_number)
    for c in INT_COLS:
        df[c] = pd.to_numeric(df[c], errors="coerce")
    df["Datum"] = pd.to_datetime(df["Datum"], format="%d.%m.%Y", errors="coerce")
    return df


def validate(df: pd.DataFrame) -> tuple[pd.DataFrame, pd.DataFrame]:
    """(통과 행, 격리 행+사유). 첫 번째로 걸린 규칙 하나만 사유로 남긴다."""
    df = to_typed(df)
    rules: list[tuple[str, Any]] = [  # (사유, 행별 True/False 마스크)
        ("missing_value", df[INT_COLS + EUR_COLS].isna().any(axis=1) | df["Datum"].isna()),
        ("duplicate_id", df["TransaktionsID"].duplicated(keep="first")),
        ("unknown_region", ~df["Region"].isin(REGIONEN)),
        ("unknown_kanal", ~df["Kanal"].isin(KANAELE)),
        ("datum_monat_mismatch", df["Datum"].dt.strftime("%Y-%m") != df["Monat"]),
        ("negative_quantity", (df[INT_COLS] < 0).any(axis=1)),
        ("netto_absatz_mismatch", df["NettoAbsatz"] != df["BruttoAbsatz"] - df["Retouren"]),
        ("umsatz_mismatch", (df["NettoAbsatz"] * df["NettoStückpreisEUR"] - df["NettoumsatzEUR"]).abs() > TOL),
        ("gewinn_mismatch", (df["NettoumsatzEUR"] - df["WareneinsatzEUR"] - df["BruttogewinnEUR"]).abs() > TOL),
        ("preis_ueber_liste", df["NettoStückpreisEUR"] > df["ListenpreisEUR"] + TOL),
    ]
    reason = pd.Series("", index=df.index)
    for name, hit in rules:
        reason[(reason == "") & hit.fillna(True)] = name
    good: pd.DataFrame = df.loc[reason == ""]
    bad: pd.DataFrame = df.loc[reason != ""].assign(reason=reason[reason != ""])
    return good, bad


def transform(good: pd.DataFrame) -> pd.DataFrame:
    """월 × 지역 × 채널 × SKU 단위 KPI. 비율은 합계끼리 나눈다(행 비율의 평균이 아니다)."""
    g = good.assign(PromoUmsatz=good["NettoumsatzEUR"].where(good["Promotion"] == "Ja", 0.0))
    kpi = g.groupby(list(KPI_KEYS), as_index=False).agg(
        Transaktionen=("TransaktionsID", "count"),
        BruttoAbsatz=("BruttoAbsatz", "sum"),
        Retouren=("Retouren", "sum"),
        NettoAbsatz=("NettoAbsatz", "sum"),
        UmsatzEUR=("NettoumsatzEUR", "sum"),
        BruttogewinnEUR=("BruttogewinnEUR", "sum"),
        PromoUmsatzEUR=("PromoUmsatz", "sum"),
    )
    kpi["UmsatzEUR"] = kpi["UmsatzEUR"].round(2)
    kpi["BruttogewinnEUR"] = kpi["BruttogewinnEUR"].round(2)
    kpi["PromoUmsatzEUR"] = kpi["PromoUmsatzEUR"].round(2)
    return kpi


def upsert(existing: pd.DataFrame | None, new: pd.DataFrame, keys=KPI_KEYS) -> pd.DataFrame:
    """멱등 적재: 같은 키는 새 값으로 교체, 나머지는 유지. 몇 번을 돌려도 행 수가 같다."""
    if existing is None or existing.empty:
        return new.sort_values(list(keys)).reset_index(drop=True)
    merged = pd.concat([existing, new]).drop_duplicates(subset=list(keys), keep="last")
    return merged.sort_values(list(keys)).reset_index(drop=True)


# ── DAG ───────────────────────────────────────────────────────────────────────
def topo_order(deps: dict[str, list[str]]) -> list[str]:
    """Kahn 알고리즘. 순환이 있으면 ValueError. 동률은 이름순(결정적)."""
    indeg = {n: 0 for n in deps}
    for n, ds in deps.items():
        for d in ds:
            indeg.setdefault(d, 0)
            indeg[n] += 1
    ready = sorted(n for n, k in indeg.items() if k == 0)
    order = []
    while ready:
        n = ready.pop(0)
        order.append(n)
        for m, ds in deps.items():
            if n in ds:
                indeg[m] -= 1
                if indeg[m] == 0:
                    ready.append(m)
                    ready.sort()
    if len(order) != len(indeg):
        raise ValueError("cycle detected in DAG")
    return order


@dataclass
class Ctx:
    full: bool = False
    files: list[Path] = field(default_factory=list)
    # 빈 DataFrame 으로 시작 — None 검사 없이 .empty 로만 판단한다.
    raw: pd.DataFrame = field(default_factory=pd.DataFrame)
    good: pd.DataFrame = field(default_factory=pd.DataFrame)
    bad: pd.DataFrame = field(default_factory=pd.DataFrame)
    kpi: pd.DataFrame = field(default_factory=pd.DataFrame)


def step_extract(ctx: Ctx) -> None:
    wm = None if ctx.full else read_watermark()
    ctx.files = files_to_process(list(RAW_DIR.glob("*.csv")), wm)
    frames = [read_raw(p) for p in ctx.files]
    ctx.raw = pd.concat(frames, ignore_index=True) if frames else pd.DataFrame()
    info("extract", watermark=wm, files=len(ctx.files), rows=len(ctx.raw))


def step_validate(ctx: Ctx) -> None:
    if ctx.raw.empty:
        ctx.good, ctx.bad = pd.DataFrame(), pd.DataFrame()
        return
    ctx.good, ctx.bad = validate(ctx.raw)
    reasons = ctx.bad["reason"].value_counts().to_dict() if len(ctx.bad) else {}
    info("validate", passed=len(ctx.good), quarantined=len(ctx.bad), reasons=reasons)


def step_transform(ctx: Ctx) -> None:
    ctx.kpi = transform(ctx.good) if not ctx.good.empty else pd.DataFrame()
    info("transform", kpi_rows=len(ctx.kpi))


def step_load(ctx: Ctx) -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    target = OUT_DIR / "monthly_kpi.csv"
    if ctx.kpi.empty:
        info("load", skipped=True, reason="no new data")
        return
    existing = pd.read_csv(target, dtype={"Monat": str, "SKU": str}) if target.exists() else None
    result = upsert(existing, ctx.kpi)
    result.to_csv(target, index=False)
    if not ctx.bad.empty:
        qfile = OUT_DIR / "quarantine.csv"
        old_bad = pd.read_csv(qfile, dtype=str) if qfile.exists() else None
        # 격리 파일도 멱등: 같은 거래 ID 는 한 번만 남긴다.
        upsert(old_bad, ctx.bad.astype(str), keys=("TransaktionsID", "reason")).to_csv(qfile, index=False)
    last = max(p.stem for p in ctx.files)
    write_watermark(last)
    info("load", total_rows=len(result), watermark=last)


DAG = {"extract": [], "validate": ["extract"], "transform": ["validate"], "load": ["transform"]}
STEPS = {"extract": step_extract, "validate": step_validate, "transform": step_transform, "load": step_load}


def run(full: bool = False) -> Ctx:
    ctx = Ctx(full=full)
    t0 = time.time()
    for name in topo_order(DAG):
        STEPS[name](ctx)
    info("done", seconds=round(time.time() - t0, 2))
    return ctx


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--full", action="store_true", help="워터마크 무시, 전체 재처리")
    run(full=ap.parse_args().full)
