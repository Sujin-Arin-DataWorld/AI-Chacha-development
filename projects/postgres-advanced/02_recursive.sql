-- WITH RECURSIVE: 조직도 계층 전개(경로·레벨). psql -d dbadv -f 02_recursive.sql
DROP TABLE IF EXISTS org;
CREATE TABLE org (id int PRIMARY KEY, name text, chef_id int REFERENCES org(id));
INSERT INTO org VALUES
 (1,'Amtsleitung',NULL),(2,'Statistik',1),(3,'Geodaten',1),
 (4,'Analyse',2),(5,'Pipeline',2),(6,'Kartografie',3);
\echo '== 계층 전개 (레벨 + 경로) =='
WITH RECURSIVE tree AS (
  SELECT id, name, chef_id, 1 AS ebene, name::text AS pfad
  FROM org WHERE chef_id IS NULL
  UNION ALL
  SELECT o.id, o.name, o.chef_id, t.ebene + 1, t.pfad || ' > ' || o.name
  FROM org o JOIN tree t ON o.chef_id = t.id
)
SELECT ebene, pfad FROM tree ORDER BY pfad;
