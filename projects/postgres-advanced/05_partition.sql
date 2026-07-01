-- 선언적 파티셔닝 + partition pruning. psql -d dbadv -f 05_partition.sql
DROP TABLE IF EXISTS bev CASCADE;
CREATE TABLE bev (jahr int, ortsbezirk_id int, einwohner int) PARTITION BY RANGE (jahr);
CREATE TABLE bev_2023 PARTITION OF bev FOR VALUES FROM (2023) TO (2024);
CREATE TABLE bev_2024 PARTITION OF bev FOR VALUES FROM (2024) TO (2025);
INSERT INTO bev VALUES (2023,1,100),(2024,1,110),(2023,2,200),(2024,2,210);
\echo '== partition pruning: jahr=2024 는 bev_2024 만 스캔 =='
EXPLAIN (COSTS OFF) SELECT sum(einwohner) FROM bev WHERE jahr = 2024;
\echo '== 물리 파티션별 행수 (자동 라우팅됨) =='
SELECT 'bev_2023' AS tbl, count(*) FROM bev_2023
UNION ALL SELECT 'bev_2024', count(*) FROM bev_2024 ORDER BY tbl;
