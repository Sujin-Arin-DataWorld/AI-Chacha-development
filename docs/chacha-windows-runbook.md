# Chacha 윈도우 노트북 런북 — 맥에서 이사하기

> **정직성 고지:** 이 절차로 Chacha의 행동·작업방식은 Fable 5에 가까워지지만,
> 로컬 7B는 물론 Nemotron 원격 경로가 상한이며 그것도 Fable 5는 아니다.
> 구현 계획·근거는 [chacha-fable-import-plan.md](chacha-fable-import-plan.md).
>
> **현재 상태(2026-07-04):** 맥 작업은 전부 커밋·푸시됨(`fable-learning-pipeline` 브랜치, 커밋 `87473f9`).
> 파이프라인은 ⑤평가/qwen 단계에서 맥 8GB 메모리 부족으로 중단 — **윈도우에서 재실행만 하면 이어진다.**
> 타임아웃 수정(keep_alive 유지, num_ctx 축소)은 이미 커밋되어 있다.

명령은 **PowerShell** 기준. `<사용자>`는 본인 윈도우 계정명으로 치환.

---

## 0. 사양 확인 (1분 — 모델 크기를 정하는 단계)

```powershell
systeminfo | findstr /C:"Total Physical Memory"     # 총 RAM
Get-CimInstance Win32_VideoController | Select-Object Name   # 그래픽카드 이름
nvidia-smi                                          # NVIDIA GPU면 VRAM 표시, 아니면 명령 없음/에러
Get-CimInstance Win32_Processor | Select-Object Name, NumberOfCores
```

"램 18에 그중 8이…" 라고 기억하는 부분을 여기서 확정한다:
- `nvidia-smi`가 **동작하고 VRAM이 표시되면** → NVIDIA GPU 있음 (아래 표의 GPU 행)
- 에러가 나면 → CPU 전용 (Intel/AMD 내장그래픽은 Ollama 가속에 사실상 무의미)

### 사양별 모델 추천표 (2026-07 갱신 — 신세대 Qwen3.5 기준)

| 사양 | 주력(범용·추론) | 언어/독일어 | 자동완성 전용 | 비고 |
|---|---|---|---|---|
| **CPU 전용, RAM 16~18GB** (예상 시나리오) | `qwen3.5:9b` (6.6GB, 2026-02 신세대, 256K ctx) | `llama3.1:8b` (Q4, ≈4.9GB) | `qwen2.5-coder:3b` (FIM 지원) | 9B는 CPU에서 4~8토큰/초 — 코치 용도 충분 |
| NVIDIA GPU VRAM 6GB+ | 동일 모델이 **수 배 빠름** (오프로드) | 동일 | 동일 | `ollama ps`로 GPU 사용 확인 |

> **Qwen3.6은?** 최신 세대(4월)지만 오픈웨이트가 27B(17GB)·35B-A3B뿐이라 18GB 노트북에는
> 안 들어간다 — 스왑으로 억지로 돌리면 맥에서 겪은 멈춤이 재현된다. 3.5:9b가 현실적 최신이다.
>
> 3B 베이스 2개(`qwen2.5-coder:3b`, `llama3.2:3b`)도 함께 받는다 — 기존 3B 학습 모델의 베이스이자
> 자동완성·오피스 스펙 생성용으로 계속 쓰인다. 라운드 2 파이프라인은 `--models=nvidia,qwen35,llama8`로
> 신세대 베이스를 직접 지정한다 (env 오버라이드: `AI_LEARN_QWEN35_BASE` 등).

---

## 1. 설치 (winget)

```powershell
winget install Git.Git
winget install OpenJS.NodeJS.LTS
winget install Python.Python.3.12
winget install Ollama.Ollama
```

설치 후 **새 PowerShell 창**을 열고 확인: `git --version` · `node --version` (18+) · `python --version` · `ollama --version`

## 2. 클론 (두 저장소 나란히)

```powershell
cd $HOME\Developer     # 없으면: mkdir $HOME\Developer
git clone https://github.com/Sujin-Arin-DataWorld/Uebung-macht-Meister.git
git clone https://github.com/Sujin-Arin-DataWorld/get_my_smarty.git
cd Uebung-macht-Meister
git checkout fable-learning-pipeline    # 현재 파이프라인이 있는 브랜치 (main 머지 후엔 main으로)
```

> 이후 컨테이너 세션들의 신규 작업은 `claude/ai-model-progress-check-gj8z49` 브랜치에 쌓인다.
> 그 기능을 받으려면: `git fetch origin; git checkout claude/ai-model-progress-check-gj8z49`

## 3. 모델 받기 (인터넷·디스크 ≈15GB, 시간 걸림)

