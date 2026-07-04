---
source: knowledge-seed (Claude Fable 5, 컷오프 2026-01 — 시간불변 SQL 표준 주제)
fetchedAt: 2026-07-04
kind: knowledge-seed
replaceWith: https://www.postgresql.org/docs/current/tutorial-window.html (윈도우에서 chacha:corpus add)
---

# SQL 윈도우 함수 (Window Functions)

## 기본 개념

윈도우 함수는 현재 행과 관련된 행 집합(윈도우) 위에서 계산하되, GROUP BY와 달리 **행을 접지 않는다** —
입력 행 수가 그대로 유지되고 각 행에 계산 결과가 붙는다.

```sql
SELECT depname, empno, salary,
       avg(salary) OVER (PARTITION BY depname) AS dept_avg
FROM empsalary;
```

## OVER 절의 3요소

- `PARTITION BY` — 윈도우를 나누는 기준 (GROUP BY의 윈도우 버전). 생략하면 전체가 한 윈도우.
- `ORDER BY` — 윈도우 안의 순서. 순위 함수(ROW_NUMBER/RANK/DENSE_RANK)와 누적 계산에 필수.
- 프레임(frame) — `ROWS BETWEEN ... AND ...`. ORDER BY가 있으면 기본 프레임은
  `RANGE BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW` (누적), 없으면 파티션 전체.

## 자주 쓰는 함수

- `ROW_NUMBER()` — 파티션 내 고유 순번 (동점 무시). `RANK()` — 동점 같은 순위, 다음 순위 건너뜀.
  `DENSE_RANK()` — 동점 같은 순위, 건너뜀 없음.
- `LAG(col, n)` / `LEAD(col, n)` — 이전/다음 행 값. 전년 대비(YoY) 계산의 핵심:
  ```sql
  SELECT jahr, wert,
         wert - LAG(wert) OVER (ORDER BY jahr) AS delta_vorjahr
  FROM bevoelkerung;
  ```
- `SUM(...) OVER (ORDER BY ...)` — 누적합. `AVG(...) OVER (ORDER BY ... ROWS BETWEEN 2 PRECEDING AND CURRENT ROW)` — 3기간 이동평균.

## 가장 흔한 함정: WHERE에서 윈도우 함수 필터

윈도우 함수는 WHERE/HAVING **이후에** 계산된다. 따라서 윈도우 결과로 필터하려면 한 겹 감싸야 한다:

```sql
-- 틀림: WHERE rank <= 3  (윈도우 함수를 WHERE에서 직접 사용 불가)
-- 맞음:
SELECT * FROM (
  SELECT *, RANK() OVER (PARTITION BY ortsbezirk ORDER BY wert DESC) AS rang
  FROM kennzahlen
) t
WHERE rang <= 3;
```

CTE(`WITH`)로 감싸도 동일하다. 실행 순서: FROM → WHERE → GROUP BY → HAVING → **윈도우 함수** → SELECT → ORDER BY.

## 성능 노트

- 같은 OVER 절을 여러 번 쓰면 `WINDOW w AS (PARTITION BY ...)`로 이름 붙여 재사용.
- PARTITION BY + ORDER BY 조합이 인덱스 정렬 순서와 일치하면 정렬 비용이 준다.
- 파티션이 매우 클 때 프레임 지정(`ROWS`)이 `RANGE`보다 예측 가능한 성능을 준다.
