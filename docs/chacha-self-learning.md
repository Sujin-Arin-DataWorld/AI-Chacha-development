# Chacha 자가 개선 루프 — 구독 제로 운영 (Claude 없이 돌아간다)

> **정직한 정의**: 완전 무인 자가 학습이 아니다. 무료 원격 teacher(NIM/Gemini)와 무료
> Colab GPU, 그리고 월 1회 사용자의 명령 몇 줄이 필요하다. 이 루프가 키우는 것은
> **도메인 품질(SQL·pandas·지리·오피스·독일어)과 행동 순종**이며, 전역 추론 능력이 아니다
> — 9B가 프론티어 모델이 되는 방법은 존재하지 않는다 (finetune.md 정직성 고지 참조).
>
> Claude(Fable 5)의 역할은 이 시스템을 **만드는 것**이었다. 운영 루프의 부품이 아니므로
> Claude 구독이 끝나도 루프는 그대로 돈다.

## 루프 구조 — 세 가지 주기

```
일상 (자동, 0명령)          주간 (1명령)                  월간 (재학습 사이클)
──────────────────      ─────────────────────      ─────────────────────────
문제 풀이 → problems/    npm run chacha:self-update   ① dataset --synthesize (teacher)
👍👎 피드백 → jsonl   →  · exemplar 재추출          → ② --snapshot (버전 기록·커밋)
질문/답변 → 로그         · 코퍼스 인덱스 재생성        ③ Colab QLoRA (무료 T4, ~90분)
세션 노트 → session/     · 세션 수확 초안(traces 후보) ④ 게이트 평가 (fixture+결정적 게이트)
                         · 피드백 통계·트리거 판정      ⑤ 통과 시에만 .env 교체
                         · 라우터 학습 프리뷰
                         · STATUS.md 재생성
```

- **일상**: 쓰기만 하면 된다. 피드백 버튼과 문제 저장이 곧 데이터 수집이다. Claude 세션의
  session/<타임스탬프>/ 노트는 **SessionStart 훅이 무조건 생성**하고(.claude/settings.json),
  트레이스를 안 남긴 세션은 **SessionEnd 훅이 ⚠️ 스텁을 traces.md에 자동 append** 한다 —
  그대로 두면 주간 수확·재증류가 줍는다 (⚠️ 스텁은 필드를 채우기 전까지 학습 제외).
- **주간**: `npm run chacha:self-update` — 전부 오프라인(키 불필요). 새로 푼 문제가
  exemplar/RAG에 반영되므로 **재학습 없이도 모델 응답이 좋아지는** 갈래다.
  라우터 가중치 반영은 프리뷰 확인 후 `npm run chacha:router:learn -- --write`.
  **세션 수확 이중 경로**: `chacha:session:harvest`가 session/*/를 traces.md 초안으로 만들고
  (⚠️수동 필드는 사람이 채워 append — 자동 append 금지), 3필드(모델/해결·검증·코딩/→Chacha 교육)가
  채워진 트레이스는 ①증류 소스(process-traces → coding 페르소나)와 ②QLoRA 직접 행
  (`scripts/lib/trace-sft.js`, origin `trace-process`) 두 갈래로 학습에 들어간다 — CLAUDE.md 규율 3.
- **월간**: 아래 3절. 트리거 = 실사용 긍정 피드백(rating≥4, 파이프라인산 제외) **30건+**
  또는 월 1회 정기 — 먼저 오는 쪽.

## 역할 분담 (전부 무료 티어)

| 역할 | 담당 | 비고 |
|---|---|---|
| teacher (합성·증류) | NVIDIA NIM Nemotron 550B (무료 40RPM) | 대체: Gemini — `.env` 3변수 교체(base/model/key)면 코드 수정 없이 전환 |
| judge (채점) | Gemini (AI_JUDGE_* 3변수, 교차 심판) | 미설정 시 teacher 자기채점(⚠) |
| trainer (가중치 학습) | Colab 무료 T4 | `finetune/chacha_qlora_colab.ipynb` |
| 지식 (RAG) | 로컬 — exemplar·corpus·힌트 | 키 불필요, 주간 1명령으로 갱신 |
| engineer | 사용자 + Chacha | 시스템 개조가 필요할 때만. 운영에는 불필요 |

## 월간 재학습 사이클 (명령 전문)

```powershell
# ① 데이터셋 재합성 — 시드 46 + 페르소나 규칙 합성 + 실사용 👍 질문 재답변.
#    파이프라인산(fable-learning) 피드백은 기본 제외된다 — fixture 프롬프트가 학습셋에
#    들어가면 게이트 평가가 오염되기 때문 (강제 포함: --include-pipeline-feedback).
#    합성 캐시가 있어 중단돼도 같은 명령 재실행이면 이어달린다.
npm run chacha:dataset -- --synthesize

# ② 스냅샷 — finetune/datasets/v<N>-<날짜>/에 사본+sha256 기록 → 커밋.
#    "어떤 데이터로 어떤 모델을 만들었나"의 1:1 추적 (아래 망각 방지 ④).
npm run chacha:self-update -- --snapshot

# ③ Colab: finetune/chacha_qlora_colab.ipynb 업로드 → T4 → 셀 순서대로 → GGUF 다운로드
#    → ollama create (finetune.md 3~4절)

# ④ 게이트 — 숫자로 확인하기 전에는 교체하지 않는다
node scripts/chacha-learn-fable.js --models=qwen35,qwen35ft --skip-stage=distill,feedback,learn
node scripts/coach/eval_model.js          # 결정적 게이트 (judge 불필요)
node scripts/problemset/eval_model.js

# ⑤ 판정 평균이 기존판 이상 + 결정적 게이트 통과 시에만 .env 교체.
#    교체 전 이전 모델명을 finetune.md 실행 기록 표에 적는다 (롤백 = 그 이름 원복 1줄).
```

## 페르소나 재증류 라운드 (round2 → round3)

위 월간 사이클(QLoRA 가중치 학습)과 **별개 트랙**이다. 이쪽은 프롬프트 내장 페르소나를
teacher로 재증류하는 갈래로, GPU 없이 원격 teacher만 있으면 돈다. 라운드 = 같은 파이프라인의
**라벨된 실행 시점**이며, 증류는 sectionSha 캐시라 바뀐 소스만 재과금된다.

- **round1**: 프롬프트 내장(SYSTEM) 최초 증류 — coach/coding 2종.
- **round2**: 신세대 베이스(qwen3.5:9b·llama3.1:8b)에 5종 페르소나 내장 (47섹션).
- **round3**: process-* 스킬 소스(plan/debug/code/verify/mistakes/research/**traces**/orchestrate/
  finetune)를 재증류하는 라운드. **핵심 입력은 traces.md** — CLAUDE.md 규율 3이 강제하는
  세션별 **모델 / 해결·검증·코딩 과정 / `교육(→chacha)` 한 줄**이 여기서 coding 페르소나로
  증류된다. 즉 "Claude가 이번에 어떻게 일했고 chacha에 무엇을 가르칠지"가 곧 round3의 재료다.

