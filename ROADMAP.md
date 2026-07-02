# 마스터 로드맵 — Python·SQL 전문가 되기
### Datenanalyst EG 11 · Statistikamt / Smart City, Landeshauptstadt Wiesbaden

> **시작:** 2026-07-01 · **입사:** 2026-08-01 · **엔진:** 이 저장소의 트레이너(18세트 ~110문제) + 검증된 외부자료 + 내장 복습 시스템.
>
> 막연한 "Python·SQL 전문가"를 **공공통계 분석가가 매일 쓰는 역량**으로 번역하고, 기존 트레이너를 7월→12월 곡선에 맞춰 시퀀싱한다. 솔직한 전제: 깨끗한 "하루 5시간"은 7월만 가능하다. 8월부터는 직장인이라 평일 학습은 1.5–2시간으로 압축되고, 주말과 **실제 업무가 깊은 학습 블록을 대체**한다. 이 계획은 그 현실 위에 세웠다.

**목차**
1. [전문가의 정의](#1-전문가의-정의-목표)
2. [타임라인 + 학습 시퀀스](#2-타임라인--학습-시퀀스)
3. [신규 문제세트 & 백로그](#3-신규-문제세트--백로그)
4. [팔로우업 시스템](#4-팔로우업-시스템)
5. [매일 공부 템플릿](#5-매일-공부-템플릿)
6. [Power BI / Fabric](#6-power-bi--fabric)
7. [리스크 & 외부자료](#7-리스크--외부자료)

---

## 0. 지금 시작하기 (Day 0–1, 7/1–7/2)

```bash
cd Uebung-macht-Meister
node server.js          # → http://localhost:3000
```

**진단 패스 (공부 아님, 측정).** 힌트 없이 cold 로 풀고 첫시도 결과를 `_PROGRESS_LOG.md`에 기록:

| 진단 | 무엇을 보나 | 시간 |
|---|---|---|
| `Wiesbaden 통계청 — SQL` 9문제 | SQL 바닥: JOIN/GROUP BY/CASE 가 자동으로 나오나 | 60분 |
| `파이썬 데이터 분석 기초` 7문제 | Python 바닥: 함수·dict·컴프리헨션 | 45분 |
| `PostgreSQL 고급 ① 분석·대시보드` 앞 2문제 | Postgres 천장: 어디서 막히나 | 30분 |
| `시나리오 · Open Data & Geheimhaltung` ①② 훑기 | 데이터품질 판단 바닥(EG 11 차별점) | 20분 |

첫시도 통과율이 **기초 90%+** 면 7/3 부터 전속력, 그 이하면 며칠 기초에 더 쓴다.

---

## 1. 전문가의 정의 (목표)

여기서 "전문가"는 LeetCode식 SQL 퍼즐도 ML 도 아니다. EG 11 공공통계 분석가에겐 **우선순위 순으로 4가지**다:

1. **반사적 쿼리 정확성** — SELECT/WHERE/JOIN/GROUP BY/CASE/윈도우/날짜로직이 더러운 독일 행정데이터 위에서 무의식적으로 나온다.
2. **방어적 데이터 처리** — 독일 숫자형식(`12,5` 소수 · `1.234` 천단위), 인코딩(ISO-8859-1↔UTF-8), NULL, "터지지 않고 로그 남기고 계속"하는 try/except.
3. **데이터품질 판단 — 진짜 차별점.** *korrigieren*(보정) / *ableiten*(도출) / *zurückfragen*(되묻기) / *kennzeichnen*(표시)를 구분한다. Pkw-Bestand 면접 과제가 테스트한 바로 그것. 데이터사이언티스트는 놓치고, 공공분석가는 매일 산다.
4. **방어가능·재현가능 산출물** — §16 BStatG Geheimhaltung(n<3 억제, 2차억제), 가정 문서화, 파라미터화 코드, 감사추적, 메타데이터 붙은 깨끗한 CSV.

> **리트머스 테스트:** "2024년 Ortsbezirk별 출생, 오픈데이터로 공개" 같은 실무 과제를 → SQL로 뽑고 → 통제합계와 대사하고 → Geheimhaltung 적용하고 → 메타데이터 CSV로 내보내고 → 비전문가 Dezernent에게 모든 결정을 설명할 수 있으면 전문가다.

---

## 2. 타임라인 + 학습 시퀀스

| 단계 | 기간 | 강도 | 종료 신호 |
|---|---|---|---|
| **P0 베이스라인** | 7/1–7/2 | 진단만 | 현재 수준 측정 + 시스템 셋업 |
| **P1 기초 집중 스프린트** | 7/3–7/31 | **5h/day** | 기초 90%+ 첫시도, 심화 70%+, 시나리오 2개 착수, 데이터품질 4동사 반사화 |
| **P2 심화 + 입사 온보딩** | 8/1–8/31 | **평일 1.5–2h + 주말** | 심화 80%+, 시나리오 1개 완주(①~⑥), 실무 과제 1건 매핑 |
| **P3 현업 깊이 + Power BI** | 9–12월 | 평일 1–1.5h + 주말 | 현업 85%+, 시나리오 3개+, PL-300 합격, 산출물 1건 시니어 리뷰 |

**전략 = 프론트로딩.** 7월이 유일한 무중단 블록이니 기초를 여기서 끝낸다. 8월 이후는 신규 습득보다 **유지 + 실무 전이**.

**원칙 = 인터리빙.** 언어(SQL/PG/Python/R)와 난이도를 섞어 푼다(블록학습 대비 파지율↑). 개념세트(변별 드릴) 사이에 시나리오세트(지속 맥락)를 끼우고, 외부자료로 "왜"를 보강한다.

### P1 — 4주 스프린트 (7/3–7/31)

**주 A (7/3–9) · SQL·Python 바닥**
- 트레이너: `Wiesbaden 통계청 — SQL`(완주) · `Geodatenbank/공간 SQL`(전반, Haversine) · `파이썬 데이터 분석 기초`(완주) · `Wiesbaden 통계청 — Python` 기초.
- **신규 투입:** `PostgreSQL 고급 ③ 윈도우 함수`(최우선 갭 — ROW_NUMBER/LAG/누적/이동평균). ✅ 이미 생성됨.
- 외부: **pgexercises.com**(joins, self-join 섹션).

**주 B (7/10–16) · 집계 깊이 + Postgres 파워 + 시나리오 착수**
- 트레이너: `PostgreSQL 고급 ① 분석·대시보드`(DISTINCT ON/LATERAL/RECURSIVE) · `Wiesbaden 통계청 — Python` 심화 · `이커머스 데이터 분석가`(집계·조인 드릴). 시나리오 `Bevölkerungsvorausberechnung 2040`·`Open Data & Geheimhaltung` ①②.
- **신규 투입:** `PostgreSQL 고급 ④ 집합연산·출처 정합성`(EXCEPT/INTERSECT 대사). ✅ 생성됨.
- 외부: **Use The Index, Luke!**(use-the-index-luke.com) ch.2–4 가볍게.

**주 C (7/17–23) · 품질검증 + 백분위 + 정제/탐지**
- 트레이너: `PostgreSQL 고급 ② 통계·품질검증`(중복/NULL/참조검사) · `시각화/대시보드` 기초 · `R (base R)` 기초. 시나리오 `Open Data & Geheimhaltung` ③④(Geheimhaltung 핵심).
- **신규 투입:** `Python 데이터 정제`(fillna/dropna/임퓨테이션) · `Python 데이터품질 탐지`(IQR/z-score/행합 정합성). ✅ 둘 다 생성됨 — q5(시계열 급변)·q6(행합 검산)은 **면접 Pkw-Bestand 과제를 코드로 재현**.
- 외부: *Fundamentals of Data Engineering* ch.7(품질 차원 → 4동사 매핑). "월별 인구 적재 감사 체크리스트" 1쪽 직접 작성.

**주 D (7/24–31) · 통합·약점 보강**
- 미완 개념세트 마무리, 시나리오 ⑤⑥ 진행, 현업 티어 푸시, 주간리뷰가 짚은 최약점 재공략.
- **종료 게이트:** 기초 90%+ 첫시도, 데이터품질 4동사가 입에서 자동으로 나옴.

### P2 — 심화 + 온보딩 (8월, 평일 1.5–2h + 주말)
- 트레이너: `Open Data & Geheimhaltung` 완주(①~⑥), `R`·`Geodatenbank`·`시각화` 잔여.
- 실무 갭이 보이면 🟠 백로그에서 생성: `wiesbaden-pg-data-quality-advanced`, `python-data-profiling`.
- **직무 통합:** 2주차에 리드에게 "SQL/Python으로 필요한 분석 top 3"를 묻고, 1건을 트레이너 개념으로 매핑 → 트레이너에서 풀어보고 → 실제 버전을 제안.
- 외부: **pandera** / **Great Expectations** 문서 훑기(감사 친화 검증 → Amt 거버넌스에 직결).

### P3 — 현업 깊이 + 자격증 (9–12월)
- 트레이너 시나리오: `Kommunale Wärmeplanung`·`Smart City Hitzeinseln`·`Sozialraummonitoring`. reference 시트(`tier3-explain-indexe.md`·`tier4-postgis-advanced.md`).
- 🟡 백로그 세트는 **도달 시 on-demand 생성**(코호트·KPI·롤업·성능·자기조인).
- 외부: Use The Index Luke!(완독), **Claus Wilke, Fundamentals of Data Visualization**(clauswilke.com/dataviz, 무료).
- **Power BI:** 6장 참조.

---

## 3. 신규 문제세트 & 백로그

**이미 생성·검증됨 (🔴 최우선 4세트, 27문제 — 실제 엔진으로 정답 교차검증 완료):**

| slug | 엔진 | 난이도 | 주제 |
|---|---|---|---|
| `wiesbaden-pg-window-functions` | postgres | 3/3/3 | ROW_NUMBER/RANK, LAG/LEAD(YoY), 누적합, 이동평균(프레임), 그룹내 Top-N |
| `wiesbaden-pg-setops-audit` | postgres | 0/3/3 | UNION/EXCEPT/INTERSECT 출처 대사 — 누락·값불일치·완전일치 분리 |
| `python-data-cleaning` | python | 2/2/2 | 독일 로캘 파싱, 중앙값·그룹평균 임퓨테이션, 방어적 try/except |
| `python-data-quality-detection` | python | 2/2/2 | 범위/타입 검증, IQR·z-score 이상치, 시계열 급변, **행합 정합성(면접 재현)** |

**백로그 (도달 시 Chacha/Codex에게 생성 요청 — 안 쓸 세트 사전 양산 금지):**

| 우선 | slug | 엔진 | 주제 |
|---|---|---|---|
| 🟠 8월 | `wiesbaden-pg-data-quality-advanced` | postgres | 이상치/드리프트/체크섬 감사 |
| 🟠 8월 | `python-data-profiling` | python | describe 해석, cardinality, 결측% |
| 🟡 9월+ | `wiesbaden-pg-percentiles` | postgres | PERCENTILE/WIDTH_BUCKET/NTILE |
| 🟡 9월+ | `wiesbaden-pg-rollup-grouping` | postgres | ROLLUP/CUBE/GROUPING SETS — 예산 계층 |
| 🟡 9월+ | `wiesbaden-pg-performance` | postgres | EXPLAIN 읽기·인덱스 선택(개념 채점) |
| 🟡 9월+ | `python-cohort-analysis` · `python-analytics-kpis` · `python-visualization-design` | python | 코호트·KPI(YoY/per-capita/Altenquotient)·차트선택 |
| 🟡 선택 | `wiesbaden-sql-selfjoin` | sql | 자기조인 계층·사이클 |

> 생성 방법: 앱의 **＋ Chacha 새 세트** 또는 Codex에게 주제를 주면 `prompts/generate-problemset.md` 규칙을 따라 만들고 `manifest.json`에 등록한다. 예: *"`python-data-profiling` 세트 6문제(2/2/2) 만들어줘 — describe 해석, 결측률, cardinality."*

---

## 4. 팔로우업 시스템

### (a) 내장 복습 시스템 (트레이너에 구축됨 ✅)
사이드바 상단 **📋 오늘 복습 N** 뱃지가 그날 풀어야 할 문제를 모은다.
- 채점할 때마다 **localStorage**에 진행이 저장된다(새로고침해도 유지 — 기존 한계 보완).
- **간격반복(SM-2 lite):** 통과하면 +1·+3·+7일 뒤 다시 due, 3회 복습 통과 후 **졸업(archived)**. 불일치(오답)면 내일 다시 due.
- 뱃지를 누르면 **모든 세트에 걸친 복습 큐**가 뜨고, 항목을 클릭하면 그 세트·문제로 바로 점프.
- 통계: `시도 N · 첫시도 X% · 졸업 Y`. **첫시도 통과율**이 진짜 실력 지표다.

### (b) 반성 로그 (앱이 못 담는 것 — `_PROGRESS_LOG.md`)
앱은 "맞췄나"는 알지만 "왜 틀렸나·뭘 헷갈렸나"는 모른다. 매일 5분, 틀린 문제마다 한 줄:

| 세트 | 문제 | 난이도 | 상태 | 실패원인 | 혼동개념 | 시간 |
|---|---|---|---|---|---|---|
| pg-window-functions | w8 | 현업 | ✗ | WHERE에서 윈도우 필터 시도 | CTE로 감싸야 함 | 25분 |

하루 끝에 2줄: *오늘 제일 어려웠던 것 / Chacha나 Codex에 물을 질문 / 내일 목표*.

### (c) 주간 리추얼 (일요일 30–60분)
- 첫시도 통과율·재시도 성공률 집계(뱃지 통계 + 로그).
- `혼동개념` 컬럼에서 **주간 최약점 1개** 추출 → 다음주 타깃 2–3문제 배정.
- 다음주 포커스 + 진행할 시나리오 단계 결정. 번아웃 체크.

### (d) 마일스톤 체크포인트
| 시점 | 체크 |
|---|---|
| 7월 말 | 기초 90%+ 첫시도, 심화 70%+, 4동사 반사화, 감사 체크리스트 1쪽 |
| 8월 말 | 심화 80%+, `Open Data & Geheimhaltung` 완주, 실무 과제 1건 트레이너 로직으로 해결 |
| 9월 말 | PL-300 응시 예약/합격, 산출물 1건 시니어 리뷰 |
| 12월 말 | 현업 85%+, 시나리오 3개+, 독립 분석가로 인정 |

### (e) 객관 신호 (느낌 말고)
- **첫시도 통과율** 추세: 64% → 75% → 90%.
- **문제당 시간** 감소: ~22분 → ~12분 = 진짜 유창함.
- **재시도 성공 ≥85%** = 간격반복이 작동 중.
- 🚩 적신호: 2주+ 통과율<60%(개념갭 → 기초로 후퇴) / 2주차 후에도 시간 안 줄면(패턴매칭 → 해설 정독) / 내 풀이를 설명 못 하면(암기 → 속도 늦추기).

---

## 5. 매일 공부 템플릿

### P1 · 7월 집중 (5시간)
| 시간 | 블록 | 내용 |
|---|---|---|
| 30분 | 워밍업 | 복습 큐 1문제 + 오늘 목표 + FAQ 1개 |
| 1h45 | **핵심 인터리빙 드릴** | 서로 다른 세트 4–5문제, 기초→심화→현업 점프 |
| 15분 | 능동휴식 | 코드 끄고 종이에 "GROUP BY + JOIN 이 실제로 어떻게 도나" 스케치 |
| 1h45 | **시나리오 심층** | 시나리오 1개, 2–3단계 연속. 모든 필터·가정 결정을 문서화 |
| 45분 | 점심 + 성찰 | 식사 후 10분: "오늘 뭘 오해했나" → 로그 |
| 45분 | 간격복습 | 복습 큐(due) 처리. 내 해설 노트 먼저 읽고 재풀이 |
| 1h | 레퍼런스/비동기 | 실패문제 해설 정독, 변형 1개, Chacha/Codex에 질문 모아 던지기 |

### P2/P3 · 입사 후 (평일 1.5–2h + 주말)
**8/1의 강도 절벽은 이 계획의 가장 중요한 현실 조정이다.** 직장인이 하루 5시간 순수 학습은 불가능하니, 부정하지 말고 설계에 반영한다.

- **평일(~90분):** 워밍업 15분 + 인터리빙 2문제 45분(신규1+재시도1) + 간격복습/실무질문 30분. **오후 심층 블록은 실제 업무가 대체.**
- **주말:** 시나리오 진행 + 현업 신규 + 약점보강 3–4h 블록 (+ P3는 PL-300).

**일관성 규칙:** 같은 자리·같은 시간 · 하루 최소 1로그행 · 빠진 날 몰아치기 금지 · 한 문제 45분+ 막히면 skip→Chacha/Codex→내일 재시도 · **일요일은 OFF**.

---

## 6. Power BI / Fabric

**순서 규칙: Power BI 먼저, Fabric 은 한참 뒤. Fabric 부터는 절대 금지**(Fabric 은 Power BI + 레이크하우스 전제, 대부분 독일 지자체는 아직 Power BI 중심).

| 시기 | 행동 | 시간 |
|---|---|---|
| 7월 | Power BI 능동학습 **금지**(SQL/Python 기초 우선). 수동: MS "Exam Readiness Zone" PL-300 영상 1–2h/주 | ~5h |
| 8월 1–2주 | 온보딩 — 기존 Wiesbaden 대시보드 탐색, 팀에 **실제 BI 티어 확인**(불확실) | 업무내 |
| 8월 2–4주→9월 | **PL-300** 자습 6–8h/주 — Microsoft Learn(무료) + Power Query/DAX 를 토이 Wiesbaden 데이터로 | ~40–50h |
| 9월말/10월 | **PL-300 응시** (Power BI Data Analyst Associate, 100분, 자습 38–50h) | 시험 |
| 10월+ | 실제 시정 대시보드 기여(감독 하), DAX·Power Query·RLS(공개vs내부 — 거버넌스 핵심) 심화 | 지속 |
| 2027 | **DP-600(Fabric Analytics Engineer)는 고용주가 Fabric/레이크하우스 전환 신호 줄 때만** | 60–80h 유보 |

**근거:** Power BI 가 지자체 분석가 BI 수요의 ~80%(시각화·DAX 시간지능·RLS·시맨틱모델/거버넌스). 기존 SQL+Python 덕에 Power Query/DAX 는 수개월 아닌 3–4주 학습. PL-300 이 직무 적정 자격, DP-600 은 선택적 시니어/아키텍트 트랙.

---

## 7. 리스크 & 외부자료

| 리스크 | 조정 |
|---|---|
| 갭 리스트 과스코핑 | 🔴 4개만 완성(끝). 🟡는 도달 시 on-demand. 안 쓸 세트 사전생성 금지 |
| 8/1 강도 절벽 | 평일 1.5–2h로 이미 압축. 온보딩 과부하 시 90분 유지루프, 실무가 학습 대체 |
| 6개월 번아웃 | 5h 집중은 ~3주 지속가능. 일요일 OFF. 7월 3주차에 무리면 4h로 낮추고 P1 1주 연장 |
| 패턴매칭(해설이 devtools 노출) | 진짜 시도+재시도 후에만 해설. "내 풀이를 설명할 수 있나?" 체크 |
| 트레이너 ≠ 실데이터 | 트레이너는 proxy. 8월 2주차부터 실무 과제를 트레이너 루프로 역수입, 멘토와 4동사 재보정 |

**솔직한 불확실성(추측 아님):** Wiesbaden 실제 스택(Postgres 버전·PostGIS·BI 티어·Git 관행)은 독일 지자체 일반론에서 추론한 것 — **입사 1일차에 확인**. 질문 리스트: *"Python 자동화 현황? 어떤 BI 도구? 30일 산출물? 시니어 페어링 있나? PL-300 지원되나?"* 답에 따라 P2/P3 조정.

### 검증된 외부자료
- **SQL:** pgexercises.com (실습) · mode.com/sql-tutorial (분석 SQL) · use-the-index-luke.com (인덱스·성능, 무료)
- **Python:** Wes McKinney, *Python for Data Analysis* (wesmckinney.com/book, 무료 온라인) · Matt Harrison, *Effective Pandas* · pandera.readthedocs.io · docs.greatexpectations.io
- **데이터 품질/엔지니어링:** Reis & Housley, *Fundamentals of Data Engineering* (ch.7 품질 차원)
- **시각화:** Claus Wilke, *Fundamentals of Data Visualization* (clauswilke.com/dataviz, 무료)
- **Power BI:** Microsoft Learn — learn.microsoft.com/credentials/certifications/data-analyst-associate (PL-300 경로 + Exam Readiness Zone)

---

## 8. 데이터 엔지니어 트랙 (실제 면접 제안 기반)

분석가 트랙(1–7장)에 더해, 이 직무의 **Maschinenraum(엔진룸)** — 파이프라인·표준·검증·자동화 — 를 병행한다. 두 개의 **실제 면접 제안**이 앵커다:
- **제안 ① 검증 파이프라인**: 오픈데이터 239개를 발행 전 검증(9개 R-* 규칙, ortsbezirk_name 불일치·합계행 00 중복, 7 FEHLER). Leitprinzip: *veröffentlicht wird nur, was die Prüfung besteht*.
- **제안 ② Lagebild v2.8 대시보드**: 26 구역 실시간 KPI를 '구역 vs Stadt-Durchschnitt'로 (opendata.cloud.wiesbaden.de·UBA·Tankerkönig·GENESIS 등 실데이터).

엔지니어 역량 사다리 — 이 트레이너 세트 × 기존 커리큘럼(`~/Developer/wiesbaden-vorbereitung`):

| 역량 | 트레이너 세트(브라우저 실행·채점) | 보완(기존 실제 자료) |
|---|---|---|
| 독일 데이터표준·숫자 파싱 | `python-de-standards` ✅ | DATENSTANDARDS_REGELN.md |
| 이름/ID 정합성·참조테이블 | `wiesbaden-ortsbezirke-referenz` ✅ | opendata-pipeline/02_audit (referenz·alias) |
| 검증 게이트(WAP) | `wiesbaden-szenario-validierung` ✅ | validierung_pipeline.py (R-* 규칙, 239 감사) |
| Lagebild KPI(구역 vs 시평균) | `wiesbaden-lagebild-kpi` ✅ · `wiesbaden-viz` | Lagebild v2.8 대시보드 |
| 데이터품질 SQL | `wiesbaden-pg-stats` · `pg-setops-audit` | sql-정복 kap08 |
| 윈도우·집계·추세 | `pg-window-functions` · `lagebild-kpi` | sql-정복 kap06 |
| 공간(PostGIS) | SQLite Geo(실행) + `reference/geodaten-postgis-real.md` | kap09_postgis_REFERENCE |
| GENESIS·성형스키마(OLAP) | `wiesbaden-pg-star-schema` ✅ | GENESIS ffcsv · kap12 |
| API 인제스트·재시도·자동화 | `python-api-ingest` ✅ | request.py(GENESIS) · profi_05(retry) |

**원칙**: 이 트레이너는 기존 방대한 커리큘럼(SQL 13장·Python 3주·ETL 파이프라인)을 **브라우저 즉시 실행·채점 + 간격반복**으로 보완한다 — 중복이 아니라 "손에 붙이는" 층. 두 트랙의 수렴점은 **Prüfroutinen(검증을 스프레드시트가 아닌 자동화로)** = 이 직무의 핵심 differentiator.

**엔지니어 트랙 배치**: P1(7월)에 `python-de-standards`·`ortsbezirke-referenz`로 표준·정합성 손에 익히고, `szenario-validierung`으로 WAP 게이트 사고를 굳힌다. P2(8월) 입사 후엔 기존 `opendata-pipeline`(make audit)을 직접 돌려 트레이너 개념을 실제 239개 감사에 연결한다.

---

> 한 문단 요약: 7월은 5h/day 집중으로 트레이너 기초+신규 세트(윈도우·집합연산·정제·탐지·독일표준·이름정합성·검증파이프라인·Lagebild KPI)를 인터리빙으로 끝내고, 매 실패를 내장 복습 시스템 + `_PROGRESS_LOG.md`에 남기며 일요일마다 리뷰한다. 8/1부터는 강도 절벽을 받아들여 평일 ~90분 + 주말로 줄이고, 실제 업무를 깊은 학습 블록으로 삼아 시나리오를 완주하고 PL-300을 시작한다. 9–12월은 유지 모드 — 현업 깊이·시나리오·자격증, Fabric은 2027로 유보. 목표는 어려운 SQL 퍼즐이 아니라 **방어가능·투명·재현가능한 공공 데이터 작업** — 면접이 이미 테스트한 korrigieren/ableiten/zurückfragen/kennzeichnen 판단이다.
