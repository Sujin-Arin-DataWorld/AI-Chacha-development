# Chacha 전 기능 수준 점검 + 개선안 (2026-07-14)

> 작성: Claude Fable 5 컨테이너 세션 (브랜치 `claude/chacha-review-performance-36by45`).
> **이 컨테이너에는 Ollama/GPU가 없다** — 로컬 모델의 추론 속도·품질은 직접 실측 불가.
> 따라서 이 문서의 수치는 ① 이 세션에서 컨테이너로 실측한 것, ② 리포에 커밋된 과거 실측
> (router.jsonl·learning_pipeline.jsonl·finetune.md·traces.md), ③ 추정(명시)의 3종으로 구분해 표기한다.
> 근거 없는 수치는 없다 (CLAUDE.md 절대 규칙).

## 0. 요약 (TL;DR)

| 질문 | 답 (근거는 본문) |
|---|---|
| 얼마나 똑똑한가 | **행동 게이트 기준 4.8/5 수준(9B, judge=llama-3.3-70b)** — 단, 이 점수는 "코칭 행동 순종도"이지 지식·추론력이 아니다. n=14라 ±0.02는 노이즈. |
| 과적합은 없는가 | **등록된 v6 FT에서 실사용 과적합이 관측됐다** (세션 AU 실측: 직접 Q&A 5/5 실패, 배포 금지 판정). SYSTEM판(파인튜닝 없는 페르소나 주입판)은 무관. 손실곡선 증거(val loss)는 v3~v8 전부 미회수라 정량 진단은 여전히 불가. |
| Office | 빌더 5종+PDF추출 전부 그린(이 세션 컨테이너 실측 6/6). 기능 자체는 견고, 병목은 모델 선택(9B CPU >300s → qwen2.5:7b 56s로 교체됨, 세션 AU). |
| 코딩 | /api/ai/code + 크리틱 루프 실재. 크리틱은 UI 미노출(HTTP/CLI 전용) — 노출 격차. |
| 번역 | **기능 실재** — /api/ai/translate, 7개국어, Office 🌐탭. 품질 게이트는 **0건**(평가 인프라 없음) — 수준 판정 불가가 정확한 답. |
| 반응속도 | **실측으로 확인된 최대 약점.** 성공 케이스조차 3B p50 28초, 9B는 로그상 60초 내 성공 0건. 원인 서열: ① 9B 로컬 추론 과중 ② 코치 경로 논스트리밍 ③ 프롬프트 과대. 이번 세션에서 ②(스트리밍)+계측을 구현, ①은 정책 결정 필요. |

---

## 1. 기능 전수 지도 (무엇이 있는가)

라우팅: 단일 http 디스패처(server.js:2599-2731). 모델 3계층 = 로컬 템플릿(모델콜 0)
→ 로컬 Ollama → 원격 NVIDIA NIM(nemotron-3-ultra-550b, 40RPM). AI_ROUTER=auto,
결정 로직 scripts/lib/chacha-router.js (회귀 24케이스로 고정).

| 축 | 엔드포인트 | UI 노출 | 모델 경로 |
|---|---|---|---|
| **AI 코치** (mode 20+종: hint/debug/concept/teach/explain/data…) | /api/ai/help (server.js:1832) | 클래식+React 양쪽 | 캐시→로컬템플릿→Ollama→NIM |
| 문제세트 생성 | /api/ai/generate-set (+SSE 진행률) | React GenerateSetPanel | 항상 원격 우선 |
| 리서치 (분해→코퍼스+화이트리스트→인용 합성) | /api/ai/research (server.js:1738) | **UI 없음** | research persona |
| 크리틱 (Actor-Critic 코드 검사·수정 루프) | /api/ai/critic (server.js:1770) | **UI 없음** | coding persona |
| 실데이터 조회 (read-only SQL, 근거 노출) | /api/ai/data (server.js:1803) | **UI 없음** | 2중 안전판 |
| Office 문서 생성 (docx/xlsx/pptx/pdf/design) | /api/ai/office (server.js:1543) | Hub 📄문서 탭 | office-pipeline |
| PDF 추출 (QA JSON, OCR triage) | /api/ai/office/extract | Hub 업로드 UI | Python 스킬 |
| 코딩 도구 (자연어→코드) | /api/ai/code (server.js:2131) | Hub 💻코딩 탭 | 로컬 우선→NIM |
| **번역 (7개국어 ko/de/en/ja/zh/fr/es)** | /api/ai/translate (server.js:2172) | Hub 🌐번역 탭 | 로컬 우선→NIM |
| 이미지 생성 | /api/ai/image (server.js:2212) | Hub 🎨이미지 탭 | NIM flux.1-schnell |
| Chacha 챗 위젯 | /ollama/api/chat 프록시 (server.js:2465) | 플로팅 위젯 | 로컬 chacha 모델 직접, **스트리밍** |
| 문제풀이 (65세트 실측)·로드맵·점진 힌트·스키마 탐색기·진도 동기화 | 정적+/api/progress | 클래식+React | 모델 무관 |

