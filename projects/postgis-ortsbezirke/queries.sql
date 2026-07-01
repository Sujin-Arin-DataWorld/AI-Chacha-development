-- PostGIS 실전 쿼리 (schema.sql 먼저 실행). psql -d postgis_demo -f queries.sql

\echo '== Q1: 충전소 → 구역 배정 + 집계 (ST_Within, 점-in-폴리곤) =='
SELECT d.ortsbezirk_id, d.name,
       COUNT(s.id) AS anzahl,
       COALESCE(SUM(s.nennleistung_kw), 0) AS kw_gesamt
FROM ortsbezirke d
LEFT JOIN ladestationen s ON ST_Within(s.geom, d.geom)
GROUP BY d.ortsbezirk_id, d.name
ORDER BY d.ortsbezirk_id;

\echo '== Q2: 배정 안 된 충전소 (품질 이슈: 어느 구역에도 안 들어감) =='
SELECT s.name
FROM ladestationen s
LEFT JOIN ortsbezirke d ON ST_Within(s.geom, d.geom)
WHERE d.ortsbezirk_id IS NULL
ORDER BY s.name;

\echo '== Q3: 구역 면적 (ha) — ST_Transform 으로 미터 좌표계(25832) 변환 후 ST_Area =='
SELECT ortsbezirk_id,
       ROUND((ST_Area(ST_Transform(geom, 25832)) / 10000)::numeric, 1) AS ha
FROM ortsbezirke
ORDER BY ortsbezirk_id;

\echo '== Q4: 각 충전소의 가장 가까운 구역 중심 (ST_Centroid + ST_Distance, LATERAL) =='
SELECT s.name AS station, d.name AS naechster_bezirk
FROM ladestationen s
CROSS JOIN LATERAL (
  SELECT o.name
  FROM ortsbezirke o
  ORDER BY ST_Distance(ST_Transform(s.geom, 25832),
                       ST_Transform(ST_Centroid(o.geom), 25832))
  LIMIT 1
) d
ORDER BY s.name;

\echo '== Q5: 지오메트리 유효성 + GeoJSON (지도로 바로 넘길 형태) =='
SELECT ortsbezirk_id, ST_IsValid(geom) AS valid,
       ST_AsGeoJSON(geom) AS geojson
FROM ortsbezirke
ORDER BY ortsbezirk_id
LIMIT 1;

\echo '== Q6: EXPLAIN — 공간 조인 실행계획 (GiST 인덱스 활용) =='
EXPLAIN
SELECT d.ortsbezirk_id, s.name
FROM ortsbezirke d JOIN ladestationen s ON ST_Contains(d.geom, s.geom);
