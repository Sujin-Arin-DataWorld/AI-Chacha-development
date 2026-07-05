# Chacha × Fable 5 임포트 마스터플랜 — 컨테이너 세션용 구현 지시서

> **정직성 고지 (이 문서의 대전제):** 이 계획으로 Chacha가 Fable 5가 되지는 않는다.
> 로컬 3B/7B는 물론 Nemotron 550B 경로가 상한이며, 그것도 Fable 5는 아니다.
> 전이 가능한 것은 **행동방식·작업방식·스킬·검증 루프**이고, 전이 불가능한 것은
> **추론 깊이·수학·장문 프롬프트 준수**다. (상세: [5장](#5장-정직성-프레임))
>
> **독자:** 이후 Claude 컨테이너 세션(구현 담당). 사용자용 윈도우 절차는
> [chacha-windows-runbook.md](chacha-windows-runbook.md).
>
> **라인 참조 기준 커밋:** `87473f9` (2026-07-04). 라인 번호는 드리프트할 수 있으니 식별자로 재검색할 것.

## 배경 요약 (2026-07-04 진단)

- Fable 5 학습 파이프라인(`scripts/chacha-learn-fable.js`, 8단계)은 **코드 완성, 실행은 절반**:
  증류 100%(`knowledge/coach_persona_fable.json` — 규칙 33·카드 10·페르소나 912자),
  내장 1/3(`chacha-qwen-fable`만 생성), 평가 1/3(Nemotron 4.73/5 자기채점, qwen은 맥 8GB OOM 타임아웃으로 중단),
  ⑥피드백 ⑦라우터학습 ⑧대시보드 0%. 재실행은 윈도우에서 (런북 참조).
- 문서생성은 0%: `server.js`의 `serveAiOffice`(≈:1462)가 `scripts/lib/office-pipeline.js`를 require하지만
  **파일이 없다.** 단, `scripts/lib/nvidia-skills-runtime.js`의 SKILL_RULES에
  `office-docx`/`office-xlsx`/`office-pptx`/`design-html` 항목이 이미 예약되어 있고
  `scripts/office/build_*.py`·`requirements-office.txt`·`out/office`를 기대한다 — **설계 자리에 파일만 채우면 된다.**
- 스킬 로더(`skillDirs()` ≈:204)는 `.agents/skills/` 하위 폴더를 자동 발견한다 — 벤더링에 로더 수정 불필요.

---

## 1장. get_my_smarty 임포트 계획 (핵심)

### 메커니즘 3종

| 코드 | 메커니즘 | 대상 모델 | 크기 규율 |
|---|---|---|---|
| (a) | **증류 라운드 2** — `chacha-learn-fable.js`의 `SECTION_WHITELIST`(≈:181) 확장, Nemotron이 규칙·카드로 압축 | 로컬 3B/7B + Nemotron | 페르소나 총량 ≤ 2.4k자 (로컬 모델의 준수 한계) |
| (b) | **축자 벤더링** — `.agents/skills/<name>/` 폴더로 추가, `readSkillContent`/`collectSkillReferences`가 프롬프트에 주입 | **Nemotron 550B 전용** | 스킬당 ≤ 6k자 주입 (초과분은 참조 파일로 분리) |
| (c) | **서버 주입** — `AI_PERSONA_FILE` 패턴(`server.js` 페르소나 주입)과 동형의 컨텍스트 파일 | 요청 경로별 선택 | 요청당 1파일 |

**상위 규칙: 축자 원문은 Nemotron 전용, 로컬은 증류본만.** 3B/7B에 3,800줄 프롬프트를 주면
준수가 아니라 잡음이 된다 — 기존 파이프라인의 압축 원칙을 유지한다.

### 임포트 테이블

경로 약어: `GMS` = get_my_smarty 클론의 `Anthropic/`, `BS` = `GMS/Claude Code/bundled-skills/`.
(컨테이너 세션에는 두 저장소가 함께 클론된다.)

| # | 소스 | 역량 | 메커니즘 | 우선 | 이유 |
|---|---|---|---|---|---|
| 1 | **github.com/anthropics/skills** 의 `docx`·`xlsx`·`pptx`·`pdf` (Apache-2.0) | 문서생성 | (b) `.agents/skills/office-*`로 벤더링 + 빌더 스크립트의 설계 원본 | **P0** | Claude가 실제 쓰는 진짜 스킬이자 **유일한 합법 실행코드 소스**. GMS 캡처에는 스킬 본문이 없다(manifest·사용규칙만). SKILL_RULES가 이름을 이미 예약 |
| 2 | `GMS/claude-fable-5.md`의 `<file_creation_advice>`·`<skills>`·`<sharing_files>` | 문서생성 행동규칙 | (a) 증류 → `knowledge/office_persona_fable.json` + (c) Nemotron 축자 | **P0** | "파일 vs 채팅" 판단 기준, read-skill-first 패턴, 포맷 선택 규칙("문서 요청 → md, 명시적 Word 신호일 때만 docx") — Claude 문서생성의 **사용 규칙** 절반 |
| 3 | `GMS/claude-for-excel.md` (265줄) | 문서생성(xlsx)+검증 | Nemotron 축자 + **최종검토 체크리스트를 파이프라인 검증 단계로 기계화** | **P0** | "시트가 산출물, 채팅은 커버노트" 원칙 + `#REF!`·순환참조·깨진 수식 점검 절차 = `build_xlsx.py` 검증 로직의 설계 원본 |
| 4 | `GMS/Claude Code/claude-code-2.1.172-fable-5.md` **1~77행** (`# Harness`·`# Communicating with the user`·`# Context management` — `# Tools`(:78) 이전까지) | 코딩 페르소나 (VS Code) | (a) 증류 (헤딩 파서 신규 — 아래 S3 참조) → Continue `systemMessage` + Nemotron 축자 | **P0** | 결론 우선, "읽기 쉬움 > 짧음", 실패를 있는 그대로 보고, 코드 주석 규율 — **Claude 없는 VS Code에서 재현 가능한 Fable 5 코딩 행동의 정수** |
| 5 | `BS/verify.md` | 코딩 품질 루프 | (b) `chacha-verify`로 각색 벤더링 | P1 | "끝났다고 말하기 전에 실제로 돌려서 관찰" — 모델 크기와 무관하게 전이되는 절차 |
| 6 | `BS/code-review/` (README + 등급별 low~max) | 코딩 | 파인더 관점들 → **단일 패스 체크리스트로 증류**(로컬용) / Nemotron엔 `medium.md` 축자 | P1 | 리뷰 관점(정확성·단순화·효율)은 가치가 있으나 멀티에이전트 오케스트레이션은 임포트 불가 — 관점만 가져온다 |
| 7 | `BS/simplify.md` | 코딩 | #6과 동일 각색 | P1 | 품질 전용 루프(버그 헌팅과 분리) — 코치의 "패턴매칭 금지" 원칙과 궁합 |
| 8 | `BS/dataviz/` 전체 (SKILL.md + references 7종 + `validate_palette.js`) | 차트/시각화 | (b) 폴더째 축자 | P1 | Lagebild·플래그십 대시보드에 직결. `validate_palette.js`는 Node 제로 의존성 즉시 실행 — 이 repo 철학과 일치 |
| 9 | `BS/artifact-design.md` | design-html | (b) 축자 | P1 | SKILL_RULES의 `design-html` 자리가 이미 있음. 짧아서(≈60줄) 로컬 주입도 가능한 예외 |
| 10 | `BS/deep-research/` (SKILL.md + workflow-script.js) | 리서치 | **절차만 각색**: Nemotron 순차 호출 루프, 소스 = 로컬 코퍼스(`knowledge/`·`reference/`) + 화이트리스트 fetch(destatis·opendata.wiesbaden 등) | P1 | WebSearch 도구는 없지만 **분해→수집→적대적 검증→인용 합성** 워크플로는 전이 가능. 통계청 업무(출처 방어)에 직결 |
| 11 | `GMS/claude-fable-5.md`의 `<citation_instructions>`·`<search_usage_guidelines>`·`<core_search_behaviors>` | 리서치 행동규칙 | (a) 증류 | P1 | #10의 행동 반쪽 — 인용 규율, 검색 전 지식 확인, 과검색 방지 |
| 12 | `GMS/claude-fable-5.md`의 `<self_check_before_responding>`·`<request_evaluation_checklist>`·`<never_just_acknowledge>`·`<lists_and_bullets>` | 페르소나 보강 | (a) `SECTION_WHITELIST` 확장 | P2 | 기존 6섹션에 없는 응답 품질 루프(보내기 전 자기점검, 인정만 하고 끝내기 금지, 리스트 남용 금지) |
| 13 | `BS/code-review/`의 xhigh/max + report-findings-tool | 심층 리뷰 | Nemotron 전용 축자 | P2 | 로컬 주입 금지(길이·복잡도). 월 1회 수준의 깊은 감사용 |
| 14 | `GMS/claude-design.md` (9,199줄) | design-html 확장 | **보류** — 필요 섹션만 채굴 | P2 | 너무 큼. #9로 충분한지 먼저 확인 |

### 명시적 제외 (임포트 금지)

| 제외 대상 | 이유 |
|---|---|
| `<memory_*>`·`<preferences_*>`·`<past_chats_tools>` 전부 | Chacha에 메모리 시스템이 없다 — 있는 척하는 행동을 유발 (정직성 원칙 위배) |
| 도구 JSONSchema 전부 (claude-fable-5.md 도구 정의부, claude-code :78 이후 ~1,740줄) | 소형 모델의 **도구 호출 환각** 유발. Chacha의 도구는 라우터·스킬 러너뿐 |
| `<product_information>`·`<mcp_*>`·`<computer_use>`·아티팩트/검색 도구 사용법 | claude.ai 제품 전용 — Chacha 환경에 대응물 없음 |
| `<critical_child_safety_instructions>` | 파이프라인이 이미 제외(`SECTION_EXCLUDE`) — 단독 사용자용 코치에 불필요한 토큰 |
| 저작권 예시 원문 | 증류 규칙 1줄("긴 인용 금지·출처 표기")로 대체 |
| `BS/debug.md`·run·init·batch·compact·loop·schedule·update-config 등 | Claude Code 하네스 전용(세션·설정 관리) — Chacha에 대응 개념 없음 |
| **"You are Claude / Fable 5" 정체성 문장 전부** | Chacha는 Chacha다. 증류 시 정체성 문장은 폐기하고 행동 규칙만 추출 (Claude 자칭 금지 — 5장) |
| sonnet-5·opus-4.8 형제 캡처 | fable-5 캡처의 부분집합 — 중복 |

### 법적 프레임

- **실행 코드 벤더링은 Apache-2.0 공식 `anthropics/skills`만.** 벤더링 시 각 스킬 폴더에
  LICENSE 사본 + 출처 NOTICE를 넣고, `skills-lock.json`에 source·hash를 기록(기존 패턴 재사용).
- 유출 캡처 텍스트(get_my_smarty)는 **개인용 행동 증류의 참고 원문으로만** 사용. 축자 재배포 금지 —
  이 저장소에 캡처 원문을 복사해 넣지 않는다 (증류 산출물 JSON만 커밋).

---

## 2장. 오피스 파이프라인 설계 (생성 전용)

사용자 결정: **파일 생성만** (.xlsx/.docx/.pptx/.pdf). 읽기·편집은 범위 밖.

### 원칙: spec-first

모델이 파이썬 코드를 직접 쓰게 하지 않는다 — 로컬 7B의 임의 코드 생성-실행은 신뢰할 수 없고,
Nemotron이라도 실행 코드 검증보다 **JSON 스펙 검증**이 훨씬 좁고 안전하다.
모델의 출력은 스펙뿐이고, 파일을 만드는 것은 이 repo가 소유한 결정적 빌더다.
(anthropics/skills의 스킬 문서가 스펙 어휘를, claude-for-excel 체크리스트가 검증 항목을 제공.)

### 6단계 흐름

```
요청 → ① 타입 결정 (body.type 또는 키워드: SKILL_RULES keywords 재사용)
     → ② 스킬 컨텍스트 주입 (readSkillContent('office-<type>') + knowledge/office_persona_fable.json)
     → ③ 모델이 JSON 스펙만 출력 (routeAiRequest({mode:'office-<type>'}))
     → ④ 스펙 검증 (schema/office-<type>.schema.json + 수식 화이트리스트 + 경로 탈출 차단)
     → ⑤ .venv 파이썬 빌더 실행: scripts/office/build_<type>.py --spec <spec.json> --out out/office/<이름>.<ext>
     → ⑥ 산출물 재개방 스모크 (openpyxl/python-docx/python-pptx/pypdf로 다시 열어 검증)
     → {ok, outputPath, specPath}  (실패 시 422 — server.js serveAiOffice 기존 계약 준수)
```

### 생성할 파일 (S1~S2)

| 파일 | 역할 |
|---|---|
| `scripts/lib/office-pipeline.js` | `runOfficePipeline({root, request, type, lang, model})` — server.js가 이미 require하는 계약 구현 |
| `scripts/office/build_xlsx.py` | openpyxl. 시트·셀·**살아있는 수식**·서식. claude-for-excel 체크리스트 기계화(`#REF!`·순환참조 검출) |
| `scripts/office/build_docx.py` | python-docx. 제목·목차·표·헤더푸터 |
| `scripts/office/build_pptx.py` | python-pptx. 슬라이드 레이아웃·발표자 노트 |
| `scripts/office/build_pdf.py` | **reportlab 순수 파이썬 + 맑은 고딕(`C:\Windows\Fonts\malgun.ttf`) 임베드** — 한국어+독일어 움라우트 동시 해결, MS Office/LibreOffice 불요 |
| `scripts/office/build_design_html.py` | 자체완결 HTML+SVG (제로 의존성) — SKILL_RULES `design-html` 대응 |
| `scripts/chacha-office.js` | CLI (`npm run chacha:office` — package.json에 이미 등록됨) |
| `scripts/office-smoke.js` | **API 키 없이** 고정 스펙 fixture로 빌더 5종 실행+재개방 검증 (`npm run office:smoke`) |
| `requirements-office.txt` | openpyxl·python-docx·python-pptx·reportlab·pypdf (SKILL_RULES가 이미 이 파일명을 기대) |

PDF 대안 비교(문서화만): docx2pdf는 Word 설치 필수 → 제외. LibreOffice headless는 350MB 설치 → 안내만.
Playwright print-to-PDF는 design-html의 P2 티어로 유보.

### 라우팅 확장

- mode 보너스(기존 `chacha-router.js` 패턴에 추가): `office-xlsx`·`office-docx`·`design` → **qwen +3** (단순 문서는 로컬로 충분·무료), `office-pptx`·`office-pdf` → **nvidia +4** (레이아웃 판단이 무거움)
- **복잡도 승격**: 스펙 요청에 차트·다중 시트(>3)·슬라이드 6장↑·"Bericht/보고서 전체" 신호 → nvidia로 승격
- `eval/chacha_router_eval.json`에 오피스 회귀 케이스 4개 추가 (xlsx→qwen, pptx→nvidia, 승격 케이스, 커스텀 모델명 생존)

---

## 3장. 세션 로드맵 — 진행 현황 (2026-07-04 갱신)

| 세션 | 범위 | 상태 |
|---|---|---|
| **S1·S2** | 오피스 파이프라인 + 스킬 4종 + LoRA(`chacha-office`) | ✅ **맥 세션이 구현 완료** (커밋 5261451 — 이 문서의 설계와 별개로 pydantic 스펙검증+수리 왕복 방식으로 구현됨). 컨테이너 세션이 재검증(pytest 8/8)하고 **PDF 빌더**(reportlab+맑은고딕)·윈도우 이식성(`.venv/Scripts` 폴백)·라우터 office 모드+회귀 5케이스를 보강 |
| **S3** (라운드 2 증류) | MODELS env 파라미터화 + qwen35/llama8 신세대 엔트리 + 헤딩 파서 + 섹션 확장 + 페르소나 5종 + Continue config | ✅ **코드 완성** (2026-07-04 컨테이너 세션). 소스가 계획보다 확장됨: GPT-5.5/Codex 캡처 4종(`reference/openai-prompts/`) + Claude 작업 프로세스 플레이북(`.agents/skills/chacha-process/`) 포함 총 18개 헤딩 소스 — **복합 학습**. 실행은 윈도우(런북 5절) |
| **파인튜닝 트랙** (신규) | 시드 36건 + 데이터셋 빌더 + Colab QLoRA 노트북 + Modelfile 3종 | ✅ 코드 완성 — [chacha-finetune.md](chacha-finetune.md). 실행은 Colab |
| **S5** (리서치 모드) | `/api/ai/research` + `chacha:research` CLI + chacha-research 스킬 | ✅ 구현 완료 (분해→로컬 코퍼스+화이트리스트 fetch→인용 합성, 키 없으면 정직 실패) |
| **S4** (교차 평가) | `AI_JUDGE_MODEL` 교차 심판으로 자기채점 제거 + fixture 확장(오피스 5·코딩 5) | ⬜ 다음 세션 |
| **S6** (선택) | Continue /verify·/review 프롬프트 + Playwright print-to-PDF 티어 | ⬜ 보류 |

**추가 검토 기록**: `get_my_smarty/Qwen/qwen-3.6-plus.md`(232줄)는 내용 대부분이 도구
JSONSchema라 "도구 스키마 임포트 금지" 규칙에 따라 제외. `reference/openai-prompts/gpt-5.5-pro-api.md`도
API 설정뿐이라 제외 (해당 폴더 README에 기록). 로컬 Qwen 신세대는 Qwen3.6 오픈웨이트(27B/35B-A3B)가
18GB 노트북에 안 들어가 **qwen3.5:9b**로 확정.

---

## 4장. 윈도우 실행과의 분담

- 컨테이너 세션(이 문서): 코드·스킬·증류 로직 구현, 드라이런 검증까지.
- 윈도우(런북): Ollama 실모델 실행이 필요한 모든 것 — 파이프라인 재실행, 평가, `.env` 전환,
  Continue 연결, 일일 사용. **컨테이너에는 GPU도 Ollama 모델도 없다 — 실모델 검증을 컨테이너에서 하는 척하지 않는다.**

---

## 5장. 정직성 프레임

기존 장치 위에 얹는다: `HONESTY_HEADER`(nvidia-skills-runtime.js), 페르소나 `honesty` 필드,
blocked 스킬의 "참고자료 모드" 강제 헤더, 대시보드 자기채점 ⚠ 배지.

**전이됨 (이 계획이 실제로 옮기는 것):**
- 행동 규칙 — 정직·간결·결론우선·아첨 금지·모르면 모른다고 말함
- 워크플로 절차 — read-skill-first, spec-first 생성, 검증 루프(verify), 리뷰 관점, 리서치 단계
- 스킬 문서 + 결정적 실행 코드 (빌더·팔레트 검증기)
- 라우팅·피드백 학습 (어떤 작업을 어떤 모델에게)

**전이 안 됨 (하는 척하지 않는 것):**
- 추론 깊이·수학 — 3B/7B ≠ 550B ≠ Fable 5. 체인이 길어지면 로컬 모델은 무너진다
- 3,800줄 프롬프트 준수 — 로컬 페르소나 상한 2.4k자는 이 한계의 인정
- 임의 코드 생성-실행 신뢰성 — 그래서 spec-first
- 멀티에이전트 오케스트레이션·도구 폭 — Claude Code 하네스 전용 스킬을 제외한 이유

**운영 규칙:**
1. Chacha는 어떤 경로에서도 자신을 Claude/Fable로 칭하지 않는다 (증류 시 정체성 문장 폐기)
2. 자기채점(selfJudged) 결과는 항상 플래그 — S4에서 교차 심판으로 제거
3. 이 문서와 런북 머리말에 역량 천장 고지 유지

**외부 의견 판정 기록 (2026-07-04, Gemini 제안)**: 채택 — Actor-Critic 자가검증 루프
(office-pipeline이 실측 증명한 패턴의 일반화 → critic-loop.js), 성공패턴 Dense RAG(트레이너
검증 문제 268건 → exemplars), Groq 무료 폴백(이후 2026-07-05 사용자 결정으로 **제거** — git 이력에 보존), 아키텍트 모드(마스터 프롬프트
각색). **기각** — LLM 라우터(룰 기반이 결정적·0ms·23케이스 검증, 8B 라우팅은 지연+비결정성만
추가), 벡터 DB(수백 파일 규모에선 BM25-lite로 충분 — 제로 의존성 철학), SaaS 구독 전환(목표가
"구독 제로" — 단 Cursor는 폴백 문서로 준비, docs/chacha-cursor-fallback.md).

**Google 캡처 판정 기록 (2026-07-05)**: 채택 3종 — `ai-studio-build.md`(Baseline Guidelines:
의도 파악 우선·No Mock Data → coding), `antigravity-cli.md`(Technology Stack·Design Aesthetics·
Implementation Workflow·SEO → design; skills/subagents 등 하네스 절은 제외), `notebooklm-chat.md`
(문장 단위 [i] 인용·소스 밖 정보 명시 → research — 인용 규율의 최고 표본). **제외** —
`nano-banana-2-api.md`: 87줄 전부 도구 JSONSchema(행동 규칙 0줄) → 도구 스키마 임포트 금지 규칙.
**환각 금지 절대 규칙 주입(같은 날)**: CORE_COACH_RULES·COMMON_MANDATE(전 페르소나 합성에 자동
첨부)·SFT SYSTEM 문장(시드 36건 일괄 갱신)·FT Modelfile·서버 프롬프트·Continue/Cursor 설정 —
모든 주입 지점에 기계적으로 강제. 정직성 프레임의 협상 불가 최상위 규칙.
