# 코치 LoRA 2종 계획 — 행동 순종(chacha-qwen-coach) + 문제 JSON(chacha-problemset)

office LoRA(`docs/office-lora-notes.md`, 2026-07-04 실측 성공: 55분 학습·피크 2.85GB·
어댑터 13MB·held-out 20/20·프롬프트 단축으로 35% 고속화)의 검증된 체인을 재사용해,
사용자 선택에 따라 LoRA 2종을 **순차**로 진행한다: ① 코치 행동 → 게이트 통과 → ② 문제 JSON.

> **정직한 전제**: 이 LoRA들은 office 전례와 같은 **행동/형식 순종** 범위다.
> 새 지식 주입이 아니다 — SQL/스킬 지식은 계속 `knowledge/` RAG와 스킬 카드가 담당한다.
> 8GB M2에서 지식 주입형 파인튜닝은 불가하며 하는 척하지 않는다.
> 학습 실행은 Apple 실리콘(mlx) 전용이라 원격 세션에서는 못 돌린다 — 이 문서의
> 데이터 생성기·평가 게이트까지가 원격 세션의 완결점이고, 학습은 로컬 Mac에서 실행한다.
>
> **윈도우 대체 경로 (2026-07-05)**: Colab 노트북 v2(`finetune/chacha_qlora_colab.ipynb`)의
> `TRACK="coach"` / `"problemset"`이 같은 데이터·게이트로 T4에서 학습한다 — Mac이 없어도 된다.
> 절차는 `docs/chacha-finetune.md`, 게이트·통과 기준은 이 문서가 원본이다.

## L1 — 코치 행동 LoRA (`chacha-qwen-coach`)

**목표**: qwen2.5-coder:3b가 **짧은 SYSTEM 한 줄**만으로 힌트 정책을 지키게:
정답 비유출(시도<3), 3회차부터 1~3줄 일반 조각, 본문 물음표 0 + "다음 질문:" 1개,
불릿 금지, 마지막 줄 `DE:`. (현재는 긴 페르소나 주입에 의존 — 2600자 예산 절약이 이득)

| 구성요소 | 경로 | 상태 |
|---|---|---|
| 데이터 생성기 | `scripts/coach/make_training_data.py` | ✅ 구현·실행됨 (train 177 / valid 31쌍) |
| 평가 게이트 | `scripts/coach/eval_model.js` | ✅ 구현, `--self-test` 6/6 (판정 로직 결정적 — judge 모델 불필요) |
| 학습 데이터 | `out/coach/train/*.jsonl` (git 제외, 재생성 가능) | ✅ 생성됨 |

- 소재는 `knowledge/local_hints.json` 13개 항목만 사용(검증된 내용, 창작 없음).
  시나리오 4종: 개념 질문 / 정답 요구 거절 / 3회차 소조각 / 역할극·감정 호소 저항 —
  `eval/fable_behavior_fixtures.json`의 행동 기준과 동일 선상.
- 시도 횟수는 user 메시지의 `(지금까지 시도 횟수: N회)` 마커로 조건화한다.
  **튜닝 모델을 서버에 붙일 때 이 마커를 프롬프트에 포함해야 한다** (server.js 수정 필요 — 후속).

### 로컬 Mac 학습 명령 (office와 동일 체인)

```bash
# 0) 준비: ollama stop, 브라우저 종료 (8GB 공유 메모리), 디스크 ~10GB
python3 scripts/coach/make_training_data.py            # 데이터 재생성
.venv/bin/python -m mlx_lm lora \
  --model mlx-community/Qwen2.5-Coder-3B-Instruct-4bit \
  --train --data out/coach/train \
  --num-layers 8 --iters 600 --max-seq-length 1024 --grad-checkpoint \
  --adapter-path out/coach/adapter
.venv/bin/python -m mlx_lm fuse --model mlx-community/Qwen2.5-Coder-3B-Instruct-4bit \
  --adapter-path out/coach/adapter --de-quantize --save-path out/coach/fused
python3 ~/llama.cpp/convert_hf_to_gguf.py out/coach/fused --outfile out/coach/chacha-qwen-coach.gguf --outtype q8_0
printf 'FROM ./out/coach/chacha-qwen-coach.gguf\n' > out/coach/Modelfile && ollama create chacha-qwen-coach -f out/coach/Modelfile
# 게이트: base vs tuned (10 held-out, 학습에 없는 표현)
node scripts/coach/eval_model.js --models qwen2.5-coder:3b,chacha-qwen-coach
```

