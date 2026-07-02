# 🏆 해커톤 준비 — Civic Tech · Open Data (2026년 10월 목표)

> **TL;DR** — 기술 토대는 이미 충분(트레이너 **36세트 235문제** + 실행 프로젝트 **12개** + `projects/hackathon-kit/`).
> 남은 갭은 기술이 아니라 **속도 · 팀 · 피치 · 압박 리허설**. 이 문서는 (1) 실제 프랑크푸르트권 씬(사실확인),
> (2) 스킬 체크리스트→자산 매핑, (3) 7월→10월 12주 타임라인, (4) 팀·피치 전략을 담는다.
> **가장 현실적인 타깃 = Wiesbaden 자체 "Open Data Hackathon"** (도시가 개발자 모집 중 = 입사 예정지 데이터 = 네트워킹 겸).
> 데모 후보는 Geo/Civic 플래그십 **6종**까지 구현됨: Entsiegelung/Hitze, HitzeGerechtigkeit, Zuständigkeitsfinder,
> Erreichbarkeit, Barrierefrei, ÖPNV-Schatten.

작성 기준일 **2026-07-01**. 입사 **2026-08-01** (Amt für Statistik und Stadtforschung, Smart-City-Dezernat).

---

## 0. 사실 확인 — 씬 지도 (2026-07 웹검증)

각 항목의 **상태 라벨을 정직히** 붙였다(환각 금지). "미확정"은 내가 날짜를 확인 못 했다는 뜻이지 없다는 뜻이 아니다 — 링크로 직접 확인할 것.

| 행사/커뮤니티 | 무엇 | 시점 | Sori 적합성 | 상태 |
|---|---|---|---|---|
| **Wiesbaden Open Data Hackathon** | 시가 "오픈데이터로 창의적 솔루션" 개발자 **모집 중** | 미확정(문의 요망) | ⭐ **최우선** — 입사 도시·부서 데이터 | ✅ 모집 공고 확인 |
| **#hack4GDI_DE** (BKG·HS Mainz·i3mainz) | Geodaten 해커톤, 7 챌린지(관할찾기·포장해제·도달성 등) | 회차별(2022·2024-11) | ⭐ 주제 정합 최상(Geodaten·비스바덴 옆) — 단 **학생 중심**(참가 제약 가능) | ✅ 실재·[dossier](projects/hackathon-kit/challenges/hack4gdi-de.md) |
| **AI Week Frankfurt 2026** | 프랑크푸르트 공항, AI 주간(부속 해커톤) | **10/26–30** | ○ AI 중심이나 10월 실재 앵커 | ✅ 날짜 확인 |
| **Smart Solutions Hackathon Wiesbaden** | Hochschule RheinMain, IoT/스마트 | 미확정 | ○ 로컬·정기 | ⚠ 사이트 확인 |
| **FZI Open Data HackDays 2026** | 오픈데이터 특화 해커톤 시리즈 | 미확정 | ○ 주제 정합 | ⚠ 사이트 확인 |
| **Jugend hackt Frankfurt** | 청소년(12–18) 오픈데이터 | 대개 Pfingsten(5월경) | ✕ 참가불가(나이) → **멘토로** 지원 가능 | ✅ 청소년 한정 |
| **WDC 2026 "Design for Democracy" Hackathon** | Wiesbaden World Design Capital | **지난 6월(종료)** | — 참고 | ✅ 과거 |
| **OK Lab Frankfurt / Code for Frankfurt** | 오픈데이터 시민개발 커뮤니티 | — | △ 팀·인맥이나 **현재 휴면** | ⚠ "aktuell nicht aktiv" |
| **GovData Termine** | 전국 오픈데이터 행사 캘린더 | 상시 | ⭐ **자가 모니터링 채널** | ✅ |

### ⚠ 지원했던 `fes-frankfurt.de` 주의
그 도메인은 **쓰레기 처리 회사**(Frankfurter Entsorgungs- und Service, 해커톤 아님)로 확인됨. 인스타 광고의 "프랑크푸르트 해커톤"과 **혼동**했을 가능성이 크다.
비슷한 약자 **fes.de**(Friedrich-Ebert-Stiftung, 정치재단)와도 다르다. 만약 그 신청에서 **결제·주민번호·계좌**를 요구하면 사기 의심 — 진행 말 것. 진짜 행사는 아래 검증된 링크로.