```powershell
ollama pull qwen3.5:9b            # 신세대 주력 (라운드 2 qwen35 베이스)
ollama pull llama3.1:8b           # 언어/독일어 주력 (라운드 2 llama8 베이스)
ollama pull qwen2.5-coder:3b      # 자동완성·오피스 스펙·기존 3B 베이스
ollama pull llama3.2:3b           # 기존 3B 베이스
ollama list                       # 확인 (총 ≈16GB 디스크)
```

## 4. NVIDIA API 401/403 해결

7/3 로그(`logs/router.jsonl`)에 `401 Authorization / Authentication failed`가 반복 — 키가 죽어 있다.

> **403 "Authorization failed"가 나올 때 (2026-07-05 실측 교훈):**
> `GET /models`(카탈로그)가 200이어도 추론 권한 증명이 아니다 — 카탈로그는 인증을 느슨하게 본다.
> 여러 모델(비싼 550B뿐 아니라 저렴한 llama-3.1-8b까지)이 **전부 403**이면 특정 모델 게이트가 아니라
> **키/계정이 추론 자체를 못 하는 것** — 대부분 무료 크레딧 소진이다. build.nvidia.com의
> 계정/사용량 페이지에서 크레딧 잔량을 확인하고, 재발급·충전 후 실제 chat 호출로 재검증한다
> (카탈로그 200으로 판정 금지 — 반드시 `/chat/completions`에 실호출).

1. https://build.nvidia.com 로그인 → API 키 **재발급**
   > 콘솔에 보이는 키 **이름**(예: `NVIDIABuild-Autogen-44`)은 자동 생성된 **라벨일 뿐**이다.
   > 복사할 것은 키 **값**(`nvapi-`로 시작하는 긴 문자열)이고, 그것을 아래 `AI_API_KEY=`에 붙여넣는다.
   > `.env`의 변수명(`AI_API_KEY`)은 우리 쪽 이름이라 콘솔 라벨과 무관 — 바꿀 필요 없다.
2. `.env` 준비: `Copy-Item .env.example .env` 후 `.env`에서 `AI_API_KEY=nvapi-...` 설정
3. 검증: `node server.js` 실행 → 브라우저 트레이너에서 Chacha 질문 1개 →
   `logs/router.jsonl` 마지막 줄에 401이 **없으면** 통과 (PowerShell: `Get-Content logs\router.jsonl -Tail 3`)

## 4.5 ✅ 보류 해제 (2026-07-05 — 키 재발급으로 Nemotron 복귀)

> **해제 경위**: 같은 날 키를 재발급하니 550B 실호출이 다시 성공했다. 한도는 **40 RPM**
> (분당 요청 수 — 매분 리셋). 이전에 콘솔의 "40"을 크레딧 잔량으로 해석했던 것은 오판이었다
> — 새 키로 호출이 성공한 것이 증거다 (정정 기록: `.agents/skills/chacha-process/traces.md`).
> 사용자 결정: "일단 Nemotron으로 학습할 수 있을 때까지 학습시키자."
>
> **재개 절차**: `.env`에서 `AI_ALLOW_REMOTE=1` 복귀 → 아래 5절 재증류 실행.
> 파이프라인에 **RPM 안전판이 내장**되어(호출 간 1.6초 자동 페이싱 + 429 지수 백오프
> 15s→30s→60s, `AI_REMOTE_MIN_INTERVAL_MS`로 조절) 40 RPM 아래로 알아서 긴다 —
> 노트북 라운드2가 12/43 섹션에서 레이트리밋으로 중단됐던 사고의 재발 방지.
> 증류 실측(2026-07-05 1차 시도): 섹션 47개, 550B가 섹션당 **90~100초** → 완주 ≈ **75~90분**
> (이전 "43섹션 ≈ 30~50분" 추정은 과소 — 병목은 페이싱이 아니라 550B 생성 시간).
> 1차 시도는 3번째 섹션의 JSON 잘림으로 중단됐고, 이후 파이프라인에 섹션별 격리+성공분
> 디스크 캐시(`session/fable-learning/distill-sections.json`)가 들어가 **실패해도 같은 명령
> 재실행이면 성공분(각 ~90초)은 다시 사지 않는다.**
>
> **판정 점수 주의**: 라운드2에서 Groq judge가 매긴 qwen35 3.23 / llama8 4.50은
> **Groq 척도**다 — 라운드1의 Nemotron judge 점수(4.13/3.08)와 절대 비교 금지
> (심판이 다르면 척도가 다르다). 주력 모델 교체는 같은 judge로 재평가한 뒤,
> 1주 실사용 피드백(👍👎)까지 보고 결정한다.
>
> 아래 원문은 보류 당시 기록으로 보존한다 (크레딧 소진 시 대응 절차로 여전히 유효).

