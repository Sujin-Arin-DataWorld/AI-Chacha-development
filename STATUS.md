# Chacha 프로젝트 현재 상태

> **이 파일이 진입점이다.** 새 세션(클로드 앱·VS Code·컨테이너·노트북 어디서든)은 이 파일을
> 먼저 읽으면 전체 상태를 파악한다. 자동 생성: `npm run chacha:status` — 아래 수치는 전부
> 생성 시점의 실측이다. 클로드 앱(저장소 접근 없음)에서는 이 파일 내용을 붙여넣으면 된다.

- 생성: 2026-07-05T20:12:15.825Z · 브랜치 `claude/chacha-pdf-extraction-kp16u5` · HEAD `680e48a feat(learn): PDF 추출 교본 round3 증류 소스 등록 (additive, 신규 8섹션)`
- 동기화: `## claude/chacha-pdf-extraction-kp16u5`

## 최근 커밋

```
680e48a feat(learn): PDF 추출 교본 round3 증류 소스 등록 (additive, 신규 8섹션)
8ad8f59 feat(corpus): PDF 수집을 표·이미지 포함 추출로 승격 + Chacha 자율 추출 CLI
1ac26d0 feat(office): PDF 데이터 추출기 — 선별→추출→검증 루프 (표·이미지·OCR)
37cc9ac Merge pull request #17 from Sujin-Arin-DataWorld/claude/chacha-round3-planning-pxd0z5
f40ea10 merge: main #16(SQL 실데이터 코칭) 화해 — 내 트레이스 블록 P→Q 재개명
4f6c8b9 merge: main(#12~#15) 화해 — 병행 세션 구현과 라운드3 배선 통합
```

## 모델 현황 (파이프라인 등록 7종 — 상세: docs/fable-learning-plan.md)

| 모델 | 역할 | 상태 근거 (이 저장소에서 측정 가능한 것만) |
|---|---|---|
| Nemotron 550B (원격 NIM, 40RPM) | teacher·복잡 작업 | 요청 시 페르소나 주입 (server.js) — 키는 .env (저장소 밖) |
| chacha-qwen-fable / llama-fable (3B) | 라운드1 완료판 | coach 페르소나 내장 (라운드1: 4.13 / 3.08점) |
| chacha-qwen35-fable / llama8-fable (9B/8B) | 신세대 주력 | 노트북 Ollama에 존재 (traces 세션 D 실측) — 라운드2 페르소나 5/5 (아래 줄 실측) |
| chacha-*-fable-**ft** (QLoRA판) | 진짜 파인튜닝 | GGUF 없음 — Colab 미실행 (finetune.md 실행기록 비어있음) |

- 페르소나 파일 (라운드2 산출물): coach ✅ · coding ✅ · office ✅ · design ✅ · research ✅
- 학습 파이프라인 마지막 런: fable-2026-07-05T14-51-24-283Z — 마지막 이벤트 2026-07-05T15:10:21.043Z [dashboard] 대시보드 생성: out\chacha\learning-dashboard.html
- 증류 캐시: 없음 (이 머신에서 증류 실행 이력 없음)

## 자산 수치 (실측)

| 자산 | 수치 |
|---|---|
| 행동 픽스처 | 14개 (eval/fable_behavior_fixtures.json) |
| RAG 평가 케이스 | 11개 · 라우터 평가 24개 |
| 로컬 힌트 | 14개 · exemplar 268건 |
| corpus 문서 | 7개 (공식 PDF 추출 3 + 시드 4 — 시드는 공식 URL 교체 대상) |
| 설치 스킬 | 18개 (skills-lock.json) |
| 파이프라인 로그 | 241행 (logs/learning_pipeline.jsonl) |

## 문서 지도 (필요할 때만 따라가기)

- **라운드 3 정본**: docs/chacha-round3-plan.md (3a 첫 QLoRA → 3b 루프 확장 — 순서 고정)
- 실행 절차: docs/chacha-windows-runbook.md (재증류는 4.5·5절, 라운드3은 5.5절)
- **자가 개선 루프 (구독 제로 운영)**: docs/chacha-self-learning.md — 주간 `chacha:self-update` · 월간 재학습
- 학습 계획·이력: docs/fable-learning-plan.md · 파인튜닝: docs/chacha-finetune.md
- 결정 기록: docs/chacha-fable-import-plan.md · NvidiaSkill: docs/nvidia-skill-teaching.md
- 실데이터 조회(read-only): `chacha:data` — 런북 9절 (AI_DATA_DB로 켬)
- 작업 방식: .agents/skills/chacha-process/ (SKILL.md 색인, traces.md 세션 기록)
- 세션 공통 규칙: CLAUDE.md

