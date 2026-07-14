# Chacha 업데이트 구현 계획 (2026-07-14) — 감사결과 1:1 대응

> 근거 감사: `docs/chacha-capability-review-2026-07-14.md` (세션 AV, 같은 날).
> 이 계획의 모든 항목은 감사의 실측 발견에 1:1로 걸리고(§A 매핑표), 감사에 없던 심화
> 개선은 §C에 근거와 함께 분리했다. 수치는 실측/추정 구분 (CLAUDE.md 절대 규칙).
>
> **이 세션 추가 실측 2건** (계획의 새 근거):
> ① v8 스냅샷 distinct ruleId = **577** (2,401행 중 nemotron-rule 2,109행) — 세션 AU의 577
>    재확인, 문서 주장 "597/597"과 20개 차이 실재 → R8.
> ② v8 구성비: 규칙행 2,109/2,401 = **87.8%**, 직접답변 축(exemplar 120·seed 99·trace 58·
>    seedproc 15) = 12.2% — 세션 AU가 관측한 "직접 질문에 메타만 토하는" FT 붕괴의
>    **데이터 측 원인**과 부합 → D6 (v8 그대로 학습하면 재발 위험).

## §A. 감사결과 ↔ 실행항목 1:1 매핑

| # | 감사 발견 (출처 절) | 실행항목 | 몫 | Wave |
|---|---|---|---|---|
| F1 | 도메인 지식(SQL·통계·공공데이터)을 재는 게이트 없음 (§2) | **R2** 도메인 지식 게이트 | 컨테이너 저작+노트북 실행 | 1f→2 |
| F2 | 게이트가 행동 스타일만 채점 — 스타일 과적합 모델이 만점 (§2·§3, 세션 AU) | **G3** 게이트 3축화 (행동/직접QA/도메인) | 컨테이너+노트북 | 1f→2 |
| F3 | v6 FT 실사용 과적합 관측 — 배포 금지 (§3-1) | **D6** 데이터 구성 재조정 + G3 | 컨테이너→Colab | 1g→2 |
| F4 | QLoRA v3~v8 val/train loss 전부 미회수 (§3-2-1) | **R1** loss 회수 의무화 | Colab 노트북+컨테이너 | 2 |
| F5 | 분포 held-out 부재 — fixture가 학습 규칙과 동일 행동 클래스 (§3-2-2) | **R2**+**D7** 분포외 프로브 확대 | 컨테이너 | 1f |
| F6 | n=14(→17) 표본으로 ±0.3 이하 차이 무의미 (§3-2-3) | **D7** fixture 30개 로드맵 | 컨테이너 | 1f·지속 |
| F7 | fixture별 세부 점수 durable 보존 없음 — 요약 로그만 (§3-2-6) | **R7** 평가 결과 리포 커밋 | 컨테이너 | 1e |
| F8 | 번역: 게이트 0건 — 수준 판정 불가 (§4) | **R3-t** 번역 게이트 | 컨테이너 저작+노트북 실행 | 1f→2 |
| F9 | 코딩 도구·크리틱: 게이트 0건 (§4) | **R3-c** 코딩·크리틱 게이트 | 컨테이너 저작+노트북 실행 | 1f→2 |
| F10 | research/critic/data 완성됐는데 UI 미노출 (§1·§4) | **R6** UI 배선 | 컨테이너 | 1i |
| F11 | B1: 9B가 현 하드웨어에 과중 — 60s 내 성공 0건 실측 (§5) | **P2** 모델 정책 벤치+재고, **P5** num_ctx/num_gpu | 노트북(벤치)+사용자(정책) | 2→3 |
| F12 | B2: help 논스트리밍 (§5) | **P1 완료**(PR #61) + **D1** code/translate 확장 | 컨테이너 | 0·1c |
| F13 | B3: help 프롬프트 과대 (시스템 ~3.7k+페르소나, 유저 최대 1만+자) (§5) | **P4** 모드별 프롬프트 다이어트 | 컨테이너 | 1d |
| F14 | B4: 로컬 60s 타임아웃 소진 후에야 원격 — 직렬 66~73s 실측 (§5) | **P3** idle 타임아웃 + **D4** 선제 폴백 | 컨테이너 | 1b |
| F15 | B6: loadKnowledge 무캐시 — 요청당 2~3회 동기 재읽기 (§5) | **P6** mtime 캐시 | 컨테이너 | 1h |
| F16 | 측정 공백(TTFT·백분위) (§5) | **완료**(PR #61) + **D5** 제로콜 응답률 지표 | 컨테이너 | 0·1i |
| F17 | 신규 체크아웃 함정 2건: corpus_index 부재 시 rag-eval 6/11 착시 · .venv 부재 시 office-smoke 크래시 (R5) | **R5** 자생력 수선 | 컨테이너 | 1a |
| F18 | v8 ruleId 문서 597 vs 실측 577 (R8 — 이 세션 재확인) | **R8** 무결성 단언+원인 규명 | 컨테이너 | 1e |
| F19 | .env.example 기본 모델(3B) vs 권장 config(9B) 불일치 (§5 표) | **D9** 모델 설정 단일화 | 컨테이너(+P2 결정) | 1a |
| F20 | (PR #61 구현의 알려진 한계) 스트림 중 클라이언트 이탈 시 업스트림 계속 생성 | **D2** 중단 전파 | 컨테이너 | 1b |
| F21 | (동) 절대 60s 타임아웃이 정상 진행 중인 스트림도 끊음 (§5-4) | **P3**에 포함 | 컨테이너 | 1b |

빠짐 없음 검증: 감사 개선 로드맵 R1~R8 전부 등장(R4=P2~P5로 분해), 병목 B1~B7 중
B5(원격 왕복 가변)는 통제 불가 외부 요인이라 "선제 폴백(D4)+계측으로 관리"에 흡수,
B7(cold start)은 이미 완화 완료라 제외.

## §B. Wave별 실행 계획 (브랜치는 규율 6 — 작업 단위별 새 이름)

### Wave 0 — 완료 (PR #61, 세션 AV)
P1 help 옵트인 스트리밍 + latencyMs/ttftMs/streamed 계측 + p50/p95. 체감 실측은 노트북 몫.

### Wave 1 — 컨테이너에서 즉시 가능 (의존성 없음, 병렬 세션 분배 가능)

**W1-a `claude/fix-fresh-checkout`** (R5+D9, 규모 소)
- `scripts/office-smoke.js:41` — spawn 실패 시 `proc.stdout` undefined 크래시 →
  `String(proc.stdout||'')` 가드 + venv 부재 시 "python .venv 없음 — `python3 -m venv
  --system-site-packages .venv` 후 재실행" 안내 메시지.
- `scripts/chacha-rag-eval.js` — corpus_index.json 부재 시: 자동 `chacha:corpus.js index`
  1회 실행(오프라인·결정적) 후 진행 + 로그 한 줄. 실패 시 retrieval 케이스를 "SKIP(인덱스
  없음)"으로 명시하고 exit 1 유지(조용한 6/11 착시 제거).
- `.env.example` — AI_OLLAMA_MODEL 기본과 권장 config 불일치에 "P2 벤치 후 확정" 주석.
- 검증: 빈 체크아웃 시뮬레이션(mv .venv·corpus_index 후 재실행) + 회귀망 전체.

**W1-b `claude/stream-hardening`** (P3+D2+D4, 규모 중)
- P3: `chacha-ollama.js` callOllamaChat — onDelta 있을 때 타임아웃을 2단으로:
  첫 토큰 전 `AI_OLLAMA_TIMEOUT_MS`(60s) 유지, 토큰 흐르는 동안 청크 간 idle
  `AI_OLLAMA_IDLE_TIMEOUT_MS`(기본 20s, env) + 총상한 `AI_OLLAMA_TOTAL_TIMEOUT_MS`
  (기본 300s). 정상 진행 중인 스트림을 끊지 않는다.
- D2: server.js serveAiHelp 스트리밍 경로 — `req.on('close')`에서 업스트림 abort 전파
  (AbortController를 callRoutedAi→callOllamaAi로 관통). 브라우저 이탈 시 GPU 낭비 제거.
- D4: callRoutedAi — 로컬 첫 토큰이 `AI_HEDGE_AFTER_MS`(기본 15s, env, 0=off) 내에 없으면
  원격을 **병렬** 선제 시작, 먼저 첫 토큰(로컬)/응답(원격) 낸 쪽을 커밋하고 진 쪽 abort.
  커밋 후 도착분은 무시(접합 금지 원칙 유지). 실측 66~73s 최악 케이스 → 원격 단독 수준으로.
- 검증: stub-ollama.js에 모드 추가(slow-mid: 토큰 간 25s 정지 → idle 발동 / never-first:
  첫 토큰 없이 대기 → hedge 발동) + 기존 시나리오 7종 무회귀 + 회귀망.

**W1-c `claude/stream-office-tools`** (D1, 규모 중)
- `/api/ai/code`·`/api/ai/translate`(server.js:2131·2172, callOfficeText 경로)에 help와 같은
  옵트인 NDJSON(meta→delta→done/error) — 로컬 Ollama 승자만 스트림, NIM은 one-shot.
- `web/src/hub/OfficeSection.jsx` 💻코딩·🌐번역 탭에 점진 렌더(getReader) + dist-web 재빌드.
- 검증: 스텁 시나리오 (b)(d)(f) 상당 + 논스트림 무회귀(office 탭 JSON 계약) + 회귀망.

**W1-d `claude/help-prompt-diet`** (P4, 규모 중)
- server.js buildAiPrompt — **모드별 주입표** 신설: hint/concept/teach엔 referenceSolution·
  graderSummary 미주입(정답 유출 방지에도 부합), debug/data만 currentCode 전문(상한
  5,000→2,000자, env), explain은 실행계획+스키마만. 표는 상수로 두고 단위 테스트.
- 주의: 캐시 키(aiCacheKey)와 정합 — 주입이 줄어든 모드는 키 구성요소도 함께 정리.
- 검증: 모드별 프롬프트 스냅샷 테스트(문자수 상한 단언) + rag-eval/router:eval + 스텁 (a)(b).
  실제 지연 delta는 노트북 실측(Wave 2와 짝).

**W1-e `claude/eval-durability-dataset-integrity`** (R7+R8, 규모 소~중)
- R7: `chacha-learn-fable.js` — 평가 완료 시 fixture별 점수·verdict·judgeModel·selfJudged를
  `eval/results/<runId>.json`으로 **리포에 커밋되는 경로**에 저장(gitignore 제외 확인) +
  STATUS 생성기가 최근 결과 파일을 읽어 모델 현황 줄에 반영.
- R8: `chacha-build-dataset.js` — 스냅샷 직후 **distinct ruleId == 소스 규칙 수** 단언(불일치
  시 어떤 ruleId가 빠졌는지 목록 출력 후 중단). 이번 20개 차이의 원인(중복 id vs 합성실패
  스킵 vs 카운트 버그)을 같은 스크립트로 규명해 finetune.md ⚠️ 노트 해소.
- 검증: v8 스냅샷에 소급 실행해 20개 목록 실측 + dataset:dry + 회귀망.

**W1-f `claude/gates-domain-translate-qa`** (R2+R3+D7+G3 저작, 규모 대)
- R2 도메인 지식 게이트: `eval/domain_knowledge_eval.json` 24문항(SQL 10·python/pandas 6·
  통계 4·독일 공공데이터 4) — 각 문항 결정적 채점(must_include/정답 키워드)+judge 루브릭
  병용. 러너 `scripts/chacha-domain-eval.js`(rag-eval 패턴 재사용, 오프라인은 dry·모델
  채점은 노트북).
- R3-t 번역 게이트: ko↔de·ko↔en 왕복 10문장 — 결정적 검사(서식 보존·코드 미번역·고유명사
  유지·언어 판별) + 포함어 채점. R3-c 코딩·크리틱: 10과제 — 생성 코드를 problems-verify
  하네스로 **실행 채점**(기존 자산 재사용).
- G3: `chacha-learn-fable.js` 게이트 리포트를 3축 분리 출력(행동 17 / 직접QA — 세션 AU
  프로브 / 도메인 R2) — 축별 바닥점(예: 직접QA 4.0 미만이면 평균 무관 fail).
- D7: fixture 14→17(AU)→30 로드맵 — 분포외 표면(영어 질문·비꼬는 말투·긴 컨텍스트 말미
  질문 등) 신규 13개 저작. **fixture 프롬프트의 학습셋 유입 금지 확인**(builder의
  fable-learning 제외 로직에 신규 게이트 파일 3종 등록).
- 의존: **D8(브랜치 조율) — `claude/ft-overfit-gate-probe` 머지 후** 그 17개 위에 얹는다.
- 검증: 전 게이트 dry-run(모델콜 0) + 러너 node --check + 회귀망. 실채점은 Wave 2.

**W1-g `claude/dataset-v9-direct-answer`** (D6, 규모 중 — **Colab 학습 전 필수 권고**)
- 신규 origin `concept-qa`: 문제세트 65개의 concept 카드(+lessons)를 **결정적으로** Q&A 행으로
  변환(원격콜 0) — "X가 뭐야/언제 써?"→concept.text·example. 목표 400~600행.
- exemplar 비중 상향(120→트랙 확장), **규칙행 비중 cap**(기본 60%, env) — 빌더에 구성비
  리포트+단언(세션 AS 분포 단언의 확장).
- 산출: v9 스냅샷(train/val + manifest targetCounts·originCounts·구성비). v8은 보존(규율 8).
- 검증: dataset:dry 구성비 출력 + audit:leakage(concept 원문이 문제 정답을 유출하지 않는지
  기존 게이트 통과 확인) + R8 단언 통과.

**W1-h `claude/knowledge-cache`** (P6, 규모 소)
- `scripts/lib/chacha-knowledge.js` loadKnowledge에 mtime 캐시(파일 3종). 검증: rag-eval 11 +
  동작 동일성(캐시 무효화 케이스 단위 테스트).

**W1-i `claude/expose-tools-and-zero-call-metric`** (R6+D5, 규모 중)
- R6: Hub에 🔎리서치 탭(→/api/ai/research)·트레이너에 "코드 검사"(→/api/ai/critic)·
  ÜBERSICHT에 실데이터 조회(AI_DATA_DB 있을 때만 노출, 503 정직 고지 유지).
- D5: `chacha:router:report`에 **제로콜 응답률**(cache_hit+local_answer / 전체) 추가 +
  주간 `chacha:self-update`가 빈발 질문(ai_answer_logs 집계)을 `eval/local_hint_candidates.json`
  초안으로 — 기존 `chacha:promote` 루프에 연결(사람 검토 후 승격, 자동 반영 금지).
  근거: 가장 빠른 응답은 모델을 안 부르는 응답 — 로컬 힌트 14개의 커버리지를 데이터로 넓힌다.
- 검증: 회귀망 + 신규 UI는 노트북 실클릭(컨테이너는 라우팅·JSON 계약까지).

### Wave 2 — 노트북/Colab (실모델 필요, Wave 1 산출물 사용)

**W2-a 속도 벤치·모델 정책 결정 재료** (P2+P5)
- PR #61 계측으로 3B/7B(qwen2.5:7b — 세션 AU가 office에서 검증)/9B × 대표 프롬프트
  (hint·debug·teach·translate) TTFT·총시간 p50 실측 → `docs/`에 표 기록(규율 8).
- `ollama ps`로 GPU 오프로딩 실측, num_ctx(2048/4096)·num_gpu 효과 측정(P5).
- 산출: 모드 클래스별 권장 모델 표 → **P2 정책은 사용자 결정**(Wave 3).

**W2-b v9 QLoRA + 3축 게이트** (R1+F3 재발 방지)
- Colab 노트북에 **회수 셀 의무화**: ⑥-1 베이스 로드 ID·train/val loss 곡선 수치를
  `finetune/runs/<snapshot>.json`으로 출력 → 리포 커밋 + finetune.md 표의 "미회수" 소급 금지
  규칙(신규 행은 loss 없이는 "판정" 기입 불가 — 표 각주로 명문화).
- 학습은 v9(D6 반영) 권장. v8 그대로 학습 시에도 G3 3축 게이트 통과를 배포 조건으로.
- 게이트: 같은 judge(meta/llama-3.3-70b) 고정, 3축 리포트, 직접QA 바닥점 필수.
- R2/R3 게이트 첫 실채점 → 보고서 §2 "도메인 지식 수준: 미측정"을 실측으로 교체.

### Wave 3 — 사용자 결정 필요 (계획만, 실행 보류)
1. **P2 코치 기본 모델 정책** — W2-a 표를 보고 결정 (예: hint/concept=7B, 심층 모드=9B/원격).
2. **D8 머지 순서** — 권장: `claude/ft-overfit-gate-probe`(fixture 17) → PR #61(이 감사·계획)
   → Wave 1 PR들. traces.md는 양쪽 append 블록 보존으로 충돌 해소(append-only라 안전).
3. **D10 CLAUDE.md 규율 4 갱신** — 회귀망 절에 "신규 체크아웃은 `chacha:corpus:index` 선행
   (W1-a로 자동화되지만 명문화)" 한 줄 — 공유 규칙 파일이라 사용자 승인 후.
4. **v8 vs v9 학습 선택** — 권고는 v9(위 W1-g 근거: 87.8% 규칙 편중 + AU 붕괴 관측 상태에서
   v8 학습은 Colab GPU 시간을 실패 위험에 거는 것). v8 강행 시 3축 게이트가 안전판.

## §C. 심화 개선 근거 요약 (감사 밖 신규 — 전부 이 세션/AU 실측에서 도출)
- **D1**: 코딩·번역 탭도 같은 로컬 우선 경로(callOfficeText)라 help와 동일한 대기 문제 —
  P1의 패턴 그대로 확장 가능(구현·검증 자산 재사용).
- **D2/D4**: PR #61 구현이 남긴 한계 2건의 직접 해소(이탈 시 GPU 낭비·직렬 폴백).
- **D5**: 신규 계측이 열어준 지표 — 제로콜 응답률을 올리는 것이 하드웨어 업그레이드 없이
  체감을 올리는 유일한 "공짜" 경로.
- **D6**: 실측 87.8% 규칙 편중 — 세션 AU 교훈("게이트 통과 ≠ 쓸모")의 데이터 측 대응.
  게이트(G3)가 그물이라면 D6은 애초에 물고기를 병들게 하지 않는 쪽.
- **D7~D10**: 표본 확대·브랜치 조율·설정 정합·규칙 명문화 — 전부 소형이지만 방치 시
  다음 세션의 오판 원인(스테일 값·충돌·착시)이 되는 유형.

## §D. 검증 계획 (전 Wave 공통)
- 회귀망 전체(규율 4): router 24 · rag 11 · office:smoke 6 · pytest 17 · learn/dataset dry ·
  leakage 0 — **각 PR마다** 변경 전후 실행, 남의 red도 실측.
- 스트리밍 계열은 stub-ollama.js 시나리오(기존 7종 + W1-b 신규 2종) 필수.
- 신규 게이트는 dry-run(모델콜 0)까지 컨테이너, 실채점 수치는 노트북 — 수치 없이 "수준"
  단정 금지(감사의 정직성 원칙 유지).
- 각 PR은 traces.md 세션 블록 + STATUS MANUAL 갱신 포함(규율 3·종료 절차).

## §E. 우선순위 요약 (효용×비용, 권고)
1. **W1-g(D6 v9 데이터셋)** — Colab 학습이 목전(STATUS 다음 할 일 1)이라 시간 민감. 규모 중.
2. **W1-b(P3+D2+D4)** — 실측된 최악 지연(66~73s)의 직접 제거. 규모 중.
3. **W1-f(게이트 3축)** — v9 학습의 배포 판정에 필요. 규모 대(분할 가능).
4. **W1-a(R5+D9)** — 소형, 다음 세션들의 착시 제거.
5. W1-c/d/e/h/i — 병렬 세션 분배 적합(서로 파일 겹침 없음, 규율 1 선행 grep만 준수).