<details><summary>⏸ 보류 모드 원문 (2026-07-05 오전, 키 재발급 전)</summary>

**결정**: NVIDIA 무료 크레딧 소진(잔여 40으로는 라운드2 증류만 ~35콜이라 중간 고갈 — 반쯤 하다
죽는 게 최악)으로, **라운드2 증류·평가는 8월 입사 후 업무 이메일로 NVIDIA 재가입하고 550B로 실행**한다.
Nemotron이 이미 만든 것(코치 페르소나·chacha-*-fable 모델·라우터 가중치·오피스 LoRA)은 전부
파일로 보존되어 있어 잃는 것 없음.

**보류 중에도 되는 것 (원격 호출 0회):**
- 로컬 코칭(3B/9B) · 문서생성 5종(스펙은 로컬 모델) · RAG 검색 · VS Code 자동완성 · 트레이너 전체
- **신세대 내장(선택)**: 커밋된 라운드1 페르소나를 새 베이스에 넣는 것은 원격이 필요 없다 —
  ```powershell
  node scripts/chacha-learn-fable.js --models=qwen35,llama8 --skip-stage=distill,evaluate,feedback,learn
  ```
  → `chacha-qwen35-fable`·`chacha-llama8-fable` 생성 (라운드2 신규 페르소나는 아니지만 행동 규칙은 탑재)

**안 되는 것 (정직하게)**: 라운드2 신규 페르소나 증류, judge 평가, 리서치 합성, 새 문제세트 생성.

**낭비 방지**: `.env`에 `AI_ALLOW_REMOTE=0` — 죽어있는 원격에 실패 호출을 반복하며 지연을 만들지
않게 원격 후보를 아예 끈다 (8월에 `1`로 복귀). 남은 40크레딧은 비상금(급한 550B 1~2콜)으로 보관.

**8월 재개 절차**: 업무 이메일로 재가입(회사의 외부 서비스 정책 먼저 확인) → 키 발급 →
저렴한 모델 1콜 실검증(위 4절 — 카탈로그 200 아님, chat 실호출) → `AI_ALLOW_REMOTE=1` → 아래 5절.

</details>

## 5. 라운드 2 파이프라인 실행 — 신세대 모델에 행동+작업방식 전부 입히기

맥에서 3B 라운드 1은 이미 **완주**됐다 (평가 nvidia 4.47 / qwen 4.13 / llama 3.08).
윈도우에서는 **라운드 2**를 돈다: 증류 소스가 대폭 확장됐고(fable-5 추가 9섹션 + Claude Code +
claude-design/word/excel/ppt + Perplexity + **GPT-5.5/Codex 캡처** — 복합 학습), 페르소나가
5종(coach/coding/office/design/research)으로 나뉘며, 신세대 베이스(qwen3.5:9b·llama3.1:8b)에 내장된다:

```powershell
node scripts/chacha-learn-fable.js --models=nvidia,qwen35,llama8
```

### 재개 실행 순서 (2026-07-05, 40 RPM 키 기준 권장)

```powershell
# 0) 최신 코드 받기 — 페이싱·교차 심판이 여기 들어있다.
#    NvidiaSkill 통합 세션(smarty-integration-analysis 브랜치)이 커밋을 더 올렸다면
#    그 브랜치가 이 브랜치에 머지됐는지 확인하고 pull (새 스킬은 ② 스킬참고 단계가 자동 수집).
git fetch origin; git pull origin claude/ai-model-progress-check-gj8z49

# 1) (선택·권장) 교차 심판 — .env에 judge 3변수 설정 (Nemotron 전용키/Gemini —
#    docs/chacha-finetune.md "judge 정책", .env.example 예시). 미설정이면 Nemotron 자기채점(⚠ 배지).

# 2) 증류만 먼저 완주 (섹션 × 실측 90~100초 — 라운드2 시점 47섹션 ≈ 75~90분,
#    2026-07-05 라운드3 소스 7종 + escalate + 튜터링 3종(코치 힌트 정책) 추가 후 ~65섹션
#    ≈ 100~120분; 단 캐시 덕에 이미 성공한 섹션은 재과금 없이 스킵되므로 순증분은
#    ~18섹션 ≈ +27~30분)
#    round3 = process-* 스킬(특히 traces.md의 세션별 `교육(→chacha)` 필드) 재증류 라운드.
#    round2 스크립트와 기계적으로 동일하나 강화된 traces를 흡수한다 (self-learning.md 참조).
npm run chacha:learn:round3:distill
#    중간에 실패/중단됐으면 같은 명령을 그냥 재실행 — 성공한 섹션은 캐시로 재사용되고
#    실패분만 재시도한다 (원격 호출도 그만큼 절약).

# 3) 내장→평가→피드백→라우터학습→대시보드 (증류 재사용)
npm run chacha:learn:round3:finish
```

