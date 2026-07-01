# 검증 게이트 미니 프로젝트 — pandera · dbt · Great Expectations (비채점 블루프린트)

> 트레이너의 `python-validation-gate` 세트는 검증 로직을 **순수 파이썬으로 손에 익히는** 층이다.
> 실무에선 같은 검사를 **선언적 도구**(pandera / dbt tests / Great Expectations)로 짜서 CI 게이트에 건다.
> 이 시트는 10 Prüfroutinen → 세 도구로의 **copy-paste 매핑**이다. Wiesbaden `bevoelkerung` 데이터셋 예시.

---

## 0. 데이터셋 규약 (예시)
```
ortsbezirk_id;ortsbezirk_name;jahr;einwohner;auslaenderanteil
01;Mitte;2024;19884;38,5
```
- 세미콜론 구분, 소수 콤마, UTF-8(no BOM), `ortsbezirk_id` 는 텍스트(선행 0).
- 참조: `ortsbezirke_referenz.csv`(26구 + 합계 '00').

---

## 1. pandera — 스키마 선언 + 검증 (Python)

```python
import pandera as pa
from pandera import Column, Check, DataFrameSchema
import pandas as pd

VALID_IDS = set(pd.read_csv("ortsbezirke_referenz.csv", sep=";", dtype=str)["ortsbezirk_id"])

schema = DataFrameSchema(
    columns={
        # R-NA Pflichtfelder + R-COL Typ + R-PK Eindeutigkeit
        "ortsbezirk_id": Column(str, nullable=False, unique=True,
            checks=[
                Check.str_matches(r"^\d{2}$"),                      # 2자리 텍스트(선행 0)
                Check(lambda s: s.isin(VALID_IDS),                  # R-FK 참조 무결성
                      error="ortsbezirk_id nicht in Referenztabelle"),
            ]),
        "ortsbezirk_name": Column(str, nullable=False),
        "jahr":            Column(int, checks=Check.in_range(1900, 2100)),  # R-Wertebereich
        "einwohner":       Column(int, nullable=False, checks=Check.ge(0)), # R-NUM 음수 없음
        "auslaenderanteil":Column(float, checks=Check.in_range(0, 100)),    # R-Anteil 0~100
    },
    strict=True,          # 정의 안 된 컬럼 금지
    coerce=False,         # 타입 자동변환 금지(느슨함이 오류를 숨김)
)

def audit(df: pd.DataFrame) -> None:
    schema.validate(df, lazy=True)   # lazy=True → 모든 위반을 한 번에 모아 보고(Prüfbericht)
```
- `lazy=True` 가 핵심: 첫 오류에서 멈추지 않고 **모든 위반을 SchemaErrors 로 집계** → 기계가독 Prüfbericht.
- 게이트: `try: audit(df) except pa.errors.SchemaErrors as e: e.failure_cases → 격리 + exit(1)`.

---

## 2. dbt tests — SQL 웨어하우스 게이트 (YAML + SQL)

`models/schema.yml`:
```yaml
models:
  - name: bevoelkerung
    columns:
      - name: ortsbezirk_id
        tests:
          - not_null                 # R-NA
          - unique                   # R-PK
          - relationships:           # R-FK
              to: ref('ortsbezirke_referenz')
              field: ortsbezirk_id
      - name: einwohner
        tests:
          - not_null
          - dbt_utils.accepted_range: { min_value: 0 }   # R-Wertebereich
      - name: auslaenderanteil
        tests:
          - dbt_utils.accepted_range: { min_value: 0, max_value: 100 }
```
커스텀 singular test `tests/summenpruefung.sql` (R-Summenprüfung):
```sql
-- 구역 합 = 합계행('00') 이어야 통과. 반환 행이 있으면 test 실패.
with teil as (select sum(einwohner) s from {{ ref('bevoelkerung') }} where ortsbezirk_id <> '00'),
     ges  as (select einwohner g     from {{ ref('bevoelkerung') }} where ortsbezirk_id  = '00')
select * from teil, ges where s <> g
```
- `dbt test` 가 게이트: 실패 test 하나라도 있으면 exit 1 → CI 가 발행 막음.

---

## 3. Great Expectations — 감사추적 특화 (거버넌스)

```python
import great_expectations as gx
ctx = gx.get_context()
v = ctx.sources.pandas_default.read_dataframe(df)
v.expect_column_values_to_not_be_null("ortsbezirk_id")            # R-NA
v.expect_column_values_to_be_unique("ortsbezirk_id")             # R-PK
v.expect_column_values_to_match_regex("ortsbezirk_id", r"^\d{2}$")
v.expect_column_values_to_be_in_set("ortsbezirk_id", list(VALID_IDS))  # R-FK
v.expect_column_values_to_be_between("auslaenderanteil", 0, 100)  # R-Anteil
result = v.validate()   # → Data Docs(사람이 읽는 HTML 감사보고) 자동 생성
```
- 강점: **Data Docs**(HTML 리포트) — Fachbereich/Politik 에 보여줄 감사추적으로 좋다.

---

## 4. 10 Prüfroutinen → 도구 매핑

| # | Prüfroutine | pandera | dbt | GE | 트레이너 |
|---|---|---|---|---|---|
| 1 | Pflichtfelder | `nullable=False` | `not_null` | `not_be_null` | validation-gate v1 |
| 2 | Datentypen | `Column(int/str)` | dtype/`accepted_type` | `be_of_type` | de-standards |
| 3 | fehlende Werte | `nullable` | `not_null` | `not_be_null` | data-cleaning |
| 4 | Duplikate | `unique` | `unique` | `be_unique` | ortsbezirke o5 |
| 5 | Wertebereiche | `Check.in_range` | `accepted_range` | `be_between` | data-quality-detection q1 |
| 6 | PK-Eindeutigkeit | `unique=True` | `unique` | `be_unique` | validation-gate v2 |
| 7 | FK-Integrität | `Check(isin)` | `relationships` | `be_in_set` | validation-gate v2 |
| 8 | Summenprüfung | custom `Check` | singular test | custom expectation | validation-gate v3 |
| 9 | Anteilsrechnung | custom `Check` | singular test | `sum_to_be` | validation-gate v4 |
| 10 | Zeitreihenkonsistenz | custom `Check` | singular test | custom | validation-gate v5 |

---

## 5. CI 게이트 (GitHub Actions 예시)
```yaml
- run: python audit.py            # pandera lazy validate → exit 1 on SchemaErrors
- run: dbt test                   # 실패 test → exit 1
# 둘 다 통과해야 다음 스텝(publish)이 실행됨 → "veröffentlicht wird nur, was die Prüfung besteht"
```

## 면접/실무 멘트 (DE)
> „Die Prüfroutinen sind nicht per Hand, sondern deklarativ — pandera-Schema für Python, dbt-Tests im Warehouse, angebunden an die CI. Schlägt eine Prüfung fehl, bricht der Build ab und nichts wird veröffentlicht."
> — 검사 루틴은 손이 아니라 선언적으로(pandera·dbt), CI에 연결. 하나라도 실패하면 빌드 중단, 아무것도 발행 안 됨.
