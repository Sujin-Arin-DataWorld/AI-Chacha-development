# 준비 테마 랜드카드 — 입사 후 심화 (Amt 12, Statistik & Stadtforschung)

> 면접 준비(10일 플랜·SQL 13장·Python 3주·2 제안서)로 **"설명할 수 있는" 수준**은 이미 도달.
> "앞으로 대비"의 목표는 세 가지로 올리는 것: **① 설명 가능 → 반사적 실행**, **② 장난감 데이터 → 실무 스케일(50만 행·수십 소스)**, **③ 개념 → 거버넌스·협업 실전**.
> 아래 15 테마 = 4 클러스터. 각 테마: **현재상태 · 목표 · 어떻게 · 우선순위**.
> 우선순위: 🔴 P1(입사 0–3개월) · 🟠 P2(3–6개월) · 🟢 P3(6개월+ 성장).
>
> **빌드 현황(2026-07):** 트레이너 **36세트 235문제** · 실행 프로젝트 **12개** · 참조 8종+으로 **P1·P2·P3 연습 자산 완성**. 각 테마 ✅ = **자산 준비 완료**(≠ 학습 완료 — 실제 숙련은 본인 실행). 정성 테마(T10 커뮤니케이션·T12 역할·T13 AI·T14 맥락)는 트레이너 세트가 아니라 **문서·참조**로 커버.

---

## 진행 현황 — 테마별 자산 (✅ 준비완료 / 🟡 부분 / ⬜ 미착수)

| 클러스터 | 테마 | 자산 |
|---|---|---|
| Ⅰ | **T1** SQL 실전 🔴✅ · **T2** Python 엔지니어링 🔴✅(+대용량) · **T3** PostGIS 🟠✅(실행 프로젝트) · **T4** GENESIS/OLAP 🟠✅(star-schema) | 트레이너+프로젝트 |
| Ⅱ | **T5** 품질 🔴✅ · **T6** 표준·메타 🔴✅(de-standards+dcat-metadata) · **T7** 비밀보호 🟠✅(geheimhaltung) · **T8** 재현성 🔴✅(lineage+결정로그) | 트레이너+블루프린트 |
| Ⅲ | **T9** 시각화 🟠✅(viz·lagebild) · **T10** 커뮤니케이션 🔴✅(SPICKZETTEL·문서) · **T11** 통계 🟠✅(statistik·statistik-advanced·r-statistik) | 트레이너+치트시트 |
| Ⅳ | **T12** 역할경계 🔴✅(3 Rollen) · **T13** AI프레이밍 🔴✅(문서) · **T14** Amt맥락 🟠✅(amt-kontext-tools) · **T15** 성장 🟢✅(R·PL-300·CI·고급통계) | 문서·참조 |

→ **P1 8/8·P2 6/6·P3(T15) 자산 완성.** 실행 프로젝트는 `projects/postgis-ortsbezirke`, `opendata-quality-gate`, `postgres-advanced`, `capstone-wiesbaden`, `hackathon-kit`, `powerbi-lagebild`, Geo/Civic 플래그십 6종까지 **진짜로 실행·검증** 가능하다. 남은 것은 **실제 Power BI Desktop에서의 DAX 대시보드 조작**(macOS 헤드리스 실행 불가)과 **본인의 학습 실행**.

---

## Ⅰ. 기술 코어 — "설명"에서 "반사"로

### T1. SQL 실전 숙련 🔴
- **현재**: kap01–13, 윈도우·CTE·품질검사 설명 가능.
- **목표**: JOIN/GROUP BY/CASE/윈도우/날짜가 **무의식적으로** 나옴. 성능까지: EXPLAIN 읽기·인덱스 선택·Materialized View·파티셔닝.
- **어떻게**: 트레이너 `pg-window-functions`·`pg-analytics`·`pg-stats`·`lagebild-kpi` 반복 + `reference/tier3-explain-indexe.md`. 실무 쿼리는 느려질 때 EXPLAIN 습관화.

### T2. Python 데이터 엔지니어링 🔴
- **현재**: pandas·parse_de_number·_piveau_helper 재현, profi 모듈.
- **목표**: 견고한 파이프라인 — retry/backoff, logging/argparse, **pytest 검증**, 대용량(청크·dtype 지정), 재사용 모듈화.
- **어떻게**: 트레이너 `python-de-standards`·`data-cleaning`·`data-quality-detection` + profi_04/05/13. 실무: 인제스트 스크립트를 함수화+테스트.

### T3. Geodaten / PostGIS 실행 🟠
- **현재**: shapely 프로토타입, ST_Contains **설명**(kap09 참조).
- **목표**: 진짜 PostGIS **실행** — ST_Within/Transform/IsValid/MakeValid, EPSG 4326↔25832, GiST 인덱스, geopandas sjoin 워크플로.
- **어떻게**: `reference/geodaten-postgis-real.md` + SQLite Geo 세트(실행) + 실제 Postgres+PostGIS 로컬 설치해 충전소↔구역 배정 재현.