- 나눠 도는 이유: 증류(원격 의존)가 끝까지 성공했는지 먼저 확정하고, 로컬이 오래 걸리는
  평가를 별도 세션으로 분리 — 중간에 죽어도 잃는 범위가 단계 하나로 준다.

### qwen35 재평가 (2026-07-05 라운드2 후속 — thinking 대응 반영판)

라운드2 1차 평가에서 qwen35가 1.57점(13/14 fail, 균일 1점 + 균일 63~69초)을 받았다 —
**모델 열화가 아니라 qwen3.5 thinking 출력이 250토큰 예산을 소진해 빈 답으로 채점된
시스템 결함**으로 진단·수정됨(think:false + <think> 제거 + 한도 400). pull 후:

```powershell
node scripts/chacha-learn-fable.js --models=qwen35 --skip-stage=prepare,skills,distill --fresh-eval
```

- `--fresh-eval`이 없으면 채점 캐시가 1점짜리 이전 결과를 재사용한다 — 반드시 붙일 것.
- ~15~20분 (qwen35 1모델 × 14 fixture). 판정 평균이 llama8(3.75) 수준 이상으로 회복되는지 확인.
- `.env`의 `AI_OLLAMA_MODEL=chacha-qwen35-fable` 전환은 **재평가 숫자 확인 후에만**.
- `--source` 지정 불필요 — get_my_smarty를 저장소 옆에 클론했으면 자동으로 찾는다
  (다른 위치면 `.env`에 `CHACHA_GMS_DIR=경로`).
- 증류(③)는 Nemotron 호출 ~20분(섹션이 늘었다), 로컬 평가는 9B 기준 CPU에서 수십 분.
  끊기면 `--resume`. 진행 로그: 터미널 + `logs/learning_pipeline.jsonl`.
- 기존 3B 모델을 다시 만들 필요는 없다 — 신세대가 주력이 되고 3B는 폴백.

### 완료 검증 체크리스트

| 확인 | 기대 |
|---|---|
| `ollama list` | `chacha-qwen35-fable`, `chacha-llama8-fable` 추가됨 |
| `knowledge/` | `coding_persona_fable.json`·`office_persona_fable.json`·`design_persona_fable.json`·`research_persona_fable.json` 신규 생성 |
| `logs/learning_pipeline.jsonl` 끝부분 | qwen35/llama8 평가가 timeout 없이 점수 기록 |
| `knowledge/router_learning.json` | 갱신됨 (⑦) |
| `out/chacha/learning-dashboard.html` | 모델×단계 타임라인·judge 점수표 (⑧) |

## 5.4 규율 3 훅 (2026-07-05 신설 — pull 후 자동 적용)

`.claude/settings.json` 훅이 이 저장소를 여는 모든 Claude Code 세션에 적용된다:
SessionStart가 `session/<타임스탬프>/` 노트 스켈레톤을 무조건 생성하고, 트레이스를 안 남긴
세션은 SessionEnd가 ⚠️ 스텁을 traces.md에 자동 append 한다 (차단 없음, 스텁은 학습 제외).
**주의**: 규칙·문서가 "업데이트 안 된 것처럼" 보이면 십중팔구 stale checkout이다 —
`git fetch origin; git pull origin main` 먼저 ("없다" 판정은 fetch 이후에만, 규율 1).

## 5.5 라운드 3 — 첫 QLoRA 실행 + 루프 확장 (정본: docs/chacha-round3-plan.md)

**순서 규칙: 3a(QLoRA)를 재증류보다 먼저.** 재증류는 페르소나 rule 텍스트를 바꿔 합성 캐시
(~262콜 ≈ 2~2.5h)를 무효화한다 — 지금 라운드 2가 사 둔 합성분으로 먼저 학습한다.