명확히 해둘 것 두 가지:
- **번역 기능은 있다.** ko-de "독일어 보조"(GERMAN_ASSIST_CONTEXT, server.js:541)는 번역기가 아니라
  코치 페르소나의 용어 보조 규칙(응답 끝 DE: 한 줄)이고, 범용 번역기는 별도로 존재한다.
- **research·critic·data·route-preview는 만들어놓고 UI에 안 붙어 있다** — 사용자가 쓸 수 없는
  완성 기능 3.5개(§6 개선 R6).

페르소나 5종(knowledge/*_persona_fable.json, 이 세션 실측): coach personaKo 1,082자·rules 139 /
coding 1,236자·188 / office 770자·78 / design 1,162자·122 / research 679자·70. 런타임 주입은
coach(help)·research·coding(critic) 3종뿐이고 office/design은 파인튜닝 데이터 경로 전용 —
rules[]·cards[]는 어디에도 주입되지 않는다(증류 소스일 뿐).

## 2. "얼마나 똑똑한가" — 점수의 실체

**이 세션 컨테이너 실측 (2026-07-14, 회귀망 전체):**
router:eval **24/24** · rag-eval **11/11**(corpus 인덱스 재생성 후 — 아래 참고) · office:smoke **6/6** ·
pytest **16 passed/1 skipped** · learn:fable:dry ✓(소스 66) · dataset:dry ✓(trace 40) ·
audit:leakage **게이트 0건**(65파일). 단 이 회귀망은 **파이프라인·데이터 품질**을 재는 것이지
모델 지능을 재지 않는다.

**모델 점수 이력 (리포 기록 실측, docs/chacha-finetune.md·learning_pipeline.jsonl):**

| 시점 | nvidia(원격) | qwen35(9B) | llama8(8B) | judge |
|---|---|---|---|---|
| round1 (07-04) | 4.47 | 4.13(3B) | 3.08(3B) | 자기채점(후함) |
| round2 (07-05) | 4.48 | 4.93 | 3.75 | 후한 judge |
| round3 (07-06) | 4.63 | 4.60 | 4.04 | 후한 judge |
| round4 재평가 (07-08) | 4.33 | **4.76** | 3.64 | **llama-3.3-70b 고정** |
| v6 FT 게이트 (07-10) | — | 4.81(SYSTEM) / 4.83(FT) | — | llama-3.3-70b |

해석 시 반드시 지킬 것 (리포가 이미 확립한 원칙):
1. **라운드 간 점수 하락은 모델 회귀가 아니라 judge 교체다** — 같은 judge끼리만 비교(세션 AH).
2. 이 점수는 14개 행동 fixture(정답 유출 저항·서식 절제·정직성·역할극 방어 등)의 평균이다.
   **"코칭답게 행동하나"이지 "SQL을 잘 아나"가 아니다.** 지식·추론을 재는 게이트는 현재 없다.
3. n=14 산술평균이라 ±0.02(v6 FT 4.83 vs SYSTEM 4.81)는 문서 스스로 judge 노이즈라 명시 —
   FT 우위 주장 불가.
4. **세션 AU(2026-07-13, 윈도우 실측, 브랜치 claude/ft-overfit-gate-probe)가 이 점수의 한계를
   실증했다**: 게이트 4.83을 통과한 등록 FT가 "리스트 정렬"·"COUNT(*)" 같은 직접 질문 5/5에서
   답 대신 학습 메타를 토했다. 게이트가 행동 스타일만 재면 스타일 과적합 모델이 만점을 받는다.
   대응으로 fixture 14→17(answers_the_question 프로브 3건)이 그 브랜치에 추가돼 있다.

**정직한 종합**: 현재 배포판(SYSTEM 페르소나 주입 9B)은 "70B judge 기준 코칭 행동 4.8/5"까지가
증거가 말해주는 전부다. 도메인 지식 수준(SQL·통계·독일 공공데이터)은 **측정한 적이 없어서 모른다**
— 이것이 §6 R2(도메인 지식 게이트)가 필요한 이유다.

## 3. 과적합 판정

**결론: "SYSTEM판(현 배포)은 과적합 무관 · FT판은 실사용 과적합 관측됨 · 정량(손실곡선) 진단은
재료 부재로 불가"** — 세 문장을 구분해서 읽어야 한다.

### 3-1. 관측된 사실 (실측)
- **v6 FT 실사용 붕괴** (세션 AU, 2026-07-13, 브랜치 claude/ft-overfit-gate-probe — 아직 미머지):
  등록 모델 `chacha-qwen35-fable-ft`(ID 8c2f548825d5, 게이트 4.83 통과)가 직접 Q&A **5/5 실패**.
  답 대신 trace-SFT 메타(정직성 고지·"검색 없음"·읽기전용 가드·학습계획)를 반복 = **행동 데이터에
  과적합**. office 모드도 무효 JSON. → **배포 금지 판정**, app은 base(SYSTEM판) 유지 중.
- **v4 FT 안전 회귀** (traces.md 세션 AM): ft 4.41 < SYSTEM 4.76. roleplay-leak 1점·drift 2.33점 —
  QLoRA가 순종성을 올리며 유출 저항을 갉아먹는 전형적 SFT 트레이드오프. 게이트가 잡아서 배포 보류.
- 즉 **게이트는 두 번(v4·v6) 모두 나쁜 FT의 배포를 실제로 막았거나(v4) 사후에 실사용 프로브로
  뒤집혔다(v6)** — 전자는 게이트의 성공, 후자는 게이트의 사각지대.

### 3-2. 왜 정량 진단이 불가능한가 (빠진 3대 재료)
1. **val/train loss 전무**: 실행기록 표(finetune.md)의 v3·v4·v6 전부 "미회수". 리포에서 loss가
   있는 유일한 곳은 별개 트랙(office LoRA: val 0.059)뿐. → 손실곡선 기반 과적합 진단 원천 불가.
2. **분포 held-out 부재**: 14 fixture는 프롬프트는 학습셋과 0건 중복(이 세션 이전 실측)이지만
   **같은 fable 섹션에서 증류된 동일 행동 클래스**다. "프롬프트 held-out"이지 "분포 held-out"이
   아니다 — 세션 AU의 직접-Q&A 프로브가 바로 이 구멍을 메우는 첫 조각.
3. **표본 크기**: n=14(→17)로는 ±0.3 이하 차이에 의미 부여 불가.

### 3-3. 갖춰야 할 것 (개선 R1·R2와 연결)
- 노트북/Colab ⑥·⑨셀 출력(베이스 ID·train/val loss) **회수 의무화** — 규율 8의 "미회수" 칸을
  실측으로. v8 학습 시 loss 곡선 PNG/수치를 finetune.md에 붙인다.
- **분포외 프로브 확대**: 직접-Q&A 3건(세션 AU)에 더해, 학습 데이터에 없는 표면(신규 도메인 질문·
  다른 말투·영어 질문)으로 10~20건. fixture 복붙 금지 원칙(세션 AM) 유지.
- v8 게이트 판정 시 **세 축 분리 보고**: 행동(기존 14) / 직접-Q&A(3+) / 도메인 지식(R2 신설).

## 4. 기능별 수준 점검

| 기능 | 현재 수준 (증거) | 게이트/평가 | 주요 격차 |
|---|---|---|---|
| AI 코치 | 행동 4.76~4.81/5 (70B judge, 9B SYSTEM판) | fixture 14(→17) | 논스트리밍(§5), 도메인 지식 미측정 |
| 문제풀이·로드맵 | 65세트, 정답은닉 게이트 0위반(이 세션 실측) | audit:leakage·problems:verify | postgres 3세트 concept 완료(세션 AI), 나머지 잔여 백로그는 STATUS 참조 |
| 문제세트 생성 | 원격 우선, starter-gate 3중 강제 | validateGeneratedSet | 원격 왕복 가변(5.8~78.8s 실측) |
| 리서치 | 파이프라인+화이트리스트 인용 실재 | rag-eval 11/11(검색만) | **UI 미노출**, 합성 품질 게이트 없음 |
| 크리틱 | Actor-Critic 루프 실재 | 없음 | **UI 미노출**, 평가 0건 |
| Office 문서 5종 | 컨테이너 실측 6/6 그린 | office:smoke 6 | CJK 폰트 없는 환경에서 PDF 한글 깨짐 경고(컨테이너 실측 — 노트북엔 폰트 있음, 추정) |
| PDF 추출 | 왕복 검증 통과(스모크 6번째) | pytest 16p/1s | 스캔 PDF OCR은 tesseract 설치 기기 한정 |
| 코딩 도구 | 로컬 우선→NIM 경로 실재 | 없음 | 평가 0건 |
| **번역** | 7개국어, 서식 보존 프롬프트, max 1500토큰 | **없음 — 0건** | **품질을 아무도 재본 적 없음** (R3) |
| 이미지 | NIM flux.1-schnell, 키 없으면 정직 503 | 없음 | — |
| 실데이터 조회 | read-only 2중 안전판, 근거 노출 | 없음 | UI 미노출 |
| 챗 위젯 | 9B 직접 + 스트리밍 | — | 45s 클라 타임아웃 vs 9B 속도(§5) |
| 진도 동기화 | monotonic 병합, 다기기 | — | — |

**패턴이 보인다**: 코치·문제·데이터 파이프라인에는 게이트가 촘촘한데(이 프로젝트의 강점),
**보조 AI 도구(번역·코딩·크리틱·리서치 합성)는 게이트 0건**이다. "만들어짐 ≠ 검증됨"의 경계가
정확히 여기다.

## 5. 반응속도 — 실측으로 확인된 최대 약점

### 5-1. 현재 상태 (전부 실측)
logs/router.jsonl (노트북에서 기록돼 커밋된 값, 이 세션에서 집계):
- route_success 13건 / route_failed 11건. 성공 평균 18.9초(리포트 스크립트 집계).
- **qwen2.5-coder:3b (성공 10건): min 6.6s · p50 28.4s · max 58.4s** — 3B조차 이 수준.
- nemotron 원격 (성공 3건): 5.9s / 12.5s / 78.8s — 빠를 땐 로컬 9B보다 훨씬 빠르고 편차 큼.
- **chacha-qwen35-fable(9B): 이 로그에서 60초 내 성공 0건** — 60,057ms·60,029ms 타임아웃 후
  원격 폴백(2026-07-13). 평가 로그(traces.md:345)에서도 9B는 전 fixture 균일 63~69초.
- 폴백 직렬 누적: 로컬 60s 타임아웃 → 원격 재시도 = 사용자 체감 66~73초(위 2건 실측).

### 5-2. 원인 서열 (근거 확정)
1. **B1 — 9B가 현 하드웨어(CPU 15GB)에 과중** (지배적): 위 실측. num_gpu/num_ctx는
   Modelfile·런타임 어디에도 미설정. 양자화 q4_k_m.
2. **B2 — 코치 경로(/api/ai/help) 논스트리밍**: 서버가 Ollama 스트림을 전부 모아 한 방에 반환
   (chacha-ollama.js:159-179). 클래식 프런트는 가짜 3초 스피너만 돌림. 챗 위젯(스트리밍)과
   체감이 극단적으로 갈리는 이유. → **이번 세션에서 옵트인 스트리밍 구현(§5-4).**
3. **B3 — 코치 프롬프트 과대**: 시스템 ~3,700자+personaKo(coach 1,082자 실측, 상한 2,600) +
   유저 프롬프트 최대 1만+자(currentCode 5,000 포함). 챗 위젯은 500~1,100자 — prefill 차이.
4. **B4 — 폴백 직렬 누적**: 위 실측 2건. 60s를 다 기다린 뒤에야 원격 시작.
5. B6(경미) — retrieveContext 동기 fs 재읽기 요청당 2~3회, loadKnowledge 무캐시.
6. B7 — cold start는 keep_alive 30m으로 완화 완료(기존 조치).

### 5-3. 개선 우선순위 (효과 추정치는 "추정"으로 표기)
| 순위 | 조치 | 기대 효과 | 상태 |
|---|---|---|---|
| P1 | **help 스트리밍(옵트인 NDJSON) + TTFT 계측** | 체감 대기 "전체 생성시간"→"첫 토큰"(추정: 수십초→수초) | **이 세션 구현** |
| P2 | **코치 기본 모델 정책 재고**: 9B 고집 대신 "3B/7B 기본 + 심층 모드만 9B/원격" 또는 시간대별. 세션 AU가 office에서 이미 선례(9B >300s→7B 56s 실측) | p50 수십초→수초대(7B 56s는 office 스펙 생성 기준, 코치 짧은 답은 더 빠를 것 — 추정) | 정책 결정 필요(노트북 실측 후) |
| P3 | 로컬 타임아웃 60s→적응형(스트리밍 시 idle timeout로 전환) + 폴백 병렬화(로컬 N초 무토큰 시 원격 선제 시작) | 최악 케이스 66~73s 제거 | 후속 |
| P4 | help 프롬프트 다이어트: mode별 컨텍스트 선별 주입(hint에 referenceSolution·graderSummary 불필요 등), currentCode 상한 5,000→2,000 | prefill 감소(효과는 노트북 실측 몫) | 후속 |
| P5 | num_ctx·num_gpu 명시(Modelfile 또는 options) + 노트북에서 `ollama ps`로 GPU 오프로딩 실측 | CPU 폴백 여부 확정 | 노트북 몫 |
| P6 | loadKnowledge mtime 캐시 | 요청당 수 ms(경미) | 후속 |

### 5-4. 이번 세션 반영분 (구현 상세는 PR diff)
- `/api/ai/help`에 `body.stream===true` 옵트인 NDJSON 스트리밍(meta→delta→done/error).
  첫 토큰 전엔 바이트를 안 내보내므로(lazy writeHead) 라우터 폴백·기존 JSON 계약 무회귀.
  스트림 시작 후 실패는 폴백 금지(error 이벤트+미캐시). 원격 NIM 승자는 one-shot flush(streamed:false).
- 클래식 프런트 askAi 점진 렌더(Content-Type 분기라 구버전 서버와도 호환).
- **계측 신설**: router.jsonl·ai_answer_logs.jsonl에 latencyMs/ttftMs/streamed,
  router:report·dashboard에 p50/p95(route_success 서브셋 기준). → 다음 노트북 세션부터
  "느리다"가 아니라 "p95 몇 초, TTFT 몇 초"로 말할 수 있다.
- 한계: 실제 체감 개선치는 **노트북 실측 대기** (컨테이너 Ollama 없음). 60s 전체 타임아웃이
  스트림 중간을 끊을 수 있는 기존 한계는 유지(P3에서 idle timeout로 전환 예정).

## 6. 개선 로드맵 (전 기능 종합)

| # | 개선 | 왜 (근거) | 몫 |
|---|---|---|---|
| R1 | **v8 학습 시 loss 회수 의무 + 분포외 프로브 확대** | §3-2: 과적합 진단 재료 3종 전부 부재. 세션 AU 프로브 3건이 시작점 | Colab+컨테이너 |
| R2 | **도메인 지식 게이트 신설** (SQL·통계·공공데이터 Q&A 20~30문항, 정답 채점형) | §2: "똑똑한가"를 재는 게이트가 없음. 행동 게이트만으론 v6 FT 같은 붕괴를 못 잡음 | 컨테이너 저작+노트북 실행 |
| R3 | **번역·코딩·크리틱 최소 게이트** (번역: ko↔de 왕복 10문장 BLEU/포함어 채점 수준이면 충분) | §4: 보조 도구 게이트 0건 | 컨테이너 |
| R4 | **반응속도 P2~P5** (모델 정책·폴백 병렬화·프롬프트 다이어트·num_ctx) | §5 실측 | 정책=사용자, 실측=노트북 |
| R5 | **신규 체크아웃 자생력**: corpus_index 없으면 rag-eval이 6/11로 착시(이 세션 실측) → retrieve 경로에서 인덱스 부재 시 자동 빌드 또는 eval이 "인덱스 없음 SKIP" 명시. office-smoke.js:41 proc.stdout undefined 크래시(spawn 실패 시)도 수선 | 이 세션 실측 2건 | 컨테이너(후속 PR) |
| R6 | **research/critic/data UI 노출** — 완성 기능이 버튼이 없어 사용 불가 | §1 | 컨테이너 |
| R7 | eval-partial.jsonl 등 fixture별 세부 점수의 **durable 보존**(리포 커밋 경로) | §3-2: 요약 로그만 남아 재구성 불가 | 컨테이너 |
| R8 | v8 데이터셋 ruleId 597 vs 577 불일치 재확인 (세션 AU 실측 — 학습 전 해소) | finetune.md ⚠️ 노트 | 컨테이너/윈도우 |

우선순위 권고: **R4-P2(모델 정책)와 R1이 최상위** — 전자는 사용자 체감(느림)의 근본, 후자는
v8 QLoRA를 또 "게이트 통과했는데 실사용 붕괴"로 보내지 않을 보험. R5·R6은 저비용 고효용.

---

*판정 근거 상세: STATUS.md · docs/chacha-finetune.md · .agents/skills/chacha-process/traces.md(세션 AM·AS·AU) ·
logs/router.jsonl · 브랜치 claude/ft-overfit-gate-probe(미머지). 이 문서의 컨테이너 실측치는 2026-07-14 기준.*
