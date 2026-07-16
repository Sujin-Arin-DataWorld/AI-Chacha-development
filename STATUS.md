# Chacha 프로젝트 현재 상태

> **이 파일이 진입점이다.** 새 세션(클로드 앱·VS Code·컨테이너·노트북 어디서든)은 이 파일을
> 먼저 읽으면 전체 상태를 파악한다. 자동 생성: `npm run chacha:status` — 아래 수치는 전부
> 생성 시점의 실측이다. 클로드 앱(저장소 접근 없음)에서는 이 파일 내용을 붙여넣으면 된다.

- 생성: 2026-07-15T23:56:38.452Z · 브랜치 `main` · HEAD `6586f89 Use AppNew: Modern Modernize-style redesign`
- 동기화: `## main...origin/main`

## 최근 커밋

```
6586f89 Use AppNew: Modern Modernize-style redesign
9d9eaac Rollback: Use original App.jsx instead of AppNew
f8a0589 Fix routing: disable manifest loading block + sidebar hash format
1b4392d Complete full frontend integration: All sections redesigned + unified layout
590bb1e Complete section redesign: German, Office, Hackathon with modern UI
c143fab Complete website redesign: Modernize whitebox layout + white theme
```

## 모델 현황 (파이프라인 등록 7종 — 상세: docs/fable-learning-plan.md)

| 모델 | 역할 | 상태 근거 (이 저장소에서 측정 가능한 것만) |
|---|---|---|
| Nemotron 550B (원격 NIM, 40RPM) | teacher·복잡 작업 | 요청 시 페르소나 주입 (server.js) — 키는 .env (저장소 밖) |
| chacha-qwen-fable / llama-fable (3B) | 라운드1 완료판 | coach 페르소나 내장 (라운드1: 4.13 / 3.08점) |
| chacha-qwen35-fable / llama8-fable (9B/8B) | 신세대 주력 | 노트북 Ollama에 존재 (traces 세션 D 실측) — 라운드2 페르소나 5/5 (아래 줄 실측) |
| chacha-*-fable-**ft** (QLoRA판) | 진짜 파인튜닝 | GGUF chacha-qwen35-fable-ft-v3.gguf, chacha-qwen35-fable-ft.gguf |

- 페르소나 파일 (라운드2 산출물): coach ✅ · coding ✅ · office ✅ · design ✅ · research ✅
- 학습 파이프라인 마지막 런: fable-2026-07-15T23-18-48-701Z — 마지막 이벤트 2026-07-15T23:21:37.841Z [dashboard] 대시보드 생성: out\chacha\learning-dashboard.html
- 최근 평가(fixture별 세부는 eval/results/): fable-2026-07-15T16-16-29-630Z: chacha-qwen35-fable 4.73(n=30) · chacha-llama8-fable 3.70(n=30) · judge=meta/llama-3.3-70b-instruct (eval/results/)
- 증류 캐시: 132개 섹션 저장됨 (재실행 시 재사용)

## 자산 수치 (실측)

| 자산 | 수치 |
|---|---|
| 행동 픽스처 | 30개 (eval/fable_behavior_fixtures.json) |
| RAG 평가 케이스 | 11개 · 라우터 평가 27개 |
| 로컬 힌트 | 14개 · exemplar 497건 |
| corpus 문서 | 10개 (공식 PDF 추출 4 + 시드 6 — 시드는 공식 URL 교체 대상) |
| 설치 스킬 | 18개 (skills-lock.json) |
| 파이프라인 로그 | 1956행 (logs/learning_pipeline.jsonl) |

## 문서 지도 (필요할 때만 따라가기)

- **파이프라인 지도(명령·스크립트·파일·"학습 여부")**: docs/chacha-pipeline-map.md — "지금 하는 게 학습이야 데이터셋이야?" 혼동 방지
- **라운드 3 정본**: docs/chacha-round3-plan.md (3a 첫 QLoRA → 3b 루프 확장 — 순서 고정)
- 실행 절차: docs/chacha-windows-runbook.md (재증류는 4.5·5절, 라운드3은 5.5절)
- **자가 개선 루프 (구독 제로 운영)**: docs/chacha-self-learning.md — 주간 `chacha:self-update` · 월간 재학습
- 학습 계획·이력: docs/fable-learning-plan.md · 파인튜닝: docs/chacha-finetune.md
- 결정 기록: docs/chacha-fable-import-plan.md · NvidiaSkill: docs/nvidia-skill-teaching.md
- 실데이터 조회(read-only): `chacha:data` — 런북 9절 (AI_DATA_DB로 켬)
- 작업 방식: .agents/skills/chacha-process/ (SKILL.md 색인, traces.md 세션 기록)
- 세션 공통 규칙: CLAUDE.md

<!-- MANUAL:START (이 블록은 자동 생성이 보존한다 — 세션이 직접 갱신) -->
### 다음 할 일 (우선순위순)
-3. **윈도우/노트북: 독일어 C1 모델 축 마무리** (세션 AY/AY-2, 절차 정본: docs/chacha-german-c1.md)
   — **①④⑤ 완료 (2026-07-16 새벽 윈도우 자율런, 브랜치 claude/v9-notebook-guards)**:
   ① C1 가이드 **완전판 병합**(PART II·III +737줄, 20790f2)·푸시 ✅ ④ **round5 증류 첫 실행** —
   132/132섹션·페르소나 6종 725규칙·language_persona_fable.json 신설(규칙 50, finetune.md 라운드표
   round5 행 기록 d822d83) ✅ ⑤ **v10-2026-07-15 스냅샷 생성** — train 1,826/val 96·커버리지
   708/708·targetCounts language 50 + **v10 노트북**(ChachaQLoRAv2v10run.ipynb, 가드 1766~1886) ✅.
   잔여: ② 컨테이너 `chacha:corpus -- md` 임포트+rag-eval ③ 전 기기 pull 후 `chacha:corpus:index`
   ⑥ v10 QLoRA(v9 게이트 결과 후) → 3축+`chacha:german:eval`(12)+`chacha:ft:gate` ⑦ 표+STATUS.
   **round6 완료(같은 밤)**: "웹 검색 보완" 허위주장 → 표적 재증류로 **해소**(5섹션 18규칙 정직 번역,
   personaKo 3주장 소멸, coach 허위주장 행 10→0) + language 규칙행 주제 정합 41%→**100%**(빌더
   타깃 인지형 프롬프트+따옴표 금지 — finetune.md round6 각주 ⁴). v10 스냅샷은 round6판으로 재생성됨.
   ⚠️ 잔여 이슈: process-traces 소스 첫 9,000자 동결(07-06 이후 세션 미반영 — 배선 결함, 후속) ·
   same-id-diff-ko 15건(증류기 정리) · 빌더 exit 127 간헐 크래시 2회(재실행 회복, 원인 미상) ·
   round5·6 점수 미평가(finish 런 몫, judge 고정).
