# PostGIS 미니 프로젝트 — 충전소 → Ortsbezirk 공간 배정

> **실제 PostgreSQL + PostGIS 에서 돌아가는** 미니 프로젝트(브라우저 트레이너의 PGlite 엔 PostGIS 없음 → 이건 별도 실행).
> 실무 시나리오: GeoJSON 으로만 오는 충전소(Ladestationen) 점들을 26 Ortsbezirke 폴리곤에 **점-in-폴리곤**으로 배정해 대시보드 집계.
> 로컬 검증 완료: PostgreSQL 16 + **PostGIS 3.6** (GEOS/PROJ).

## 실행
```bash
createdb postgis_demo                       # 최초 1회
psql -d postgis_demo -f schema.sql          # 확장·테이블·시드·GiST 인덱스
psql -d postgis_demo -f queries.sql         # 6개 실전 쿼리
# 또는:  ./run.sh
```
> 전제: `psql` PATH 에 있어야 함(Homebrew: `export PATH="$(brew --prefix postgresql@16)/bin:$PATH"`).

## 무엇을 하나 (검증된 출력)

| 쿼리 | PostGIS 함수 | 결과(검증) |
|---|---|---|
| **Q1** 배정+집계 | `ST_Within` + LEFT JOIN + GROUP BY | Mitte 2개 200kW · Biebrich 1개 22kW |
| **Q2** 미배정 탐지 | `ST_Within` + `IS NULL` | LS-Aussen (어느 구역에도 없음 = 품질 이슈) |
| **Q3** 면적(ha) | `ST_Area(ST_Transform(geom,25832))` | 159.1 / 159.2 ha (미터 좌표계 변환 후) |
| **Q4** 최근접 구역 | `ST_Centroid` + `ST_Distance` + LATERAL | 각 충전소 → 가장 가까운 구역 중심 |
| **Q5** 유효성+GeoJSON | `ST_IsValid` + `ST_AsGeoJSON` | valid=t + 지도용 GeoJSON |
| **Q6** 실행계획 | `EXPLAIN` | **GiST 공간 인덱스 사용** (`Index Cond: geom @ d.geom`) |

## 핵심 개념
- **좌표계**: 저장·GeoJSON 은 EPSG:4326(경위도), **면적·거리 계산 전 `ST_Transform(…, 25832)`** 로 미터(UTM32N)로.
- **점-in-폴리곤**: `ST_Within(point, polygon)` (= `ST_Contains(polygon, point)`). 이름·ID 조인이 아니라 **좌표로** 구역 배정.
- **품질**: LEFT JOIN 후 `IS NULL` 로 미배정 점(경계 밖·오좌표) 탐지 → korrigieren/zurückfragen.
- **성능**: `USING GIST(geom)` 인덱스가 공간 조인을 전수비교에서 인덱스 스캔으로. EXPLAIN 으로 확인.

## 프로토타입 대체 (면접에서 실제로 쓴 방식)
PostGIS 가 없을 때 Python `shapely`/`geopandas` 로 동일 로직:
```python
import geopandas as gpd
pts = gpd.read_file("ladestationen.geojson")      # points, EPSG:4326
obz = gpd.read_file("ortsbezirke.geojson")        # polygons
joined = gpd.sjoin(pts, obz, how="left", predicate="within")   # = ST_Within
joined.groupby("ortsbezirk_id")["nennleistung_kw"].agg(["count","sum"])
# 면적: obz.to_crs(25832).area / 10000  (= ST_Transform + ST_Area)
```

## 면접/실무 멘트 (DE)
> „Punkt-in-Polygon mache ich mit `ST_Within` plus GROUP BY; Flächen nach `ST_Transform` auf EPSG:25832; für Performance ein GiST-Index — im EXPLAIN sieht man den Index-Scan. `ST_AsGeoJSON` liefert direkt Daten für die Karte. Im Prototyp habe ich dasselbe mit shapely gemacht."
