-- 성능 튜닝: EXPLAIN ANALYZE 로 seq-scan → index-scan 확인. psql -d dbadv -f 01_explain_index.sql
DROP TABLE IF EXISTS messwerte;
CREATE TABLE messwerte (id bigint, ortsbezirk_id int, wert numeric, ts date);
INSERT INTO messwerte
  SELECT g, (g % 26) + 1, round((random()*100)::numeric,2), DATE '2020-01-01' + (g % 2000)
  FROM generate_series(1, 200000) g;
ANALYZE messwerte;
\echo '== VORHER: WHERE ortsbezirk_id=7 (인덱스 없음) =='
EXPLAIN (ANALYZE, TIMING OFF, SUMMARY OFF) SELECT count(*) FROM messwerte WHERE ortsbezirk_id = 7;
CREATE INDEX idx_mw_ob ON messwerte(ortsbezirk_id);
ANALYZE messwerte;
\echo '== NACHHER: 같은 쿼리 (B-tree 인덱스 후) =='
EXPLAIN (ANALYZE, TIMING OFF, SUMMARY OFF) SELECT count(*) FROM messwerte WHERE ortsbezirk_id = 7;
\echo '== 부분 인덱스(partial): 특정 조건만 인덱싱 =='
CREATE INDEX idx_mw_recent ON messwerte(ts) WHERE ts >= DATE '2024-01-01';
EXPLAIN (COSTS OFF) SELECT count(*) FROM messwerte WHERE ts >= DATE '2024-06-01';
