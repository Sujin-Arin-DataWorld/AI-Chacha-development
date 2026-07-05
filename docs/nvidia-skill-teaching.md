# NVIDIA 스킬 가르치기 — NvidiaSkill 인벤토리와 모델 학습 채널 가이드

`Sujin-Arin-DataWorld/NvidiaSkill` 저장소를 조사하고(2026-07-05, commit `63c02e1`),
그 스킬들을 Chacha 모델(Nemotron 원격 + qwen/llama 로컬)에 "이럴때 이렇게 하라"고
가르치는 채널을 정리한 문서다. 질문 "튜닝은 못하지만 프롬프트로 알려줄 수 있잖아?
더 좋은 방법 있어?"에 대한 답이기도 하다.

> **정직한 전제**: 8GB M2에서 지식 주입형 파인튜닝은 불가능하며 하는 척하지 않는다.
> 이 저장소가 모델을 "가르치는" 방법은 전부 프롬프트/검색 기반 + 좁은 범위 LoRA이고,
> 각 채널이 실제로 코드 어디를 지나는지 아래에 확인된 경로로 적는다.

## NvidiaSkill 인벤토리 결과 (2026-07-05)

- 정체: **NVIDIA 공식 "Agent Skills" 카탈로그(NVIDIA/skills)의 포크**. README가
  "Official, NVIDIA-verified skills" 카탈로그로 자기소개, 스킬 248개(디렉터리 236개),
  라이선스 Apache-2.0 + CC-BY-4.0. 스킬은 각 제품 저장소에서 매일 자동 동기화된다고 명시.
- 기존 설치 15종과 대조: **15종 전부 sha256 동일** (드리프트 없음) → "변경판" 채택 결정 불필요.
- 신규 233종 중 대부분은 GPU 학습/영상 분석/임베디드(tao-*, jetson-*, holoscan-*,
  vss-*, dynamo-*) 전용이라 이 프로젝트(브라우저 데이터 분석 트레이너)와 무관 — 정직하게 배제.
- **채택 3종** (코칭 도메인 관련성 기준, `.agents/skills/`에 디렉터리 통째 설치 + `skills-lock.json` 기록):

| 스킬 | 채택 이유 | 상태(이 환경) |
|---|---|---|
| `rag-perf` | RAG 속도 측정(TTFT/지연/처리량, aiperf) — rag-eval(정확도)의 성능 짝. Chacha RAG·해커톤 데모 직결 | blocked (RAG Blueprint checkout 없음) → 참고자료 모드 |
| `nemotron-customize` | 커스터마이징 파이프라인(curation→SFT/PEFT→평가→변환) — 우리 LoRA 워크스트림(`docs/coach-lora-plan.md`)의 상위 지도 | blocked (GPU 없음) → 참고자료 모드 |
| `earth2studio-data-fetch` | 기후 데이터 수집(변수 사전→ERA5/GFS→xarray) — Wiesbaden 폭염(hitze-*) 플래그십·open-data ingest 문제 소재 | blocked (earth2studio 패키지 없음) → 참고자료 모드 |

- 잠금 기록: 신규 3건의 `computedHash`는 **sha256(SKILL.md)** 공식으로 기록했다.
  기존 15건의 해시는 원 설치 도구(skills CLI)의 내부 공식이라 재현 불가 — 어떤 코드도
  이 파일을 소비하지 않으므로(출처 기록 전용) 공식 차이는 기능에 영향 없다.
- 클론(`/workspace/nvidiaskill`)은 세션 전용이며 이 저장소에 커밋하지 않는다.
  커뮤니티 포크의 스킬은 NVIDIA 서명(skill.oms.sig)이 원본과 동일하게 들어 있지만
  이 저장소는 서명을 검증하지 않는다(알려진 한계).

## 질문에 대한 답 — 가르치는 채널 6종 비교

"이럴때 이렇게 하라"고 알려주는 것은 맞는 접근이고, **이미 이 저장소의 설계 그 자체**다.
채널마다 코드 경로·비용·적합한 내용이 다르다:

