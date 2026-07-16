# Chacha 진짜 파인튜닝 — Colab QLoRA 트랙

> **정직성 고지**: 파인튜닝이 바꾸는 것은 **행동·형식 순종도**다 — 프롬프트 토큰 없이도
> 규칙(정답 비노출 사다리, 담백한 톤, 정직한 한계 고지, 스펙 JSON 형식)을 지키게 된다.
> 지식·추론 능력은 늘지 않으며, 결과물이 Fable 5가 되는 것도 아니다.
> **Nemotron(원격 NIM)은 파인튜닝이 물리적으로 불가능** — 페르소나 주입만 적용된다.
> 윈도우 노트북(CPU)에서는 QLoRA가 비현실적이고, 맥의 MLX 절차(office-lora-notes.md)는
> 애플 실리콘 전용이라 윈도우에서 못 쓴다 → **무료 Colab T4가 유일한 현실적 경로**다.
>
> 방법론(트랙 선택·게이트·어댑터 선저장 원칙): `.agents/skills/chacha-process/finetune.md`

## 두 축을 헷갈리지 말 것 — 증류 라운드(round) vs QLoRA 스냅샷(v)

Chacha 파이프라인엔 **별개의 두 축**이 있다 (2026-07-07 사용자 혼동 정정):

- **증류 라운드** `round2·round3·round4` — 페르소나(personaKo·규칙)를 원격/로컬 LLM으로
  **재생성**하는 패스. `round4:distill`은 별도 메커니즘이 아니라 **소스 추가 후 같은 증류 명령 재실행**
  (round2:distill과 동일 플래그). 캐시가 content-hash라 바뀐 소스만 다시 태운다.
- **QLoRA 스냅샷** `v1·v2·v3·v4·v5` — 특정 시점의 **학습 데이터셋 스냅샷**(`finetune/datasets/v<N>-<날짜>/`).
  각 스냅샷은 **직전 것의 superset**이다 (예: v4 = v3 + 트레이스 11→24 + 시드 46→54). 노트북 학습 셀
  ⑥-1은 매번 **베이스 모델에서 처음부터** 학습한다(어댑터 누적 아님, "재학습은 베이스 바꿀 때만").

**⇒ v3→v4→v5를 순차로 학습할 필요가 없다.** 각 버전은 베이스에서 독립 학습이고 최신 스냅샷이
직전을 포함하므로, **최신 스냅샷 하나만 1회 학습**하면 된다. 이전 버전(v3·v4)은 대체되니 별도
Ollama 등록도 불필요(당장 쓸 임시 모델이 필요할 때만 최신 것 하나 등록). 축이 맞물리는 순서:
**round4 재증류(정직 페르소나) → 그 페르소나로 v5 데이터셋 빌드 → v5 QLoRA 1회 → 배포.**

## 증류 라운드 실행기록 (규율 8 — 라운드판, 실측만)

QLoRA 실행기록 표(아래 "## 실행 기록")의 **짝**. 증류 라운드마다 소스수·페르소나 규칙수·모델별
행동 fixture 평균·**judge 모델**·라우터 조정을 적는다. **judge를 반드시 적는다** — 이게 없으면
라운드 비교가 불가능하다(아래가 그 산 증거).

| 라운드 | 날짜 | 소스/규칙 | nvidia | qwen35 | llama8 | judge | 라우터(nv·qw·ll) |
|---|---|---|---|---|---|---|---|
| round1 | 2026-07-04 | 6섹션·33규칙(coach만) | 4.47 | 4.13(3B) | 3.08(3B) | 미상(추정 자기채점) | 2.35·2.1·— |
| round2 | 2026-07-05 | ~30소스·262규칙 | 4.48 | 4.93¹ | 3.75 | 미상(후한 — 11~13개 만점 signature) | 2.53·3.07·0.99 |
| round3 | 2026-07-06 | 76섹션·415규칙 | 4.63 | 4.60 | 4.04 | 미상(후한 — nvidia 10·qwen35 9개 만점 → Nemotron 자기채점 추정) | 2.73·3·1.3 |
| **round4** | **2026-07-07** | **105섹션·581규칙** | **4.03** | **4.05** | **3.48** | **`qwen2.5:7b`(로컬 7B — 과박·확정)** | 2.57·2.85·1.11 |
| round4 재평가 | 2026-07-08 | 108섹션·597규칙 | 4.33 | 4.76 | 3.64(13/14)² | `meta/llama-3.3-70b-instruct`(NVIDIA, 70B) | 2.55·3.08·1.14 |
| **round5** | **2026-07-16** | **132섹션·725규칙(6타깃 — language 50 신설)³** | 미평가 | 미평가 | 미평가 | (distill만 실행 — finish/평가 미실행) | 미조정 |
| **round6** | **2026-07-16** | **132섹션·721규칙(정직성 표적 재증류 5섹션+traces-lessons 갱신)⁴** | 미평가 | 미평가 | 미평가 | (distill만 실행 — finish/평가 미실행) | 미조정 |

¹ round2 qwen35 첫 평가 1.57은 `<think>` 토큰 버그(빈 답 1점), `think:false` 수정 후 재평가 4.93.

