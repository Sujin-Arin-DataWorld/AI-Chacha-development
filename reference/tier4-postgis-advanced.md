# Tier 4 — PostGIS 심화 (geo 우대조건 강화)

> ⚠️ 이건 앱에서 **실행·채점 안 됨**: PGlite(브라우저 Postgres)에 PostGIS 확장이 없고, 실행 가능한 공간 기초(Haversine·bbox·최근접이웃·centroid)는 이미 **`Wiesbaden — Geodatenbank / 공간 SQL`** 세트(SQLite 엔진)에서 쳐볼 수 있다.
> 여기 Tier 4는 실무에서 PostGIS/pgRouting로 하는 **고급 공간분석을 면접에서 설명**하기 위한 레퍼런스. 좌표계는 Hessen 기준 **EPSG:25832 (UTM32N, 미터 단위)** / 저장은 보통 EPSG:4326(WGS84).

---

## 1. 형상 연산 — ST_Buffer / ST_Union / ST_Intersection

```sql
-- 정류장 반경 300m 도달권(버퍼)
SELECT ST_Buffer(geom::geography, 300) FROM haltestellen;

-- 여러 구역을 하나로 병합(합집합) — 예: '도심' 경계 합치기
SELECT ST_Union(geom) FROM ortsbezirk WHERE typ = 'Innenstadt';

-- 두 폴리곤의 교차 영역 — 예: 침수위험구역 ∩ 주거지역
SELECT ST_Area(ST_Intersection(a.geom, b.geom)::geography) AS qm
FROM hochwasser a, wohngebiet b WHERE ST_Intersects(a.geom, b.geom);
```
- **ST_Buffer**: 반경 영역(도달권·완충지대). geography 캐스팅하면 미터.
- **ST_Union**: 형상 병합(구역 합치기, 커버리지).
- **ST_Intersection / ST_Area**: 겹치는 영역과 그 면적 → 커버리지·위험노출 분석.

> 멘트: „Erreichbarkeit über ST_Buffer, Flächenverschnitt über ST_Intersection, Aggregation von Gebieten über ST_Union." / "도달권은 ST_Buffer, 영역 중첩은 ST_Intersection, 구역 병합은 ST_Union."

---

## 2. 공간 클러스터링 — ST_ClusterDBSCAN (핫스팟 탐지)

```sql
SELECT id,
  ST_ClusterDBSCAN(geom, eps := 250, minpoints := 5) OVER () AS cluster_id
FROM vorfaelle;   -- 250m 내 5건 이상이면 한 군집
```
- **DBSCAN** = 밀도 기반 군집화. `eps`(이웃 반경) 안에 `minpoints` 이상 모이면 클러스터, 외딴 점은 노이즈(`NULL`).
- 용도: **폭염섬(Hitzeinseln), 사고·민원·범죄 군집, 시설 과밀** 같은 핫스팟 탐지. 격자 집계보다 자연스러운 군집 경계.
- 윈도우 함수(`OVER ()`)로 동작 — 전체를 한 번에 본다. 그룹별이면 `OVER (PARTITION BY bezirk)`.

> 멘트: „Für Hotspots nutze ich ST_ClusterDBSCAN — dichtebasiert, eps und minpoints steuern die Clustergröße, Ausreißer bleiben NULL." / "핫스팟엔 ST_ClusterDBSCAN — 밀도 기반, eps·minpoints로 군집 크기 조절, 이상점은 NULL."

관련: **ST_ClusterKMeans**(군집 개수 k 지정), **격자 집계**(`ST_SnapToGrid` 후 GROUP BY)도 대안.

---

## 3. 도달권(Isochrone) — pgRouting

```sql
-- 한 노드에서 도보/차량으로 X분 내 도달 가능한 도로망 노드
SELECT * FROM pgr_drivingDistance(
  'SELECT id, source, target, cost FROM strassen_topologie',
  :start_node, :max_cost  -- cost를 분으로 모델링하면 '15분 권역'
);
```
- **pgRouting** = 도로망 그래프 위 라우팅 확장. `pgr_drivingDistance` = 출발점에서 비용(분/거리) 이내 도달 영역.
- 용도: **"Kita/약국/정류장 15분 도보권" 같은 접근성·형평성 분석**(15-Minuten-Stadt). 결과 노드를 `ST_ConcaveHull`로 감싸면 등시선 폴리곤.
- 단순 반경(ST_Buffer)과 차이: **실제 도로망**을 따라가므로 강·철길로 막힌 곳을 반영(직선거리 과대평가 방지).

> 멘트: „Erreichbarkeit echt über das Straßennetz mit pgr_drivingDistance statt Luftlinie — so werden Barrieren wie Bahntrassen berücksichtigt." / "직선거리 대신 pgr_drivingDistance로 실제 도로망 기반 도달권 — 철길 같은 장벽을 반영합니다."

---

## 좌표계(SRID) — 면접 단골
- **EPSG:4326 (WGS84)**: 위경도(도). 저장·교환 표준. 거리계산은 `geography` 캐스팅 필요.
- **EPSG:25832 (ETRS89 / UTM 32N)**: 독일(Hessen) 미터 좌표. **면적·거리·버퍼는 투영좌표(미터)에서** 정확. `ST_Transform(geom, 25832)` 후 연산.
- 규칙: **저장은 4326, 측정은 투영(25832)**. 거리·면적을 4326 도 단위로 그냥 계산하면 틀린다.

---

## 우선순위 메모
geo는 JD의 **우대(idealerweise)** 조건이라, 먼저 실행되는 공간 기초 세트(Haversine·공간조인·밀도·centroid)를 손에 익히고, 위 PostGIS 고급은 **"이런 게 있고 언제 쓰는지"를 설명**할 수 있으면 충분. 실 구현 경험을 묻는 자리가 아니면 깊이 들어갈 필요는 낮다.