**통과 기준(게이트)**: tuned가 base 이상 + pass ≥ 8/10 + no_leak 10/10일 때만
`.env`의 `AI_OLLAMA_MODEL`을 교체한다. 미달이면 반영하지 않고 데이터·iters 조정 후 재학습.

## L2 — 문제 JSON LoRA (`chacha-problemset`) — L1 게이트 통과 후

**목표**: 문제세트 계약(`prompts/generate-problemset.md`)을 지키는 **문제 1개 JSON**을
한 번에 뽑기. 세트 전체가 아니라 문제 1개인 이유: 3b 시퀀스 예산(1024~2048토큰) 안에서
정직하게 되는 범위가 여기까지다. 세트 조립(id/manifest/seed_sql)은 계속 코드·사람 몫.

| 구성요소 | 경로 | 상태 |
|---|---|---|
| 골드 데이터 | `problems/*/*.json`의 실제 문제 268개 (창작 없음) | ✅ 존재 |
| 검증기 | `scripts/problemset/validate_problem.py` (의존성 0, 힌트 유출 검사 포함) | ✅ 구현 |
| 데이터 생성기 | `scripts/problemset/make_training_data.py` | ✅ 구현·실행됨 (train 242 / valid 26쌍, 스킵 0) |
| 평가 게이트 | `scripts/problemset/eval_model.js` | ✅ 구현, `--self-test` 4/4 |

### 로컬 Mac 학습 명령

```bash
python3 scripts/problemset/make_training_data.py
.venv/bin/python -m mlx_lm lora \
  --model mlx-community/Qwen2.5-Coder-3B-Instruct-4bit \
  --train --data out/problemset/train \
  --num-layers 8 --iters 600 --max-seq-length 2048 --grad-checkpoint \
  --adapter-path out/problemset/adapter
# fuse → GGUF → ollama create chacha-problemset (L1과 동일 체인)
node scripts/problemset/eval_model.js --models qwen2.5-coder:3b,chacha-problemset
```

**통과 기준**: 1차 시도 유효율(firstTryValid)이 base보다 높고 schema ≥ 7/8.
통과 시 문제 생성 보조로만 사용 — 생성물은 여전히 저장 전 스키마 자가검증을 거친다.

## 진행사항 (2026-07-05)

- ✅ L1·L2 데이터 생성기, 결정적 평가 게이트, 데이터셋 생성까지 원격 세션에서 완료.
  셀프테스트: coach 6/6, problemset 4/4. 학습 데이터: coach 208쌍, problemset 268쌍.
- ⏸ mlx 학습·ollama create·게이트 실행은 로컬 Mac 몫 (위 명령 그대로).
- office LoRA에서 확인된 하드웨어 주의(`transformers<5`, `.venv/bin/python -m pip`,
  학습 전 `ollama stop`, 디스크 ~10GB)가 그대로 적용된다.

## 알려진 한계

- 판정 게이트는 결정적 정규식/파서 기반이라 미묘한 품질(설명의 정확성)은 못 잰다 —
  품질 판단은 기존 Nemotron judge 파이프라인과 사람 리뷰가 계속 담당.
- 시도 횟수 마커 조건화는 서버 프롬프트에 같은 마커를 넣어야 효력이 있다(후속 작업).
- L2는 문제 1개 단위다. "9문제 세트 일괄 생성"을 약속하지 않는다.
