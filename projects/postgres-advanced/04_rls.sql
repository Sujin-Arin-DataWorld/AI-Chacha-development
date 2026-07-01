-- 역할 + Row-Level Security(행수준 보안 = Geheimhaltung/접근제어). psql -d dbadv -f 04_rls.sql
DROP TABLE IF EXISTS statistik;
CREATE TABLE statistik (id int, amt text, wert int);
INSERT INTO statistik VALUES (1,'stat',10),(2,'stat',20),(3,'geo',30);
ALTER TABLE statistik ENABLE ROW LEVEL SECURITY;
DROP ROLE IF EXISTS r_stat;
CREATE ROLE r_stat;
GRANT SELECT ON statistik TO r_stat;
CREATE POLICY p_stat ON statistik FOR SELECT TO r_stat USING (amt = 'stat');
\echo '== 소유자로 조회 (전체 3행) =='
SELECT count(*) AS alle FROM statistik;
\echo '== r_stat 역할로 조회 (RLS: amt=stat 인 2행만) =='
SET ROLE r_stat;
SELECT count(*) AS nur_stat FROM statistik;
RESET ROLE;
