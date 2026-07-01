-- 캡스톤 Geodaten 변형: 같은 choropleth 를 PostGIS(실 DB)로. psql -d postgis_demo -f postgis.sql
CREATE EXTENSION IF NOT EXISTS postgis;
DROP TABLE IF EXISTS kaufkraft, ortsbezirke_geo;

CREATE TABLE ortsbezirke_geo (ortsbezirk_id text PRIMARY KEY, name text, geom geometry(Polygon,4326));
CREATE TABLE kaufkraft (ortsbezirk_id text PRIMARY KEY, kaufkraft int, einwohner int);

INSERT INTO ortsbezirke_geo VALUES
 ('01','Mitte',               ST_GeomFromText('POLYGON((8.23 50.08,8.25 50.08,8.25 50.09,8.23 50.09,8.23 50.08))',4326)),
 ('05','Südost',              ST_GeomFromText('POLYGON((8.25 50.06,8.27 50.06,8.27 50.07,8.25 50.07,8.25 50.06))',4326)),
 ('08','Westend/Bleichstraße',ST_GeomFromText('POLYGON((8.21 50.08,8.23 50.08,8.23 50.09,8.21 50.09,8.21 50.08))',4326)),
 ('14','Biebrich',            ST_GeomFromText('POLYGON((8.22 50.04,8.24 50.04,8.24 50.05,8.22 50.05,8.22 50.04))',4326)),
 ('19','Sonnenberg',          ST_GeomFromText('POLYGON((8.26 50.10,8.28 50.10,8.28 50.11,8.26 50.11,8.26 50.10))',4326));

INSERT INTO kaufkraft VALUES ('01',35775,20000),('05',38000,17000),('08',28000,17000),('14',30000,39000),('19',42000,8000);
CREATE INDEX idx_ozg_geom ON ortsbezirke_geo USING GIST(geom);

\echo '== Stadt-Ø Kaufkraft (einwohnergewichtet) =='
SELECT round(sum(kaufkraft*einwohner)::numeric / sum(einwohner)) AS stadt_gewichtet FROM kaufkraft;

\echo '== Fläche je Ortsbezirk (ha, ST_Transform 25832) =='
SELECT ortsbezirk_id, round((ST_Area(ST_Transform(geom,25832))/10000)::numeric,1) AS ha
FROM ortsbezirke_geo ORDER BY ortsbezirk_id;

\echo '== Choropleth-GeoJSON (ST_AsGeoJSON + kaufkraft-Property, ready für Leaflet) =='
SELECT jsonb_build_object(
  'type','FeatureCollection',
  'features', jsonb_agg(jsonb_build_object(
     'type','Feature',
     'properties', jsonb_build_object('id',o.ortsbezirk_id,'name',o.name,'kaufkraft',k.kaufkraft),
     'geometry', ST_AsGeoJSON(o.geom)::jsonb))
) AS choropleth
FROM ortsbezirke_geo o JOIN kaufkraft k USING (ortsbezirk_id);
