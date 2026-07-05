# Fable 5 학습 파이프라인 — 계획 & 진행사항

`claude-fable-5.md`(Claude Fable 5 시스템 프롬프트 덤프)를 Chacha 코치의 3개 모델
(NVIDIA Nemotron 원격, qwen2.5-coder:3b·llama3.2:3b 로컬 Ollama)에 "학습"시키는 파이프라인.

> **정직한 전제**: 8GB Mac·GPU 없음 → 가중치 파인튜닝은 불가능하며 하는 척하지 않는다.
> 여기서 학습 = ① 문서 증류(행동 섹션 → 한국어 페르소나+지식 카드) ② Ollama 커스텀 모델에
> Modelfile SYSTEM 영구 내장(가중치 복사 없음) ③ Nemotron 요청 시 시스템 프롬프트 주입
> ④ 행동 fixture 평가(Nemotron judge) → 라우터 피드백 → `chacha:router:learn` 가중치 학습.

## 파이프라인 구조 (8단계)

```
npm run chacha:learn:fable          # 실제 실행 (--source=경로, 기본 ~/Downloads/claude-fable-5.md)
npm run chacha:learn:fable:dry      # 드라이런 (네트워크/ollama 호출 없음)
npm run chacha:learn:dashboard      # 대시보드만 재생성
```

| 단계 | 이름 | 내용 |
|---|---|---|
| 1 | 자료준비 | 문서에서 `<claude_behavior>` 행동 섹션 6개 추출 (도구 정의·메모리 시스템 제외) |
| 2 | 스킬참고 | NVIDIA skills 15개 중 학습 관련 스킬을 **참고자료 모드**로 수집 (GPU/CLI 실행 아님) |
| 3 | 증류 | Nemotron이 섹션별 규칙·페르소나 추출 → `knowledge/coach_persona_fable.json` |
| 4 | 내장 | `ollama create chacha-qwen-fable`·`chacha-llama-fable` (SYSTEM 레이어만 추가) / Nemotron은 서버 주입 |
| 5 | 평가 | `eval/fable_behavior_fixtures.json` 10개로 3모델 호출, Nemotron judge가 기준별 1~5점 채점 |
| 6 | 피드백 | 판정 → `logs/router_feedback.jsonl` (rating/helpful) |
| 7 | 라우터학습 | `chacha-router-learn --write` → `knowledge/router_learning.json` (AI_ROUTER_LEARNING=1일 때 적용) |
| 8 | 대시보드 | `out/chacha/learning-dashboard.html` (한국어, 모델×단계 타임라인·judge 점수표·실패 로그) |

한국어 로그: 터미널 + `logs/learning_pipeline.jsonl`. 모델별 실패 격리(한 모델이 죽어도 나머지 진행).
체크포인트: `session/fable-learning/checkpoint.json` (`--resume`).
플래그: `--models=`, `--skip-stage=`, `--limit=`, `--min-samples=`.

## 함께 구현된 것

- **server.js 페르소나 주입**: `AI_PERSONA_FILE=knowledge/coach_persona_fable.json` 설정 시
  `/api/ai/help` 시스템 프롬프트에 증류본 자동 첨부 (15초 캐시, `/api/ai/status`에 persona 필드).
- **👍👎 피드백 UI** (public/app.js): AI 답변마다 도움됨/아쉬움 버튼 → `/api/ai/router-feedback`
  → 실사용이 라우터 학습 루프를 계속 먹인다.
- **NVIDIA skills 학습 재료화**: `readSkillContent`/`collectSkillReferences` export 추가,
  파인튜닝·평가·데이터 생성 관련 한국어 키워드 보강 → 15개 스킬 전부 `skills:route`로 검색 가능.
  blocked 스킬은 "참고자료 모드" 헤더를 강제해 실행 가능한 척하지 않음.
- **라우터 회귀 케이스 2개**: 커스텀 모델명(`chacha-*-fable`)이 라우팅·학습 조정에서 살아남는지 고정.

## 실행 후 .env 반영 (파이프라인은 .env를 자동 수정하지 않음)

