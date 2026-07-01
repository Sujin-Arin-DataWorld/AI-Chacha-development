"""pandera 스키마 — 캡스톤 kaufkraft 데이터 검증. 참조 ID는 GeoJSON에서 읽는다."""
import json
import os
import pandera.pandas as pa
from pandera.pandas import Column, Check, DataFrameSchema

_HERE = os.path.dirname(os.path.abspath(__file__))

# 참조 무결성 기준 = 지도 GeoJSON에 있는 구역 id (공간 참조가 곧 SSoT)
_gj = json.load(open(os.path.join(_HERE, "data/ortsbezirke.geojson"), encoding="utf-8"))
VALID_IDS = {f["properties"]["ortsbezirk_id"] for f in _gj["features"]}

schema = DataFrameSchema(
    columns={
        "ortsbezirk_id": Column(str, nullable=False, unique=True, checks=[
            Check.str_matches(r"^\d{2}$"),
            Check.isin(VALID_IDS, error="R-FK: id nicht im Geo-Referenz"),
        ]),
        "ortsbezirk_name": Column(str, nullable=False),
        "einwohner": Column(int, coerce=True, checks=Check.gt(0)),
        "kaufkraft_pro_ew": Column(float, coerce=True, checks=Check.gt(0)),
        "arbeitslosenquote": Column(float, coerce=True, checks=Check.in_range(0, 100)),
    },
    strict=True,
)
