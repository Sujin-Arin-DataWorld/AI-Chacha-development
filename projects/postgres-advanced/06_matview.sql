-- Materialized View + REFRESH CONCURRENTLY. psql -d dbadv -f 06_matview.sql
DROP MATERIALIZED VIEW IF EXISTS mv_kpi;
DROP TABLE IF EXISTS fakt;
CREATE TABLE fakt (ob int, wert int);
INSERT INTO fakt SELECT (g % 5) + 1, g FROM generate_series(1, 100) g;
CREATE MATERIALIZED VIEW mv_kpi AS SELECT ob, sum(wert) AS s FROM fakt GROUP BY ob;
CREATE UNIQUE INDEX ON mv_kpi(ob);   -- CONCURRENTLY 전제조건
\echo '== MatView 최초 (ob=1) =='
SELECT * FROM mv_kpi WHERE ob = 1;
INSERT INTO fakt VALUES (1, 1000);
REFRESH MATERIALIZED VIEW CONCURRENTLY mv_kpi;
\echo '== 원본 +1000 후 REFRESH CONCURRENTLY (ob=1 갱신됨) =='
SELECT * FROM mv_kpi WHERE ob = 1;