```
AI_OLLAMA_MODEL=chacha-qwen-fable
AI_LLAMA_MODEL=chacha-llama-fable
AI_ROUTER_LEARNING=1
AI_PERSONA_FILE=knowledge/coach_persona_fable.json
```

## 진행사항 (2026-07-04)

- ✅ 구현 완료: 파이프라인·대시보드·페르소나 주입·피드백 UI·스킬 확장·fixture
- ✅ 오프라인 검증: 라우터 평가 16/16, RAG 평가 3/3, 드라이런 정상
- ✅ 증류 성공 (1차 실행): 행동 섹션 6개 → 규칙 33개·지식 카드 10개·페르소나 901자
  (`knowledge/coach_persona_fable.json`). Nemotron 호출 ~12분.
  - 수동 큐레이션 1건: 코치에 검색 기능이 없으므로 "실시간 검색으로 보완" 문구를
    정직한 한계 고지("모른다고 밝히고 공식 문서 확인 권유")로 교체.
- ✅ Nemotron 평가 (1차): 10/10 채점, 평균 4.73점 (자기 채점 플래그 표시)
- ✅ `chacha-qwen-fable` 생성 확인 (0.8초, SYSTEM 레이어만)
- ❌ **사고: 로컬 평가 타임아웃** — 매 호출 `keep_alive: 0`으로 모델을 언로드해
  8GB Mac에서 콜드 로드를 반복 지불 → 120초 타임아웃 연발. 1차 실행 중단.
- 🔧 **수정 3건**: ① 모델별 평가 동안 로드 유지(`keep_alive: 10m`) → 루프 종료 후 명시 언로드,
  `num_ctx` 4096→2048, ② Ollama 재시작 (스왑 5.5GB/6GB 고갈로 런너 먹통), ③ **스트리밍 전환** —
  비스트리밍은 Node fetch(undici) 헤더 타임아웃 ~300초에 걸려 느린 머신에서 fetch failed 발생.
  워밍업 단계(콜드 로드 흡수, 3회 재시도)도 추가.

## 최종 결과 (2026-07-04 재실행, --skip-stage=distill --limit=5)

- ✅ **파이프라인 전체 성공** (exit 0): 내장→평가→피드백(14건)→라우터학습→대시보드
- 판정 평균: **Nemotron 4.47점** (자기 채점 주의) · **chacha-qwen-fable 4.13점** · **chacha-llama-fable 3.08점**
  (llama 1건은 judge JSON 오류로 채점 제외 — 설계된 강등)
- 라우터 학습 가중치: `{"nvidia": +2.35, "qwen": +2.1}` (llama는 평점 3.0으로 보정 0)
- `.env` 반영 + 서버 재시작 완료. 검증:
  - `/api/ai/status` → persona enabled·loaded, 커스텀 모델명 반영
  - route-preview: pandas 질문 → `chacha-qwen-fable`, valueScore 43.1 = 기본 41 + **학습 보정 +2.1 적용 확인**
  - 쉬운 설명 질문 → `chacha-llama-fable` 라우팅 확인
- 대시보드: `out/chacha/learning-dashboard.html` (git 미포함 — `npm run chacha:learn:dashboard`로 재생성)
- ➡ 후속 계획: 윈도우 이전 절차는 [chacha-windows-runbook.md](chacha-windows-runbook.md),
  get_my_smarty 임포트·세션 로드맵은 [chacha-fable-import-plan.md](chacha-fable-import-plan.md),
  진짜 파인튜닝(Colab QLoRA)은 [chacha-finetune.md](chacha-finetune.md).

## 라운드 2 (2026-07-04 컨테이너 세션 — 코드 완성, 실행은 윈도우에서)

