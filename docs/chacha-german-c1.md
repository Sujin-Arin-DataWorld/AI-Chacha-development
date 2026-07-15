# Chacha 독일어 C1 — 사용법과 운영 절차 (2026-07-15)

> Chacha를 C1 독일어 선생님으로 쓰는 법. 배선: `/api/ai/help` mode `german`(교습)·`schreiben`(첨삭),
> 결정적 문법 세트 3종(`problems/german/`), 허브 🇩🇪 탭. 게이트: `chacha:german:eval`(12문항).
> 교수법 원칙: `.agents/skills/chacha-process/language-education.md` (증류 소스).

## C1을 Chacha한테 배우는 법 — 일일 루틴

허브(`/hub`) → **🇩🇪 독일어 C1** 탭. 하루 20~40분 기준:

1. **🧑‍🏫 튜터에게 질문** (5~10분) — 오늘 헷갈린 문법·표현을 한국어나 독일어로 묻는다.
   예: "Konjunktiv II der Vergangenheit를 예문으로", "'in Betracht ziehen'은 언제 써?".
   튜터는 독일어 예문 몰입 + 한국어 메타 설명으로 답한다. 응답 상단 배지가 **로컬 3B**면
   품질 제한 상태다(원격 NIM 키가 있으면 자동으로 원격 우선).
2. **📚 커리큘럼 1세트** (10~20분) — 결정적 채점 문법 세트를 푼다. 진도는 다른 트랙과 같은
   간격 반복(+1/+3/+7일)으로 기록된다. 시작 어구를 지켜야 채점된다 (예: »Wegen …«으로 시작).
   - `german-c1-umformung` — 명사화↔동사화 (wegen/trotz/aufgrund·bei/nachdem/zum)
   - `german-c1-konjunktiv-passiv` — Konjunktiv II 현재/과거·소망·공손, Passiv·worden·sein+zu
   - `german-c1-nvv-konnektoren` — 기능동사구, je-desto·sowohl·zwar-aber, 고정 전치사
3. **✍️ Schreiben 첨삭** (주 1~2편) — 이메일·Aufsatz·지원서를 붙여넣으면 ①오류표 ②수정본
   ③C1 대안 표현으로 첨삭한다. 반복 오류 유형(격 지배·어순·관사)을 기록해 두고 다음 작문에서
   그 유형만 자가 점검하면 가장 빨리 는다.

문제 풀이 화면(트레이너)에서도 AI 코치 칩에 **독일어 튜터·작문 첨삭** 모드가 있다 — 막힌
문제의 문법을 즉석에서 물을 수 있다.

## 채점의 정직한 경계

- **커리큘럼 채점은 등재 대안과의 결정적 비교**다. 문법적으로 맞는 다른 표현이 거부될 수
  있다 — 오답 화면이 수락 대안 전체를 공개하므로, 내 표현이 맞다고 생각되면 튜터에게 확인한 뒤
  세트 JSON의 `grader.answers`에 대안을 추가한다(대안 추가 후 `problems:verify`·`problems:audit`
  통과 확인). 채점되는 척하는 유사 채점은 만들지 않는다.
- **자유 작문은 점수화하지 않는다** — 첨삭(비점수)만 한다. 공인시험(Goethe/telc/TestDaF)의
  공식 채점 기준을 대신할 수 없으며, 시험 세부 요강은 주관사 공식 사이트가 정본이다.
- **음성·발음·듣기 훈련은 없다** (텍스트 전용). 말하기 연습 상대가 필요하면 다른 도구를 쓴다.

## 커리큘럼 로드맵 (후속 저작 후보)

시드 3세트(24문제) 다음 우선순위: Relativsätze(분사구문 전환) · Partizipialattribute ·
indirekte Rede(Konjunktiv I) · Redemittel(논증 표현 — 찬반·양보·결론) · C1 어휘(동의어 치환).
저작 규칙: 시작 어구 고정으로 정답 유한성 보장 + concept 카드(이 문제 리터럴 금지) + 힌트 1개 +
`problems:verify`(answers self-pass·starter must-fail) + `chacha:audit:leakage` 0.

