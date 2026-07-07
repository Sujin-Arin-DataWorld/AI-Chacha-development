# Chacha 업그레이드 파이프라인 지도 (명령·스크립트·파일)

> **왜 있나**: "지금 하는 게 학습이야? 데이터셋이야?"가 반복 혼동돼서, 각 단계의 **명령·스크립트·읽고
> 쓰는 파일·이게 학습인가**를 한 장에 정리한다. 수치·경로는 코드 실측(2026-07-07).
> **핵심 한 줄**: "진짜 학습(가중치)"은 **노트북 QLoRA(E단계) 하나뿐**이다. 나머지 A~D는 전부 그
> 재료(페르소나·데이터셋)를 만들고 저장하는 **준비**다. `chacha:self-update`도 `chacha:dataset`도 학습이 아니다.

## 흐름 한눈에

```
소스 ─A(증류)→ 페르소나규칙 ─C(데이터셋)→ SFT데이터 ─D(스냅샷)→ v5폴더 ─E(노트북 QLoRA)→ GGUF ─F→ Ollama
                   │                                                        ▲
                   └─B(평가·라우터: 페르소나 검증) ──────────────────────────┘
                                                        여기(E)서만 "진짜 학습(가중치)"
```

**두 축을 구분** (docs/chacha-finetune.md "두 축" 절):
- **증류 라운드** `round2·3·4` = A·B. 페르소나(프롬프트) 만들고 평가. 소스가 늘면 재증류.
- **QLoRA 스냅샷** `v1~v5` = C·D·E. 학습 데이터셋 만들고 저장하고 가중치 학습. 각 v는 독립·직전의 superset.

## 단계별 표

| # | 단계 | 명령 | 스크립트 | 읽는 것 | 쓰는 것 | 학습? |
|---|---|---|---|---|---|---|
| **A** | **증류** (페르소나 생성) | `npm run chacha:learn:round4:distill` | `scripts/chacha-learn-fable.js`<br>`--skip-stage=embed,evaluate,feedback,learn` | 63개 소스(`claude-fable-5.md`·`NvidiaSkill/`·`.agents/skills/chacha-process/`·`traces.md`…) | `knowledge/*_persona_fable.json`(coach/coding/office/design/research) | ❌ 프롬프트 만들기 |
| **B** | **평가+라우터** (페르소나 채점·Ollama SYSTEM 등록) | `npm run chacha:learn:round4:finish` | `scripts/chacha-learn-fable.js`<br>`--skip-stage=prepare,skills,distill` | 페르소나·`eval/fable_behavior_fixtures.json` | `logs/router_feedback.jsonl`·`knowledge/router_learning.json`·Ollama `chacha-*-fable`(SYSTEM 레이어만, 가중치 불변) | ❌ 프롬프트 평가 |
| **C** | **데이터셋 빌드** (SFT 학습**데이터** 합성) | `npm run chacha:dataset -- --synthesize` | `scripts/chacha-build-dataset.js` | 페르소나 규칙·`finetune/seed_dataset.jsonl`·`knowledge/exemplars.json`·`traces.md` | `out/finetune/chacha_sft.{train,val}.jsonl`<br>캐시 `session/finetune/synthesis-cache.json` | ❌ 학습**데이터** 만들기 |
| **D** | **스냅샷** (데이터셋 버전 저장) | `npm run chacha:self-update -- --snapshot` | `scripts/chacha-self-update.js` | `out/finetune/*.jsonl` | `finetune/datasets/v<N>-<날짜>/`(train·val·`manifest.json`) | ❌ 저장만 |
| **E** | **QLoRA 학습** 🔥 | 노트북(Colab/Kaggle) | `finetune/chacha_qlora_colab.ipynb`·`_kaggle.ipynb` | `finetune/datasets/v<N>-<날짜>/*.jsonl` | GGUF 파일(로컬·`.gitignore`) | ✅ **진짜 가중치 학습, GPU 필요** |
| **F** | **배포** (Ollama 등록) | `ollama create chacha-*-fable-ft -f finetune/Modelfile.*` + `.env` | — | GGUF | Ollama `chacha-*-fable-ft`·`.env`(`AI_OLLAMA_MODEL`) | — |

## 명령별 "학습 여부" 오해 방지

- `chacha:dataset --synthesize` = **학습 아님**. 페르소나 규칙 × 예시를 Nemotron이 합성해 **학습할 데이터**를 만든다. (규칙 수는 페르소나 풀 크기라 헤더의 "581개"는 `--max`와 무관하게 고정. 실제로는 `--max`(기본 1200)에서 멈춘다.)
- `chacha:self-update --snapshot` = **학습 아님**. C의 출력을 `finetune/datasets/v<N>/`로 복사·버전관리만. (`--snapshot` 없이 쓰면 주간 오프라인 정비: exemplar·인덱스·피드백 통계·라우터 프리뷰 — 전부 dry-run, 가중치 미변경.)
- `chacha:learn:*:finish` = **가중치 학습 아님**. 페르소나를 SYSTEM 프롬프트로 주입한 모델을 fixture로 **평가**하고 라우터 가중치만 갱신. Ollama `chacha-*-fable`은 베이스+SYSTEM(가중치 복사 없음).
- **오직 노트북 QLoRA(E)만** 베이스 모델 가중치를 실제로 바꾼다 → GGUF.

## 판정(평가)의 judge — 반드시 고정·기록

B·finish의 fixture 평가 점수는 **judge 모델에 종속**된다. judge가 다르면 라운드 비교가 무의미(round3=후한 judge 4.6 vs round4=qwen2.5:7b 4.0은 judge 착시). 정책: **judge 고정 + 같은 judge로만 비교 + 소형(<14B)/자기 judge 금지**. 이 셋업 선택 = NVIDIA judge(`meta/llama-3.3-70b-instruct` 또는 Nemotron)를 **전용 키**에서 (Gemini 무료는 하루 20콜이라 풀 평가 42콜 불가). 상세: docs/chacha-finetune.md "judge 정책". 파이프라인이 평가 로그에 judge를 남긴다(규율 8).

## 전형적 한 사이클 (지금 v5 기준)

```powershell
# A) 소스 늘렸으면 재증류 (페르소나 새로 생성)
npm run chacha:learn:round4:distill
# B) 페르소나 평가 + 라우터 + Ollama SYSTEM 등록 (judge 고정 상태에서)
npm run chacha:learn:round4:finish
# C) 학습 데이터셋 합성
npm run chacha:dataset -- --synthesize
# D) 데이터셋 v5로 저장
npm run chacha:self-update -- --snapshot        # → finetune/datasets/v5-<날짜>/
# E) 노트북에서 v5 QLoRA 학습 → GGUF (진짜 학습)
# F) ollama create ...-ft + .env → 실사용
```

기록(규율 8): E 학습을 돌리면 `docs/chacha-finetune.md`의 **QLoRA 실행기록 표**에, 라운드 평가를 돌리면
**증류 라운드 실행기록 표**에 실측(judge 포함)으로 남긴다.
