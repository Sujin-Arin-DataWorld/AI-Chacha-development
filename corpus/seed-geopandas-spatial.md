---
source: knowledge-seed (Claude Fable 5, 컷오프 2026-01 — GeoPandas 표준 주제)
fetchedAt: 2026-07-08
kind: knowledge-seed
replaceWith: https://geopandas.org/en/stable/docs/user_guide.html (윈도우에서 chacha:corpus add)
---

# GeoPandas 공간 분석 핵심 (Geodaten)

GeoPandas는 pandas의 DataFrame에 지오메트리 열(`geometry`)을 붙인 `GeoDataFrame`이다. pandas의 groupby·merge를
그대로 쓰면서, 지오메트리에는 공간 연산(포함·교차·거리·집계)을 추가로 쓸 수 있다.

## 읽기와 CRS (좌표계) — 가장 흔한 함정

```python
import geopandas as gpd
gdf = gpd.read_file("ortsbezirke.geojson")
print(gdf.crs)                 # 좌표계 확인 — 없으면 gdf.set_crs("EPSG:4326")
gdf = gdf.to_crs("EPSG:25832") # 면적·거리 계산 전엔 '투영 좌표계(m 단위)'로 변환
```

- **경위도(EPSG:4326)는 도(degree) 단위**라 면적·거리를 바로 계산하면 틀린다 — 계산 전 미터 기반 투영 좌표계
  (독일이면 UTM32N = EPSG:25832)로 `to_crs` 한 뒤 `.area`, `.length`, `.distance()`를 쓴다.
- 두 GeoDataFrame을 공간 연산하려면 **CRS가 같아야** 한다 — 다르면 조용히 틀린 결과가 나온다.

## 공간 조인 (어느 점이 어느 구역에 드나)

```python
punkte = gpd.read_file("messstellen.geojson").to_crs(bezirke.crs)
joined = gpd.sjoin(punkte, bezirke, predicate="within")   # 점이 폴리곤 안에 드는 짝을 붙임
anzahl = joined.groupby("bezirk_name").size()             # 구역별 측정소 개수
```

- `sjoin`의 `predicate`: `within`(안에 듦)·`intersects`(겹침)·`contains`(포함)이 대표. 점→폴리곤 매칭은 보통
  `within`.
- 공간 조인은 내부적으로 공간 인덱스(R-tree)를 써서 bbox로 먼저 거른 뒤 정밀 판정한다 — 큰 데이터에서도 빠르다.

## 집계: dissolve (구역 병합)

```python
land = bezirke.dissolve(by="stadtteil", aggfunc={"einwohner": "sum"})
```

- `dissolve`는 group별로 지오메트리를 **합치고(union)** 속성은 `aggfunc`로 집계한다 — SQL의 GROUP BY + ST_Union에
  해당. 하위 구역을 상위 단위로 롤업할 때 쓴다.

## choropleth (단계구분도)로 잇기

분석 결과(예: 구역별 밀도)를 지도 색으로 표현하려면 값 구간을 나누는 **분류 방식**이 결과 인상을 좌우한다:
등간격(equal interval)·분위수(quantile)·자연분류(Fisher-Jenks). 왜곡을 줄이려면 밀도·비율 같은 **정규화된
값**을 칠하고(원시 개수 말고), 순차형 팔레트를 쓴다. 실제 렌더는 `gdf.plot(column="dichte", scheme="quantiles")`
또는 웹이면 GeoJSON으로 내보내 MapLibre에서 그린다(브라우저 채점 불가라 이 저장소에선 비채점 lessons).

## 검증 습관

- 읽은 뒤 `gdf.geometry.is_valid.all()`로 지오메트리 유효성 확인, 깨졌으면 `gdf.geometry.buffer(0)`으로 보정.
- 좌표 순서는 (경도, 위도) — GeoJSON·shapely는 x=경도, y=위도다(위경도 뒤집힘이 지도가 바다로 가는 흔한 원인).