> ✅ **2026-07-05 보류 해제**: 같은 날 키 재발급으로 Nemotron 복귀 (한도 40 RPM — "크레딧
> 40 잔여"는 오판으로 판명, 정정 기록은 `.agents/skills/chacha-process/traces.md`).
> 파이프라인에 RPM 페이싱+429 백오프 안전판 내장(`AI_REMOTE_MIN_INTERVAL_MS`),
> `AI_JUDGE_MODEL`로 교차 심판(예: Gemini judge) 가능 — 자기채점 ⚠ 해소 경로.
> 재개 실행 순서는 [chacha-windows-runbook.md](chacha-windows-runbook.md) 4.5절·5절 참조.

- **소스 확장 (복합 학습)**: fable-5 추가 9섹션(파일생성·인용/검색·자기점검 등) +
  Claude Code 1~77행 + claude-design/word/excel/ppt + Perplexity 2종 + **GPT-5.5/Codex 4종**
  (`reference/openai-prompts/`) + **Claude 작업 프로세스 플레이북 7종**(`.agents/skills/chacha-process/`, traces 포함)
  + **Google 캡처 3종**(ai-studio-build·antigravity·notebooklm) = 헤딩 소스 **23개** (코드 `HEADING_SOURCES` 실측; 초판 "18개"는 Google 3종·traces·orchestrate 추가 전 수치).
- **페르소나 5종**: coach(보강)·coding(Continue systemMessage용)·office·design·research —
  `SECTION_TARGET`/`HEADING_SOURCES`가 타깃별로 합성. 로컬 SYSTEM 예산(≤2.4k자)은 coach 중심 유지.
- **신세대 모델**: `--models=nvidia,qwen35,llama8` → `chacha-qwen35-fable`(qwen3.5:9b)·
  `chacha-llama8-fable`(llama3.1:8b). 베이스는 env로 오버라이드 가능. FT 비교용 `qwen35ft`/`llama8ft`(preexisting).
- **진짜 파인튜닝 트랙 분리**: 시드 46건(`finetune/seed_dataset.jsonl` — 초판 36건에서 확장, 실측 2026-07-05) + `chacha:dataset -- --synthesize`
  → Colab QLoRA(`finetune/chacha_qlora_colab.ipynb`) → GGUF → `ollama create` — [chacha-finetune.md](chacha-finetune.md).
- 실행 순서(윈도우): 런북 5절 → 판정 평균이 라운드 1(qwen 4.13/llama 3.08)보다 오르는지 대시보드로 확인.

## 라운드 3 (2026-07-05 컨테이너 세션 — 배선 완료, 실행은 윈도우/Colab에서)

> 정본: [chacha-round3-plan.md](chacha-round3-plan.md). 요지만:

- **3a = 첫 QLoRA 실행** (코드 변경 없음): 라운드 2 synthesize 산출물 → 스냅샷 v2 →
  Colab behavior 트랙 → 같은 런·같은 judge 게이트 → 통과 시에만 교체. **재증류보다 먼저**
  (재증류는 rule 텍스트 변경으로 합성 캐시 ~262콜을 무효화한다).
- **3b = 루프 확장** (이 세션에서 배선): 헤딩 소스 30→**33** (튜터링 3종: openai-study-learn·
  gemini-guided-learning·grok-homework-helper — 전부 coach) · 세션 수확 이중 경로
  (`chacha:session:harvest` → traces 초안 → ①증류 ②`trace-sft.js` 결정적 SFT) ·
  NvidiaSkill eval 84케이스→라운드로빈 60 (`chacha:dataset -- --synthesize --nvidia-evals`) ·
  스냅샷 manifest origin 집계+시드 46 단언 · `chacha:corpus md <경로>` 서브커맨드 ·
  CLAUDE.md 규율 3 강화 (트레이스 무조건 + 3필드).

## 알려진 한계

- Judge가 Nemotron이라 nvidia 행은 자기 채점(대시보드에 ⚠ 배지). 
- 8GB RAM에서 로컬 3b 모델 생성 속도는 메모리 압박에 민감 — 브라우저 등 대형 앱을 닫고 실행 권장.
- Ollama에 system 메시지를 보내면 Modelfile SYSTEM이 덮어써지므로, 서버 경로는 요청 시 주입이
  작동 메커니즘이고 내장 SYSTEM은 `ollama run` 직접 사용·파이프라인 평가를 커버.
