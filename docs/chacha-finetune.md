# Chacha 진짜 파인튜닝 — Colab QLoRA 트랙

> **정직성 고지**: 파인튜닝이 바꾸는 것은 **행동·형식 순종도**다 — 프롬프트 토큰 없이도
> 규칙(정답 비노출 사다리, 담백한 톤, 정직한 한계 고지, 스펙 JSON 형식)을 지키게 된다.
> 지식·추론 능력은 늘지 않으며, 결과물이 Fable 5가 되는 것도 아니다.
> **Nemotron(원격 NIM)은 파인튜닝이 물리적으로 불가능** — 페르소나 주입만 적용된다.
> 윈도우 노트북(CPU)에서는 QLoRA가 비현실적이고, 맥의 MLX 절차(office-lora-notes.md)는
> 애플 실리콘 전용이라 윈도우에서 못 쓴다 → **무료 Colab T4가 유일한 현실적 경로**다.

## 두 개의 데이터셋, 하나의 노트북

| 데이터셋 | 만드는 법 | 가르치는 것 | 결과 모델 |
|---|---|---|---|
| **행동 SFT** | `npm run chacha:dataset` (시드만) / `npm run chacha:dataset -- --synthesize` (Nemotron 합성 포함, `.env` 키 필요) | Fable 5 행동+작업방식 (코칭 사다리·정직성·서식 절제·문서/리서치 습관) | `chacha-qwen35-fable-ft`, `chacha-llama8-fable-ft` |
| **오피스 스펙 SFT** | `.venv` 파이썬으로 `scripts/office/make_training_data.py --per-combo 32` | 4종 문서 스펙 JSON을 예시 없이 1차에 유효 출력 | `chacha-office-2` |

행동 SFT 구성: 수작업 시드 31건(`finetune/seed_dataset.jsonl`, 커밋됨) + Nemotron 합성
(페르소나 규칙 33개+ × 규칙당 4건, 자기평가 4점 미만 컷) + 실사용 👍 피드백 질문 재답변.
모든 예시의 system은 한 문장으로 고정되고, assistant가 Claude를 자칭하는 예시는 빌더가 걸러낸다.

## 절차 (윈도우 ↔ Colab)

1. **데이터셋 생성 (윈도우)**
   ```powershell
   npm run chacha:dataset -- --synthesize     # → out/finetune/chacha_sft.{train,val}.jsonl
   # 오피스 재학습도 하려면:
   .venv\Scripts\python scripts/office/make_training_data.py --per-combo 32   # → out/office/train/
   ```
2. **Colab**: `finetune/chacha_qlora_colab.ipynb`를 [colab.research.google.com](https://colab.research.google.com)에 업로드
   → 런타임 **T4 GPU** → 설정 셀에서 `MODEL_CHOICE`/`OUTPUT_NAME` 선택 → 셀 순서대로 실행.
   - 행동 SFT: `qwen3.5-9b` → `chacha-qwen35-fable-ft`, `llama3.1-8b` → `chacha-llama8-fable-ft` (2회 실행)
   - 오피스: `qwen2.5-coder-3b` → `chacha-office-2`
   - T4에서 회당 약 30~90분. GGUF는 Google Drive로 저장하는 것이 안전(≈2~6GB).
3. **GGUF 배치 (윈도우)**: 내려받은 `*.gguf`를 `finetune/` 폴더에 둔다.
4. **Ollama 등록**
   ```powershell
   ollama create chacha-qwen35-fable-ft -f finetune/Modelfile.qwen35-ft
   ollama create chacha-llama8-fable-ft -f finetune/Modelfile.llama8-ft
   ollama create chacha-office-2        -f finetune/Modelfile.office2
   ```
5. **비교 평가 — 숫자로 확인하고 나서 전환한다**
   ```powershell
   # 행동: SYSTEM판 vs 파인튜닝판 (fixture 판정 평균 비교)
   node scripts/chacha-learn-fable.js --models=qwen35,qwen35ft --skip-stage=distill,feedback,learn
   node scripts/chacha-learn-fable.js --models=llama8,llama8ft --skip-stage=distill,feedback,learn
   # 오피스: 1차 성공률/시간 비교 (held-out 20건)
   $env:AI_OFFICE_MODEL="chacha-office-2"; node scripts/office/eval_model.js
   ```
6. **.env 전환 (판정 평균이 SYSTEM판 이상일 때만)**
   ```ini
   AI_OLLAMA_MODEL=chacha-qwen35-fable-ft
   AI_LLAMA_MODEL=chacha-llama8-fable-ft
   AI_OFFICE_MODEL=chacha-office-2
   ```

## 알려진 함정

- **qwen3.5 GGUF 변환**: Qwen3.5는 멀티모달 계열이라 unsloth 로드/llama.cpp 변환이 막힐 수 있다.
  노트북이 후보 ID를 순서대로 시도하고, 막히면 `qwen3-8b`(텍스트 전용, 변환 검증됨) 폴백을 안내한다 —
  이 경우 산출물 이름은 그대로 두되 실제 베이스가 무엇인지 아래 기록 표에 남길 것.
- **Colab 무료 티어**: 세션 최대 수 시간·유휴 끊김. 학습 90분 + 변환이면 충분하지만
  브라우저 탭을 유지하고, 끊겼으면 처음부터 재실행(체크포인트 없음 — 데이터가 작아 감내 가능).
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

데이터셋 열에는 스냅샷 버전을 적는다 (`npm run chacha:self-update -- --snapshot` →
`finetune/datasets/v<N>-<날짜>/`, sha256 manifest 포함) — 데이터셋↔모델 1:1 추적과
롤백(이전 모델명 원복)의 근거다. 재학습 주기·트리거는 [chacha-self-learning.md](chacha-self-learning.md).

| 날짜 | 데이터셋 (스냅샷 버전) | 베이스(실제) | 산출물 | val loss | 판정 평균 (SYSTEM판 → FT판) |
|---|---|---|---|---|---|
| _(아직 없음)_ | | | | | |