### T4. GENESIS · 공식통계 🟠
- **현재**: ffcsv·Merkmal/Ausprägung/Ebene·성형스키마 설명, request.py.
- **목표**: GENESIS API 자동 인제스트 → dim/fakt 적재 → OLAP(roll-up/drill-down/slice-dice) 반사화. COICOP 계층, Regionalstatistik, 지수·추계 방법론.
- **어떻게**: 트레이너 `wiesbaden-pg-star-schema` + Dimensionales-Denken 연습문제 풀이.

---

## Ⅱ. 데이터 품질 · 거버넌스 — 직무의 심장

### T5. 데이터 품질 엔지니어링 🔴 (직무 핵심)
- **현재**: validierung_pipeline(R-*), 10 Prüfroutinen, WAP 게이트 **구축·설명**.
- **목표**: 검증을 **산업 도구로** — pandera/Great Expectations/dbt tests, 스키마 선언, CI에 게이트 연결, 참조테이블·alias 유지보수.
- **어떻게**: 트레이너 `szenario-validierung`(WAP)·`ortsbezirke-referenz`·`pg-setops-audit`·`pg-stats` + 실무 opendata-pipeline `make audit` 를 pandera 로 승격.

### T6. 데이터 표준 · 메타데이터 🔴
- **현재**: Leitfaden 표준(세미콜론·소수콤마·UTF-8·snake_case·null≠0), DCAT-AP.de 설명.
- **목표**: DCAT-AP.de **JSON-LD 직접 작성**, HVD 태깅(2023/138), Kerndatensätze, 라이선스(CC BY/ODbL) 실무 판단, SKOS 코드리스트.
- **어떻게**: 트레이너 `python-de-standards` + OpenData_Verbesserungen(제안 A–H) 실행 연습.

### T7. 법 · 비밀보호 실무 🟠
- **현재**: §16 BStatG·Statistikgeheimnis·abgeschottete Statistikstelle 설명.
- **목표**: Geheimhaltung **적용 판단** — n<3 억제·2차억제·Rule-of-3, DSGVO·HODaG 실무, open-per-default 경계.
- **어떻게**: `szenario-opendata`(Geheimhaltung) 세트 + 실무 사례를 멘토와 대조.

### T8. 출처 · 재현성 · 버전관리 🔴
- **현재**: Quelle/Stichtag/Stand, "verlinkt nicht gespiegelt", ID-Join.
- **목표**: **Entscheidungsprotokoll(결정 로그)** 습관 — 모든 파생·추정을 기록·재현. Lineage, Git 버전관리, 데이터 사전(Data Dictionary), Definitionsbruch(정의 변화) 추적.
- **어떻게**: 매 산출물에 결정 로그 1줄. Git 로 스크립트·표준 버전. `_PROGRESS_LOG.md` 습관을 실무로 확장.

---

## Ⅲ. 분석 · 전달 — 신뢰를 만드는 층

### T9. 시각화 · 대시보드 🟠
- **현재**: Lagebild v2.8, chart-choice·choropleth 정규화·MAUP·BITV/WCAG 설명.
- **목표**: 데이터셋 타입→차트 **반사 선택**, 접근성 기본값화, (후) Power BI/Fabric 로 확장.
- **어떻게**: 트레이너 `wiesbaden-viz`·`lagebild-kpi` + Wilke *Fundamentals of Data Visualization*(무료). Power BI 는 P3.

### T10. 커뮤니케이션 (Zielgruppen) 🔴
- **현재**: Öffentlichkeit/Politik/Fachbereich 3분할, belastbar, Leichte Sprache 설명.
- **목표**: 같은 숫자를 **대상별로 즉석 재포장** — 시민(Dashboard·저문턱·다국어), 정치(1-Pager·Einordnung·과장 금지), Fachbereich(bereinigte Tabelle+Methodik). "Befund" 중립 언어.
- **어떻게**: `SPICKZETTEL_HEUTE_4Themen.md` 의 Redemittel 를 실무 상황마다 적용. 실제 산출물 3버전으로 써보기.

### T11. 분석 방법론 · 통계 리터러시 🟠
- **현재**: 불확실 데이터 4동사(korrigieren/ableiten/zurückfragen/kennzeichnen), KPI vs-Ø, Plausibilität.
- **목표**: 추세·시계열 분해, 상관·회귀 기초, **겸손한 유의성**(과대해석 금지), 인구추계·비율지표(Altenquotient 등), 이상치(IQR/z-score) 판단.
- **어떻게**: 트레이너 `data-quality-detection`(IQR/z/급변)·`szenario-bevoelkerung`(추계) + McKinney/Effective Pandas.

---

## Ⅳ. 직무 · 프로페셔널 — 신뢰의 기반

