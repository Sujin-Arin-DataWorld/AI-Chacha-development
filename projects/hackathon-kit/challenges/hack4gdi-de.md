# 🛰️ #hack4GDI_DE — Geodaten 해커톤 도시에 (실전 리허설 재료)

> 실재 이벤트. 참가 못 해도 **7 챌린지 = Geodaten 실력 최고의 리허설**. 이 문서 = 각 챌린지의 기술·데이터원 + 너에게 맞는 순위 + 이 repo 로 연습하는 법.

## 이벤트 팩트 (2026-07 웹검증)
- **주최**: BKG(Bundesamt für Kartographie und Geodäsie·연방측지청) + **Hochschule Mainz** + **i3mainz**.
- **장소**: Mainz — **라인강 건너 비스바덴 바로 옆(~15km)**. 숙박 무료(HS Mainz), 참가 무료.
- **개최 이력**: 1회 2022 · 2회 **2024-11-22/23**(~60명, 주제: Radmobilität·Stadtklima). 네가 받은 7챌린지 공고 = 다음 회차.
- **형식**: 2일, 팀, 셀프오가니제이션 → Challenge 하나 골라 PoC. 심사기준 **Konzept·Kreativität·Visualisierung·Abschlusspräsentation**. 상위 3팀 시상, 결과는 GDI-DE 웹에 공개(재사용 가능).
- **참가 제약(추정)**: 지금까지 **Studierende 중심** — 네가 "참가 못 한다"는 이유일 가능성. 확인은 gdi-de.org.

## 왜 너에게 중요한가
- **지리·주제 정합 최상**: Geodaten + 공공데이터 + 비스바덴 옆. 네 관심(Geodaten)과 직무(Smart-City-Dezernat)에 정확히 맞음.
- 참가 못 해도: ① 네가 노리는 **이벤트 유형의 템플릿**, ② GDI-DE 는 **정기 개최**(다음 기회), ③ 7 챌린지는 **손 풀기용 실전 시나리오**. 팀에 붙지 못해도 킷으로 솔로 PoC 가능.

---

## 7 챌린지 — 기술·데이터·연습 매핑

| # | 챌린지 (DE) | 한 줄(KO) | 핵심 기술 | 데이터원 | 이 repo 로 연습 |
|---|---|---|---|---|---|
| 1 | **Fahrradtourismus** | 자전거관광 Geodaten을 온톨로지·시맨틱으로 연결 | RDF/OWL·SKOS·SPARQL·데이터통합 | Radnetze·OSM·Wikidata | (약) — 시맨틱은 신규. `python-dcat-metadata`(메타)로 기초 |
| 2 | **Flächenentsiegelung** | 포장면 해제 잠재력 = 후보면 식별·평가 | 래스터/벡터·면적·다기준평가 | ALKIS·Luftbild·Versiegelung·HLNUG | ⭐ `python-geodaten-integration`(면적·속성필터) + `wiesbaden-szenario-hitze` |
| 3 | **Zugbegleiter** | 열차 구간 기반 관광정보(오디오) 제공 | Geo↔Nicht-Geo 조인·스트림·TTS | DB Streckennetz·POI·Wikidata | (중) — 조인은 `wiesbaden-geo`, 스트림은 신규 |
| 4 | **Zuständigkeitsfinder** | 주소→관할 관청 찾기(Behördenwegweiser) | Point-in-Polygon·공간조인·PLZ | Verwaltungsgrenzen·Einzugsgebiete | ⭐⭐ `python-geodaten-integration`(g4·g6) + `postgis-ortsbezirke`(ST_Contains) |
| 5 | **Städtisches Wohlbefinden** | 센서·지각데이터(PACE)+구조데이터로 편안함 라우팅 | 센서융합·Erreichbarkeit·라우팅 | PACE·Luft/Lärm·GDI 구조데이터 | ⭐ `wiesbaden-szenario-hitze`(센서) + `python-geodaten-integration`(최근접) |
| 6 | **Erreichbarkeit... aber richtig!** | 실시간 기반 진짜 도달성(멀티모달·지연) | GTFS(-RT)·isochrone·시간표 | ÖPNV Echtzeit·POI·RMV | ⭐ `python-geodaten-integration`(g7 최근접·Haversine) |
| 7 | **KI-Chatbot für Geodaten** | 자연어로 Geodaten 카탈로그 질의 | LLM·RAG·카탈로그 파싱 | GDI Geodatenkatalog·CSW | ⭐ `python-geodaten-integration`(g1 파싱) + `python-dcat-metadata` |

⭐ 갯수 = **너의 강점(통계·Geodaten·검증)과의 정합도**.

