---
source: knowledge-seed (Claude Fable 5, 컷오프 2026-01 — MapLibre GL JS 표준 주제)
fetchedAt: 2026-07-04
kind: knowledge-seed
replaceWith: https://maplibre.org/maplibre-gl-js/docs/ (윈도우에서 chacha:corpus add)
---

# MapLibre GL JS — GeoJSON 시각화 핵심

## 지도 초기화

```js
const map = new maplibregl.Map({
  container: 'map',
  style: 'https://demotiles.maplibre.org/style.json', // 무료 데모 타일 (실서비스는 자체/타사 타일)
  center: [8.24, 50.08], // [경도, 위도] — 순서 주의 (lat/lng 아님!)
  zoom: 11,
});
```

## GeoJSON 소스 + 레이어 (핵심 패턴)

```js
map.on('load', () => {
  map.addSource('bezirke', { type: 'geojson', data: 'data/ortsbezirke.geojson' });
  map.addLayer({
    id: 'bezirke-fill',
    type: 'fill',            // fill(폴리곤) | line | circle(포인트) | symbol(라벨) | heatmap
    source: 'bezirke',
    paint: {
      'fill-color': ['interpolate', ['linear'], ['get', 'wert'], 0, '#eef1f5', 100, '#0f766e'],
      'fill-opacity': 0.7,
    },
  });
});
```

- 데이터 기반 스타일: `['get', '속성명']` + `interpolate`/`step` 표현식 = 코로플레스.
- 소스 데이터 갱신: `map.getSource('bezirke').setData(newGeojson)` — 레이어 재생성 불필요.
- 클릭 인터랙션: `map.on('click', 'bezirke-fill', (e) => e.features[0].properties ...)`.

## 흔한 함정

- **좌표 순서**: GeoJSON/MapLibre는 `[lng, lat]`. 독일 좌표가 바다에 찍히면 십중팔구 순서 뒤집힘.
- GeoJSON은 **WGS84(EPSG:4326)여야** 한다 — PostGIS에서 내보낼 때 `ST_Transform(geom, 4326)` 후
  `ST_AsGeoJSON`. UTM 좌표를 그대로 넣으면 아무것도 안 보인다.
- 큰 GeoJSON(>5MB)은 느리다: 속성 정리·좌표 정밀도 축소(소수 5자리면 ~1m)·단순화(ST_SimplifyPreserveTopology)
  또는 벡터 타일 전환.
- `addLayer`는 `load` 이벤트 이후에만 — 그 전에 부르면 style not loaded 에러.

## PostGIS → GeoJSON 내보내기 (파이프라인 연결점)

```sql
SELECT jsonb_build_object(
  'type', 'FeatureCollection',
  'features', jsonb_agg(jsonb_build_object(
    'type', 'Feature',
    'geometry', ST_AsGeoJSON(ST_Transform(geom, 4326))::jsonb,
    'properties', jsonb_build_object('name', name, 'wert', wert)
  ))
) FROM ortsbezirke;
```