## 모델 축 — language 페르소나·데이터셋·게이트

- **페르소나**: `knowledge/language_persona_fable.json` (타깃 `language`) — 증류 소스는
  `language-education.md`. 파일이 없으면 서버는 내장 `GERMAN_C1_CONTEXT`만으로 동작한다
  (미증류 상태의 정직한 폴백 — coach 페르소나를 대신 쓰지 않는다: 정답 은닉 사다리가 첨삭과 충돌).
- **게이트**: `npm run chacha:german:eval` — 문법 변형 6·언어 표지 3·첨삭 형식 3, 결정적 채점.
  로컬 소형 모델 채점은 **바닥선**이다. 라우터는 german/schreiben을 원격 NIM에 +8로 보낸다.
- **라우터**: 일반 독일어/번역 질문(텍스트 규칙)은 여전히 llama 경로 — C1 튜터 품질은
  mode를 german/schreiben으로 지정할 때만 보장된다.

## 윈도우/노트북 몫 — 병렬 세션 규약 (규율 1·8·9)

컨테이너 세션(이 브랜치)이 리포 배선 전부(런타임·UI·커리큘럼·생성기 등록·게이트)를 소유한다.
윈도우/노트북 세션은 **모델 산출물만** 만든다:

1. **이 브랜치를 pull 먼저** — `chacha-learn-fable.js`·`language-education.md`는 컨테이너본이
   정본이다. 윈도우에서 따로 만든 language-education.md·learn-fable 수정본은 폐기한다
   (같은 파일 병렬 편집 = 클로버, 규율 1).
2. **language 증류 실행** — `npm run chacha:learn:round5:distill` 류(NVIDIA 키 필요) →
   `knowledge/language_persona_fable.json` 산출. 이 파일은 증류가 통째로 덮어쓴다 —
   수기 편집 금지(규율 9), 고칠 것이 있으면 language-education.md나 distiller 가드를 고친다.
3. **데이터셋은 v10 신규 스냅샷** — 커밋된 `finetune/datasets/v9-2026-07-14`는 불변이다(규율 8).
   윈도우 로컬에서 재생성한 "v9 train 1828행"은 커밋본(1821행)과 다르므로 **v9 이름으로 푸시
   금지** — `v10-2026-07-15`로 저장하고 manifest targetCounts에 `language`가 있는지 확인한다.
   (참고: 이 브랜치 머지 후 재빌드하면 concept-qa가 german 세트 24카드를 자동 흡수한다.)
4. **QLoRA → GGUF → Ollama 등록 → 게이트 실채점** — 기존 3축(행동 30·직접QA·도메인 24)에
   `chacha:german:eval`(12)·`chacha:translate:eval`(10)을 더해 실채점. 판정 원칙은 기존과 동일:
   judge 고정(`meta/llama-3.3-70b-instruct`)·loss 회수 없이 판정 기입 금지.
5. **실행기록** — `docs/chacha-finetune.md` 실행기록 표에 실측 행 추가(실행됨≠기록됨≠배포됨
   구분) + `npm run chacha:status`로 STATUS 재생성 + 커밋 (규율 8).

## 윈도우 산출물 시너지 절차 (2026-07-15 시너지 감사 — 23에이전트 적대 검증)