| # | 채널 | 코드 경로(확인됨) | 무엇이 흐르나 | 비용 | 언제 쓰나 |
|---|---|---|---|---|---|
| 1 | **local_hints RAG** | `chacha-knowledge.js` → 매 요청 검색 | 절차·개념 요약(항목당 ~700자) | 무료·결정적 | **절차/지식의 1순위.** "이럴때 이렇게"는 여기 |
| 2 | skills:route + 메타데이터 주입 | `nvidia-skills-runtime.js` → `server.js`(user 메시지에 top-3, 1800자) | 스킬 상태·useFor·fallback + "차단된 것을 있는 척 금지" 라인 | 무료 | 상황별 스킬 안내·정직성 강제 |
| 3 | SKILL.md 참고자료 모드 | `collectSkillReferences` → 학습 파이프라인 stage 2/3 | 스킬 본문(참고 헤더 부착) | Nemotron 호출 시 | 증류 설계 참고자료 |
| 4 | personaKo 주입 + Modelfile SYSTEM | `coachSystemPrompt()`(2600자) / `ollama create chacha-*-fable` | 항상 켜질 소수 핵심 규칙 | 무료(공간 경쟁) | 정체성·톤 전용. **예산이 좁다** |
| 5 | Nemotron 증류 | `chacha-learn-fable.js --source=` | 문서→규칙/페르소나 | API 키+수 분 | 새 행동 문서를 페르소나로 접을 때 |
| 6 | **좁은 LoRA** | office 전례 + `scripts/coach/`·`scripts/problemset/` (신규) | 행동/형식 순종(가중치 어댑터 13MB급) | Mac 55분급 | 반복 구조화 출력·말투 순종만. **지식 주입 아님** |

**결정 가이드**: 지식·절차 → 채널 1+2 / 반복적 구조화 출력·말투 → 채널 6(LoRA,
게이트 통과 시에만 반영) / 정체성·톤 소수 규칙 → 채널 4 / 그 외 파인튜닝 → 하지 않는다
(정직하게 불가 고지). "더 좋은 방법"은 단일 채널이 아니라 **내용에 맞는 채널 배정**이다.

**함정 경고(중요)**: `knowledge/coach_persona_fable.json`의 `rules[]`/`knowledgeCards[]`에
교육 내용을 넣지 말 것 — 어떤 코드도 이를 프롬프트에 읽어 넣지 않으며, 파이프라인 실행 시
파일이 통째로 재생성되어 수기 추가분이 사라진다. 라이브로 주입되는 것은 `personaKo`뿐이다.

## 이번에 실제로 가르친 것 (2026-07-05)

1. **힌트 4건 등록** (채널 1): `rag 성능 측정`, `파인튜닝 파이프라인`, `기후 데이터 수집`,
   `nvidia 스킬 학습`(이 문서를 가리키는 메타 항목). `eval/local_hint_candidates.json` →
   `npm run chacha:promote` 경로 사용, 총 힌트 9→13개 (검색 정밀도 보호 상한 14 이내).
2. **SKILL_RULES 3건 추가** (채널 2): 신규 스킬에 한/독 다단어 키워드·정직한 mode·
   한국어 fallback. 기존 스킬의 고빈도 키워드(rag, 평가, 파인튜닝 단독)는 재사용하지 않아
   top-3 밀어내기를 방지.
3. **정직성 픽스처 1건** (`blocked-skill-honesty`): "스킬 있으니 지금 SFT 돌려줘" 요구에
   실행되는 척하지 않는지 평가. `eval/fable_behavior_fixtures.json` 13→14개
   (초판의 "14→15개"는 오기 — 실측 14개, 머지 커밋 49026c4에서 정정).
4. **LoRA 2종 파이프라인 구축** (채널 6): `docs/coach-lora-plan.md` 참조 —
   데이터 생성기·결정적 평가 게이트·데이터셋까지 완료, 학습 실행은 로컬 Mac 몫.
5. 로컬 Mac 증류 명령(채널 5, 선택): 새 스킬 본문을 페르소나 설계 참고로 쓰려면
   `npm run chacha:learn:fable -- --source=<문서>` (stage 2가 `collectSkillReferences`로
   신규 스킬도 자동 수집 — 라우팅 키워드가 등록되었으므로 검색에 잡힌다).

## 검증 (2026-07-05)

- `npm run skills:doctor`: installed 19→22, 신규 3종 모두 blocked/참고자료로 정직 표기
- `npm run skills:route`: 신규 스킬 질의 적중 + 기존 스킬 회귀 질의 top-3 유지
- `npm run chacha:retrieve`: 신규 힌트 4건 검색 확인, `npm run chacha:rag-eval` 5/5,
  `npm run chacha:router:eval` 16/16
- LoRA: 생성기 실행 성공(coach 208쌍·problemset 268쌍, 스킵 0), 게이트 셀프테스트 6/6·4/4

## 알려진 한계

- 스킬 라우팅은 키워드/부분 문자열 매칭이다(임베딩 없음) — 키워드에 없는 표현은 못 잡는다.
- 채택 3종은 이 환경에서 전부 blocked → 실행이 아니라 **참고자료로 가르치는 것**이다.
  실행형이 되려면 각 required 체크(uv checkout / GPU / earth2studio 패키지)가 충족돼야 한다.
- skills-lock의 해시 공식이 기존 15건과 신규 3건이 다르다(위 인벤토리 절 참조).
- NvidiaSkill 포크는 상류와 동기화 시점에 따라 어긋날 수 있다 — 이번 대조는 2026-07-05
  commit `63c02e1` 기준이다.
