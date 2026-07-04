---
source: knowledge-seed (Claude Fable 5, 컷오프 2026-01 — PostGIS 표준 주제)
fetchedAt: 2026-07-04
kind: knowledge-seed
replaceWith: https://postgis.net/workshops/postgis-intro/indexing.html (윈도우에서 chacha:corpus add)
---

# PostGIS 공간 인덱스 (GIST)

## 생성과 원리

```sql
CREATE INDEX idx_ortsbezirke_geom ON ortsbezirke USING GIST (geom);
ANALYZE ortsbezirke;  -- 통계 갱신 — 인덱스를 만들었으면 플래너에게 알려야 탄다
```

GIST 인덱스는 지오메트리의 **경계 상자(bounding box)** 트리다. 공간 연산은 2단계로 동작한다:
① 인덱스가 bbox로 후보를 빠르게 거르고(재현율 우선) ② 실제 지오메트리 연산이 정확히 판정한다.

## 인덱스를 타는 조건 — 연산자와 함수

- `&&` (bbox 교차) — 인덱스 직접 사용.
- `ST_DWithin(geom, point, distance)` — 내부적으로 bbox 확장 + 인덱스 사용. **반경 검색의 정석**:
  ```sql
  SELECT name FROM ladestationen
  WHERE ST_DWithin(geom, ST_SetSRID(ST_MakePoint(8.24, 50.08), 4326)::geography, 5000);
  ```
- `ST_Intersects`, `ST_Contains`, `ST_Within` — 최신 PostGIS는 자동으로 bbox 연산을 추가해 인덱스를 탄다.
- **인덱스를 못 타는 패턴**: `ST_Distance(geom, point) < 5000` — 함수 결과 비교라 전 행 계산.
  ST_DWithin으로 바꿔야 한다. 지오메트리를 함수로 감싼 비교(`ST_Buffer` 후 교차 등)도 주의.

## SRID와 단위 함정

- SRID 4326(WGS84)의 ST_DWithin 단위는 **도(degree)** — 미터 반경은 `::geography` 캐스팅이나
  투영 좌표계(예: 25832 UTM32N — 독일 서부)를 쓴다.
- 서로 다른 SRID 비교는 에러. `ST_Transform(geom, 25832)`로 통일 — 단, Transform 결과에는
  인덱스가 없으므로 자주 쓰면 변환 컬럼+인덱스를 따로 만든다.

## 점검 쿼리

```sql
EXPLAIN (ANALYZE) SELECT ... ;          -- "Index Scan using idx_... " 확인
SELECT COUNT(*) FROM t WHERE geom && ST_MakeEnvelope(8.1, 50.0, 8.4, 50.2, 4326);
```

인덱스가 안 타면: ① ANALYZE 했나 ② WHERE가 인덱스 가능 형태인가(위 패턴) ③ 테이블이 너무 작아
Seq Scan이 더 싼가(정상) 순서로 본다.