윈도우 세션의 Telc C1 가이드·knowledge/german-c1-grammar-redemittel.md·V10 데이터셋과 이 구현을
결합하는 정본 절차. **핵심 실측**: knowledge/*.md는 어떤 경로로도 검색·색인되지 않는다 — 푸시만으로는
튜터가 활용 0. corpus/ 임포트(RAG 경로)와 증류 소스 등록(페르소나 경로)은 보완재라 둘 다 배선한다.

1. **[윈도우] 파일 푸시** — knowledge/german-c1-grammar-redemittel.md(+Telc 가이드 본문 포함)를
   그대로 커밋·푸시. 이게 없으면 아래 전부 무의미(기록 안 된 산출물은 존재하지 않는다).
2. **[컨테이너] corpus 임포트** — `npm run chacha:corpus -- md knowledge/german-c1-grammar-redemittel.md`
   → corpus/german-c1-grammar-redemittel.md 생성(git-tracked)+인덱스 자동 갱신. 이후 german/schreiben
   요청마다 관련 청크 최대 2개가 자동 주입된다(retrieveContext corpus 쿼터 — 배선은 이미 존재).
   임포트 후 `npm run chacha:rag-eval`로 기존 케이스 무회귀 확인(BM25 전역 df 변동) + german
   retrieval 케이스 additive 추가.
3. **[전 기기] 인덱스 재생성** — corpus_index.json은 .gitignore라 커밋되지 않는다. **서빙하는
   기기마다 pull 후 `npm run chacha:corpus:index` 1회 필수** — 안 하면 검색이 조용히 빈손이 된다
   (2026-07-14 rag-eval 6/11 전례와 같은 메커니즘).
4. **[윈도우] 증류 재실행** — HEADING_SOURCES에 `german-c1-grammar-redemittel`(target language)이
   선배선돼 있다(파일 부재 시 자동 skip). 푸시 후 증류를 돌리면 가이드가 language 페르소나로
   흡수된다. **주의**: 등록된 headings 키워드가 실제 파일 헤딩과 하나도 안 맞으면 조용히 0섹션 —
   증류 로그에서 이 소스의 섹션 수를 확인하고 안 맞으면 headings 배열을 실제 제목으로 보정.
5. **[윈도우] V10 검증** — 1,831행은 산술상 german 24카드 포함 빌드와 일치한다(시너지 감사가
   "미포함" 가설을 적대 검증으로 반박). 결정적 확인:
   `grep -c '"engine":"german"' <v10>/chacha_sft.train.jsonl` — **24 내외면 포함**(v10 후보로 유효),
   0이면 main 기반 빌드였다는 뜻(재빌드 필요). 단 **language 페르소나 규칙행은 어느 쪽이든 0**이다
   — 페르소나 미증류 + 빌더 PERSONA_FILES 등록이 이 브랜치에서야 추가됐기 때문. **정본 v10은
   이 브랜치 머지 + language 증류 후 재빌드**(그 전 스냅샷은 v10-pre로 로컬 보존만).
6. **[머지 순서] PR #63 먼저 → quality-speed 리베이스** (충돌 3파일 — traces.md append-only·
   STATUS MANUAL·learn-fable 인접 2줄, 전부 해소 용이 실측). 머지 후 결합 커밋 3건:
   ① ft-gate 4축화 — `chacha:german:eval` 결과(eval/results/german-*.json)를 축으로 편입 +
   **ft-gate behaviorResult 픽커 수정 필수**(현재 `!f.startsWith('domain-')` 필터라 german-*.json을
   행동 결과로 오인하는 잠복 버그 — quality-speed 브랜치 실측) ② S6 per-mode 정책 env에
   `german=chacha-llama8-fable,schreiben=chacha-llama8-fable`(코더 3B 대신 8B 언어모델 로컬 폴백 —
   코드 무변경, env 1줄) ③ speed-bench에 german/schreiben fixture.

## 검증 명령 모음

```bash
npm run chacha:german:eval:dry   # 게이트 구조 검증 (모델콜 0 — 회귀망)
npm run chacha:german:eval       # 실채점 (Ollama 필요 — 노트북)
node scripts/problems-verify.js --set german-c1-umformung   # 세트 실행 검증
npm run problems:audit           # 정적 게이트 (text_cases 분기 포함)
npm run chacha:audit:leakage     # 정답 유출 게이트 (german 분기 포함)
```