```powershell
# ── 3a: 첫 가중치 학습 (합성 완주 후) ──────────────────────────────
npm run chacha:self-update -- --snapshot     # v2 스냅샷 + origin 집계 + 시드 46 단언 → 커밋
# Colab: finetune/chacha_qlora_colab.ipynb · TRACK=behavior · 베이스 qwen3-8b (~90분) → GGUF
ollama create chacha-qwen35-fable-ft -f finetune/Modelfile.qwen35-ft
node scripts/chacha-learn-fable.js --models=qwen35,qwen35ft --skip-stage=distill,feedback,learn
node scripts/coach/eval_model.js             # 6/6
node scripts/problemset/eval_model.js        # 4/4
# 같은 런에서 ft ≥ 기존판일 때만 .env 교체 + finetune.md 표 기록. 미달 = 교체 금지.

# ── 3b: 루프 확장 (다음 사이클) ────────────────────────────────────
npm run chacha:learn:round3:distill          # 헤딩 소스 34 — 순증분만 원격콜 (위 2) 참조)
npm run chacha:session:harvest               # session/*/ → 초안 → ⚠️수동 채워 traces.md append
npm run chacha:dataset -- --synthesize --nvidia-evals   # 재합성 ~262 + eval ≤60 (캐시 재개 안전)
npm run chacha:self-update -- --snapshot     # v3 → Colab 2차 → 게이트 → 교체 판단
```

- 게이트 비교는 **같은 런·같은 judge**로만 — 저장된 4.93과 교차 비교 금지.
- 선별 코퍼스 임포트(선택): `npm run chacha:corpus -- md <NvidiaSkill 문서 경로> --slug=이름` 2~3개만.

## 5.6 라운드 4 — 소스 대확장 재증류 (규칙3 교훈 + 스킬 + 데이터역할)

라운드 4는 새 메커니즘이 아니라 **소스가 늘어난 뒤의 재증류 패스**다(round3와 동일 명령).
`round4` 별칭을 쓰거나 `round3:distill`을 그대로 재실행하면 된다 — 내용해시 캐시라 **바뀐/신규 섹션만
원격콜**, 나머지는 즉시 히트.

```powershell
git pull origin main          # v5 소스 + 트레이스 교훈 다이제스트 + PDF 교재가 main에 있어야 함
npm run chacha:learn:round4:distill   # = round3:distill. 신규/변경 섹션만 원격콜
npm run chacha:learn:round4:finish
```

이 패스에서 **새로 증류되는 것**:
- **전 세션 교훈 다이제스트**(`process-traces-lessons`, coach) — 규칙3 `→Chacha 교육` 필드를 **최신 세션까지
  전부** 압축해 페르소나에 넣는다. (기존 `process-traces`는 whole-doc 9000자 클립이라 파일이 커지며
  세션 A~E만 증류됐다 — 이 다이제스트가 그 공백을 메운다. 세션이 늘 때마다 내용해시가 바뀌어 매 라운드 자동 신선.)
- **PDF 추출 방법론 체화**(`pdf-extraction-lesson`, office) — 추출기(main)는 이미 쓰지만, 모델이 "선별→추출→
  검증→보고" 루프를 **행동으로** 익히는 건 이 증류에서. (스캔 PDF OCR용 tesseract 설치는 §9 표 참조 — 이미 문서화됨.)
- v5 확장 소스(리서치·글쓰기·시각화·코딩·스킬·NvidiaSkill 데이터역할) — 해당 PR 머지 후.

재증류가 rule 텍스트를 바꾸면 합성 캐시(~262콜)가 무효화되므로, **QLoRA(3a)를 먼저 끝낸 뒤** 돌린다(§5.5 순서 규칙).

## 5.7 라운드4 후 — judge 고정 · round4 적용 · v5 진행 (2026-07-07)

### ① judge 먼저 고정 (평가를 믿으려면 필수)
round4는 `AI_JUDGE_MODEL=qwen2.5:7b`(로컬 7B)로 채점됐는데, **7B는 9B/8B/550B 출력 채점엔 과박**이라
점수가 짜게 나왔다(round3 후한 judge 4.6점 → round4 4.0점은 모델이 아니라 **judge가 달라서** 생긴 착시 —
docs/chacha-finetune.md "증류 라운드 실행기록"). 파이프라인이 이제 평가 로그에 judge 모델 + ⚠️ 소형/자기
judge 경고를 남긴다. `.env`에서 judge를 **강한 것으로 고정**하라. **가장 똑똑한 건 Nemotron 550B**이고,
우리가 배포하는 로컬 qwen35/llama8을 채점할 땐 자기채점도 아니라 최선이다(nvidia 행만 자기채점 → 무시).
**두 번째 NVIDIA 키(key2)에서** 돌려 평가가 합성과 RPM을 안 나누게 한다 — 단 `AI_JUDGE_MODEL`을
반드시 함께 채워야 키가 분리된다(모델 비면 teacher로 폴백):

