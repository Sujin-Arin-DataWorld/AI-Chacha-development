# 라운드 3 계획 — 첫 QLoRA 실행 + 세션 기록의 학습 편입 + 소스 확장

> **정직성 고지**: 라운드 3은 도메인 품질(SQL·pandas·오피스·코칭)과 행동 순종을 키운다 —
> 전역 추론 능력이 아니다 (finetune.md 고지 참조). 아래 수치는 2026-07-05 컨테이너 세션 실측.
> 작성 세션 브랜치: `claude/chacha-round3-planning-pxd0z5`.

## 왜 (배경)

- 라운드 2 시점 최강 Chacha는 SYSTEM-페르소나 방식 `chacha-qwen35-fable`(judge 4.93, 같은 런 비교).
- **QLoRA(진짜 가중치 학습)는 실행 0회** — 노트북 v2·스냅샷 체계·게이트가 전부 준비돼 있고
  한 번도 안 돌았다 (finetune.md 실행 기록 표 참조). 이것이 "더 똑똑해지기"의 최대 미개척 지렛대다.
- `session/<타임스탬프>/` 세션 노트는 어떤 학습 경로에도 연결돼 있지 않았다 → 이번에 이중 경로로 배선.
- NvidiaSkill eval 케이스(skills-lock 18스킬에서 **실측 84건**, 라운드로빈 60건)와 get_my_smarty
  튜터링 3종(코치 힌트 정책 직결)이 미소비 상태였다 → 이번에 배선.

## 라운드 3 = 3a + 3b (순서가 핵심)

**재증류는 페르소나 rule 텍스트를 바꿔 합성 캐시 키(`rule.id:sha1(rule.ko):perRule`)를 무효화한다
(~262콜 ≈ 2~2.5h 재구매). 따라서 3a(지금 산 데이터로 첫 QLoRA)를 재증류보다 먼저 한다.**

### 3a — 첫 가중치 학습 (윈도우+Colab, 코드 변경 없음)

1. 라운드 2 `chacha:dataset -- --synthesize` 완주 확인 (중단됐어도 같은 명령 재실행 — 캐시 재개).
2. `npm run chacha:self-update -- --snapshot` → `finetune/datasets/v2-<날짜>/` 커밋.
   (스냅샷이 manifest에 origin별 건수 + 시드 46 전량 포함을 단언한다 — 미달 시 스냅샷 중단.)
3. Colab T4: `finetune/chacha_qlora_colab.ipynb`, `TRACK=behavior`, 베이스 `qwen3-8b`
   (Qwen3.5-9B 아님 — 알려진 함정) → 어댑터 저장 → 게이트 셀 → GGUF (~90분).
4. 윈도우: `ollama create chacha-qwen35-fable-ft -f finetune/Modelfile.qwen35-ft` → 게이트:
   ```powershell
   node scripts/chacha-learn-fable.js --models=qwen35,qwen35ft --skip-stage=distill,feedback,learn
   node scripts/coach/eval_model.js        # 결정적 6/6
   node scripts/problemset/eval_model.js   # 결정적 4/4
   ```
   **같은 런·같은 judge 비교만 유효** — 저장된 4.93 숫자와 교차 비교 금지 (judge 척도 드리프트).
5. ft ≥ 기존판일 때만 `.env` 교체 + finetune.md 실행 기록 표에 1행 (v2↔모델 1:1).
   게이트 미달 = 교체 금지, 데이터만 보존 — 그것이 시스템이 작동하는 것이다 (망각 방지 규칙 3).
6. (선택) `MODEL_CHOICE=llama3.1-8b`로 2차 트랙 (+90분).

### 3b — 루프 확장 (이 세션에서 배선 완료 → 윈도우에서 다음 사이클 실행)

윈도우 실행 순서 (캐시 경제학 — ①과 ③ 사이에 재증류를 끼우지 말 것):

1. `npm run chacha:learn:round3:distill` (#14 신설 진입점) — 헤딩 소스 **34개** (라운드3 기배선 7종 ~13섹션 + escalate 1 +
   신규 튜터링 3종 4섹션: openai-study-learn 전문 1 · gemini-guided-learning 레벨1 블록 2 ·
   grok-homework-helper 1, 전부 coach 타깃). 기증류분은 캐시로 0분, 순증분 ≈ 25~30분.
2. 세션 수확: `npm run chacha:session:harvest` → `out/chacha/session-harvest/draft-traces.md`
   검토, ⚠️수동 필드(사고·모델·→Chacha 교육) 채워서 traces.md에 append.
3. `npm run chacha:dataset -- --synthesize --nvidia-evals` — 페르소나 재합성 ~262콜(≈2~2.5h)
   + nvidia eval ≤60콜(≈20~40분) + 피드백 질문. 전부 성공 즉시 저장 캐시로 재개 안전.
4. 스냅샷 v3 → Colab QLoRA 2차 → 게이트(3a 승자와 같은 런 비교) → 교체 판단 → 표 기록.

### 명시적 보류 (이번 라운드에 안 하는 것)