### 검증된 링크 (직접 확인용)
- Wiesbaden Open Data(포털·해커톤 모집): https://www.wiesbaden.de/leben-in-wiesbaden/stadtportraet/open-data/wi-open-data · 포털 https://opendata.cloud.wiesbaden.de (베타, CC BY 4.0)
  → **문의: opendata@wiesbaden.de · +49-611-313285 · Wilhelmstraße 32**
- AI Week Frankfurt / StartHub Hessen 이벤트: https://www.starthub-hessen.de/de/events/
- GovData 행사 캘린더: https://govdata.de/termine
- Jugend hackt(멘토 지원): https://jugendhackt.org/kalender/
- Code for Germany(전국 커뮤니티): https://codefor.de/frankfurt/ (Frankfurt Lab은 휴면 — 전국 채널 활용)
- Hackdays Rhein-Main: https://www.hackdays-rheinmain.com/
- Smart Solutions Hackathon Wiesbaden: http://www.hackathon-wiesbaden.de/
- **#hack4GDI_DE**(Geodaten, BKG·HS Mainz): https://www.gdi-de.org/hack4GDI_DE → 7챌린지 상세·연습 매핑은 [dossier](projects/hackathon-kit/challenges/hack4gdi-de.md) · 채점 연습: 트레이너 세트 `python-geodaten-integration`

---

## 1. 최우선 액션 (지금 = 7월)

**Wiesbaden Open Data 팀에 메일 한 통.** 도시가 개발자를 찾고 있고, 너는 8월 그 도시 통계청 입사자다. 이건 해커톤 정보수집 + 입사 전 네트워킹 + 팀 시드를 한 번에 한다.

> 메일 초안(독일어, 그대로 써도 됨):
> *Betreff: Interesse an Mitwirkung beim Open Data Hackathon*
> *Sehr geehrtes Open-Data-Team, ich beginne zum 01.08.2026 im Amt für Statistik und Stadtforschung und interessiere mich sehr für den geplanten Open Data Hackathon. Gibt es bereits einen Termin oder eine Möglichkeit, sich als Teilnehmerin/Mentorin einzubringen? Ich arbeite bereits mit der Plattform opendata.cloud.wiesbaden.de (piveau). Viele Grüße, …*

동시에: **GovData Termine 캘린더**를 북마크하고 격주로 확인. 10월 창(AI Week 등)에 맞는 행사 1~2개를 골라 등록.

---

## 2. 스킬 체크리스트 → 이미 가진 자산 매핑

해커톤에서 이기는 팀의 데이터 담당이 하는 것. 각 항목은 **이미 이 저장소에서 연습됨** — 갭은 "속도"뿐.

| 해커톤 스킬 | 왜 필요 | 연습 자산 (이 repo) |
|---|---|---|
| **Rapid prototyping** (새 데이터→데모 30분) | 24–48h 안에 뭔가 돌아야 | ⭐ `projects/hackathon-kit/` (한 명령 파이프라인) |
| **API 인제스트 견고성** | 포털 다운·CORS·깨진 CSV | `hackathon-kit/fetch.py`, 세트 `python-api-ingest` |
| **독일 로캘 정제** | 천단위·콤마·선행0·null | `hackathon-kit/clean.py`, 세트 `python-de-standards` |
| **품질 게이트(정직성)** | "발표한 숫자가 틀리면 끝" | `hackathon-kit/validate.py`, `projects/opendata-quality-gate/` |
| **빠른 KPI·시각화** | 심사위원은 한 장을 본다 | `hackathon-kit/analyze.py`+`dashboard.py`, 세트 `wiesbaden-viz` |
| **Geodaten / 코로플레스** | 시민·구역 이야기 = 지도 | `hackathon-kit --geojson`, `projects/postgis-ortsbezirke`, 세트 `wiesbaden-geo` |
| **SQL 즉석 분석** | 데이터 탐색 속도 | 트레이너 postgres 11세트(윈도우·재귀·jsonb·시나리오…) |
| **3대상 커뮤니케이션** | 시민·Politik·Fachbereich 언어 | `hackathon-kit/pitch_template.md`, `projects/capstone-wiesbaden/deliverables/` |
| **데이터 정직성/거버넌스** | 비밀보호·인과 아님·출처 | 세트 `python-geheimhaltung`, `python-lineage` |
| **git-for-teams** | 팀 병렬 작업·충돌 해결 | ↓ §4 (연습 필요 — 새 항목) |
| **피치·시연** | 5분에 승부 | ↓ 리허설 챌린지 |