```ini
# 권장 A — Nemotron judge, 전용 키(가장 똑똑 + 로컬엔 무편향):
AI_JUDGE_MODEL=nvidia/nemotron-3-ultra-550b-a55b
AI_JUDGE_BASE_URL=https://integrate.api.nvidia.com/v1
AI_JUDGE_API_KEY=<두 번째 NVIDIA 키>
# 권장 B — Gemini 2.5 Flash (모든 행 무편향·크레딧 절약, 단 덜 똑똑):
#   AI_JUDGE_MODEL=gemini-2.5-flash · BASE_URL=.../v1beta/openai · API_KEY=<AI Studio 키>
# 오프라인 고수: AI_JUDGE_MODEL=qwen2.5:14b · BASE_URL=http://localhost:11434/v1 · API_KEY=ollama
```

그런 다음 **round4 페르소나를 그 고정 judge로 재평가**해 배포 판단 숫자를 얻는다(7B 점수 말고):
```powershell
npm run chacha:learn:round4:finish     # 고정 judge로 재채점 (증류 재사용, 평가만)
```

### ② round4 페르소나를 Ollama·서버에 적용 (빠름)
`round4:finish`가 이미 `chacha-qwen35-fable`·`chacha-llama8-fable`(SYSTEM 레이어만, 가중치 불변)을
생성해 뒀다. 서버가 이미 3000 포트를 물고 있으면(`EADDRINUSE`) **그 프로세스부터 종료** 후 `.env` 반영·재시작:
```ini
AI_OLLAMA_MODEL=chacha-qwen35-fable
AI_LLAMA_MODEL=chacha-llama8-fable
AI_PERSONA_FILE=knowledge/coach_persona_fable.json   # round4 재증류판(정직성 가드 반영)
AI_ROUTER_LEARNING=1
```
```powershell
# 기존 서버 종료(포트 3000): Get-Process node | Stop-Process   # 또는 해당 창 Ctrl+C
node server.js
```

### ③ 어제 받은 v4 GGUF(진짜 가중치) 등록 — 선택
SYSTEM 레이어(위 ②)와 **별개**다. QLoRA 가중치를 쓰려면:
```powershell
ollama create chacha-qwen35-fable-ft -f finetune/Modelfile.qwen35-ft
```
등록했으면 `docs/chacha-finetune.md` **QLoRA 실행기록 표** v4 행의 "미회수/미등록"을 실측으로 갱신(규율 8).
단 v4는 v5가 곧 대체하므로 급하지 않으면 건너뛰어도 된다("두 축" 절 — 최신 스냅샷 하나만).

### ④ v5 진행
```powershell
npm run chacha:dataset -- --synthesize        # round4 정직 페르소나로 합성 (진행 중이면 완주)
npm run chacha:self-update -- --snapshot      # → finetune/datasets/v5-<날짜>/
# 노트북 behavior 트랙: 데이터셋 dir만 v5로 → 학습 1회 → 고정 judge로 평가 → 게이트 → GGUF → 등록
```
**끝나면 두 표를 기록**(규율 8): 증류 라운드 표(고정 judge 재평가 숫자) + QLoRA 실행기록 표(v5 학습).

## 5.8 라운드 5 — 문제 저작 규범 최신화 재증류 (concept 카드·시그니처 starter·힌트 1개)

라운드 5도 새 메커니즘이 아니라 **소스가 갱신된 뒤의 재증류 패스**다(round4와 동일 명령). 별칭을
따로 둔 이유는 순서 분리다 — **지금 진행 중인 round4를 먼저 마치고**, 이번 문제 저작 규범 변경은
그 다음 round5로 흡수시켜 진행 중인 round4 결과에 섞이지 않게 한다.

```powershell
git pull origin main          # 문제 저작 규범 갱신(prompts/generate-problemset.md)이 main에 있어야 함
npm run chacha:learn:round5:distill   # = round4:distill. problemset-authoring 신규 섹션만 원격콜
npm run chacha:learn:round5:finish
```

이 패스에서 **새로 증류되는 것**:
- **문제 저작 규범 최신화**(`problemset-authoring`, coach) — 그동안 '힌트 3단 규약·스타터 유출 금지'
  두 섹션만 증류돼 최신 규범이 페르소나에 안 들어가던 갭을 메운다. 추가 3섹션:
  - **정답 은닉 강화 + 힌트 최소화**: starter는 시그니처만, prompt에서 정답 함수명 제거, 힌트 1개.
  - **concept 카드 저작**: 모든 문제에 `{name, summary, example}` — example은 이 문제와 **다른 데이터**로.
  - **검증 파이프라인**: `problems:audit` + `audit:leakage --strict` + `problems:verify`(실제 엔진 실행) +
    채점 불변 대조. 문제를 만들거나 고친 뒤 반드시 통과.