### 너에게 맞는 순위 (데이터/Geo 분석가 관점)
1. **Ch.4 Zuständigkeitsfinder** — Point-in-Polygon·공간조인은 네 정확한 홈그라운드(PostGIS ST_Contains). 데이터 정확성·경계 규칙 = 통계청 강점.
2. **Ch.2 Flächenentsiegelung** — 면적·다기준 평가·Klimaanpassung. Hitzeinseln 세트와 직결, Smart-City 주제.
3. **Ch.6 Erreichbarkeit** — 최근접·도달성. 직선거리(Haversine)→네트워크시간, 정합성 체크 관점 강함.
4. **Ch.5 Wohlbefinden** — 센서융합+구조데이터 통합. 데이터 품질·결측 처리가 승부처(네 강점).
5. Ch.7 KI-Chatbot — 카탈로그 파싱·RAG. 팀에 LLM 담당 있으면 너는 데이터 파이프라인.
6. Ch.1 Fahrradtourismus / Ch.3 Zugbegleiter — 온톨로지·오디오스트림은 신규 영역. 팀 보조로.

---

## GDI-DE Geodaten 스택 (꼭 알 것)
해커톤 전에 이 어휘·포맷을 손에 익히면 첫날 바로 데이터에 들어간다.

- **Geoportal.de / GDI-DE** — 연방 Geodaten 카탈로그. 대부분 Open Data.
- **INSPIRE** — EU 공간데이터 지침(주제·메타·서비스 표준).
- **서비스**: **WFS**(벡터 피처, GetFeature) · **WMS/WMTS**(래스터 타일) · **OGC API - Features**(현대 REST/GeoJSON) · **CSW**(카탈로그 검색).
- **포맷**: **GeoJSON**([lon,lat]!) · **GML** · Shapefile · GeoPackage.
- **CRS(좌표계)**: **ETRS89/UTM32 = EPSG:25832**(독일 공식, 미터) ↔ **WGS84 = EPSG:4326**(경위도, GPS/GeoJSON). 면적·거리는 UTM(미터)로, 웹지도는 4326/3857. ⚠ 축순서 함정: WFS 는 lat,lon, GeoJSON 은 lon,lat.
- **보조 데이터원**: **OSM**(Overpass), **Wikidata**(SPARQL), **DeStatis/Regionalstatistik**, HLNUG/DWD(환경·기상), ALKIS(부동산·HVBG).
- **도구**: PostGIS(공간SQL), QGIS(데스크톱), geopandas/shapely(Python), MapLibre/Leaflet(웹지도).

---

## 이 repo 로 리허설하는 법

### 채점되는 알고리즘 연습 (브라우저)
- **세트 `python-geodaten-integration`** (방금 추가, 7문제) — GeoJSON 파싱·BBox·속성필터·**Point-in-Polygon**·Shoelace 면적·**Zuständigkeitsfinder**·**최근접 Haversine**. 각 문제가 위 챌린지에 직접 매핑됨. shapely 없이 알고리즘을 손으로 → 원리 이해.
- 세트 `wiesbaden-geo`(SQLite 공간·Haversine) · `wiesbaden-szenario-hitze`(센서·Hitzeinseln).

### 실행 프로젝트 (브라우저 밖, 진짜 PostGIS)
- `projects/postgis-ortsbezirke/` — 진짜 PostgreSQL+PostGIS 로 **ST_Within/ST_Contains**(=Zuständigkeitsfinder 실무판). CRS 변환·GiST 인덱스.
- `reference/geodaten-postgis-real.md` — PostGIS 실무 레시피.

### 킷으로 데모화 (30분)
- `projects/hackathon-kit/` — 어떤 Geodaten이든 fetch→clean→validate→대시보드. **코로플레스**: `python run.py --q "..." --geojson <features.geojson> --join-prop <속성명>`. GDI-DE WFS 를 GeoJSON 으로 받아 그대로 지도화.

### 미니 리허설 프로토콜 (주말 4h)
1. **30분** — Ch.4(Zuständigkeitsfinder) 선택. Verwaltungsgrenzen GeoJSON 하나 확보(Geoportal/OSM).
2. **1시간** — `python-geodaten-integration` g4/g6 로직으로 주소점→구역 매칭 스크립트. 경계 규칙 명시.
3. **1시간** — 킷 `--geojson` 으로 구역별 지표 코로플레스 대시보드.
4. **1시간** — 5분 피치(`pitch_template.md`): 문제(시민이 관할을 못 찾음)→데이터(공식 경계)→데모(주소 입력→관청)→정직성(경계·중첩 처리).
5. **30분** — 회고: 어디서 막혔나 → 다음 연습 대상.

---

## 링크 (검증·직접 확인)
- 이벤트: https://www.gdi-de.org/hack4GDI_DE · i3mainz: https://i3mainz.hs-mainz.de
- 챌린지 상세(공고 wiki): Ch1 https://wiki.gdi-de.org/x/VIBwWQ · Ch2 https://wiki.gdi-de.org/x/MYCkW · Ch3 https://wiki.gdi-de.org/x/B4FwWQ · Ch4 https://wiki.gdi-de.org/x/JISYWQ · Ch5 https://wiki.gdi-de.org/x/ToaYWQ · Ch6 https://wiki.gdi-de.org/x/UIaYWQ · Ch7 https://wiki.gdi-de.org/x/7oFwWQ
- Geoportal: https://www.geoportal.de · GDI 스택: WFS/WMS/OGC API Features
- 상위 준비 문서: [../../../HACKATHON.md](../../../HACKATHON.md)
