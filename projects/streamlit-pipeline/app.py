"""Streamlit 판매 대시보드 — 파이프라인 산출물(out/monthly_kpi.csv)을 읽는다.

실행: streamlit run app.py
트레이너 py-05(Streamlit 로직)에서 연습한 흐름: 필터 → 슬라이스 → KPI(Δ) → 차트 → 다운로드.
비율(마진·반품률)은 항상 '합계 ÷ 합계'로 계산한다 — 행별 비율을 평균내면 작은 세그먼트가 과대반영된다.
"""
from pathlib import Path
from typing import cast

import pandas as pd
import streamlit as st

KPI_FILE = Path(__file__).parent / "out" / "monthly_kpi.csv"

st.set_page_config(page_title="Vertriebs-Dashboard CE/HA", page_icon="📈", layout="wide")


@st.cache_data(ttl=600)
def load(path: str, mtime: float) -> pd.DataFrame:  # mtime 을 인자로 넣어 파일이 갱신되면 캐시 키가 바뀐다
    return pd.read_csv(path, dtype={"Monat": str, "SKU": str})


def total(df: pd.DataFrame, col: str) -> float:
    return float(df[col].to_numpy().sum())


def kennzahlen(df: pd.DataFrame) -> dict[str, float]:
    umsatz = total(df, "UmsatzEUR")
    gewinn = total(df, "BruttogewinnEUR")
    brutto = total(df, "BruttoAbsatz")
    return {
        "umsatz": umsatz,
        "gewinn": gewinn,
        "marge": gewinn / umsatz * 100 if umsatz else 0.0,
        "retourenquote": total(df, "Retouren") / brutto * 100 if brutto else 0.0,
    }


def eur(x: float) -> str:
    """독일식 금액 표기: 1.234.567 €"""
    return f"{x:,.0f} €".replace(",", ".")


if not KPI_FILE.exists():
    st.warning("아직 데이터가 없습니다. `python split_source.py --source <원본.csv>` → `python pipeline.py` 를 먼저 실행하세요.")
    st.stop()

df = load(str(KPI_FILE), KPI_FILE.stat().st_mtime)
monate = sorted(df["Monat"].unique())

st.title("📈 Vertriebs-Dashboard — Consumer Electronics / Home Appliances")
n_tx = int(total(df, "Transaktionen"))
st.caption(f"출처: 사용자 판매 CSV → pipeline.py · {monate[0]} ~ {monate[-1]} · {n_tx:,}건".replace(",", "."))

with st.sidebar:
    st.header("필터")
    regionen = st.multiselect("Region", sorted(df["Region"].unique()), default=sorted(df["Region"].unique()))
    kanaele = st.multiselect("Kanal", sorted(df["Kanal"].unique()), default=sorted(df["Kanal"].unique()))
    skus = st.multiselect("SKU (비우면 전체)", sorted(df["SKU"].unique()))
    von, bis = st.select_slider("기간 (Monat)", options=monate, value=(monate[0], monate[-1]))

mask = df["Region"].isin(regionen) & df["Kanal"].isin(kanaele) & df["Monat"].between(von, bis)
if skus:
    mask &= df["SKU"].isin(skus)
sel = cast(pd.DataFrame, df.loc[mask])
if sel.empty:
    st.info("선택한 조건에 맞는 데이터가 없습니다.")
    st.stop()

# KPI: 선택 기간의 마지막 달 vs 그 전달(Δ)
sel_monate = sorted(sel["Monat"].unique())
cur = kennzahlen(cast(pd.DataFrame, sel[sel["Monat"] == sel_monate[-1]]))
prev = kennzahlen(cast(pd.DataFrame, sel[sel["Monat"] == sel_monate[-2]])) if len(sel_monate) > 1 else None
gesamt = kennzahlen(sel)

st.subheader(f"이번 달 {sel_monate[-1]}" + (f" vs 전월 {sel_monate[-2]}" if prev else ""))
c1, c2, c3, c4 = st.columns(4)
c1.metric("Nettoumsatz", eur(cur["umsatz"]), None if prev is None else f"{(cur['umsatz'] / prev['umsatz'] - 1) * 100:+.1f} %")
c2.metric("Bruttogewinn", eur(cur["gewinn"]), None if prev is None else f"{(cur['gewinn'] / prev['gewinn'] - 1) * 100:+.1f} %")
c3.metric("Marge", f"{cur['marge']:.1f} %", None if prev is None else f"{cur['marge'] - prev['marge']:+.1f} pp")
c4.metric("Retourenquote", f"{cur['retourenquote']:.2f} %",
          None if prev is None else f"{cur['retourenquote'] - prev['retourenquote']:+.2f} pp", delta_color="inverse")
st.caption(
    f"선택 기간 전체: 매출 {eur(gesamt['umsatz'])} · 마진 {gesamt['marge']:.1f} % · 반품률 {gesamt['retourenquote']:.2f} %"
)

st.subheader("월별 매출 — 지역별")
st.line_chart(sel.pivot_table(index="Monat", columns="Region", values="UmsatzEUR", aggfunc="sum"))

left, right = st.columns(2)
with left:
    st.subheader("채널별 매출")
    st.bar_chart(cast(pd.Series, sel.groupby("Kanal")["UmsatzEUR"].sum()).sort_values(ascending=False))
with right:
    st.subheader("SKU Top 10 — 매출")
    st.bar_chart(cast(pd.Series, sel.groupby("SKU")["UmsatzEUR"].sum()).nlargest(10))

st.subheader("SKU별 마진 vs 반품률")
SKU_COLS = ["UmsatzEUR", "BruttogewinnEUR", "Retouren", "BruttoAbsatz"]
by_sku = cast(pd.DataFrame, sel.groupby("SKU", as_index=False)[SKU_COLS].sum())
by_sku["Marge %"] = (by_sku["BruttogewinnEUR"] / by_sku["UmsatzEUR"] * 100).round(1)
by_sku["Retourenquote %"] = (by_sku["Retouren"] / by_sku["BruttoAbsatz"] * 100).round(2)
st.scatter_chart(by_sku, x="Retourenquote %", y="Marge %", size="UmsatzEUR")

promo = total(sel, "PromoUmsatzEUR") / gesamt["umsatz"] * 100 if gesamt["umsatz"] else 0.0
st.caption(f"프로모션 매출 비중: {promo:.1f} %")

st.download_button("선택 데이터 CSV (; · 소수점 ,)", sel.to_csv(index=False, sep=";", decimal=",").encode("utf-8-sig"),
                   "vertrieb_auswahl.csv", "text/csv")