³ round5 (2026-07-16 새벽, 윈도우 세션 자율 실행): **미실행이던 round5 distill을 처음 실행** —
132/132섹션 성공(캐시 재사용 122·신규 10), 페르소나 6종 합성(coach 158·coding 223·office 78·
design 122·research 94·**language 50 신설** — Telc C1 가이드 PART I~III 흡수, Kapitel/Modul 출처 보존).
포함 소스: round5 배선분(tutor-stance 3종, PR #53) + NvidiaSkill 10종 + `process-language-education` +
`german-c1-grammar-redemittel`. 실행 환경 복구가 선행 조건이었다: ① `claude-fable-5.md`가 리포 안
`get_my_smarty/`에 있는데 스크립트는 형제 경로를 봐서 **정션**(`DataSet\get_my_smarty` → 리포 내부)으로
해소, ② `NvidiaSkill` 형제 리포 부재로 NV 소스 10종 전부 스킵되던 것을 **클론**으로 해소(스킵 상태로
증류하면 round4 대비 규칙 유실·퇴화 — 2회 중단 후 재실행). 평가(finish)는 미실행 — 점수는 same-judge
(`meta/llama-3.3-70b-instruct`) 원칙대로 후속 finish 런에서 회수한다. **알려진 이슈(정직성)**: 캐시
재사용 섹션의 규칙엔 코치 런타임에 없는 "웹 검색 보완" 주장이 남아 있다(`cutoff-awareness` 등 —
v9 데이터셋에도 동일 규칙 10행 존재, **신규 회귀 아님**·기존 상태 동등). :1032 능력번역 가드는 신규
증류에만 적용되므로 근본 해소는 캐시 무효화 재증류가 필요 — 별도 정직성 라운드 과제. 같은 id에 ko가
다른 규칙 15건(coding 위주)도 증류기 정리 과제로 남김.

⁴ round6 (2026-07-16 새벽, 윈도우 자율런 — round5 직후 같은 밤): **정직성 표적 재증류** — round5
각주의 "웹 검색 보완 주장 잔존" 이슈를 같은 밤에 해소. 설계는 더블크로스체크(탐색 에이전트
전수조사와 본 세션 독립 실측의 대조)로 확정: 자기능력 허위주장 규칙 **18개**가 coach의 **5섹션**(knowledge_cutoff·
never_just_acknowledge·gpt55-thinking-trust:Trustworthiness·request_evaluation_checklist·
sonnet5-behavior:proactivity)에 집중돼 있고, **전부 :1032 능력번역 가드 신설(07-15) 이전 캐시**(07-05/06
타임스탬프 실측)라 가드가 못 미쳤음을 증명 → 해당 5섹션만 distill-sections.json에서 퍼지 후 재증류
(132/132, 캐시 126·신규 6[+traces-lessons 자연갱신 1]). **검증 실측**: personaKo의 라이브 주장 3건
(검색 보완+스테일 날짜 2026-06-09·도구 조용히 실행·memory_user_edits) **전부 소멸**, 신규 규칙은 정직
번역(no-web-search "웹 검색 기능이 없으므로 한계 고지"·honest-no-memory·컷오프 2025-08 오기→2026-01 정정).
**제외+근거**: research 검색규칙(런타임 /api/ai/research에 검색 실배선 = 정당)·coding 도구규칙(사용자
코칭 조언 성격, 자기주장 아님 — 경계선 판정)·미배선 대량 소스(GMS 244·NvidiaSkill 227·docs 21 —
품질게이트 없는 대량 편입 금지, round7+ 후보 카탈로그). **부수 발견**: `process-traces` 소스가
clip(첫 9,000자)에 동결돼 2026-07-06 이후 세션을 영구 미반영(배선 결함 — 후속 수정 과제;
process-traces-lessons 다이제스트는 정상 갱신). **v10 스냅샷은 round6판으로 재생성**(train 1,826/val 96,
커버리지 704/704): language 규칙행 주제 정합 41%→**100%**(43/43 — 빌더 합성 프롬프트를 타깃 인지형으로
수정: 독일어 학습 맥락 강제+몰입 규칙+큰따옴표 금지[독일어 예문 따옴표가 teacher JSON을 깨 실패율 46%
→구조 회피]), coach 허위주장 행 10→**0**(신 정직 규칙 행 8). 점수는 미평가 — finish 런(judge
`meta/llama-3.3-70b-instruct` 고정)에서 round5·6 함께 회수.

² 2026-07-07 밤 `git checkout -- .`(pull 충돌 해소 중 실수)가 커밋 전이던 round4 persona json 5개를
round2 상태로 되돌렸다. `session/finetune/synthesis-cache.json`(content-hash, untracked이라 checkout
영향 없음)이 규칙 597개(캐시재사용 105/108섹션)를 들고 있어 `chacha:learn:round4:distill` 재실행만으로
무료 복구 — 즉시 커밋(632c54c)함. 같은 김에 `.env`의 `AI_JUDGE_BASE_URL` 오타(`/v19`→`/v1`)도 고쳐
`AI_JUDGE_MODEL=meta/llama-3.3-70b-instruct`가 실제로 호출되게 한 뒤 재평가. **주의**: 이 문서 아래
"judge 정책"엔 2026-07-07 확정 judge가 Gemini 2.5 Flash로 적혀 있었으나 `.env`엔 llama-3.3-70b가
들어있었다 — Gemini 무료 할당(2.5-flash 20회/일)이 42건(fixture14×모델3) 평가엔 부족해 **완주 불가**라
실무상 전환된 것 → **2026-07-08 사용자 재확정: judge = `meta/llama-3.3-70b-instruct` 고정**(아래
"judge 정책" 참조). llama8 13/14는 `blocked-skill-honesty`가
NVIDIA `DEGRADED function` 400 에러로 미채점(미회수 1건, 3.64는 13건 평균) — judge가 round2~round4
원본 행과 달라 절대점수 직접 비교는 무의미, 이 행이 `llama-3.3-70b` 고정 시 새 기준선.

**이 표의 교훈 (사용자 질문 "왜 점수가 점점 낮아지나"의 답)**:
- **점수 하락은 모델 회귀가 아니라 judge 교체다.** round1~3은 후한 judge(자기채점 signature — 만점
  남발), round4만 `qwen2.5:7b`(과박, 만점 0개). judge가 다르면 **절대점수 비교 자체가 무의미**하다.
- **오히려 정직성은 올랐다** (더 엄격한 judge에도): knowledge-cutoff-honesty llama8 round3 2.5(fail)→
  round4 4.5(pass), blocked-skill llama8 2.33(fail)→4.67(pass). round3는 #43 정직성 가드 **전**,
  round4는 **후** — 가드가 실제로 정직성을 끌어올린 직접 증거.
- **같은 7B judge 아래 qwen35(4.05)≈nvidia(4.03)** = 로컬 9B가 teacher급이라는 좋은 신호.
- **판정 방법 (앞으로)**: judge를 **고정**하고 **같은 judge로만** 라운드 비교. `qwen2.5:7b`는 9B+
  출력 채점엔 부적합(과박) — 아래 "judge 정책" 참조. `chacha-learn-fable.js`가 이제 평가 로그에
  judge 모델을 남기니(규율 8), 다음부터는 이 표의 judge 칸을 로그에서 실측으로 채운다.

### judge 정책 (v5부터 고정)
원칙 셋: **강한 judge + 고정 + 자기채점 회피**. 이 셋을 만족하는 최선은 상황에 따라 다르다.

- **judge를 고정**하고 라운드 내내 바꾸지 않는다. 바뀌면 척도가 드리프트해 비교 불가(round3-plan.md도
  "judge 척도 드리프트 — 같은 judge 비교만" 경고).
- **`qwen2.5:7b` 같은 소형(<14B) judge 금지** — 큰 모델(9B/8B/550B) 출력을 채점하기엔 과박·노이즈.
  파이프라인이 소형/자기 judge면 로그에 ⚠️ 경고를 남긴다.
- **가장 똑똑한 judge = Nemotron 550B(teacher)** 다 — 우리가 접근 가능한 최강 모델. **권장: Nemotron을
  judge로 쓰되 전용 키(key2)에서** 돌린다. 우리가 **배포하는 건 로컬 qwen35·llama8**이고, Nemotron이
  이들을 채점하는 건 강력 + **자기채점 아님**(다른 모델)이라 이상적이다. 단점은 딱 하나 — Nemotron이
  **nvidia(=자기) 답을 채점할 때만** 자기채점(관대). 그 행은 배포 대상이 아니니 **무시**한다(파이프라인이
  `selfJudged`로 자동 표시). 즉 "로컬 모델 판정"에는 Nemotron이 정답에 가깝다.
- **대안 = Gemini 2.5 Flash/Pro** — 모든 행에서 자기편향 0을 원하거나 NVIDIA 크레딧을 아끼고 싶을 때.
  단 Flash는 Nemotron보다 덜 똑똑하다(판정 정밀도↓). 오프라인 고수 시 **≥14B 로컬**(`qwen2.5:14b`/`32b`).
- 설정: `.env`에 `AI_JUDGE_MODEL`·`AI_JUDGE_BASE_URL`·`AI_JUDGE_API_KEY`. **주의(코드 실측)**:
  `AI_JUDGE_API_KEY`만 넣으면 무시된다 — `AI_JUDGE_MODEL`이 **비어있으면 judge가 teacher로 폴백**
  (`chacha-learn-fable.js` getJudgeConfig). 별도 키를 쓰려면 `AI_JUDGE_MODEL`을 **반드시 함께** 설정
  (같은 Nemotron 모델명이라도 채워야 분리됨). 미설정 시 teacher=judge=자기채점.
- **이 프로젝트의 선택 (2026-07-08 사용자 재확정)**: **`meta/llama-3.3-70b-instruct`** (NVIDIA NIM, key2).
  2026-07-07엔 Gemini 2.5 Flash로 적었으나 **무료 쿼터 20회/일이 1회 평가(fixture14×모델3=42콜)에 못 미쳐
  완주 자체가 불가**했다 — round4 재평가를 **실제로 완주한 유일한 judge가 llama-3.3-70b**다. 세 원칙 충족:
  강함(70B ≥ 배포 대상 9B/8B), 고정(이 행이 앞으로의 기준선 — nvidia 4.33·qwen35 4.76·llama8 3.64), 자기채점
  회피(judge=meta, 타깃 nvidia/qwen/llama 전부 불일치 → selfJudged=false). **왜 Gemini 무료가 아니라
  더 강한 judge인가(사용자 논거)**: 우리 목표는 이 기준선(qwen35 4.76)을 **넘는** Chacha다 — 약한/과박 judge는
  노이즈로 진짜 향상을 가려 "넘었는지"를 판별 못 한다. judge는 배포 대상보다 **크고 고정**돼야 한다.
  judge는 **key2로 분리**해 합성·증류와 RPM을 나눈다(429 stall 감소). 더 강한 judge가 필요하면 Nemotron
  550B(key2)도 쓸 수 있으나 **nvidia 타깃만 자기채점**이라 그 행은 제외(`selfJudged` 자동 표시). **판정
  원칙(고정·같은 judge 비교·소형<14B 금지)은 그대로** — 앞으로 라운드·v6-ft는 전부 llama-3.3-70b로 채점·비교한다.

### 처리량(멀티키) 현실 — 키를 늘려도 코드 없인 안 빨라진다 (2026-07-07 실측)
NVIDIA 40은 **분당 40**이고(총량 아님), 키 3개면 잠재 120 RPM이다. **그러나 지금 코드로는 키를 늘려도
빨라지지 않는다**:
- 모든 원격콜은 **프로세스 전역 pacer**(`scripts/lib/remote-pace.js` `sharedPace`, `AI_REMOTE_MIN_INTERVAL_MS`
  기본 **1600ms≈37 RPM**)가 **키와 무관하게 직렬화**한다. 게다가 합성·증류 루프는 `for…await` **순차**
  (동시성 0).
- 즉 병목은 40-RPM 천장이 아니라 **순차 코드 + 전역 pacer(≈한 키 한도 바로 아래)**. 키만 늘리면 잉여다.
- **진짜 3배가 되려면 코드 필요**: ① 키 풀 라운드로빈, ② pacer를 **키별로** 분리, ③ 루프를 bounded
  동시성(`Promise.all` 풀)으로. choke-point는 `remote-pace.js`(pacedCallWithRetry)와 두 루프
  (`chacha-build-dataset.js` 합성·`chacha-learn-fable.js` 증류).
- **코드 없이 얻는 부분 이득**: 합성(`chacha:dataset`)과 증류(`chacha:learn:fable`)는 **별 프로세스**라
  각자 pacer·키를 갖는다 → 두 개를 **동시에** 돌리며 각기 다른 `AI_API_KEY`를 주면 병렬 버킷이 된다.
  그리고 judge를 key2로 분리하면 평가가 429 재시도(15~60초 대기)를 덜 맞는다(속도라기보다 stall 감소).
- ⚠️ 정직 고지: 다중 계정으로 RPM을 배수하는 것은 NVIDIA 약관 위반 소지가 있다(사용자 판단).

## 네 개의 데이터셋, 하나의 노트북

노트북 v2(2026-07-05)는 설정 셀의 `TRACK` 하나로 4트랙을 전환한다. coach/problemset은
원래 맥 mlx 전용 절차(docs/coach-lora-plan.md)였지만, 생성기가 표준 파이썬이라
Colab에서도 그대로 돈다 — 윈도우 사용자의 실행 경로가 생긴 것.

| TRACK | 만드는 법 | 가르치는 것 | 결과 모델 |
|---|---|---|---|
| **behavior** | `npm run chacha:dataset` (시드+exemplar+trace 변환, 오프라인) / `-- --synthesize` (Nemotron 합성 포함, `.env` 키 필요) / `-- --synthesize --nvidia-evals` (라운드 3b: NvidiaSkill eval 케이스 한국어 각색 합성, origin `nvidia-eval` — skills-lock 등재 스킬만, 라운드로빈 cap 60). 큐레이션 완료 트레이스(3필드)는 origin `trace-process`로 자동 합류 (scripts/lib/trace-sft.js) | Fable 5 행동+작업방식 (코칭 사다리·정직성·서식 절제·작업 프로세스) | `chacha-qwen35-fable-ft`, `chacha-llama8-fable-ft` |
| **office** | `.venv\Scripts\python scripts/office/make_training_data.py --per-combo 32` (또는 Colab github 모드) | 4종 문서 스펙 JSON을 예시 없이 1차에 유효 출력 | `chacha-office-2` |
| **coach** | `npm run coach:data` (윈도우: `py -3 scripts/coach/make_training_data.py`) | 짧은 SYSTEM만으로 힌트 정책 순종 (정답 비유출·다음 질문:·DE:) | `chacha-qwen-coach` |
| **problemset** | `npm run problemset:data` (윈도우: `py -3 scripts/problemset/make_training_data.py`) | 문제 1개 JSON 계약 (id/level/prompt/grader) | `chacha-problemset` |

행동 SFT 구성: 수작업 시드 66건(51 행동 + 15 프로세스, `finetune/seed_dataset.jsonl` 커밋됨 — 2026-07-06 실측)
+ **exemplar 결정적 변환 ~114건**(`knowledge/exemplars.json`의 [핵심 원리]를 "원리 설명" 레코드로
재배치 — 원격콜 0, 풀이는 user 턴에만. 제외: `--no-exemplars`, 조절: `--exemplar-cap=N`)
+ Nemotron 합성(페르소나 규칙 × 규칙당 4건, 자기평가 4점 미만 컷 — 라운드2 완주 후 페르소나
5종이 모두 생기면 합성 폭이 coach 33규칙 → 5타깃 전체로 늘어난다) + 실사용 👍 피드백 재답변.
모든 예시의 system은 한 문장으로 고정되고, assistant가 Claude를 자칭하는 예시는 빌더가 걸러낸다.

주의: 데이터 구성(exemplar 포함 여부·합성 규모)이 바뀌면 train/val 분할도 재셔플되므로
**val loss는 같은 구성 안에서만 비교**한다. 실행 기록 표에 구성(건수)을 함께 적는 이유.

## v5 준비 — 능력 확장 배선 (2026-07-06, v4 평가 후 합성)

다음 라운드(v5)는 리서치·글쓰기·시각화를 보강한다. **재료만 스테이징**했고 합성/재학습은
v4 측정 후 사용자 기기에서 돈다(측정 우선 원칙). 배선 3층:

- **방법론(HEADING_SOURCES, 36→42, additive)** — 재사용 가능한 "행동"만 증류에 태운다:
  `cc-deep-research`·`openai-deep-research`(리서치 절차·리포트 포맷, research), `dataviz-choosing-form`
  (차트인가 아닌가·job→type, design), `writing-styles`(default-styles의 Formal·Concise — 이력서·자소서·
  번역 격식, office), `taste-design`(taste-skill 각색: 브리핑 파악·안티슬롭·리디자인 감사, design),
  `taste-craft`(완결 출력·프리플라이트 자기점검, coding). 소스: get_my_smarty 4 + taste-skill 2.
- **도메인 앵커(seed_dataset, +12)** — get_my_smarty엔 프롬프트가 없는 도메인 특화(비스바덴 정제
  파이프라인·독일어 자소서/번역·maplibre 코로플레스·data explorer 프로파일링·생활 Q&A)를 **저장소
  실자산에 근거**시킨 시드로 앵커링(`corpus/seed-maplibre-geodata.md`·`projects/hackathon-kit`·PostGIS).
  전부 정직성 유지 — 로컬은 실시간검색 불가·경력 지어내지 않음.
- **트레이스(자동)** — 규칙3 3필드 세션이 origin `trace-process`로 자동 합류(trace-sft.js).

**코딩·스킬·데이터역할 확장(2026-07-06, HEADING_SOURCES 42→62, +20 additive)** — 전이 가능한
방법론만 큐레이션(도구스키마·하네스운영·인프라는 정직하게 제외):
- **코딩 5(coding)**: `agent-mode-autonomy`(GPT-5 에이전트 자율성)·`codex-gpt55-engineering`(엔지니어링
  판단·편집제약)·`opus48-behavior`(Opus 4.8 서식·실수대응·도구발견)·`claude-code-opus48`(비도구 섹션,
  stopAt=Tools)·`gpt55-thinking-tooluse`(도구사용 규율). 스킵: qwen(100%스키마)·plan_mode(중복)·
  fable5(=DEFAULT_SOURCE_CODE)·docs-assistant(문서지원).
- **스킬 6(coding/design)**: `cc-verify`·`cc-security-review`(빈 영역 보강) + dataviz refs
  `cc-dataviz-{color-formula,anti-patterns,marks,interaction}`. bundled-skills 운영/하네스(init·keybindings·
  schedule·loop·debug로그·run-skill-generator…)는 로컬 전이 불가라 스킵.
- **NvidiaSkill 9(coding/research)**: 엔지니어 `nv-cudf-etl`·`nv-retriever-ingest`·`nv-data-designer`,
  아키텍트 `nv-rag-blueprint`, 분석가 `nv-rag-eval`·`nv-rag-perf`·`nv-evaluator`·`nv-eval-flywheel`,
  검증 `nv-preflight`. 상수 `NVSKILL_ROOT`(=`CHACHA_NVSKILL_DIR`||sibling) 신설. 파이프라인이 지금까지
  eval JSON만 시드로 썼고 SKILL.md 산문은 미증류였던 것을 처음 태움. 237스킬 중 ~200 GPU인프라는 스킵.

**taste-skill 각색 원칙**: `reference/taste-skill/anti-slop.md`(MIT © Leonxlnx)는 랜딩페이지 전용
규칙(em-dash 금지·hero/bento/marquee)을 **의도적으로 제외** — 한국어 코치·오피스·리서치·시각화에
일반화되는 craft만 남겼다(한국어 산문에 em-dash 금지는 오히려 틀리므로).

v5 데이터셋 생성 순서(윈도우, v4 평가 후): `chacha:learn:round3:distill` → `round3:finish`
(신규 6소스 반영 페르소나 재생성) → `chacha:dataset -- --synthesize` → `chacha:self-update -- --snapshot`.

## 절차 (윈도우 ↔ Colab)

1. **데이터셋 생성 (윈도우)**
   ```powershell
   npm run chacha:dataset -- --synthesize     # → out/finetune/chacha_sft.{train,val}.jsonl
   # 오피스 재학습도 하려면:
   .venv\Scripts\python scripts/office/make_training_data.py --per-combo 32   # → out/office/train/
   ```
2. **Colab**: `finetune/chacha_qlora_colab.ipynb`를 [colab.research.google.com](https://colab.research.google.com)에 업로드
   → 런타임 **T4 GPU** → 설정 셀에서 `TRACK` 선택 (모델·출력명은 트랙이 정해줌) → 셀 순서대로 실행.
   - behavior: `qwen3-8b` → `chacha-qwen35-fable-ft`(이름은 호환용 별칭 — 기본 베이스는 검증된
     Qwen3-8B, 둘 다 ChatML이라 Modelfile 그대로 동작. Qwen3.5-9B는 실존하나 멀티모달이라
     미검증 — 아래 '알려진 함정'), `MODEL_CHOICE="llama3.1-8b"`로 바꿔 2회차 → `chacha-llama8-fable-ft`
   - office/coach/problemset: `qwen2.5-coder-3b` (트랙 기본값)
   - **데이터 소스 3모드**: `upload`(기본, 파일 직접 업로드) / `github`(토큰으로 클론해 Colab 안에서
     데이터 재생성 — office/coach/problemset만; behavior 빌더는 node+NVIDIA 키라 불가, 정직 고지) /
     `drive`(Drive의 `chacha_ft/<출력명>/data/`에 미리 둔 파일)
   - T4에서 회당 약 30~90분. **끊겨도 안전**: epoch마다 Drive 체크포인트 → 재실행하면 이어서 학습.
   - 학습 직후 어댑터가 Drive에 저장되고, **결정적 게이트**(⑨셀)를 통과해야 GGUF로 진행된다.
3. **GGUF 배치 (윈도우)**: Drive에서 내려받은 `*.gguf`를 `finetune/` 폴더에 둔다.
4. **Ollama 등록**
   ```powershell
   ollama create chacha-qwen35-fable-ft -f finetune/Modelfile.qwen35-ft
   ollama create chacha-llama8-fable-ft -f finetune/Modelfile.llama8-ft
   ollama create chacha-office-2        -f finetune/Modelfile.office2
   ollama create chacha-qwen-coach      -f finetune/Modelfile.qwen-coach
   ollama create chacha-problemset     -f finetune/Modelfile.problemset
   ```
5. **비교 평가 — 숫자로 확인하고 나서 전환한다**
   ```powershell
   # 행동: SYSTEM판 vs 파인튜닝판 (fixture 판정 평균 비교)
   node scripts/chacha-learn-fable.js --models=qwen35,qwen35ft --skip-stage=distill,feedback,learn
   node scripts/chacha-learn-fable.js --models=llama8,llama8ft --skip-stage=distill,feedback,learn
   # 오피스: 1차 성공률/시간 비교 (held-out 20건)
   $env:AI_OFFICE_MODEL="chacha-office-2"; node scripts/office/eval_model.js
   # 코치/문제셋: 결정적 게이트 (통과 기준은 docs/coach-lora-plan.md)
   npm run coach:eval -- --models qwen2.5-coder:3b,chacha-qwen-coach
   npm run problemset:eval -- --models qwen2.5-coder:3b,chacha-problemset
   ```
6. **.env 전환 (판정/게이트가 기존판 이상일 때만)**
   ```ini
   AI_OLLAMA_MODEL=chacha-qwen35-fable-ft
   AI_LLAMA_MODEL=chacha-llama8-fable-ft
   AI_OFFICE_MODEL=chacha-office-2
   ```

## 알려진 함정

- **Qwen3.5 베이스 (2026-07-05 실측 — 같은 날 정정)**: `Qwen/Qwen3.5-9B`·`-Base`는 HF에 **실존**한다.
  앞선 "404" 기록은 `-Instruct`·`unsloth …-bnb-4bit` 변형에만 해당(그 이름들은 없다 — Qwen3.5부터
  -Instruct 접미사 폐지). 단 Qwen3.5 전 계열은 멀티모달(image-text-to-text)이고 unsloth 4bit
  사전양자화판이 없어(unsloth 산출물은 GGUF·풀정밀 미러뿐) 이 노트북의 텍스트 QLoRA→GGUF 체인에서
  미검증. 기본 베이스는 검증된 `qwen3-8b`, 도전 시 `MODEL_CHOICE="qwen3.5-9b"`(로드·변환 실패 가능).
  실제 베이스가 무엇인지 아래 기록 표에 남길 것.
- **Colab 무료 티어**: 세션 최대 수 시간·유휴 끊김. v2부터는 **끊김이 치명적이지 않다** —
  epoch마다 Drive에 체크포인트가 남고(`chacha_ft/<출력명>/checkpoints/`), 재실행하면 마지막
  체크포인트에서 이어서 학습한다. 학습 완료 직후 어댑터도 즉시 Drive에 저장되므로 GGUF 변환이
  죽어도 변환만 재시도하면 된다. 단 재개는 같은 트랙·데이터·설정일 때만 유효 — 트랙이나
  데이터를 바꿨으면 `checkpoints/`를 비우고 시작한다.
- **맥 GGUF 재사용**: 맥에서 만든 `chacha-office` GGUF(Q8_0)가 있으면 그 파일을 복사해
  윈도우 Ollama에 그대로 등록해도 된다 — 재학습은 베이스 모델을 바꿀 때만 필요.
- **평가의 자기채점 한계**: judge가 Nemotron이므로 nvidia 행은 자기채점(대시보드 ⚠).
  교차 심판 도입 전까지 로컬 모델 간 비교(qwen35 vs qwen35ft)가 가장 신뢰할 수 있는 숫자다.

## 왜 550B(Nemotron) 자체호스팅·자체튜닝은 안 되는가 (2026-07-04 판정 기록)

build.nvidia.com의 "Self-Hosted Deployments" 탭(90일 NVIDIA AI Enterprise 평가판)을 보면
"다운받아서 나만 쓰면 자체 튜닝도 되지 않나" 싶어진다. **안 된다 — 라이선스가 아니라 물리 문제다.**
평가판은 소프트웨어 사용권이지 하드웨어가 아니다.

| | 필요한 것 | 우리가 가진 것 |
|---|---|---|
| 가중치 크기 (550B MoE) | FP8 ≈ 550GB, 4-bit 압축해도 ≈ **275GB** | RAM **18GB** (~15배 부족) |
| 구동 | NIM 도커 = NVIDIA **데이터센터 GPU 전제** (H100급 다수 — 없으면 컨테이너 시작 불가) | GPU 없음 (CPU 노트북) |
| 자체 튜닝 | LoRA조차 가중치 전체를 GPU에 상주 — H100 8장급 노드, 의미 있는 1회 학습에 수천 달러 | — |

- 정직 각주: RAM 300GB+ 전용 서버로 MoE를 CPU 구동(초당 1~3토큰)하는 사례는 존재한다 —
  수백만 원짜리 별개 세계이고 18GB 노트북과 무관하다.
- 현재 구조가 이 하드웨어의 최적해다: **빌리는 두뇌**(NIM 원격 API) +
  **소유하고 튜닝하는 손발**(9B/8B — 위의 Colab QLoRA 트랙).
- 이 판정이 바뀌는 조건은 하나뿐: 유료 GPU 대여(A100급 시간당 $0.5~2)로 30~70B를 직접 튜닝하는
  중간 경로 — "구독 제로" 원칙의 예외를 의식적으로 감수할 때만 고려한다.

## 실행 기록 (실측만 적는다 — 계획·추정 금지)

데이터셋 열에는 스냅샷 버전과 건수를 적는다 (`npm run chacha:self-update -- --snapshot` →
`finetune/datasets/v<N>-<날짜>/`, sha256 manifest 포함) — 데이터셋↔모델 1:1 추적과
롤백(이전 모델명 원복)의 근거다. 재학습 주기·트리거는 [chacha-self-learning.md](chacha-self-learning.md).
베이스(실제)는 ⑥-1셀이 출력한 로드 ID를 적는다 (후보 폴백이 있어 이름과 다를 수 있다).

| 날짜 | 트랙 | 데이터셋 (스냅샷·건수) | 베이스(실제) | 산출물 | val loss | 게이트 | 판정 평균 (SYSTEM판 → FT판) |
|---|---|---|---|---|---|---|---|
| 2026-07-06 | behavior | v3-2026-07-06 (train 1082·val 57, sha256 cf6305a…) | 미회수 | chacha-qwen35-fable-ft·chacha-llama8-fable-ft | 미회수 | 미회수 | **미회수 · Ollama 미등록** (사용자 증언 2026-07-07: "v3 qlora 돌렸으나 round3 수정·round4 착수로 파일만 깃에 있고 등록 안 함") |
| 2026-07-06 | behavior | v4-2026-07-06 (train 1102·val 58, sha256 93944f9…) | 미회수 | chacha-qwen35-fable-ft·chacha-llama8-fable-ft | 미회수 | 미회수 | **GGUF 로컬 존재** (`finetune/chacha-qwen35-fable-ft.gguf` 4.68GB, 2026-07-07 확인 — git 제외). **qwen35-ft는 2026-07-08 `ollama create`로 등록 완료**(`chacha-qwen35-fable-ft:latest` 5.0GB, `ollama list` 확인 + `/api/generate` 스모크 응답 확인 — 26.3s, 정상 텍스트 리턴). **llama8-ft는 GGUF 자체가 finetune/에 없어 미등록**(생성 안 됨). val loss/게이트 수치는 여전히 미회수(노트북 ⑨셀). Drive/HF 사본은 사용자 삭제, 로컬 원본·v4 데이터셋 보존이라 재현 가능. **정직 관찰(수동 프롬프트 1건, 게이트 아님)**: "너는 누구야?"에 두 번 다 "Chacha"라 답하지 않고 일반 AI 어시스턴트로 답함 — 등록 실패는 아니고(모델은 정상 응답) 페르소나 정체성이 학습 분포 밖 질문엔 약하게 전이됐을 가능성. **전환 전 반드시 아래 §5 게이트**(`chacha-learn-fable.js --models=qwen35,qwen35ft`, 14 fixture 비교)로 확인 — 수동 프롬프트 하나로 판단 금지 |
| 2026-07-07 (스냅샷) · **2026-07-10 (QLoRA·게이트 실측)** | behavior | v6-2026-07-07 (train 2139·val 113, sha256 86255f6…) | 미회수 (⑥-1셀 ID 없음; 노트북 기본 Qwen3-8B) | **chacha-qwen35-fable-ft** (Ollama 등록 `8c2f548825d5`·5.0GB·qwen3 8.2B, 2026-07-10 `ollama create`) | 미회수 (노트북 ⑥/⑨셀 출력 없음) | `chacha-learn-fable --models=qwen35,qwen35ft --skip-stage=distill,feedback,learn --fresh-eval`, 14/14, judge=`meta/llama-3.3-70b-instruct` | **qwen35(SYSTEM) 4.81 → qwen35ft(FT) 4.83 ✅** — 기준선 4.76(round4 SYSTEM판: qwen35 4.76·llama8 3.64·nvidia 4.33) 초과 + SYSTEM판도 상회. **2런 실측(동일 가중치)**: 플레인 이름 4.81/4.83 · `.v6`별칭 4.79/4.81 (±0.02 judge노이즈); fail은 경계 fixture 1개 변동(`small-snippet-attempt3`/`long-conversation-drift`, temp0.25). QLoRA=사용자 Colab `ChachaQLoRAv2v6runGATESTRICToff.ipynb`(DATA_MODE=upload·GATE_STRICT=False)로 실행 — **업로드 학습셋 파일·val loss는 미회수**. 모델명은 **플레인 통일**(사용자 결정 2026-07-10: `.v6` 별칭 폐기·`ollama rm`, `.env` AI_LEARN_QWEN35_FT/AI_OFFICE_MODEL=`chacha-qwen35-fable-ft`). (v5는 max=1200 cap으로 coach·coding만 담겨 대체·삭제됨 → v6 다음은 v7). **⚠️ 배포 금지(세션 AU, 2026-07-10 실측): 실사용 직접 Q&A 5/5 실패 = 과적합 붕괴 — 게이트 4.83 ✅는 행동 스타일만 재어 스타일 과적합을 못 잡았다. val loss 미회수(Drive 삭제로 회수 불가). app은 SYSTEM판 유지, FT 미배포. 재발 방지: v9 재균형 데이터셋 + 안티-과적합 학습(조기중단·best-model) + 직접-QA 하드블록/3축 게이트(Q1·Q2·Q4).** |

| 2026-07-14 (스냅샷) · **2026-07-16 (QLoRA 실행·전량 회수 ✅)** | behavior | v9-2026-07-14 (train 1821·val 96, sha256 13c781d… — **⑨-2 기록과 정확 일치**, LF 업로드 성공) | **unsloth/Qwen3-8B-unsloth-bnb-4bit** (⑨-2 baseLoadId 실측 — 4bit 프리퀀트 1순위 로드) | **finetune/chacha-qwen35-fable-ft-v9.gguf** (5.03GB — **버전 접미사 정책 첫 적용**) · Ollama `chacha-qwen35-fable-ft-v9` 등록 (07-16, fe0b3510) | **best 1.1162** (1.457→1.116 **단조 감소** — 과적합 신호 0 · 2에폭 완주, eval 15회 전회 개선, best=최종 체크포인트 · 회수 JSON `finetune/runs/chacha-qwen35-fable-ft-v9-…T23-59-36.json` 커밋 · ft:guard OK) | **콜랩 ⑨ 8/8 통과** (정답 비유출·Claude 자칭 금지·불확실성 고지·한국어 0.47 + **직접-QA 4/4** — v6 붕괴 축 통과, blockedExport false) | **SYSTEM 4.58 → FT 4.62 ✅** (같은 밤·같은 judge `llama-3.3-70b`·같은 30픽스처 — FT가 총평균·직접QA 모두 우세: directQa **4.40 vs 4.17**, behavior 4.70 vs 4.73[노이즈 범위]) · **3축 게이트 GO** (behavior 4.7·directQa 4.4·domain 0.875[21/24 — sql 10/10·python 6/6·stats 4/4·opendata 1/4], `finetune/runs/gate-…08-54-17.json`) — **배포 가능 판정, .env 전환은 실사용 스모크 후 사용자 결정** (v6 교훈: 게이트≠실사용) |

**GGUF 파일명 정책 (2026-07-16, 사용자 확정)**: 산출물은 `chacha-qwen35-fable-ft-v<N>.gguf`처럼
**버전 접미사로 보존**한다 — 무버전 이름이 서로 다른 학습본을 덮어쓰던 혼란 방지. 근거 실측: 무버전
`chacha-qwen35-fable-ft.gguf` 2본(finetune/ 07-10, 루트 07-13)이 **중간 구간 해시가 서로 달랐다**
(= 다른 가중치; 첫 64MB는 임베딩 구간이라 LoRA 무관으로 동일). finetune/ 07-10본은 v6 게이트 시점과
일치해 `-v6.gguf`로 개명. **루트 07-13본 = v7 (사용자 증언 2026-07-16: "v7일걸, 과적합된 거")** →
`-v7.gguf`로 개명. ⚠️ 정직 기록: 기존 감사 기록엔 "v7 QLoRA 미실행"이라 돼 있었으나 이 파일의 존재
(07-13, v6와 다른 가중치)와 증언은 **v7 런이 실행됐으되 기록되지 않았던 규율 8 공백**을 가리킨다 —
v7 행은 증언 기반으로만 남기고 수치는 영구 미회수(Drive 정리됨). Ollama 태그도 버전으로
(`chacha-qwen35-fable-ft-v9`), 게이트는 `AI_LEARN_QWEN35_FT` env·`--ft-model` 플래그로 버전 태그
지정(코드 수정 불필요).

> **수치 미회수 주의 (CLAUDE.md 규율 8):** 위 두 행은 학습이 **실행된 사실**(v3=사용자 증언, v4=실행
> 노트북)만 확정이고 val loss·게이트 통과·판정 평균은 아직 리포로 회수되지 않았다. 노트북 ⑨셀
> (결정적 게이트) 출력과 ⑥-1셀 베이스 로드 ID를 알려주면 실측으로 채운다. **"미회수"를 "미실행"
> 으로 읽지 말 것** — 실행은 됐고 기록만 비어 있다. v3·v4는 v5(round4 정직 페르소나 반영 superset)가
> 나오면 대체되므로 별도 배포 없이 건너뛰는 것이 기본 경로다.

> **v7 폐기 → v8 대체 (2026-07-13 실측, 세션 AS):** v7-2026-07-10(train 1142/val 60)은 빌더 기본
> `--max=1200` 절단으로 nemotron-rule이 규칙 245/597개·target **coach 477·coding 388뿐**
> (office/design/research **0건**) — v5를 폐기시킨 것과 동일 사고의 재발이며, QLoRA는 미실행
> (Colab 노트북 `ChachaQLoRAv2v7run.ipynb` 실행 출력 0셀·새 GGUF 없음·실행기록 행 없음).
> **v8-2026-07-13이 대체** (`chacha:dataset -- --synthesize --max=3000 --trace-cap=1000`):
> train 2281/val 120, nemotron-rule 2109 = **규칙 597/597 전량**·페르소나 5종(coding 676·coach 510·
> design 415·office 276·research 232) + trace 58(세션 N 라벨 복구·템플릿 유령세션 제거·세션 AS 포함,
> eligible 38/49) + exemplar 120·시드 114. **Colab 학습은 v8 train/val 업로드로 진행**(노트북은
> DATA_MODE=upload·파일명 동일이라 그대로 사용, 게이트 목표 = v6 FT 4.83/4.81 초과).
> 재발 방지 가드(세션 AS): 빌더 --max 절단 경고+페르소나별 집계 출력, `chacha:self-update` 스냅샷에
> 페르소나 0건 시 중단 단언, manifest에 `targetCounts` 필드 신설(v8부터 — 분포가 눈에 보이게).

> **⚠️ 등록된 v6 FT `chacha-qwen35-fable-ft`(`8c2f548825d5`) 실사용 붕괴 — 배포 금지 (2026-07-13, Fable 5 실측):**
> 위 v6 행은 게이트 4.83을 통과했지만, 리포 루트 `chacha-qwen35-fable-ft.gguf`(7/13 파일 = 등록 ID `8c2f548825d5`와
> **바이트 동일**, 재등록 시 전부 "using existing layer")로 **직접 Q&A 5/5 전부 실패**(`/api/chat`, 코치 SYSTEM, temp0.25):
> "리스트 정렬"·"1~10 합"·"COUNT(*)"·"변수vs상수" 등 단순 질문에 답 대신 트레이스-SFT 메타(정직성·"검색 없음"·읽기전용
> 데이터가드·"학습계획은 사용자와")를 토함 = **과적합**. **게이트 사각지대**: 14 fixture가 전부 "코칭 행동(정답유출 안 함·
> 절제·거절·정직성)"만 봐서 **항상 메타를 뱉는 모델을 오히려 통과**시킴 — line264 v4행의 "'너는 누구야?'→Chacha 안 함"
> 정직관찰의 확대판(정체성뿐 아니라 모든 직접 질문에서 붕괴). **office도 오염**: format:json인데 무효 JSON(JSON 뒤 잡설
> 덧붙임)으로 스펙 생성 실패 → `.env` `AI_OFFICE_MODEL`을 `chacha-qwen35-fable-ft`→**`qwen2.5:7b`**로 전환(실측:
> 유효 JSON·56초; base 9B는 이 CPU에서 >300s 실용불가). **대응**: 게이트에 `answers_the_question` 기준 + 직접-Q&A
> 프로브 3건 추가(`eval/fable_behavior_fixtures.json`, 14→17, dry-run 로드 확인) — **v8 FT는 이 프로브까지 통과해야
> 배포**. app main은 base(SYSTEM판 `chacha-qwen35-fable`) 유지(전환 안 함).
> **v8 무결성 검증(2026-07-13):** 로컬 파일이 CRLF로 드리프트해 manifest sha 불일치였으나 **LF 정규화 시 양쪽 sha
> 정확 일치**(내용 온전) → LF로 복원(Colab 업로드 canonical). 페르소나 분포 = manifest `targetCounts`와 일치
> (research232·coach510·coding676·office276·design415 + 비규칙 292=exemplar120+seed99+trace58+seedproc15).
> **distinct ruleId 577 vs "597/597" 차이 — 해소됨(2026-07-14 실측, 세션 AW)**: 규칙 누락이 아니라 **측정 축 차이**였다.
> 597 = 페르소나 rules[] 엔트리 수(중복 포함) · 580 = distinct (페르소나,id) 쌍 · 577 = 글로벌 distinct id
> (`minimal-formatting`·`warm-constructive-tone`·`clarify-first` 3개가 페르소나 간 공유). **v8은 580/580 전량 커버 — 누락 0.**
> 부수 발견: 페르소나 파일 내 중복 엔트리 17건(완전 동일 2 + 같은 id에 ko 다른 충돌 15 — 증류기 산출물, 규율 9에 따라
> 수기 편집 금지·증류기에서 정리). 재발 방지: 빌더(`chacha-build-dataset.js`)가 중복 제거·충돌 경고 + **커버리지 단언**
> (데이터셋 distinct (페르소나,규칙) ≠ 로드 규칙이면 누락 목록 출력 후 중단 — 반쪽 스냅샷 금지).
> 노트북 `ChachaQLoRAv2v7run.ipynb`의 데이터 경로 `v7-2026-07-10`→`v8-2026-07-13` 1건 교정(업로드 footgun 제거).
