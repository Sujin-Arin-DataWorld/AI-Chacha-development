"""pandera 검증 스키마 — 10 Prüfroutinen 을 선언적으로.
브라우저 트레이너의 python-validation-gate 로직을 실무 도구(pandera)로 구현."""
import os
import pandas as pd
import pandera.pandas as pa
from pandera.pandas import Column, Check, DataFrameSchema

_HERE = os.path.dirname(os.path.abspath(__file__))

# 참조테이블(SSoT): 유효한 ortsbezirk_id 집합
VALID_IDS = set(
    pd.read_csv(os.path.join(_HERE, "ortsbezirke_referenz.csv"), sep=";", dtype=str)["ortsbezirk_id"]
)


def _summenpruefung(df: pd.DataFrame) -> bool:
    """R-SUM: 구역 합 == 합계행('00')."""
    gesamt = df.loc[df["ortsbezirk_id"] == "00", "einwohner"].sum()
    teil = df.loc[df["ortsbezirk_id"] != "00", "einwohner"].sum()
    return bool(gesamt == teil)


schema = DataFrameSchema(
    columns={
        "ortsbezirk_id": Column(
            str,
            nullable=False,   # R-NA
            unique=True,      # R-PK
            checks=[
                Check.str_matches(r"^\d{2}$"),                              # 형식(2자리)
                Check.isin(VALID_IDS, error="R-FK: id nicht in Referenztabelle"),  # R-FK
            ],
        ),
        "ortsbezirk_name": Column(str, nullable=False),                     # R-NA
        "einwohner": Column(
            float, coerce=True, nullable=False,                             # R-NA + 타입
            checks=Check.ge(0, error="R-NUM: einwohner negativ"),          # 범위
        ),
        "auslaenderanteil": Column(
            float, coerce=True,
            checks=Check.in_range(0, 100, error="R-Anteil: 0-100"),        # 범위(비율)
        ),
    },
    checks=Check(_summenpruefung, error="R-SUM: Teilsummen != Gesamt (00)"),  # 표 전체 대사
    strict=True,   # 정의 안 된 컬럼 금지
)