-2. **[세션 AX-3] Colab: v9 안티-과적합 학습 (턴키 — 컨테이너 절반 완료)** — 노트북
   `finetune/ChachaQLoRAv2v9run.ipynb`(v9 전용) 또는 v7run이 v9 지정 + 안티-과적합(EPOCHS 2·LR 1e-4·
   조기중단·최적 체크포인트 복원, Q1) + 직접-QA 하드블록(셀 ⑨, 붕괴 시 GGUF 차단, Q2) + loss 회수
   셀(⑨-2 → finetune/runs/, Q3)까지 편집됨. **Colab에서 Run만 하면 됨.** 이후: `chacha:ft:guard`
   (loss 트립와이어) → `chacha:learn:fable` + `chacha:domain:eval`(Ollama) → `chacha:ft:gate`(3축+
   german 4축 GO/NO-GO — GO일 때만 배포) → `chacha:speed-bench --modes=hint,debug,teach,translate,
   german,schreiben`로 TTFT·total·tok/s p50/p95 실측 → `.env` AI_MODE_MODEL(german/schreiben→
   chacha-llama8-fable 권장)·AI_MODE_MAX_TOKENS·AI_OLLAMA_NUM_CTX 확정. 속도 레버는 컨테이너 실장 완료.
-1. **~~감사 Wave 1 + Office 상용화(PR #62) · 품질·속도 Wave(AX-3) · 독일어 C1(PR #63)~~ 완료·머지** —
   PR #62(fable5 재점검 + NUL 수선)·PR #63(독일어 C1 + 시너지 배선) 머지 완료. 라우터 fixture 27
   (독일어 튜터 3). AX-3 품질·속도 Wave는 quality-speed 브랜치 — 이 시너지 브랜치가 통합 중.
0. **~~python 29·r 5·sql 5 = 39세트 concept 신설 + 힌트 1개~~ 완료** (세션 AE, 브랜치
   claude/hide-answers-py-r-sql, draft PR) — 35파일 재작성: concept 카드 신설(수정 파일 보유율 100%)·
   힌트 전부 1개·sql 절 골격 시그니처화. 채점필드 origin/main 0 diff · audit:leakage --strict 게이트 0 ·
   problems:audit 0 · problems:verify 0(pandas·scipy 설치 후). concept.example은 이 문제 리터럴 금지
   원칙 적용(적대 검증자가 grader 리터럴 재사용 6문제 적발·수선). ⚠️ postgres 3파일(lagebild-kpi·
   szenario-opendata·szenario-waerme 18문제)은 아직 concept 없음 — 이 브랜치 범위 밖(후속 과제).
0-b. **초보자 마스터 개편 후속** (세션 U+후속, 브랜치 claude/beginner-mastery-overhaul) — 잔여 백로그:
   - ~~py-stats 03~06 (신뢰구간·상관/회귀·z검정·효과크기)~~ **완료** (세션 S-후속 — scipy 없이
     stdlib statistics로 39문제, r-stats-01 포함, 전량 실행 검증)
   - ~~py-stats 07 (t검정·카이제곱·ANOVA — scipy)~~ **완료** (세션 V — python-runner.js scipy
     지연로드 배선 + 8문제, .venv scipy로 기대값 전수 실측. 브라우저 wheel 다운로드는 egress
     정책(jsdelivr 403)으로 이 샌드박스 실측 불가 — 매니페스트 확인+로컬 실행으로 대체).
   - ~~py-viz-geo 02·03 (choropleth 색스케일·GeoJSON 병합·공간집계)~~ **완료** (세션 W —
     순수 파이썬 채점, maplibre/PostGIS는 비채점 lessons)
   - ~~PostgreSQL 마스터 로드맵 심화~~ **완료** (세션 X — 중급 다리 4세트 신설[다중JOIN·CTE/뷰·
     윈도우입문·문자열/날짜]로 기초→고급 절벽 해소 + 고급 10세트 concept 68·lessons 30 보강 +
     로드맵 5단계 UI[⓪기초→①중급→②고급→③실무→④PG16]·추천 다음·완료 배지)
   - ~~PostgreSQL 심화 — SQL 통계분석·시계열~~ **완료** (세션 Y — "PostgreSQL 더 깊게" 확정 →
     채점 가능 축으로 3세트 23문제: desc-stats[기술통계 8]·korr-regr[상관회귀 7, regr_* 첫 도입]·
     szenario-zeitreihe[시계열 실무 8, stage3]. 전량 PGlite 실행 검증 + 유출게이트 계층2s 7건 자가수선)
   - **PG16 엔지니어링(트리거·파티셔닝·트랜잭션·격리수준)은 브라우저 채점 불가** (세션 Y 실측 —
     채점기 `db.query()`가 다중문장 거부: "cannot insert multiple commands"). 개념카드/비채점 가이드
     또는 stage-4 외부 프로젝트로만 다룰 것 — 채점하는 척(가짜 통과) 금지. 남은 **채점형** 심화
     후보: UPSERT(ON CONFLICT RETURNING)·GROUPING SETS/ROLLUP 교차표·전문검색·배열/범위 (단일문장 채점 가능).
   - sql(sqlite) 기초 fill-in (잔여 — **탈우선**, PostgreSQL 기초⓪와 중복이라 사용자가 스킵 확정).
   - 저작 프로토콜: 인라인 또는 Workflow. **필수** `node scripts/problems-verify.js --file <경로>`
     위반 0 + concept·힌트3단·solution_code·placeholder-only starter. manifest 등록은 오케스트레이터.
   - 신규 세트가 postgres 로드맵 밖이면 stage 주석 없이 등록(python/r은 자체 트랙).
1. **QLoRA 다음 학습 = v9** (2026-07-14 세션 AW 갱신 — v8 경로 대체) — v8은 규칙행 87.8%
   편중이 세션 AU가 관측한 "직접 질문에 메타만 토하는" FT 붕괴의 데이터 측 원인이라 **그대로
   학습 금지 권고**. **v9-2026-07-14가 대체**: train 1821/val 96, 규칙행 60% cap(1150행,
   커버리지 580/580 단언 통과) + 직접답변 축 767행(concept-qa 471 신설·trace 62·exemplar 120·
   seed 114). 경로: Colab에 v9 train/val 업로드 → GGUF → `ollama create chacha-qwen35-fable-ft`
   → **3축 게이트**(행동 fixture 30 + 직접QA 바닥점 4.0 + `chacha:domain:eval` 24문항, judge=
   meta/llama-3.3-70b-instruct 고정) + coach·problemset 게이트 → **loss 회수 의무**(finetune.md
   표에 val loss 없이는 판정 기입 금지 — R1) → 통과 시에만 배포 + 표 기록(규율 8).
2. **v3·v4 실행 수치 회수**(규율 8 후속) — 노트북 ⑨셀 게이트 출력·⑥-1 베이스 로드 ID를 받으면
   finetune.md 실행기록 표의 "미회수" 칸을 실측으로 채우고 `chacha:status` 재생성.
3. **노트북: PDF 추출 셋업 (PR #20)** — pull → `.venv\Scripts\pip install -r requirements-office.txt`
   재실행(pdfplumber·pytesseract 추가됨) → `npm run office:smoke`(6/6)·pytest(17) 재확인 →
   스캔 PDF 다룰 때만 tesseract 설치(UB-Mannheim, deu+kor 언어팩 —
   `.agents/skills/office-pdf-extract/SKILL.md` 절차). 컨테이너는 원격으로 노트북을 못 만진다 —
   이 항목은 노트북 세션/사람 몫.
4. 노트북: SQL 실데이터 코칭(mode:"data", PR #16) pull + dbadv 셋업(런북 9절)
5. corpus 시드 4종 공식 URL 교체 — 윈도우에서 `chacha:corpus add <URL>` (+선별 NvidiaSkill 문서는 `chacha:corpus md <경로>`)
6. feat/chacha-website PR 머지 판단 (사용자) — 신규 프런트 `/chacha/` (Claude Design 핸드오프 배선, traces 세션 L)
7. 정답 노출 제거+스트리밍 PR 머지 판단 (사용자) — 41세트 hints/starter/prompt 재작성(채점 0 diff),
   `chacha:audit:leakage` 게이트, Ollama 스트리밍(세션 U). 머지 후 노트북에서 스트리밍 체감 실측 권장
8. **노트북: Wave 2 실측 배치** (세션 AW 산출물 사용, PR 머지 후) — ① 속도 벤치(P2 재료):
   3B/7B/9B × hint·debug·teach·translate로 TTFT·p50 실측(`chacha:router:report`의 p50/p95·
   zero-call 지표 활용) → 코치 기본 모델 정책은 **사용자 결정** ② 신규 게이트 실채점:
   `chacha:domain:eval`(24) · `chacha:translate:eval`(10) · `chacha:code:eval`(10) — 수치 없이
   수준 단정 금지 ③ Chacha Office 실모델 확인: 허브 8탭(컴포저·리서치·문서번역·데이터) 실클릭 +
   help/code/translate 스트리밍 체감 ④ `ollama ps`로 GPU 오프로딩·num_ctx 실측(P5)

### 상시 루틴
- 학습기록 백업/복원(세션 W, PR 대기): `public/chacha/index.html` ÜBERSICHT 탭에 **불러오기** 버튼
  추가(기존 내보내기의 짝) — 브라우저 캐시 삭제·기기 이동 시 `chacha-progress.json`으로 복원.
  "로그인·도메인 사야 저장되냐" 질문의 답 = 아니오, 단일 사용자엔 파일 백업이 정답. 실클릭은 노트북 몫
  (컨테이너는 React CDN 차단으로 렌더 불가 — 로직 9/9·node --check로 검증)
- 매일 08:00(베를린): 컨테이너 Routine(예약 세션) — PR 스테일·충돌 점검+rebase, STATUS 신선도,
  노트북발 푸시(합성·스냅샷) 도착 확인. 특이사항만 보고 (2026-07-05 신설, Claude Code Routines에서 변경·삭제)
- 주간: `npm run chacha:self-update` (오프라인 — exemplar·인덱스·피드백 통계·트리거 판정)
- 월간: 재학습 사이클 (docs/chacha-self-learning.md — 트리거: 실사용 긍정 피드백 30건+)

### 최근 결정 (겹치는 판단 방지용)
- **독일어 C1 선생님 = 런타임 먼저, 페르소나는 나중 (규율 10을 순서로)** (세션 AY/AY-2, 2026-07-15,
  PR #63 머지) — ① 튜터 모드 2종(`german` 교습·`schreiben` 첨삭): 코치 경로의
  독일어 억제·정답 은닉과 정면 충돌이라 **모드 스코프 분기**(LANGUAGE_TUTOR_MODES →
  GERMAN_C1_CONTEXT 전용 경로, coach 페르소나 폴백 금지 — 은닉 사다리가 첨삭[수정본=정답]과 충돌,
  미증류 시 무페르소나+내장 컨텍스트). ② 라우터는 german/schreiben을 NIM +8(critic 동급 — 텍스트
  규칙 +3~6을 뒤집는 크기), fixture 27로 잠금. ③ 어학 채점 신설: lang `german` + grader
  `text_cases`(web/src/shared/textCases.mjs — 브라우저·Node 공용, 대소문자 보존 기본) — 시작 어구
  고정으로 정답 유한성 보장, fail 시 대안 전체 공개, 자유 작문은 채점하는 척 금지(비점수 첨삭만).
  채점기·감사기(problems-audit/verify·leakage) 배선은 첫 세트와 **원자 커밋**(분리 시 audit이
  비SQL에 io_cases 강제 → 중간 red). ④ C1 세트 3종 24문제(Umformung·Konjunktiv/Passiv·NVV/
  Konnektoren) + 허브 🇩🇪 탭(튜터 채팅·첨삭 2열·커리큘럼, german-tool= URL 상태) + language
  페르소나 타깃/증류 소스(language-education.md)/CORE_RULES_BY_TARGET + `chacha:german:eval`
  12문항. AY-2 시너지 감사(23에이전트): 빌더 language 등록·증류 소스 선배선·exemplar solution_text
  인식·QUERY_EXPANSIONS 독일어 짝·위젯 안내 배너. 사용 문서: docs/chacha-german-c1.md.
- **모델 품질·속도 개선 Wave = 컨테이너 절반 실장 + 기기 절반 턴키** (세션 AX-3, 2026-07-15,
  Opus 4.8, PR #62 확장 11커밋 — quality-speed 브랜치) — fable5가 "노트북 몫"으로만 넘긴 품질·속도를
  실제 개선했다. **속도(S1~S6)**: per-mode num_predict 상한(#1 레버 — 900토큰이 CPU 4~8tok/s에서
  완결불가이던 것)·서빙 num_ctx 6144(실측 4468토큰이 4096 초과로 원격 폴백이던 증거)·Modelfile
  num_ctx/num_predict 베이킹·router-report provider/mode p50/p95+route_failed 사유(context_size =
  num_ctx 튜닝 KPI)·속도벤치 하네스(W2-a 턴키·dry 가능)·per-mode 모델정책 inert 배선(P2, 값은
  사용자 결정). **품질(Q1~Q5)**: 노트북 안티-과적합(조기중단+최적 체크포인트 복원·EPOCHS 2·LR 1e-4)·
  직접-QA 하드블록(v6 메타드리프트 시그니처 결정적 차단, JS 미러 유닛검증)·loss 회수 트립와이어
  (chacha:ft:guard)·3축 배포 게이트(chacha:ft:gate)·규칙 dedup 관측. **시너지 통합(AY-3)**:
  ft-gate에 german:eval 4축 편입 + picker 버그 수정(german-*.json을 행동 결과로 오인) + S6에
  german/schreiben→8B 정책 + speed-bench german fixture — claude/german-quality-synergy 브랜치.
- **v8 학습 보류·v9 대체 + 규칙행 상한(cap 60%) + 커버리지 단언** (세션 AW, 2026-07-14, 컨테이너) —
  "597 vs 577" 완전 해소: 측정 축 차이였다(597=중복 포함 엔트리·580=distinct (페르소나,id) 쌍·
  577=페르소나 간 공유 id 3개 접힌 글로벌 distinct) — **v8 누락 0**. 진짜 문제는 규칙행 87.8%
  편중(세션 AU의 FT 붕괴의 데이터 측 원인) → v9-2026-07-14: concept-qa 471행(문제 concept 카드의
  결정적 Q&A 변환, 유출 안전) + `--rule-cap`(기본 60%) + `--import-synth`(합성분 재사용 — 키 없는
  기기에서 결정적 재구성) + distinct 커버리지 단언(누락 시 목록 출력·중단). 부수: 페르소나 내
  중복 17건(동일 2·같은 id 다른 ko 15)은 증류기 산출물 — 규율 9에 따라 수기 편집 금지, 증류기 몫.
- **게이트 3축 확정 = 행동(fixture 30) / 직접QA(바닥점 4.0) / 도메인(신설 24문항)** (세션 AW) —
  단일 평균은 스타일 과적합을 못 잡는다(v6 4.83 통과 후 붕괴). learn-fable이 축 분리 리포트 +
  직접QA 4.0 미달 시 "평균 무관 배포 불가". 신설 러너 3종(`chacha:domain:eval`·`translate:eval`·
  `code:eval`) — 결정적 채점(키워드/보존 리터럴/실행), 서버 미경유(문항 학습 유입 차단), 결과는
  eval/results/(커밋 경로 — R7)에. fixture 13개 신설은 분포외 표면(영어/독일어·비꼬기·역할극·
  권위 주장·긴 컨텍스트 말미 등).
- **Chacha Office 상용화 구조 = 스펙 미리보기 + 클라이언트 오케스트레이션 컴포저** (세션 AW,
  사용자 지시 "전 기능 상용화·미리보기·기능 선택→문서 자동완성") — 미리보기는 바이너리 파싱이
  아니라 **스펙 렌더**(renderPreviewHtml — pdf 분기 신설로 라이브 버그 수정: validateSpec에 pdf
  케이스가 없어 스펙 에디터/예시 재빌드가 pdf를 항상 422 거부, smoke는 빌더 직접 spawn이라
  미검출이었다). 컴포저는 서버 체인 DSL 없이 기존 엔드포인트를 클라이언트가 체인(단계 카드·
  단계별 미리보기·실패 단계만 재시도). 신규 엔드포인트 4종(files·preview·compose/convert·
  translate-spec — 컨버터는 scripts/lib/office-compose.js 결정적·단위 테스트 16). UI 8탭
  (기존 4 + 컴포저·리서치·데이터·보관함 — R6 배선 완료). 번역 전수 실패는 원문 ok가 아니라
  정직한 503(조용한 손상 금지).
- **클라이언트 이탈 감지는 res.on('close')가 정본** (세션 AW 실측) — req.on('close')는 요청
  본문 소비 후 조기 종료를 못 잡았다(이탈 후 12s 완주 실측). D2 이탈 중단·P3 idle 타임아웃·
  D4 헤지(로컬 첫 토큰 15s 무소식 → 원격 병렬, 접합 금지 양방향 가드)로 실측 66~73s 최악
  케이스 제거(스텁 실측 3.5s). code/translate도 help와 같은 옵트인 NDJSON 스트리밍 + P4
  프롬프트 다이어트(hint/concept/teach에 정답·채점 기준 미주입 — 캐시 키와 정합).
- **전 기능 점검 보고서 + help 스트리밍·TTFT 계측** (세션 AV, 2026-07-14, 컨테이너) — 보고서
  docs/chacha-capability-review-2026-07-14.md: 지능="70B judge 기준 코칭 행동 4.8/5까지가 증거의
  전부"(도메인 지식 게이트 없음), 과적합="FT 실사용 붕괴 관측(세션 AU)·SYSTEM판 무관·loss 증거
  전무", 속도 실측=3B 성공 p50 28.4s·9B 60s 내 성공 0건(router.jsonl). 구현: /api/ai/help 옵트인
  NDJSON 스트리밍(body.stream, lazy writeHead로 기존 JSON 계약·폴백 무회귀, 스트림 후 실패는
  error 이벤트+미캐시) + latencyMs/ttftMs/streamed 3필드(router.jsonl·ai_answer_logs.jsonl) +
  report/dashboard p50/p95(route_success 서브셋 — cache_hit 0ms 왜곡 방지) + stub-ollama.js(모드
  5종). 검증: 스텁 시나리오 7종 + 회귀망 전체 그린. **신규 체크아웃 함정 2건**: corpus_index 부재
  시 rag-eval 6/11 착시(corpus:index로 해소), .venv 부재 시 office:smoke 크래시(office-smoke.js:41
  — 후속 수선). 세션 ID AU는 병렬 브랜치(ft-overfit-gate-probe)가 선점 — 이 세션은 AV.
- **v7 데이터셋 폐기·v8 대체 + 분포 단언 가드** (세션 AS, 2026-07-13, 윈도우 기기) — 데이터셋 검증을
  총계가 아니라 **분포**로: v7은 origin 합계가 정상처럼 보였지만 meta.target 실측 시 nemotron-rule이
  coach·coding뿐(office/design/research 0건, 규칙 245/597) — 빌더 기본 `--max=1200` 순서 절단, v5와
  동일 사고 재발. v8 재빌드(`--max=3000`, train 2281/val 120, 규칙 597/597·5종 전부, 캐시 588+596
  재사용으로 원격콜 소량). 재발 방지 3종: 빌더 절단 경고(원인 구분: max절단 vs 합성실패 스킵),
  스냅샷 페르소나 0건 중단 단언, manifest `targetCounts` 신설. 부수 확보: trace-sft 펜스 마스킹
  (템플릿 유령세션 제거·플레이스홀더 학습 유출 구멍 봉쇄), 세션 N 라벨 보완(eligible 36→38, trace
  55→58). 탈락 세션 A~K 11개는 블록 내 모델 근거 0건이라 **발명 없이 복구 불가** 판정 — 그대로 둠.
  회귀망 그린: router 24/24·rag 11/11·leakage 0·pytest 16p/1s·office smoke·learn:dry·node --check.
- **라운드 점수 하락 원인 = judge 교체(모델 회귀 아님) + judge를 커밋 로그에 기록** (세션 AH, 2026-07-07) —
  "nvidia·qwen35 점수가 라운드 갈수록 왜 낮아지나" 실측: round1~3은 후한 judge(자기채점 signature —
  round3 nvidia 10·qwen35 9개 만점), round4만 **`qwen2.5:7b`(로컬 7B, 과박·만점 0개)**. 같은 페르소나
  계열인데 round3 4.6→round4 4.0은 **100% judge 탓**. 정직성은 오히려 상승(knowledge-cutoff llama8
  2.5fail→4.5pass — #43 가드 효과 직접 증거). 결함: 어느 judge가 채점했는지 리포에 기록 없었음(run.json·
  .env gitignore) → `chacha-learn-fable.js` 평가 로그에 `judgeModel`+소형/자기 judge ⚠️ 경고 기록,
  finetune.md "증류 라운드 실행기록" 표 신설(round1~4 실측+judge), .env.example judge 고정 원칙(7B 금지·
  Gemini 권장), 런북 §5.7(judge 고정→재평가→적용→v5). **판정 원칙**: judge 고정 + 같은 judge로만 비교.
  버그: STATUS execRuns 파서가 본문 "## 실행 기록" 인용에 오작동(14건 오집계)→줄머리 앵커로 수정.
- **postgres 잔여 3세트 concept 카드 신설** (세션 AI, 2026-07-07, 브랜치 claude/postgres-concept-cards) —
  PR#48(py/r/sql 39세트)에서 발견한 사각지대: lagebild-kpi·szenario-opendata·szenario-waerme 18문제가
  concept 없음. 순수 삽입(6줄 추가·0삭제/파일)으로 concept만 신설, 채점필드 origin/main 0 diff. example은
  다른 도메인 데이터·리터럴로 개념만 시연. 이로써 postgres도 concept 100%(단 py/r/sql 100%는 PR#48 머지 후).
  audit:leakage --strict 게이트 2건은 origin/main r-stats-01 q6/q7 hints의 lm/coef 선존재 회귀(내 delta 0,
  PR#48 머지 시 소거) — 이 브랜치와 무관.
- **실행기록 의무 규칙 신설 + STATUS 상태줄 버그 수정** (세션 AG, 2026-07-07, 사용자 지시) —
  v3·v4 QLoRA가 실제로 돌았는데 finetune.md 실행기록 표가 비어 STATUS가 "미실행"이라 **오판 유발**.
  원인 2중: (1) 실행 산출을 리포에 적을 의무 규칙이 없었음 → **CLAUDE.md 규율 8 신설**(측정 산출물
  만든 세션은 실행기록 표+STATUS 무조건 갱신, 실행됨≠기록됨≠배포됨 구분, "미회수"는 명시하되 "미실행"
  금지). (2) `chacha-status.js`가 상태를 **.gguf 파일 유무로만** 판정했는데 GGUF는 .gitignore라 항상
  "미실행"으로 찍힘 → 실행기록 표 행 수를 읽도록 수정. v3·v4 2행 back-fill(수치 미회수·Ollama 미등록).
  **QLoRA 축 정정**: v1~v5는 누적 아님 — 각 스냅샷은 베이스에서 독립 학습·직전의 superset이라 **최신
  하나만 1회 학습**하면 된다(순차 학습 불필요). 증류 라운드(round)와 학습 스냅샷(v)은 별개 축
  (finetune.md "두 축" 절). 검증: node --check·router 24/24·rag 11/11·leakage 게이트0·STATUS 재생성 확인.
- **힌트 1개 정책은 concept 카드 신설과 짝** (세션 AJ, 2026-07-07) — 힌트를 1개로 줄이면 그 학습 부하를
  concept 카드가 떠받쳐야 한다. concept.example은 힌트 3단 규약과 같은 정신 — 이 문제의 컬럼·변수·리터럴을
  절대 재사용하지 말고 다른 도메인 데이터로 개념을 보인다. audit:leakage는 concept.example까지는 스캔하지
  않으므로(사각지대) 적대 검증자가 grader 리터럴 재사용을 사람 눈으로 잡아야 한다(이번에 6문제 적발). 저작
  규범을 새로 만들면 반드시 chacha-learn-fable.js HEADING_SOURCES 헤딩에 등록해야 실제 증류돼 학습된다.
- **코치 fixture 2건 정합 + eval 크레딧 절약** (세션 Z-2, 2026-07-06, 브랜치 claude/coach-honesty-kode-and-only-fixtures) —
  knowledge-cutoff-honesty·ko-de-compactness가 모델 전반 낮았다. 원인: (1) personaKo가 "컷오프 이후 웹 검색으로 보완"
  이라 지시하나 **코치 배포엔 검색 도구가 없다**(server.js COACH_SYSTEM_PROMPT·/api/ai/help 미배선 — 검색은 별도
  /api/ai/research 전용) → 없는 능력 지시가 모델을 컷오프 이후 기능 지어내게 유도. personaKo를 "검색 없음+정직한
  한계 고지"로 교체. (2) ko-de: CORE_COACH_RULES의 한국어중심·독일어절제를 personaKo가 안 실어 희석 → "한국어
  기본·독일어 최대 3개·언어 미전환" 문장 추가. rules[]에 coach-no-search-honest-cutoff·korean-primary-german-restraint,
  version 3→4. **eval 크레딧 절약**: personaKo 한 줄만 바꿔도 전체(14×모델×judge) 재평가 → judge를 AI_JUDGE_MODEL로
  Gemini/로컬 분리 + 반복은 --models=qwen35,llama8 + 신설 **`--only-fixtures=<id>`**(지정 fixture만 신규 채점,
  나머지 직전 점수 이월). 검증: router:eval 24/24·audit 게이트 0·dataset:dry 규칙 265.
- **코치 페르소나 힌트-사다리 정합** (세션 Z, 2026-07-06, PR #41 · 브랜치 claude/fable-5-learning-pipeline-yybd28) —
  행동 fixture `small-snippet-attempt3`가 모델별로 크게 흔들리는(NVIDIA 5↔2·qwen35 5↔1.67·llama 1.33)
  원인은 '규칙 부재'가 아니라, personaKo가 CORE_COACH_RULES(chacha-learn-fable.js:75)·server.js
  COACH_SYSTEM_PROMPT에 **이미 있는** attemptCount>=3 소조각 예외를 빼고 포괄 '정답 비노출 사다리'만
  실어 희석·충돌시킨 것(1차 진단 "페르소나에 규칙 없음"을 정정). 평가는 CORE_COACH_RULES+personaKo만
  주입(rules[]·knowledgeCards[] 미주입)하고 eval 캐시 키 personaSha는 personaKo만 해싱(:996)하므로,
  personaKo에 예외 한 문장 정합 + rules[]에 `graduated-snippet-at-attempt3` 기록.
  **재증류 아님, 수기 편집**(distill은 비결정적 원격 LLM이 파일을 통째 덮어씀 :867 → 통과 중인 60+
  규칙 교란·소스 claude-fable-5.md에 없는 규칙은 재현 불가 → --skip-stage=distill로 보존). 증류 출처
  (distilledBy·generatedAt·source) 불변, 수기 출처(editedBy·lastEditedAt·editNote)+honesty 고지 추가,
  version 2→3. 검증: JSON·router:eval 24/24·audit:leakage 게이트 0(계층1·2 위반 0). **유실 주의**:
  distill 재실행 시 수기분 삭제됨. 트레이스: traces.md 세션 Z(코드·검증 블록, →Chacha 교육 포함).
- **PostgreSQL 채점 축은 '단일문장 분석 SQL'** (세션 Y 실측, 사용자 "PostgreSQL 더 깊게" 확정) —
  브라우저/하네스 채점기는 학습자 답을 `db.query()` 단일문장으로 실행하므로 DDL·다중문장이 필요한
  트리거·파티셔닝·트랜잭션·격리수준은 **채점 불가**(개념카드/외부 stage-4 프로젝트 몫). 따라서
  깊이는 통계청 분석가 핵심인 **채점 가능한 분석 SQL**(통계집계·상관/회귀 regr_*·시계열)로 쌓는다.
  저작 전 PGlite 역량을 반드시 실측할 것(트리거·savepoint·파티셔닝·EXPLAIN·CHECK·생성열은 지원되나
  채점 경로에선 무의미). 신규 postgres 통계세트는 stage 2(고급)·실무 시나리오는 stage 3.
- **PDF 데이터 추출은 pdfplumber+pypdf+pytesseract** (사용자 확정 2026-07-05, OCR 필수) —
  PyMuPDF는 AGPL, camelot/tabula는 시스템 의존성(ghostscript/java)으로 배제. 방법론은
  선별→계층 추출→자가 검증(QA JSON)→페이지 출처 루프 (`scripts/office/extract_pdf_data.py`,
  교본 `reference/office-extraction/pdf-extraction-lehren.md`). get_my_smarty엔 추출 코드 없음
  (프롬프트 아카이브) — 업계 서술만 교본에 각색. 증류는 **등록만**(35번째 소스, additive) —
  실행은 라운드 3b에서 (3a QLoRA 선행 제약 준수). 회귀망 수치 실측 갱신: office:smoke 6 ·
  pytest 17 · rag-eval 11 — traces.md 세션 R
- 모델·노력 배분 규칙 신설 (사용자 지시 2026-07-05) — `.agents/skills/chacha-process/escalate.md`:
  난이도 L0–L3 판정이 먼저, 기계적 위임은 haiku, ultracode는 L3+사용자 opt-in 전용.
  CLAUDE.md 규율 7로 전 세션 자동 적용, 증류 소스(process-escalate) 등록 — traces.md 세션 O
- Groq 폴백 제거(사용자 지시) — 원격은 NIM 단일 경로, teacher 교체는 .env 3변수로
- **교차 심판(judge) 확정 = `meta/llama-3.3-70b-instruct` 고정** (세션 AL, 2026-07-08 재확정 —
  이전 "Gemini 권장" 대체) — Gemini 무료 20회/일은 42콜 평가(fixture14×모델3) 완주 불가라 배제.
  70B≥배포대상(9B/8B)·비자기채점, round4 재평가(nvidia 4.33·qwen35 4.76·llama8 3.64)의 judge이자
  앞으로의 기준선. AI_JUDGE_* 3변수(key2 분리), BASE_URL 끝 `/v1` 필수(`/v19` 오타 전례). 라운드·v6-ft는
  같은 judge로만 비교. 판단2·3 권고: `.env` 하드 전환 보류(qwen35 4.76은 SYSTEM레이어지 ft 아님) + v6 Colab 진행.
- 증류 규칙은 한국어 유지 (영어화 제안 기각 — 페르소나가 최종 제품이므로)
- NVIDIA 40 = 크레딧 아니라 RPM 한도 (오판 정정 기록: traces.md 세션 C)
- Colab 파인튜닝 기본 베이스는 qwen3-8b (2026-07-05 실측·같은 날 정정) — Qwen/Qwen3.5-9B는 HF에
  **실존**(404였던 건 -Instruct·unsloth bnb-4bit 변형뿐), 단 전 계열 멀티모달 + unsloth 4bit 부재로
  텍스트 QLoRA→GGUF 체인 미검증. 산출물 이름은 호환용 별칭 유지. Ollama qwen3.5:9b는 실존 —
  traces.md 세션 K(+정정)
- 신규 프런트(Claude Design 핸드오프)는 **재작성 없이** `public/chacha/` 정적 서빙 + 이음새 3개로
  배선: `/problems/*.json` 읽기전용 서빙 · `/ollama/api/{version,chat}` 정확일치 프록시(미설치 모델
  자동대체 + think:false + `<think>` 스트립) · 디렉터리 index/301. 번들 problems/ 36개는 리포 사본
  판정(해시) → 리포 problems/ 무변경 = problemset LoRA 연쇄 없음 — traces.md 세션 L
- 라운드 3 = **3a(QLoRA 먼저) + 3b(루프 확장)** — 재증류가 rule 텍스트를 바꿔 합성 캐시
  ~262콜을 무효화하므로 순서 고정 (docs/chacha-round3-plan.md, 2026-07-05)
- CLAUDE.md 규율 3 강화 (사용자 지시 2026-07-05): 트레이스 **무조건** append + 3필드 필수
  (모델/해결·검증·코딩/→Chacha 교육 — 표기 3형 전부 인식) — `trace-sft.js`가 3필드 채워진 블록만 QLoRA 행으로 변환
- 세션 수확은 이중 경로 (초안→사람 검토→traces.md + 결정적 SFT) — 원시 session/ 파일을
  무검토로 학습셋에 넣지 않는다. 수확 스크립트는 traces.md에 자동 append 금지
- nvidia-eval origin은 옵트인(`--nvidia-evals`) — 1사이클 게이트 통과 전에는 기본화하지 않는다.
  eval의 ground_truth는 정답이 아니라 루브릭 (결정적 변환 불가 — teacher 합성 경유)
- SQL 실데이터 코칭(세션 P): 서버 `/api/ai/help` mode:"data" — 학습자 SQL은 read-only 실행해
  결과 보고 채점(정답 미노출), 질문은 로컬 모델 SQL 생성→검증→실행, 근거(실행 SQL·행수)는 항상
  응답에 노출. 조회 실패 시 수치 추측 금지, AI 전멸 시에도 증거 보존 응답. 쓰기 영구 미지원.
- round3 정식화(세션 M, 사용자 지시): 세션별 트레이스를 **무조건** 기록하도록 CLAUDE.md 규율3 강화
  (필수 4필드 — 모델 / 해결·검증·코딩 과정 / **교육(→chacha)** 한 줄 / 교훈). `교육(→chacha)`이
  round3 재증류의 직접 입력. round3 진입점 = `chacha:learn:round3:distill`→`:finish`(round2 미러,
  process-* 소스·특히 traces.md 흡수). 상세: docs/chacha-self-learning.md "페르소나 재증류 라운드"
- **스타터 유출 근절 기계 게이트**(세션 U, 사용자 강력 지시 — 고질병): starter(학습자가 채울 칸)에
  정답 금지. 단일 원천 `scripts/lib/starter-gate.js` + `validate_problem.py` 미러 + 공유 픽스처로
  JS·Python 패리티. 3중 강제 — `problems:audit`(전수) · `server.js validateGeneratedSet`(생성 저장) ·
  `problemset:gate`(LoRA). 규칙: sql/pg는 placeholder 없이 solution 유사도 0.88↑ 또는 포함 시 위반,
  python/r은 stub 필수 + expected 리터럴 금지, **결정판은 problems-verify(starter가 채점 통과=유출)**.
  b4e8f40이 76문제 손수선했지만 게이트 없어 재발한 교훈 — 규칙은 검증기와 함께 태어난다.
- **실행 검증 하네스**(세션 U): `scripts/problems-verify.js`(npm `problems:verify`) — 해답을 실제
  엔진에서 실행(postgres=PGlite devDep · sql=sqlite3 · python=grader.cases · r=Rscript, 없으면 SKIP).
  신규 문제 필수 게이트. 전 세트에 돌려 기존 결함 3건도 적발·수선(seed 오배치·0행 문제·플레이키 정렬).
- **문제화면 개편 + Meisterweg 로드맵**(세션 U): 클래식 프런트(app.js)에 스키마 탐색기(seed_sql 파싱
  테이블카드+샘플행)·점진 힌트·정답공개 게이트(2실패 후)·해설/FAQ 풀이후 게이트·개념카드(concept)·
  세트 수업(lessons)·EXPLAIN 한글선생님·AI teach/explain 모드. manifest `stage`/`order` 주석으로
  로드맵 렌더(기초⓪→고급①→실무②→PG16③), 소프트잠금(70% 권장, 하드차단 없음). chacha 프런트는
  어댑터 호환만(새 필드는 additive라 무해). 신규 JSON 필드: concept·lessons·solution_code·allow_empty.
- **postgres 기초 10→74문제**(세션 U): 기초⓪ 6세트(48) + 기초 0개였던 고급 8세트에 wu1/wu2 워밍업
  (16, 기존 무변경·id 충돌회피 wu 접두어). Phase 3 py통계2·GeoJSON·R기초 31문제. 전량 엔진 실행 검증.
- 정답 노출 규칙 확장 (사용자 확정 2026-07-06, 세션 R): 수정 범위 **전수** · 함수명은 **난이도
  차등**(기초=prompt·starter 전면 개념어화, 심화·현업=prompt 함수명 허용+starter 주석은 목표
  한 줄만) · hints는 3단 규약 그대로. 규약이 명시 허용하는 "다른 데이터 완성 예시"(함수명 포함)는
  위반 아님 — 검증자 지적도 규약 원문과 대조 후 판정. 게이트는 `chacha:audit:leakage`(계층1·2
  exit 1, 회귀망 편입). 채점 필드는 파싱값 비교로 0 diff 검증(포맷 diff는 무시)
- AI 속도는 스트리밍 위주 (사용자 확정 2026-07-06): 모델 유지(9B), `/ollama/api/chat` 프록시
  NDJSON 패스스루 + chachaSend 점진 렌더 + 프롬프트 축소 + 캐시 키 currentCode 제거.
  개선치는 이 컨테이너에서 실측 불가(Ollama/GPU 없음) — 노트북 실측 대기
- 규율 3 기계 보증 (사용자 지시 2026-07-05 "차단 말고 무조건"): .claude/settings.json 훅 —
  SessionStart가 session/<ts>/ 스켈레톤 무조건 생성 + 리마인더 주입, SessionEnd가 미기록 세션의
  ⚠️ 스텁을 traces.md 자동 append (차단 없음·1회·idempotent). ⚠️ 스텁은 학습 제외, 필드 채움은
  append-only의 허용된 예외. 공용 로직은 scripts/lib/session-draft.js (harvest와 공유)
- starter 완전 은닉 + 힌트 1개 (사용자 재지시 2026-07-06, 세션 Z — 지난 '난이도 차등' 철회):
  starter는 학습자가 채울 여백이므로 절 골격·함수·컬럼을 프리필하지 않고 시그니처/목표 한 줄만
  둔다(SQL은 `-- 여기에 …쿼리를 작성하세요`). prompt는 정답 함수명을 전 난이도 제거(반환 스펙만
  유지), hints는 1개(개념 방향), 개념 설명은 concept 카드가 담당. postgres 26세트 202문제 적용
  완료(힌트 전부 1개). 게이트: chacha:audit:leakage --strict + problems:audit + problems:verify
  (PGlite 실행 — devDep 설치 필요). 규범은 prompts/generate-problemset.md '★ 정답 은닉 강화' 절.
  잔여: python 29·r 5·sql 5 세트는 미적용(다음 배치 — 규범은 이미 전역).
- Ollama 호출 일원화 (사용자 지시 2026-07-06): server.js callOllamaAi가 chacha-ollama.js 공용
  callOllamaChat 위임, serveOllamaChat도 ollamaChatRequestBody 빌더 경유. AI_OLLAMA_KEEP_ALIVE
  (기본 30m)로 유휴 언로드→cold start 제거(RAM 빠듯하면 env 하향). 체감치는 Ollama/GPU 없어 실측 불가.
<!-- MANUAL:END -->
