# PostGIS · 실전 공간 SQL (비채점 참조)

> PGlite 에는 PostGIS 확장이 없어 트레이너에서 실행되지 않는다. 실행 가능한 공간 연산은
> SQLite Geo 세트(내장 수학함수 Haversine)가 담당한다. 이 시트는 **진짜 Geodatenbank(PostgreSQL+PostGIS)**
> 에서 쓰는 문법을 면접·실무용으로 정리한 것 — Wiesbaden Amt 의 VC Map·Lagebild 지도 레이어가 이 위에서 돈다.

## 좌표계 (SRID)
| SRID | 이름 | 용도 |
|---|---|---|
| **4326** | WGS84 (경위도, 도) | 공개 배포·웹지도(Leaflet/MapLibre) 기본 |
| **25832** | ETRS89 / UTM 32N (미터) | 면적·거리 계산(독일 표준). 계산 전 이걸로 변환 |

## 핵심 함수
```sql
-- 점-in-폴리곤: 충전소를 구역에 배정 (Ladestationen → Ortsbezirk)
SELECT d.ortsbezirk_nummer, COUNT(*) AS anzahl, SUM(s.nennleistung_kw) AS kw_gesamt
FROM ladestationen s
JOIN ortsbezirke d ON ST_Within(s.geom, d.geom)   -- ST_Contains(d.geom, s.geom) 와 동치(인자 순서 반대)
GROUP BY d.ortsbezirk_nummer
ORDER BY kw_gesamt DESC;

-- 배정 안 된 점(품질 이슈): 어느 구역에도 안 들어가는 충전소
SELECT s.* FROM ladestationen s
LEFT JOIN ortsbezirke d ON ST_Within(s.geom, d.geom)
WHERE d.ortsbezirk_nummer IS NULL;

-- 지오메트리 검증·복구 (발행 전 게이트)
SELECT id, ST_IsValid(geom) FROM ortsbezirke WHERE NOT ST_IsValid(geom);
UPDATE ortsbezirke SET geom = ST_MakeValid(geom) WHERE NOT ST_IsValid(geom);

-- 면적(m²→ha): 미터 좌표계로 변환 후 계산
SELECT ortsbezirk_nummer, ST_Area(ST_Transform(geom, 25832)) / 10000 AS ha
FROM ortsbezirke;

-- 거리·반경: 500m 안의 시설
SELECT a.name FROM einrichtungen a, haltestellen h
WHERE ST_DWithin(ST_Transform(a.geom,25832), ST_Transform(h.geom,25832), 500);

-- Leaflet/MapLibre 로 바로 넘길 GeoJSON
SELECT ortsbezirk_nummer, ST_AsGeoJSON(geom) FROM ortsbezirke;
```

## 성능
```sql
CREATE INDEX idx_ortsbezirke_geom ON ortsbezirke USING GIST(geom);  -- 공간 인덱스(R-Tree 계열)
```
공간 조인/반경검색은 GiST 인덱스 없이는 전수 비교라 느리다. 지도 데이터엔 사실상 필수.

## 트레이너 대응
- **실행 가능**: SQLite Geo 세트 — bounding-box·Haversine·최근접이웃을 내장 수학함수로 구현(PostGIS 없이).
- **프로토타입 대체**: Python 은 `geopandas.sjoin(points, polys, predicate='within')` 또는 `shapely` 의 `polygon.contains(point)` 로 점-in-폴리곤을 재현(면접에서 실제로 이렇게 시연).

## 면접 멘트 (DE)
> „Punkt-in-Polygon habe ich im Prototyp mit **shapely** gemacht; in einer Geodatenbank ist das `ST_Within` plus GROUP BY. Flächen rechne ich nach **ST_Transform auf EPSG:25832** (Meter), und für Performance lege ich einen **GiST-Index** an. `ST_AsGeoJSON` liefert direkt Daten für die Karte."

## DE/KO 용어
Geodatenbank 공간 데이터베이스 · Punkt/Linie/Fläche 점/선/면(POINT/LINESTRING/POLYGON) · räumlicher Verbund 공간 조인 · Projektion 투영/좌표변환 · Schwerpunkt 중심점(Centroid) · Umring 외곽선(Ring).