### T12. 역할 · 책임 경계 🔴
- **현재**: 3 Rollen(Mein Code / Portal-Betreiber / **Amt 12 결정**) 명확화.
- **목표**: "Maschinenraum(엔진룸)·neutraler Informationsdienstleister" 자기규정. Fachbereich 협업·Vier-Augen-Prinzip. **무엇을 결정 안 하는지**(공개·집계·비밀유지는 Amt 12)를 명확히.
- **어떻게**: Verantwortung_3Rollen·Handout_Werkzeug-vs-Mensch 내재화. 실무 회의에서 경계 언어 사용.

### T13. AI · 도구 프레이밍 🔴
- **현재**: "문제·분석·검증은 나, AI는 타이핑 도구. 모든 줄 설명 가능" 프레이밍.
- **목표**: 이 태도를 **실무 규율로** — AI 산출물도 §0(검증·출처)로 재검. 도구 투명성(무엇을 어떻게 썼나 기록).
- **어떻게**: 모든 코드/분석을 "설명 가능한가?" 자문. Entscheidungsprotokoll(T8)과 연결.

### T14. Smart-City · Amt 맥락 🟠
- **현재**: 첫 Smart-City-Dezernat, Open-per-Default, Stadtforschung≠Stadtentwicklung 이해.
- **목표**: 도구 생태계 실전 — Piveau(piveau)·VC Map·Mapbender·ALKIS(HVBG)·HLNUG/DWD·GENESIS. 부서 데이터 흐름·책임자(Datenlieferant) 파악.
- **어떻게**: 입사 1–2주 온보딩 질문 리스트(현 스택·BI도구·30일 산출물·시니어 페어링) → 실제 스택에 맞춰 T1–T13 조정.

### T15. 성장 트랙 (새 영역) 🟢
- **R**(본인 목표), **Power BI / Fabric**(PL-300 → DP-600 유보), **CI/스케줄링**(Make→GitHub Actions·cron), **고급 통계**(가설검정·회귀·추계 심화).
- **어떻게**: ROADMAP.md 6장(Power BI 경로)·8장(엔지니어 트랙) 참조. R 은 트레이너 `wiesbaden-r`·`szenario-sozialindex` 로 시작.
- **해커톤 트랙(응용)**: T1–T11 을 압박 속 속도로 통합하는 실전 = **[HACKATHON.md](HACKATHON.md)** + `projects/hackathon-kit/`(실제 오픈데이터 API→대시보드 한 방·리허설 챌린지·피치). 2026-10 Civic Tech·Open Data 해커톤 목표.

---

## 우선순위 요약 — 입사 0–3개월 먼저 (🔴 8개)

| # | 테마 | 한 줄 목표 |
|---|---|---|
| T1 | SQL 반사 숙련 | 쿼리+EXPLAIN 무의식화 |
| T2 | Python ETL 견고성 | retry·logging·pytest·스케일 |
| T5 | 데이터 품질 엔지니어링 | 검증을 pandera/CI 게이트로 |
| T6 | 표준·메타데이터 | DCAT-AP JSON-LD 직접 작성 |
| T8 | 출처·재현성 | 결정 로그(Entscheidungsprotokoll) 습관 |
| T10 | 대상별 커뮤니케이션 | 같은 숫자 3버전 즉석 |
| T12 | 역할·책임 경계 | 3 Rollen·안 하는 것 명확히 |
| T13 | AI·도구 프레이밍 | 모든 산출물 설명 가능·검증 |

**한 줄 원칙**: 면접이 "설명"을 테스트했다면, 실무는 **반사·스케일·거버넌스**를 테스트한다. 두 트랙(분석·엔지니어)의 수렴점은 여전히 **Prüfroutinen(검증을 자동화로)** — 이 직무의 differentiator.

---

## 테마 → 자산 매핑 (중복 없이)

| 테마 | 트레이너 세트(실행·채점) | 기존 커리큘럼 | 외부 |
|---|---|---|---|
| SQL 숙련 | pg-window/analytics/stats/lagebild-kpi | sql-정복 kap05/06/08/13 | pgexercises·Use The Index Luke |
| Python ETL | de-standards·data-cleaning·quality-detection | python-3wochen profi_03/05/13 | McKinney·Effective Pandas |
| 품질 게이트 | szenario-validierung·setops-audit·ortsbezirke-referenz | opendata-pipeline(validierung) | pandera·Great Expectations |
| 표준·메타 | de-standards | DATENSTANDARDS·OpenData_Verbesserungen | DCAT-AP.de |
| Geo/PostGIS | SQLite Geo + reference/geodaten-postgis-real | kap09·profi_11/12 | PostGIS 로컬 |
| GENESIS/OLAP | pg-star-schema · python-dcat-metadata | GENESIS 이론심화·kap12·Dimensionales-Denken | Destatis GENESIS |
| 시각화 | viz·lagebild-kpi | Lagebild v2.8 | Wilke dataviz |
| 커뮤니케이션 | — | SPICKZETTEL_HEUTE·Interview 스크립트 | — |
| 역할·AI | — | 3 Rollen·Werkzeug-vs-Mensch | — |