**결론:** 개별 기술은 상급. 진짜 리허설이 필요한 3가지 = **① 압박 속 속도(타임드 챌린지), ② 팀 git 워크플로우, ③ 5분 피치.**

### 플래그십 데모 포트폴리오 — 구현 완료

| 프로젝트 | 도시/데이터 | 핵심 질문 | 실행 |
|---|---|---|---|
| `projects/flagship-hitze-potenzial` | Mainz/RLP ALKIS OGC-API | 어디를 먼저 entsiegeln 할까? | `run.py --skip-fetch` |
| `projects/flagship-hitze-gerechtigkeit` | Herne Hitze-WFS + Eurostat 65+ | 열노출과 취약성이 어디서 겹치나? | `run.py` |
| `projects/flagship-zustaendigkeitsfinder` | Wiesbaden OSM Grenzen/Behörden | 어느 Ortsbezirk/Behörde가 담당이고 얼마나 닿기 쉬운가? | `run.py --skip-fetch` |
| `projects/flagship-erreichbarkeit` | Wiesbaden OSM POI + Eurostat | 15분 도시 결핍은 어디인가? | `run.py --no-fetch` |
| `projects/flagship-barrierefrei` | Wiesbaden OSM Barrieren + Eurostat | 보행 가능하지만 rollstuhl 관점에서 막히는 곳은? | `run.py --no-fetch` |
| `projects/flagship-oepnv-schatten` | Wiesbaden OSM ÖPNV + Eurostat | Haltestelle 600m 밖 Schatten은 어디인가? | `run.py --no-fetch` |

전체 재현 감사:

```bash
npm run audit:hackathon
```

각 프로젝트는 자체완결 `out/dashboard.html`을 만들며, README에 출처·Stand·한계(illustrativ, keine Kausalaussage)를 적어 둔다.

---

## 3. 12주 타임라인 (7월 → 10월)

**원칙: 8월 온보딩 최우선.** 입사 초 무리 금지 — 커리큘럼은 **주말 위주**, 평일은 트레이너 20–30분 유지만.

### 7월 (입사 전 · 여유 있음) — 킷 장악 + 컨택
- **W1**: `hackathon-kit` 정독 + `python run.py --offline` → `--q`로 라이브 3개 데이터셋 돌려보기. Wiesbaden Open Data 팀에 **메일 발송**.
- **W2**: 리허설 **Challenge 1**(4h, 시민 인사이트) 1회 완주. 막힌 지점 = 다음 주 연습 대상.
- **W3**: git-for-teams 미니연습(§4). 브랜치·PR·충돌 해결을 혼자 시뮬.
- **W4**: 리허설 **Challenge 2**(4h, Geo 비교 + Politik 1-Pager). 피치 1분 녹화.

### 8월 (입사 · 온보딩 우선) — 유지 모드
- 평일: 트레이너 **📋 오늘 복습**만(20분). 신규 학습 최소.
- 주말: 격주 1회 **킷으로 실제 Wiesbaden 데이터셋** 하나를 대시보드화(업무 감각 = 취미). 무리 금지.
- 관찰: 실무에서 어떤 데이터·질문이 오는지 메모 → 해커톤 아이디어 씨앗.

### 9월 (적응 후) — 팀·주제 확정
- **W1–2**: 10월 타깃 행사 **확정·등록**(GovData 캘린더 + AI Week + Wiesbaden 회신 반영). 팀원 모집(동료·OK Lab 채널·대학).
- **W3**: **솔로 미니-해커톤 24h**(주말) 1회 — 아이디어→킷 데모→피치 풀 사이클.
- **W4**: 팀 있으면 합동 리허설 1회. 역할 분담(§4) 고정.

