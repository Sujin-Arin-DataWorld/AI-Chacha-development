-- PostGIS 미니 프로젝트: 충전소(Ladestationen) → Ortsbezirk 공간 배정
-- 실제 PostgreSQL + PostGIS 에서 실행(브라우저 트레이너 PGlite 엔 PostGIS 없음).
-- 실행: psql -d postgis_demo -f schema.sql

CREATE EXTENSION IF NOT EXISTS postgis;

DROP TABLE IF EXISTS ladestationen, ortsbezirke;

-- 구역: 폴리곤(EPSG:4326, 경위도). 교육용으로 단순 사각형.
CREATE TABLE ortsbezirke (
  ortsbezirk_id text PRIMARY KEY,
  name          text,
  geom          geometry(Polygon, 4326)
);

-- 충전소: 점(POINT, 4326) + 정격출력.
CREATE TABLE ladestationen (
  id              serial PRIMARY KEY,
  name            text,
  nennleistung_kw numeric,
  geom            geometry(Point, 4326)
);

INSERT INTO ortsbezirke (ortsbezirk_id, name, geom) VALUES
  ('01','Mitte',    ST_GeomFromText('POLYGON((8.23 50.08, 8.25 50.08, 8.25 50.09, 8.23 50.09, 8.23 50.08))', 4326)),
  ('14','Biebrich', ST_GeomFromText('POLYGON((8.22 50.05, 8.24 50.05, 8.24 50.06, 8.22 50.06, 8.22 50.05))', 4326));

INSERT INTO ladestationen (name, nennleistung_kw, geom) VALUES
  ('LS-Mitte-1',  50,  ST_SetSRID(ST_MakePoint(8.240, 50.085), 4326)),  -- Mitte 안
  ('LS-Biebrich', 22,  ST_SetSRID(ST_MakePoint(8.235, 50.055), 4326)),  -- Biebrich 안
  ('LS-Mitte-2',  150, ST_SetSRID(ST_MakePoint(8.245, 50.082), 4326)),  -- Mitte 안
  ('LS-Aussen',   11,  ST_SetSRID(ST_MakePoint(8.300, 50.100), 4326));  -- 어느 구역에도 없음

-- 공간 인덱스(GiST): 공간 조인/검색 성능의 핵심.
CREATE INDEX idx_ortsbezirke_geom  ON ortsbezirke  USING GIST(geom);
CREATE INDEX idx_ladestationen_geom ON ladestationen USING GIST(geom);

ANALYZE ortsbezirke;
ANALYZE ladestationen;