<!-- MANUAL:START (이 블록은 자동 생성이 보존한다 — 세션이 직접 갱신) -->
### 다음 할 일 (우선순위순)
1. **라운드 3a: 첫 QLoRA 실행** (docs/chacha-round3-plan.md) — 노트북에서 라운드2 `--synthesize`
   완주 확인 → `chacha:self-update -- --snapshot`(v2, origin 집계+시드 46 단언) → 새 브랜치로
   커밋·푸시 → Colab behavior 트랙 (베이스 `qwen3-8b` — Qwen3.5-9B 아님, 알려진 함정; 노트북 v2,
   학습 셀 SFTConfig API) → **같은 런·같은 judge** 게이트 (`--models=qwen35,qwen35ft`) +
   coach 6/6 · problemset 4/4 → 통과 시에만 .env 교체 + finetune.md 표 기록.
   **재증류보다 먼저** — 재증류는 합성 캐시 ~262콜을 무효화한다.
2. 라운드 3b (라운드3 PR #17 머지 후, 런북 5.5절): `chacha:learn:round3:distill` **35소스**
   (순증 ~18+8섹션 ≈ +40분 — PDF 추출 교본 `pdf-extraction-lesson` 8섹션 포함, PR 미머지 시 pull 선행)
   → `chacha:session:harvest` 초안 큐레이션 →
   `chacha:dataset -- --synthesize --nvidia-evals` → 스냅샷 v3 → QLoRA 2차 → 게이트.
3. **노트북: PDF 추출 셋업 (PR #20)** — pull → `.venv\Scripts\pip install -r requirements-office.txt`
   재실행(pdfplumber·pytesseract 추가됨) → `npm run office:smoke`(6/6)·pytest(17) 재확인 →
   스캔 PDF 다룰 때만 tesseract 설치(UB-Mannheim, deu+kor 언어팩 —
   `.agents/skills/office-pdf-extract/SKILL.md` 절차). 컨테이너는 원격으로 노트북을 못 만진다 —
   이 항목은 노트북 세션/사람 몫.
4. 노트북: SQL 실데이터 코칭(mode:"data", PR #16) pull + dbadv 셋업(런북 9절)
5. corpus 시드 4종 공식 URL 교체 — 윈도우에서 `chacha:corpus add <URL>` (+선별 NvidiaSkill 문서는 `chacha:corpus md <경로>`)
6. feat/chacha-website PR 머지 판단 (사용자) — 신규 프런트 `/chacha/` (Claude Design 핸드오프 배선, traces 세션 L)

### 상시 루틴
- 매일 08:00(베를린): 컨테이너 Routine(예약 세션) — PR 스테일·충돌 점검+rebase, STATUS 신선도,
  노트북발 푸시(합성·스냅샷) 도착 확인. 특이사항만 보고 (2026-07-05 신설, Claude Code Routines에서 변경·삭제)
- 주간: `npm run chacha:self-update` (오프라인 — exemplar·인덱스·피드백 통계·트리거 판정)
- 월간: 재학습 사이클 (docs/chacha-self-learning.md — 트리거: 실사용 긍정 피드백 30건+)

### 최근 결정 (겹치는 판단 방지용)
- **PDF 데이터 추출은 pdfplumber+pypdf+pytesseract** (사용자 확정 2026-07-05, OCR 필수) —
  PyMuPDF는 AGPL, camelot/tabula는 시스템 의존성(ghostscript/java)으로 배제. 방법론은
  선별→계층 추출→자가 검증(QA JSON)→페이지 출처 루프 (`scripts/office/extract_pdf_data.py`,
  교본 `reference/office-extraction/pdf-extraction-lehren.md`). get_my_smarty엔 추출 코드 없음
  (프롬프트 아카이브) — 업계 서술만 교본에 각색. 증류는 **등록만**(35번째 소스, additive) —
  실행은 라운드 3b에서 (3a QLoRA 선행 제약 준수). 회귀망 수치 실측 갱신: office:smoke 6 ·
  pytest 17 · rag-eval 11 — traces.md 세션 R
- 모델·노력 배분 규칙 신설 (사용자 지시 2026-07-05) — `.agents/skills/chacha-process/escalate.md`:
  난이도 L0–L3 판정이 먼저, 기계적 위임은 haiku, ultracode는 L3+사용자 opt-in 전용.
  CLAUDE.md 규율 7로 전 세션 자동 적용, 증류 소스(process-escalate) 등록 — traces.md 세션 O
- Groq 폴백 제거(사용자 지시) — 원격은 NIM 단일 경로, teacher 교체는 .env 3변수로
- 교차 심판은 Gemini judge 권장 (AI_JUDGE_* 3변수, .env.example 예시)
- 증류 규칙은 한국어 유지 (영어화 제안 기각 — 페르소나가 최종 제품이므로)
- NVIDIA 40 = 크레딧 아니라 RPM 한도 (오판 정정 기록: traces.md 세션 C)
- Colab 파인튜닝 기본 베이스는 qwen3-8b (2026-07-05 실측·같은 날 정정) — Qwen/Qwen3.5-9B는 HF에
  **실존**(404였던 건 -Instruct·unsloth bnb-4bit 변형뿐), 단 전 계열 멀티모달 + unsloth 4bit 부재로
  텍스트 QLoRA→GGUF 체인 미검증. 산출물 이름은 호환용 별칭 유지. Ollama qwen3.5:9b는 실존 —
  traces.md 세션 K(+정정)
- 신규 프런트(Claude Design 핸드오프)는 **재작성 없이** `public/chacha/` 정적 서빙 + 이음새 3개로
  배선: `/problems/*.json` 읽기전용 서빙 · `/ollama/api/{version,chat}` 정확일치 프록시(미설치 모델
  자동대체 + think:false + `<think>` 스트립) · 디렉터리 index/301. 번들 problems/ 36개는 리포 사본
  판정(해시) → 리포 problems/ 무변경 = problemset LoRA 연쇄 없음 — traces.md 세션 L
- 라운드 3 = **3a(QLoRA 먼저) + 3b(루프 확장)** — 재증류가 rule 텍스트를 바꿔 합성 캐시
  ~262콜을 무효화하므로 순서 고정 (docs/chacha-round3-plan.md, 2026-07-05)
- CLAUDE.md 규율 3 강화 (사용자 지시 2026-07-05): 트레이스 **무조건** append + 3필드 필수
  (모델/해결·검증·코딩/→Chacha 교육 — 표기 3형 전부 인식) — `trace-sft.js`가 3필드 채워진 블록만 QLoRA 행으로 변환
- 세션 수확은 이중 경로 (초안→사람 검토→traces.md + 결정적 SFT) — 원시 session/ 파일을
  무검토로 학습셋에 넣지 않는다. 수확 스크립트는 traces.md에 자동 append 금지
- nvidia-eval origin은 옵트인(`--nvidia-evals`) — 1사이클 게이트 통과 전에는 기본화하지 않는다.
  eval의 ground_truth는 정답이 아니라 루브릭 (결정적 변환 불가 — teacher 합성 경유)
- SQL 실데이터 코칭(세션 P): 서버 `/api/ai/help` mode:"data" — 학습자 SQL은 read-only 실행해
  결과 보고 채점(정답 미노출), 질문은 로컬 모델 SQL 생성→검증→실행, 근거(실행 SQL·행수)는 항상
  응답에 노출. 조회 실패 시 수치 추측 금지, AI 전멸 시에도 증거 보존 응답. 쓰기 영구 미지원.
- round3 정식화(세션 M, 사용자 지시): 세션별 트레이스를 **무조건** 기록하도록 CLAUDE.md 규율3 강화
  (필수 4필드 — 모델 / 해결·검증·코딩 과정 / **교육(→chacha)** 한 줄 / 교훈). `교육(→chacha)`이
  round3 재증류의 직접 입력. round3 진입점 = `chacha:learn:round3:distill`→`:finish`(round2 미러,
  process-* 소스·특히 traces.md 흡수). 상세: docs/chacha-self-learning.md "페르소나 재증류 라운드"
<!-- MANUAL:END -->