### 10월 (본 게임) — 실전
- 행사 전주: **demo_checklist.md** 점검. 오프라인 폴백·백업 스크린샷·피치 3회 리허설.
- 당일: 킷으로 빠르게 MVP → 정직한 데이터 스토리 → 5분 피치. 끝나고 회고 로그(`_PROGRESS_LOG.md`).

---

## 4. 팀 · 역할 · git 워크플로우

### 데이터 분석/엔지니어는 팀에서 귀하다
해커톤 팀은 보통 프론트/디자인은 많고 **"데이터를 실제로 신뢰가능하게 다루는 사람"이 부족**하다. 너의 포지션:
- **데이터 파이프라인 담당** — fetch→clean→validate→분석을 킷으로 30분 안에. 남들이 못 하는 "숫자가 맞다"를 보증.
- **정직성 게이트키퍼** — 발표 숫자의 출처·Stand·한계를 책임. 심사에서 신뢰 = 가산점.
- **Geodaten** — 코로플레스로 "구역 이야기"를 시각화. 시민·Politik에 강력.

### git-for-teams (혼자 연습 항목)
해커톤은 3–5명이 **한 레포에 동시** 작업 → 충돌 관리가 승부. 7월 W3에 혼자 시뮬:
```bash
# 브랜치 전략: main 보호, 각자 feature 브랜치
git checkout -b feat/data-pipeline
# 작은 커밋 자주. 자주 rebase/merge로 동기화.
git fetch origin && git rebase origin/main    # 충돌 조기 발견
# PR로 병합, 리뷰 한 줄이라도. 데모 브랜치는 항상 돌아가는 상태 유지.
```
- **연습 시나리오**: 이 트레이너 레포에서 feature 브랜치 2개를 만들어 같은 파일을 다르게 고치고 충돌을 직접 해결해 봐라.
- **철칙**: `main`은 항상 데모 가능 상태. 실험은 브랜치. 발표 30분 전 코드 프리즈.

### 피치 구조
`projects/hackathon-kit/pitch_template.md` 사용 — 5분: Problem(1)·Daten(1)·Demo(2)·Vorschlag(0.5)·Ehrlichkeit(0.5). 3대상 언어는 capstone `deliverables/` 재사용.

---

## 5. 준비물 · 리스크

- **입사 초 무리 금지** — 8월은 온보딩. 커리큘럼 못 지켜도 트레이너 복습만 유지하면 토대는 안 무너진다.
- **오프라인 대비** — 해커톤장 와이파이는 못 믿는다. `python run.py --offline`(번들 샘플)로 네트워크 없이도 end-to-end 되는 걸 미리 확인. 백업 스크린샷·PDF 지참(`demo_checklist.md`).
- **데이터 정직성** — 비밀보호(n<3 억제), 인과 주장 금지("Lagebild이지 Wirkungsnachweis 아님"), 출처·Stand 항상 표기. 이게 통계청 사람의 차별점.
- **사기 주의** — 결제·개인정보·계좌를 요구하는 "해커톤"은 의심. 공식 도메인·검증 링크로만.

---

## 자산 빠른 참조
- 스타터 킷 + 리허설 챌린지: [`projects/hackathon-kit/`](projects/hackathon-kit/) · [`challenges/`](projects/hackathon-kit/challenges/)
- 피치·데모 체크리스트: [`pitch_template.md`](projects/hackathon-kit/pitch_template.md) · [`demo_checklist.md`](projects/hackathon-kit/demo_checklist.md)
- end-to-end 실무 시뮬: [`projects/capstone-wiesbaden/`](projects/capstone-wiesbaden/)
- 학습 시간축: [ROADMAP.md](ROADMAP.md) · 테마 지도: [THEMEN.md](THEMEN.md) · 전체 실행: [RUN.md](RUN.md)

> 출처(2026-07 확인): [Wiesbaden Open Data](https://www.wiesbaden.de/leben-in-wiesbaden/stadtportraet/open-data/wi-open-data) · [StartHub Hessen](https://www.starthub-hessen.de/de/events/) · [GovData Termine](https://govdata.de/termine) · [Jugend hackt](https://jugendhackt.org/kalender/) · [Code for Germany Frankfurt](https://codefor.de/frankfurt/) · [Hackdays Rhein-Main](https://www.hackdays-rheinmain.com/)
