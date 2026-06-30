# Tier 3 — 성능·운영 (EXPLAIN · 인덱스 · 파티셔닝)

> 이건 "쿼리 한 줄 쳐서 채점"되는 드릴이 아니라 **면접에서 말로 설명하는 지식**이라 레퍼런스로 정리.
> PGlite에서 `EXPLAIN`은 실제로 돌아가지만(앱의 PostgreSQL 세트에서 직접 `EXPLAIN SELECT ...` 쳐볼 수 있음), 출력은 데이터가 작아 항상 Seq Scan이라 학습용으론 개념이 핵심.
> 핵심 멘트는 독일어/한국어 병기.

---

## 1. EXPLAIN 읽기 — "느린 쿼리 어떻게 고치나"의 정답

```sql
EXPLAIN (ANALYZE, BUFFERS) SELECT * FROM fact_bevoelkerung WHERE jahr = 2024;
```
- `EXPLAIN` = 실행계획(추정). `ANALYZE` = **실제로 실행**해 실측 시간·행수. `BUFFERS` = 읽은 버퍼(캐시 hit/디스크 read).
- **위에서 아래가 아니라 안쪽(가장 들여쓴 노드)부터** 실행된다.

### 꼭 구분할 노드
| 노드 | 의미 | 신호 |
|---|---|---|
| **Seq Scan** | 테이블 전수 스캔 | 큰 테이블에서 나오면 인덱스 부재 의심 |
| **Index Scan** | 인덱스로 행 찾기 | 선택도 높은(few rows) 조건에 좋음 |
| **Index Only Scan** | 인덱스만으로 응답(테이블 안 봄) | covering 인덱스 효과 |
| **Bitmap Heap Scan** | 인덱스로 위치 모은 뒤 묶어 읽기 | 중간 선택도에 유리 |
| **Nested Loop / Hash Join / Merge Join** | 조인 방식 | 행수·정렬 상태에 따라 플래너가 선택 |

### 핵심 수치
- `cost=0.00..20.62` = 추정비용(시작..총). `rows=283` = **추정** 행수.
- `ANALYZE` 시 `actual time=... rows=...` = **실측**. **추정 rows vs 실측 rows 가 크게 어긋나면** 통계 부정확 → `ANALYZE <table>` 로 통계 갱신.

> 멘트: „Ich lese den Plan von innen nach außen, vergleiche geschätzte und tatsächliche Zeilen, und prüfe ob ein Seq Scan durch einen passenden Index zum Index Scan wird." / "플랜을 안쪽부터 읽고, 추정·실측 행수를 비교하고, Seq Scan이 적절한 인덱스로 Index Scan이 되는지 봅니다."

---

## 2. 인덱스 종류 — "어떤 인덱스를?"

| 종류 | 쓰는 데이터/연산 | 예 |
|---|---|---|
| **B-tree** (기본) | 등호·범위·정렬 (`=`, `<`, `>`, `BETWEEN`, `ORDER BY`) | `CREATE INDEX ON fact_bevoelkerung(jahr);` |
| **GiST** | 공간·범위 타입 (PostGIS geometry, `tsrange`) | geo 좌표, `&&` 교차, KNN `<->` |
| **GIN** | 다중값 (`jsonb`, 배열, 전문검색 `tsvector`) | `CREATE INDEX ON t USING GIN (tags);` |
| **BRIN** | 거대·물리정렬된 시계열 (수억 행) | 시간순 적재 로그, 작은 인덱스로 범위 스캔 |
| **partial** | 일부 행만 (`WHERE`) | `CREATE INDEX ON angebote(preis) WHERE preis > 0;` |
| **expression** | 함수 결과 | `CREATE INDEX ON kunden(lower(email));` |
| **covering** (`INCLUDE`) | 인덱스만으로 응답 | `CREATE INDEX ON t(jahr) INCLUDE (einwohner);` → Index Only Scan |

### 면접 포인트
- **인덱스는 공짜가 아니다**: 읽기는 빨라지지만 INSERT/UPDATE/DELETE마다 인덱스도 갱신 → 쓰기 비용·디스크 증가. 그래서 **자주 필터/조인/정렬하는 컬럼에만**.
- **함수로 감싼 컬럼은 인덱스를 못 탄다**: `WHERE strftime(...)`/`WHERE lower(col)=...` → expression 인덱스가 필요. (그래서 `WHERE jahr >= '2024-01-01'` 범위가 `WHERE EXTRACT(year ...) = 2024` 보다 유리.)
- **선택도(selectivity)**: 결과가 전체의 소수일 때 인덱스가 이득. 거의 다 매칭되면 Seq Scan이 더 빠를 수 있다.
- **복합 인덱스 순서**: `(a, b)` 인덱스는 `a` 또는 `a,b` 조건엔 듣지만 `b` 단독엔 약함(좌측 접두 규칙).

> 멘트: „GiST für Geodaten, GIN für jsonb/Arrays, BRIN für sehr große, physisch sortierte Zeitreihen — B-tree als Default." / "지오는 GiST, jsonb·배열은 GIN, 거대 시계열은 BRIN, 기본은 B-tree."

---

## 3. 선언적 파티셔닝 — 수억 행 시계열

```sql
CREATE TABLE messung (jahr int, ...) PARTITION BY RANGE (jahr);
CREATE TABLE messung_2024 PARTITION OF messung FOR VALUES FROM (2024) TO (2025);
```
- 큰 테이블을 연도/범위로 물리 분할 → 쿼리가 해당 파티션만 스캔(**partition pruning**), 오래된 파티션 통째 `DROP`(아카이빙) 쉬움.
- 통계청의 장기 시계열(인구·측정 데이터)에 적합. **언제 도입?** 단일 테이블이 수천만~수억 행이고 보통 기간으로 조회·만료될 때.

> 멘트: „Bei sehr großen Zeitreihen partitioniere ich nach Jahr (RANGE), damit Queries nur relevante Partitionen scannen und alte Daten partitionsweise archiviert werden." / "거대 시계열은 연도 RANGE로 파티셔닝해 관련 파티션만 스캔하고 오래된 데이터를 파티션 단위로 아카이빙합니다."

---

## 직접 해보기 (앱의 PostgreSQL 세트에서)
`PostgreSQL 고급 ①/②` 세트의 에디터에 그대로 쳐볼 수 있다(채점은 안 되지만 실행됨):
```sql
EXPLAIN ANALYZE SELECT * FROM fact_bevoelkerung WHERE jahr = 2024;
CREATE INDEX idx_jahr ON fact_bevoelkerung(jahr);
EXPLAIN SELECT * FROM fact_bevoelkerung WHERE jahr = 2024;  -- 계획 변화 관찰(데이터가 작아 보통 Seq Scan 유지)
```

## 안 봐도 되는 것 (analyst 범위 밖)
쿼리플래너 내부 cost 모델, 락/MVCC 심화, autovacuum 튜닝, 복제·샤딩 — **DBA 영역**. "개념은 안다" 수준이면 충분.
