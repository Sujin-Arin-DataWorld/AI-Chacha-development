# Chacha Office LoRA 파인튜닝 노트

로컬(M2/8GB)에서 실제 실행한 파인튜닝 기록과 재학습 절차.

## 무엇을 학습했나 (정직한 요약)

- 목표: `qwen2.5-coder:3b`가 **예시(one-shot) 없이도** 4종 문서 스펙 JSON을
  1차 시도에 유효하게 출력하도록 포맷/스키마/언어(한·독·영) 일관성 개선.
- 새 지식 주입이 아니다. 문서 생성 "능력"은 스킬 카드 + Python 빌더가 담당하고,
  파인튜닝은 JSON 형식 순종도만 올린다.

## 실행한 절차

```bash
# 1) 학습 데이터 (12조합 × 32 = 384쌍, 전부 pydantic 검증 통과)
.venv/bin/python scripts/office/make_training_data.py --per-combo 32

# 2) LoRA 학습 (MLX, 4-bit QLoRA)
.venv/bin/python -m mlx_lm lora \
  --model mlx-community/Qwen2.5-Coder-3B-Instruct-4bit \
  --train --data out/office/train \
  --batch-size 1 --num-layers 8 --iters 600 \
  --max-seq-length 1024 --grad-checkpoint \
  --adapter-path out/office/adapters/chacha-office

# 3) 어댑터 병합 + 역양자화 (GGUF 변환을 위해 bf16으로)
.venv/bin/python -m mlx_lm fuse \
  --model mlx-community/Qwen2.5-Coder-3B-Instruct-4bit \
  --adapter-path out/office/adapters/chacha-office \
  --save-path out/office/fused-chacha-office --de-quantize

# 4) GGUF 변환 (Q8_0 직행 — llama-quantize 빌드 불필요)
.venv/bin/python /Users/sujinpark/Developer/llama.cpp/convert_hf_to_gguf.py \
  out/office/fused-chacha-office --outfile out/office/chacha-office-q8_0.gguf --outtype q8_0

# 5) Ollama 등록
ollama create chacha-office -f out/office/Modelfile
# Modelfile: FROM ./chacha-office-q8_0.gguf + qwen2.5 chat 템플릿

# 6) 전/후 비교 평가 (held-out 20건)
node scripts/office/eval_model.js
```

## 결과 (2026-07-04 실측)

- 학습: 600 iters, 약 55분(M2/8GB, 피크 메모리 2.85GB).
  val loss **2.403 → 0.059**, 최종 train loss 0.063. 어댑터 13MB.
- held-out 20건(4타입×5, 한/독/영 혼합, 학습에 없는 표현) 비교:

| 모델 | 1차 성공 | 수리 후 성공 | 최종 성공 | 평균 시간 |
| --- | --- | --- | --- | --- |
| qwen2.5-coder:3b (base, 예시 포함 프롬프트) | 19/20 (95%) | 0 | 19/20 (95%) | 32.3s |
| **chacha-office** (tuned, 예시 없는 프롬프트) | 19/20 (95%) | 1 | **20/20 (100%)** | **21.2s** |

- 게이트 통과(1차 유효율 base 이상 + 최종 성공률 우위) → `.env`에
  `AI_OFFICE_MODEL=chacha-office` 기본 전환 완료.
- 속도 이점의 원인: 튜닝 모델은 one-shot 예시가 필요 없어 프롬프트가 ~60% 짧다.

## 주의사항 (이 환경 특유)

- **transformers <5 필수**: mlx-lm 0.31.3은 transformers 5.x와 비호환
  (`AutoTokenizer.register` 시그니처 변경). `pip install 'transformers<5'`.
- **`.venv/bin/pip` 쓰지 말 것**: 이 venv는 pip가 3.14 트리에 연결된 혼종.
  반드시 `.venv/bin/python -m pip`로 설치해야 3.12 site-packages에 들어간다.
- 학습 전 `ollama stop`으로 모델 언로드 (8GB RAM 공유).
- 디스크: 모델 1.7GB + 역양자화 6.2GB + GGUF 3.3GB — 여유 10GB 이상 확보.

## 재학습 (데이터가 쌓인 뒤)

1. 실사용에서 쌓인 `(요청, 검증된 스펙)` 쌍: `out/office/*.spec.json`
   (성공 스펙) + `.raw.txt`(실패 원본, 교정 후 사용).
2. 좋은 쌍을 `make_training_data.py` 출력에 합치거나 별도 JSONL로 추가.
3. 위 2)~6) 반복. `--resume-adapter-file`로 기존 어댑터에서 이어 학습 가능.
4. 품질 게이트: `node scripts/office/eval_model.js` 1차 유효율이 이전 어댑터 이상일 때만 교체.

## 윈도우에서의 재학습 (2026-07-04 추가)

위 절차는 **MLX = 애플 실리콘 전용**이라 윈도우에서 돌아가지 않는다. 윈도우 사용 시 선택지:

1. **맥 GGUF 재사용 (권장, 베이스 동일할 때)**: 맥의 `out/office/chacha-office-q8_0.gguf`를
   복사해 윈도우 Ollama에 그대로 `ollama create chacha-office` — 재학습 불필요.
2. **Colab QLoRA 재학습 (베이스를 바꾸거나 데이터를 늘릴 때)**: 같은 학습 데이터
   (`make_training_data.py` 산출물)를 `finetune/chacha_qlora_colab.ipynb`로 학습 →
   `ollama create chacha-office-2 -f finetune/Modelfile.office2` → `eval_model.js`로 전/후 비교.
   전체 절차: [chacha-finetune.md](chacha-finetune.md).