- 근거: 이 규범대로 postgres 26세트(PR #44)·python/r/sql 39세트(claude/hide-answers-py-r-sql)를
  재작성했다. Chacha가 같은 방식으로 문제·concept를 만들도록 배운다.

round4와 마찬가지로 v5 QLoRA 데이터셋은 이 재증류로 갱신된 coach 페르소나를 담는다 — round5 finish
뒤 `dataset --synthesize`를 돌리면 최신 규범이 v5에 반영된다(round5 → v5 순서).

## 6. .env 전환 — 학습된 모델을 실사용에 투입 (단계식, 실측 게이트 통과분만)

**1단계 — 지금 (라운드2 실측 근거 있음):**

```ini
AI_LLAMA_MODEL=chacha-llama8-fable            # 판정 3.75 (라운드1 3.08 대비 개선)
AI_PERSONA_FILE=knowledge/coach_persona_fable.json
AI_ROUTER_LEARNING=1                          # 라운드2 가중치 {nvidia:+2.53, qwen:-1.29, llama:+0.99}
```

**2단계 — qwen35 재평가(5절 `--fresh-eval`) 통과 후에만:**

```ini
AI_OLLAMA_MODEL=chacha-qwen35-fable
AI_OLLAMA_STRONG_MODEL=chacha-qwen35-fable
```

> 1차 평가 1.57은 thinking 출력 결함의 오판정으로 진단·수정됨 — 그래도 숫자 확인 전 전환 금지.
> 재평가 전까지 AI_OLLAMA_MODEL은 현재 값 유지 (베이스 `qwen3.5:9b`도 서버가 페르소나를
> 요청 시 주입하므로 동작한다).

**3단계 — Colab 파인튜닝 게이트 통과 후:** `chacha-*-fable-ft`로 교체 (finetune.md 5~6절).

> 참고: 윈도우 Ollama에는 3B 모델이 없다(세션 D 실측 4종뿐). `AI_OFFICE_MODEL=qwen2.5-coder:3b`를
> 쓰는 문서 생성 기능이 필요하면 먼저 `ollama pull qwen2.5-coder:3b`.

서버 재시작 후 확인:

```powershell
node server.js
# 다른 창에서:
Invoke-RestMethod http://localhost:3000/api/ai/status | ConvertTo-Json -Depth 4
```

`persona` 필드가 로드되어 있고 모델명이 `chacha-*-fable`이면 완료.

## 7. VS Code — Claude 없이 코딩 (Continue + Ollama, **주력**)

> Cursor는 폴백/선택지다 — 킬러 기능(Tab·Agent)이 구독 뒤에 있어 무구독 목표와 충돌.
> 시험하거나 구독을 결정하면 [chacha-cursor-fallback.md](chacha-cursor-fallback.md) 참조.
> `.cursor/rules/chacha.mdc`가 커밋돼 있어 Cursor를 열어도 Chacha 작업방식은 즉시 적용된다.

1. VS Code 확장 설치: **Continue** (+ 저장소 추천: Python, Ruff, ESLint, SQLTools — `.vscode/extensions.json`)
2. `.continue/config.yaml.example`을 Continue 설정으로 복사 (Continue 사이드바 → 설정 → YAML 열기)
3. 사양표대로 모델 교체: `qwen2.5-coder:3b` → **`qwen2.5-coder:7b`** (주력), 학습 모델을 쓰려면 `chacha-qwen-fable`
4. S3 세션 이후에는 코딩 페르소나 `systemMessage`가 example에 반영된다 — 그때 재복사

> 원리는 [free-vscode.md](free-vscode.md) 그대로: 로컬 검사(node --check·Ruff·pytest)가 1차,
> Continue+Ollama가 2차, Chacha/NVIDIA는 필요할 때만.

## 8. 일일 루틴 (학습 루프를 계속 먹이는 것)

1. `node server.js` → 트레이너 사용 (ROADMAP.md의 P1 루틴)
2. Chacha 답변마다 **👍👎 피드백 클릭** — 이것이 라우터 학습 데이터가 된다
3. 주 1회: `npm run chacha:router:learn -- --write` → 라우팅 가중치 갱신 (`AI_ROUTER_LEARNING=1`일 때 적용)
4. 대시보드 재생성: `npm run chacha:learn:dashboard`

## 8.5 진짜 파인튜닝 (Colab QLoRA — 선택이지만 권장)

행동을 가중치에 새겨서 프롬프트 토큰 없이도 지키게 만든다. 전체 절차는
**[chacha-finetune.md](chacha-finetune.md)** — 요약: `npm run chacha:dataset -- --synthesize`
→ `finetune/chacha_qlora_colab.ipynb`를 Colab(T4)에서 실행 → GGUF 다운로드 →
`ollama create` → 비교 평가 → `.env` 전환. 맥의 MLX 절차는 윈도우에서 안 돌아간다 — Colab이 대체 경로다.

## 9. 이미 준비된 기능 (git pull 후 바로 사용)

| 기능 | 윈도우에서 할 일 |
|---|---|
| **문서 생성 5종** (docx/xlsx/pptx/**pdf**/design) | `python -m venv .venv; .venv\Scripts\pip install -r requirements-office.txt` → `npm run office:smoke` (6케이스 그린 — 생성 5 + PDF 재추출 왕복) → 트레이너/CLI에서 "엑셀 만들어줘", "이력서 PDF 만들어줘" |
| **PDF 데이터 추출** (텍스트·표·이미지·OCR) | pip 재설치(위 명령 — pdfplumber·pytesseract 추가됨) → `npm run chacha:office:extract -- 문서.pdf` (QA 요약 + Ollama 가용 시 Chacha 검증 리포트) 또는 `npm run chacha:corpus -- pdf 문서.pdf` (표·이미지 포함 코퍼스 수집). **스캔 PDF만** tesseract 필요: UB-Mannheim 인스톨러(deu+kor 언어팩 체크) — 절차는 `.agents/skills/office-pdf-extract/SKILL.md` |
| **리서치 모드** | `npm run chacha:research -- "질문"` 또는 `POST /api/ai/research` — 출처 표기([L1][W1]) 한국어 리포트, 화이트리스트 fetch(destatis·wiesbaden·govdata 등) |
| **오피스 모델 재교육** | 기존 `chacha-office`(맥 GGUF)를 복사해 쓰거나, chacha-finetune.md의 오피스 트랙으로 Colab 재학습(`chacha-office-2`) → `eval_model.js`로 전/후 비교 |
| **RAG 코퍼스** | 원문은 커밋됨(공식 PDF 3종 추출+시드 문서). **pull 후 1회: `npm run chacha:corpus:index`** (인덱스는 파생 파일이라 미커밋 — 수 초). 확장: `npm run chacha:corpus -- add <공식문서 URL>` (화이트리스트만) — 시드 문서(corpus/seed-*.md)는 공식 원문으로 교체 권장. 검색 테스트: `npm run chacha:corpus -- search "질의"` |
| **Actor-Critic 코드 검증** | `npm run chacha:critic -- <파일>` — 실제 검사(문법·린터)→Nemotron 비평→수정→재검사. 원본은 `--write` 없이 절대 안 건드림 |
| **아키텍트 모드** | 파이프라인 설계·최적화 질문에 `mode:"architect"` — Big-O·인덱스 근거 설명 강제 |
| **실데이터 조회 (read-only)** | `.env`에 `AI_DATA_DB=postgis_demo` (프로젝트 실측 이름 — 지리데이터; postgres-advanced는 `dbadv`, 모르면 `npm run chacha:data -- dbs`) → `npm run chacha:data -- tables` / `-- --sql "SELECT ..."` / `-- "자연어 질문"`(Ollama 필요) 또는 `POST /api/ai/data`. Chacha가 추측 대신 **방금 조회한 결과**로 답한다. 안전 2중: SELECT/WITH만 + DB층 read-only 강제(setval 우회 시도까지 거부 — 컨테이너 실측). 쓰기 영구 미지원 |
| **실데이터 코칭 (mode:"data")** | 트레이너/`POST /api/ai/help`에서 `mode:"data"` — 질문이면 로컬 모델이 SQL 생성→실행→결과 근거로 코칭, **body.sql로 내 답안을 보내면 실행 결과를 보고 채점 코칭**(정답 비노출 사다리 유지). 모델 실패 시에도 조회 결과는 보존 반환. dbadv 셋업: `& "C:\...\createdb.exe" -U postgres dbadv` 후 `projects/postgres-advanced/run.sh`의 SQL 7종 로드 (PG16에서 7/7 검증됨 — 컨테이너 실측) |
| **교차 심판** | `.env`에 `AI_JUDGE_MODEL`+BASE_URL+API_KEY 추가 후 평가 재실행(judge 정책: Nemotron 전용키/Gemini — finetune.md). 자기채점 ⚠ 제거 |

**폰트 메모:** PDF·PPT 생성은 맑은 고딕(`C:\Windows\Fonts\malgun.ttf`)을 임베드하도록 구현된다 —
한국어와 독일어 움라우트(ä·ö·ü·ß)가 동시에 깨지지 않는 조합. 별도 설치 불필요.

**메모리 메모:** 파이프라인 실행 중에는 브라우저 등 큰 앱을 닫는다(맥에서의 교훈).
18GB면 7B 2개를 번갈아 로드해도 여유가 있지만, 14B 실험 시에는 다른 앱을 정리할 것.
