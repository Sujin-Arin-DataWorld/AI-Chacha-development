-- 트랜잭션 원자성·SAVEPOINT (단일 세션, 결정적). psql -d dbadv -f 07_concurrency.sql
DROP TABLE IF EXISTS konten;
CREATE TABLE konten (id int PRIMARY KEY, saldo int);
INSERT INTO konten VALUES (1,100),(2,200);
\echo '== 원자성: BEGIN → 변경 → ROLLBACK 하면 없던 일 =='
BEGIN;
  UPDATE konten SET saldo = 0 WHERE id = 1;
  SAVEPOINT sp1;
  UPDATE konten SET saldo = -999 WHERE id = 2;
  ROLLBACK TO sp1;              -- id=2 변경만 취소(부분 롤백)
ROLLBACK;                       -- 전체 취소 → 아무 변경도 커밋 안 됨
SELECT id, saldo FROM konten ORDER BY id;   -- 100,200 그대로
\echo '== 동시성(2세션)은 07_concurrency_demo.sh 로 실증 (데드락·잠금대기) =='
