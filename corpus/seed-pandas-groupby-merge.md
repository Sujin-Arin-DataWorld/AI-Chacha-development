---
source: knowledge-seed (Claude Fable 5, 컷오프 2026-01 — pandas 표준 주제)
fetchedAt: 2026-07-04
kind: knowledge-seed
replaceWith: https://pandas.pydata.org/docs/user_guide/groupby.html (윈도우에서 chacha:corpus add)
---

# pandas groupby · merge 핵심

## groupby: agg vs transform vs filter

- `agg` — 그룹당 **한 행으로 접는다**: `df.groupby("bezirk")["wert"].agg(["mean", "sum"])`
- `transform` — **행 수 유지**, 그룹 계산 결과를 각 행에 브로드캐스트. 그룹평균 대비 편차, 그룹 결측 대체의 정석:
  ```python
  df["wert_norm"] = df["wert"] - df.groupby("bezirk")["wert"].transform("mean")
  df["wert"] = df["wert"].fillna(df.groupby("bezirk")["wert"].transform("median"))
  ```
- `filter` — 조건을 만족하는 **그룹 전체**를 남기거나 버림: `df.groupby("bezirk").filter(lambda g: len(g) >= 3)`
- 다중 집계·이름 지정: `df.groupby("bezirk").agg(mittel=("wert","mean"), anzahl=("wert","size"))`
- `observed=True` — 카테고리형 그룹에서 빈 조합 제외 (범주형 키에서 기본 동작 주의).

## merge: how의 의미와 행 폭발

- `how="left"` — **왼쪽 키 전부 유지** (오른쪽에 없으면 NaN). right/inner/outer는 각각 오른쪽/교집합/합집합.
- **행 폭발 함정**: 오른쪽에 같은 키가 n행이면 왼쪽 행이 n배로 복제된다. 병합 전 점검:
  ```python
  assert df_right["key"].is_unique, "오른쪽 키 중복 — 행 폭발 위험"
  # 또는 merge(..., validate="one_to_one" | "many_to_one")  ← 위반 시 즉시 에러
  ```
- `indicator=True` — `_merge` 컬럼(left_only/right_only/both)으로 대사(reconciliation). 출처 정합성 감사에 유용.
- 키 타입 불일치(문자 "01" vs 숫자 1)는 조용히 0건 매칭을 만든다 — 독일 행정코드(선행 0)는 반드시 문자열로.

## 독일 로캘 숫자 파싱

```python
pd.read_csv(f, decimal=",", thousands=".", dtype={"ortsbezirk_nr": str}, encoding="utf-8")
# 인코딩이 깨지면(ä→Ã¤): encoding="latin-1" 또는 원본 확인. 선행 0 보존은 dtype=str.
```

## 성능 습관

- 반복문 대신 벡터 연산·groupby. `df.itertuples()`가 필요한 경우는 드물다.
- 큰 CSV는 `usecols=`로 필요한 컬럼만, `dtype` 명시로 메모리 절감.
- 체이닝 중간 결과 확인: `.pipe(lambda d: (print(d.shape), d)[1])` 패턴 또는 단계 분리.