- get_my_smarty 플래그십 덤프 4종(opus-4.8/4.7/4.6·sonnet-4.6) 증류 — 코치 페르소나 2400자
  예산 포화, sonnet-5 미중복 태그는 이미 배선됨. 다음 라운드 후보.
- 신규 judge fixture 추가 — 첫 교체 판단까지 4.93 비교성 동결.
- NvidiaSkill references 791파일 대량 코퍼스화 — 엄선 2~3개만 `chacha:corpus md <경로>`로
  (예: cudf pandas 마이그레이션, rag-eval 지표 문서).
- Anthropic/Official 시계열 13파일 — 행동 중복이 커서 보류.

## 세션 기록 → 학습 이중 경로 (이번 세션 신규 배선)

```
session/<YYYYMMDD_HHMMSS>/          chacha:session:harvest        사람 검토·보완
(session_state·timeline·        →  out/chacha/session-harvest/ →  (⚠️수동 필드 채움)
 files·handoff — 스킬 산출)         draft-traces.md                     │
                                                                        ▼ append
                                              .agents/skills/chacha-process/traces.md
                                              (append-only, 3필드 필수 — CLAUDE.md 규율 3)
                                                       │                    │
                              ①증류: process-traces 소스 ▼        ②결정적 SFT ▼ (trace-sft.js)
                              coding 페르소나 → 규칙 → 합성       origin trace-process (unit/lesson)
```

- 경로 ①은 기존 파이프라인 그대로 (traces.md는 원래 증류 소스).
- 경로 ②는 **3필드(모델/해결·검증·코딩/→Chacha 교육 — 표기 3형 `→Chacha 교육`/`→chacha 교육`/`교육(→chacha)` 전부 인식)가
  채워지고 ⚠️가 없는 세션 블록만** 변환 —
  기존 A~L 블록은 필드가 없어 0건 산출이 정상 (게이트 작동 증거, 실측 sessions 11 · taken 0).
- 원시 session/ 파일은 직접 SFT에 넣지 않는다 — 무검토 기록의 학습셋 오염 차단.

## 새 데이터 origin과 게이트

| origin | 소스 | 경로 | 게이트 |
|---|---|---|---|
| `trace-process` | 큐레이션 완료 traces 블록 | 오프라인 결정적 (기본 on, `--no-traces`) | 3필드+⚠️부재+교육≥20자, validRecord, dedup, cap 40 |
| `nvidia-eval` | NvidiaSkill evals (skills-lock 18스킬, 84케이스→라운드로빈 60) | `--nvidia-evals` + `--synthesize` 옵트인 | 루브릭은 채점 컨텍스트(INJECTION_GUARD), teacher 자기평가 score≥4, validRecord, cap 60 |

- 스냅샷 manifest가 origin별 건수를 기록 → 퇴행 시 어느 origin 추가가 원인인지 역추적 (규칙 4).
- 시드 46 전량 포함 단언 — 미달이면 스냅샷 자체가 중단된다 (규칙 2의 기계화).

## 예산 (실측 기반 추정)

| 단계 | 위치 | NIM 콜 | 시간 |
|---|---|---|---|
| 3a QLoRA(behavior)+게이트 | Colab+윈도우 | ~14 judge | ~2.5–3h |
| 3b 증류 증분 (기배선 13 + 튜터링 4섹션) | 윈도우 | ≤17 | ~25–30분 (기증류분 캐시 0분) |
| 3b 페르소나 재합성 | 윈도우 | ~262 | ~2–2.5h |
| 3b nvidia-eval 1회차 | 윈도우 | ≤60 | 20–40분 |
| 세션 수확 큐레이션 + corpus md 2~3개 | 윈도우 | 0 | ~15분 |

## 리스크 (정직 고지)

1. 라운드3 기배선 7종의 증류 여부는 컨테이너에서 측정 불가 (session/ 캐시는 윈도우에만) —
   additive 캐시가 재실행을 공짜로 만들어 완화. 증류 로그의 "캐시 재사용" 수로 확인.
2. 첫 QLoRA가 게이트 미달일 수 있다 — 데이터 보존, 교체 안 함, 표에 기록. 실패도 기록이다.
3. nvidia-eval의 도메인 이탈(cuOpt/DALI 등) — 옵트인 플래그·라운드로빈 cap 60·score≥4·
   manifest origin 추적으로 반경 제한. 1사이클 게이트 통과 후에만 기본화 검토.
4. judge 척도 드리프트 — 같은 런·같은 judge 비교만. 교차 judge(Gemini)는 AI_JUDGE_* 3변수.
5. 실사용 피드백 0/30 — 7월 트레이너 사용(로드맵 P1, 5h/day)이 곧 트리거 경로. 코드 불필요.

## 관련 문서

- 실행 절차 상세: [chacha-windows-runbook.md](chacha-windows-runbook.md) 5절·7절
- 파인튜닝 트랙·실행 기록 표: [chacha-finetune.md](chacha-finetune.md)
- 자가 개선 루프: [chacha-self-learning.md](chacha-self-learning.md)
- 라운드 1·2 이력: [fable-learning-plan.md](fable-learning-plan.md)
