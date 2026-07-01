# 고급 SQL · DB 엔지니어링 (실제 PostgreSQL)

> 브라우저 트레이너(PGlite)는 **결과집합 채점 + 작은 데이터**라 DDL·DBA·성능을 못 가르친다.
> 여기는 **진짜 PostgreSQL 16** 에서 "데이터베이스를 다루는" 6가지를 실행·검증한다. 전부 로컬 실행 확인됨.

## 실행
```bash
export PATH="$(brew --prefix postgresql@16)/bin:$PATH"   # psql PATH (필요 시)
createdb dbadv
psql -d dbadv -f 01_explain_index.sql      # 또는 ./run.sh / make all
```

## 6가지 (검증된 proof)

### 01 성능 튜닝 — EXPLAIN ANALYZE + 인덱스 ⭐
20만 행에서 `WHERE ortsbezirk_id=7`:
```
VORHER : Parallel Seq Scan on messwerte  (Rows Removed by Filter: 96154)   cost≈3757
NACHHER: Bitmap Index Scan on idx_mw_ob  (Index Cond: ortsbezirk_id = 7)   cost≈1469
```
→ **seq-scan → index-scan** 을 눈으로 확인. + **부분 인덱스**(`WHERE ts>=…`) 도 실습. **DB 튜닝의 핵심.**

### 02 WITH RECURSIVE — 계층/그래프
조직도를 레벨+경로로 전개(`Amtsleitung > Statistik > Analyse`). 재귀로 임의 깊이 트리·전이폐쇄·사이클.

### 03 PL/pgSQL + 트리거 — 감사(Audit)
`saldo` 변경 시 자동 로깅. 실제 변경 2건만 기록(무변경 UPDATE는 `IS DISTINCT FROM` 로 무시). DB 안에서 도는 로직.

### 04 역할 + RLS(Row-Level Security) — 접근제어/Geheimhaltung
`amt='stat'` 정책 → 소유자는 3행, `r_stat` 역할은 **2행만** 봄. 통계비밀·부서별 데이터 접근을 **DB 레벨**에서 강제.

### 05 선언적 파티셔닝 — 스케일
`bev` 를 연도로 파티션. `WHERE jahr=2024` 시 EXPLAIN 이 **`bev_2024` 만 스캔**(partition pruning) → 대용량에서 필수.

### 06 Materialized View — 리포팅 성능
집계를 물리 저장, 원본 변경 후 `REFRESH MATERIALIZED VIEW CONCURRENTLY`(고유인덱스 전제)로 잠금 없이 갱신(1050→2050).

### 07 트랜잭션·동시성 (2세션 실증) ⭐
`07_concurrency.sql`(원자성·SAVEPOINT·부분 롤백) + `./07_concurrency_demo.sh`(진짜 2세션):
```
① Lock-Wait : A가 id=1 을 2초 잠금 → B의 UPDATE 는 1.63s 대기 후 성공
② Deadlock  : A(1→2)·B(2→1) 반대 순서 → ERROR: deadlock detected (Postgres가 탐지, 한 세션 중단)
```
→ MVCC·잠금·격리·`SELECT FOR UPDATE`·데드락을 **실제로** 본다.

## 트레이너와의 관계 (역할 분담)
| | 어디서 | 왜 |
|---|---|---|
| **분석 쿼리 SQL**(윈도우·CTE·OLAP·집합) | 브라우저 트레이너(6 PG 세트) | 결과집합 채점으로 반복 |
| **DB 엔지니어링**(성능·DDL·트랜잭션·PL/pgSQL·RLS·파티션·MatView) | **이 프로젝트(실 Postgres)** | 채점 불가 + 실 플랜 필요 |

## 더 나아가려면 (실무 DBA — 실서버·고부하)
- `EXPLAIN (ANALYZE, BUFFERS)` 로 I/O·캐시, 조인전략(hash/merge/nested loop), 통계(`pg_stats`)
- `VACUUM`/`ANALYZE`·`pg_stat_*` 모니터링·백업/복구·복제(streaming)·커넥션 풀(PgBouncer)
- 격리수준(SERIALIZABLE) 실패·재시도, advisory lock, 파티션+병렬쿼리 튜닝