```powershell
# ① 증류만 먼저 완주 (원격 teacher 의존 — sha 캐시로 바뀐 traces 섹션만 재과금)
npm run chacha:learn:round3:distill
# ② 내장→평가→피드백→라우터학습→대시보드 (증류 재사용, 로컬)
npm run chacha:learn:round3:finish
```

- 나눠 도는 이유는 round2와 같다 — 증류(원격) 성공을 먼저 확정하고 로컬 평가를 분리한다.
- 트리거: 세션들이 traces.md에 `교육(→chacha)` 필드를 충분히 쌓였을 때(권장 새 세션 블록 10건+)
  또는 월 1회 정기 — 먼저 오는 쪽. 게이트는 월간 사이클 ④와 동일 잣대(fixture 판정 ≥ 기존판).

## 망각(catastrophic forgetting) 방지 규칙 — 협상 불가

1. **항상 베이스에서, 누적 전체 데이터셋으로 재학습한다.** LoRA 위에 LoRA를 얹지 않는다
   — 현 Colab 노트북이 이미 이 구조(매 실행 베이스 로드)이며, 바꾸지 않는다.
2. **시드 46건은 영구 포함 (실측 2026-07-05: 31행동+15프로세스).** 데이터셋 빌더가 항상 시드를 앞에 넣고,
   스냅샷(`chacha:self-update -- --snapshot`)이 manifest에 origin별 건수와 시드 전량 포함을 단언한다
   — 초기 행동 규범이
   피드백 데이터에 밀려 사라지지 않게 하는 리플레이 데이터다.
3. **게이트 미달 = 교체 금지.** fixture 판정 평균이 기존판보다 떨어지면 그 모델은 버린다.
   데이터만 남기고 다음 사이클에서 다시 학습한다.
4. **데이터셋 ↔ 모델 1:1 기록.** 스냅샷 버전과 산출 모델을 finetune.md 표에 함께 적는다 —
   퇴행이 보이면 어느 데이터 추가가 원인인지 되짚을 수 있다.

## 무료 티어 리스크와 대비 (정직하게)

- **NIM 정책 변경**: teacher가 죽으면 → Gemini(매일 갱신 쿼터)로 3변수 전환. 둘 다 죽으면
  합성·증류만 멈추고 로컬 코칭·RAG·오피스·라우터는 무영향 (원격 0회 동작 실측 기록 있음).
- **Colab 가용성 변동**: 세션 제한이 심해지면 재학습 주기를 늘리면 된다 — RAG 갈래(주간)는
  GPU가 필요 없어 개선이 계속 쌓인다.
- **판정 척도 주의**: judge가 바뀌면 점수 척도가 바뀐다 (Groq 3.23 ≠ Nemotron 4.13).
  게이트 비교는 반드시 **같은 judge**로 잰 숫자끼리만.

## 지금까지의 실측 (2026-07-05 기준 — 갱신은 실측 후에만)

- 이 루프를 끝까지 돌아본 트랙: 프롬프트 내장(SYSTEM) 라운드1 — fixture 평가→피드백
  14건→라우터 가중치 {nvidia:+2.35, qwen:+2.1}→적용 확인 (fable-learning-plan.md).
- QLoRA 트랙: **실행 0회** (finetune.md 실행 기록 표 참조). 도메인 한정 전례는 office LoRA
  1건 — 예시 프롬프트 없이 1차 95%, 시간 32.3s→21.2s (office-lora-notes.md).
- 실사용 피드백: **0건** (현재 jsonl 14건은 전부 파이프라인산) — 이번 달 사용이 곧 첫 데이터다.
