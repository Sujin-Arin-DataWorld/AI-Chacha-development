---
source: knowledge-seed (Claude Fable 5, 컷오프 2026-01 — SQL/PostgreSQL 표준 기본, 시간불변)
fetchedAt: 2026-07-08
kind: knowledge-seed
replaceWith: https://www.postgresql.org/docs/current/tutorial-sql.html (윈도우에서 chacha:corpus add)
---

# PostgreSQL 기본 조회·집계 (Basics)

통계청 분석의 8할은 "골라서(SELECT) → 거르고(WHERE) → 묶어서(GROUP BY) → 집계(agg)"하는 단일문장 SQL이다.
아래는 그 뼈대다.

## 실행 순서 vs 작성 순서

작성은 `SELECT … FROM … WHERE … GROUP BY … HAVING … ORDER BY … LIMIT` 순서지만, **논리적 실행 순서는 다르다**:
`FROM → WHERE → GROUP BY → 집계 → HAVING → SELECT → ORDER BY → LIMIT`. 이 순서를 알면 흔한 실수가 풀린다 —
`SELECT`에서 만든 별칭(alias)을 `WHERE`에서 못 쓰는 이유(WHERE가 SELECT보다 먼저 실행), 집계 결과를
거르려면 `HAVING`을 써야 하는 이유(집계 후에 실행)가 여기서 나온다.

## 거르기: WHERE vs HAVING

```sql
SELECT bezirk, count(*) AS anzahl, avg(wert) AS mittel
FROM messwerte
WHERE jahr = 2024            -- 집계 '전' 개별 행 필터
GROUP BY bezirk
HAVING count(*) >= 5         -- 집계 '후' 그룹 필터
ORDER BY mittel DESC;
```

- `WHERE`는 GROUP BY 전에 **개별 행**을 거른다 — 집계함수를 쓸 수 없다.
- `HAVING`은 GROUP BY 후에 **그룹(집계 결과)**을 거른다 — 집계함수를 쓴다.

## 집계함수와 NULL

- `count(*)`는 행 수(NULL 포함). `count(col)`은 **col이 NULL이 아닌** 행만 센다 — 결측 파악에 이 차이가 핵심.
- `avg/sum/min/max`는 **NULL을 무시**하고 계산한다. 그래서 `avg(wert)`는 "값이 있는 것들의 평균"이지 전체
  평균이 아니다 — 분모가 다를 수 있음을 해석 때 명시한다.
- 0으로 나누기 방지: `sum(a) / nullif(sum(b), 0)` — 분모가 0이면 NULL로 만들어 에러 대신 NULL을 반환.

## 조인 기본

```sql
SELECT b.name, m.mittel
FROM bezirke b
LEFT JOIN (SELECT bezirk_id, avg(wert) AS mittel FROM messwerte GROUP BY bezirk_id) m
  ON m.bezirk_id = b.id;
```

- `INNER JOIN`은 양쪽에 짝이 있는 행만. `LEFT JOIN`은 왼쪽(기준) 표를 모두 보존하고 짝 없으면 오른쪽을 NULL로.
- **모든 구역을 빠짐없이** 보고 싶은데 측정이 없는 구역도 있으면 → 기준 표를 보존하는 `LEFT JOIN`이 답이다.
- 함정: 특정 연도로 좁히는 조건을 `WHERE`에 두면 LEFT JOIN의 NULL 행이 걸러진다 — 보존이 필요하면 그 조건을
  조인 `ON`에 붙인다.

## CTE로 가독성

복잡한 쿼리는 `WITH`(CTE)로 단계를 이름 붙여 쪼갠다 — 서브쿼리 중첩보다 읽기 쉽고, 같은 중간결과를 재사용한다.

```sql
WITH jahres_mittel AS (
  SELECT bezirk, avg(wert) AS mittel FROM messwerte WHERE jahr = 2024 GROUP BY bezirk
)
SELECT * FROM jahres_mittel WHERE mittel > 50 ORDER BY mittel DESC;
```

## 흔한 에러 한 줄 진단

- `column "x" must appear in the GROUP BY clause or be used in an aggregate function` → SELECT에 집계 안 한
  컬럼이 GROUP BY에 없음. 그 컬럼을 GROUP BY에 넣거나 집계함수로 감싸라.
- `division by zero` → 분모에 `nullif(…, 0)`.
- alias를 WHERE에서 못 씀 → 논리 실행순서 때문. WHERE엔 원식을, alias 필터는 HAVING이나 바깥 CTE에서.
