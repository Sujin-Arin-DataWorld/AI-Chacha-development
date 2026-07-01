# 캡스톤 — Von Rohdaten bis Vorschlag (원데이터 → 제안)

> **"실무 바로 투입"의 시뮬레이션** — 흩어진 exercise 가 아니라, 한 업무를 **end-to-end 로 완주**한다:
> 원데이터 → 검증(게이트) → 분석(KPI) → **Geodaten 지도 대시보드** → **3대상(시민·Politik·Fachbereich) 산출물**.
> 실행·검증 완료(로컬). 이걸 한 번 완주하면 [job-ready-rubric](../../reference/job-ready-rubric.md)의 C축(시각화·Geodaten 손기술)이 채워진다.

## 실행
```bash
pip install pandas pandera
make run          # python pipeline.py — out/ + deliverables/ 생성
make postgis      # (선택) PostGIS 변형: createdb postgis_demo 후 실 DB로 같은 choropleth
```

## 파이프라인 (검증된 흐름)
```
data/kaufkraft.csv (독일 ;·,·천단위)  data/ortsbezirke.geojson (5구역 폴리곤)
        │ 1. INGEST  parse_de(천단위점 제거·소수콤마)                │
        │ 2. VALIDATE  pandera(Pflichtfeld·PK·FK↔GeoJSON·범위·strict) │  ← 통과 못하면 중단
        │ 3. ANALYZE  인구가중 시평균·격차·순위·구역 vs 시평균         │
        │ 4. GEODATEN  GeoJSON 에 kaufkraft 인리치(choropleth 데이터) │
        ▼ 5. DASHBOARD  out/dashboard.html (자체완결 SVG 코로플레스+랭킹, 외부의존 0)
        ▼ 6. DELIVERABLES  deliverables/ (시민·Politik·Fachbereich 3버전)
```

## 검증된 결과 (make run)
```
✓ Validierung bestanden — 5 Ortsbezirke.
✓ Analyse — Stadt(gewichtet) 33104 €, Spanne 14000 € (50%): Sonnenberg vs Westend/Bleichstraße.
✓ Dashboard → out/dashboard.html      (SVG 코로플레스: Sonnenberg 진초록=최고, Westend 연초록=최저)
✓ Deliverables → deliverables/         (3 Zielgruppen)
```
- **교차검증**: PostGIS 변형(`make postgis`)의 einwohnergewichtet 시평균도 **33104** — 파이썬·SQL 두 경로가 일치.

## 이게 채우는 것 (rubric 대비)
- **C 시각화·Geodaten** 🟠→🟢: 오픈데이터→검증→**지도로 나오는 end-to-end 를 실제로 완주**. SVG 코로플레스를 직접 그림(정규화·색램프·범례), PostGIS 변형으로 ST_AsGeoJSON/ST_Transform 실행.
- **E 커뮤니케이션** 🟡→🟢(연습): 같은 숫자를 **3대상으로 자동 재포장**(시민=쉬운말, Politik=Befund+Einordnung+과장금지, Fachbereich=정제표+Methodik).
- **B 파이프라인**: pandera 게이트가 흐름에 실제로 박혀 있음(통과 못 하면 분석 안 감).

## 다음 (실무로 확장)
- `data/` 를 **실제 Wiesbaden 오픈데이터 API**(opendata.cloud.wiesbaden.de)로 교체 → 진짜 규모·더러움 경험.
- 대시보드를 **Power BI/Leaflet** 로, 지도를 **실제 26구 폴리곤(ALKIS/OSM)** 으로.
- 값은 **illustrativ**(교육용) — 실데이터로 바꾸면 그대로 실무 산출물.
