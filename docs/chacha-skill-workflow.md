# Chacha Skill Workflow

설치한 NVIDIA skills는 그냥 두면 실행되지 않는다. Chacha에서는 아래 순서로 강제로 끼워 넣는다.

```text
local_hints 확인
-> de_terms / wrong_patterns 검색
-> knowledge context 생성
-> 부족할 때만 NVIDIA 호출
-> 답변 로그 저장
-> eval 점수화
-> 좋은 답변을 local_hints로 승격
```

## 지금 바로 쓰는 흐름

```bash
npm run chacha:retrieve -- "RANK랑 DENSE_RANK 차이"
npm run chacha:rag-eval
npm run skills:doctor
npm run skills:route -- "PDF에서 표 추출하고 근거 인용"
```

좋은 답변 후보가 생기면 `eval/local_hint_candidates.example.json` 형식으로 파일을 만들고 승격한다.

```bash
npm run chacha:promote -- eval/local_hint_candidates.json
```

`eval/local_hint_candidates.json`은 바로 실행해볼 수 있는 starter 후보 파일이다. 실제 운영에서는 이 파일에 점수 9점 이상 후보를 추가한 뒤 같은 명령으로 `knowledge/local_hints.json`에 승격한다.

## Skill별 역할

| Skill | 지금 역할 | Chacha 연결 |
|---|---|---|
| data-designer | 문제/데이터 생성 아이디어 | 새 문제세트 생성 시 데이터, 오답패턴, 힌트까지 한 세트로 설계 |
| nemo-retriever | 관련 지식만 찾아 보내기 | `knowledge/` 검색 컨텍스트로 토큰 절약 |
| rag-eval | 답변 품질 평가 | `eval/chacha_rag_eval.json` 규칙으로 정답 누출, 길이, DE 줄 검사 |
| accelerated-computing-cudf | 고급 데이터 엔지니어 콘텐츠 | 나중에 pandas vs cuDF 심화 세트로 확장 |
| cuopt-server-common | 최적화 REST 서버 개념 | 라우팅/도달성/해커톤 최적화 챌린지 만들 때 사용 |
| skill-card-generator | 거버넌스 카드 생성 전용 | 일상 코칭에는 쓰지 않고, 스킬 문서 리뷰가 필요할 때만 사용 |

## 런타임 통합의 정직한 기준

Chacha는 `.agents/skills`를 읽어서 설치된 skill을 감지하고 `/api/ai/skills`와 `npm run skills:doctor`에 상태를 표시한다.

상태는 세 가지다.

| 상태 | 의미 |
|---|---|
| ready | 필요한 CLI/파일/런타임 조건이 현재 repo에서 충족됨 |
| blocked | skill은 설치됐지만 필요한 CLI, GPU, index, source checkout, Python 패키지가 없음 |
| reference | 실행형 skill이 아니라 agent 지침/개념 문서로 쓰는 것이 맞음 |

중요한 원칙: blocked skill은 Chacha 프롬프트에 “막혀 있음”으로 들어간다. 그래서 Chacha는 NeMo Retriever index, cuDF GPU 실행, NVIDIA RAG Blueprint 서버가 실제로 없는데 있는 척하면 안 된다.

## 비용 절약 원칙

NVIDIA를 많이 호출하는 것이 목표가 아니다. NVIDIA로 좋은 설명을 만든 뒤, 검증된 설명을 `knowledge/local_hints.json`으로 승격해서 다음 호출을 줄이는 것이 목표다.

## 스킬 작성 규범 (2026-07-05 — bundled-skills 벤치마킹)

Claude Code 번들 스킬 45개의 구조 분석(`docs/smarty-integration-analysis.md` 항목 6)에서
이식한 규범. 새 스킬을 만들거나 기존 스킬을 손볼 때 이 순서로 맞춘다:

1. **frontmatter에 발동 조건 명시**: `name`/`description`에 더해 **when_to_use**(언제 이 스킬을
   쓰고 언제 쓰지 않는지)를 SKILL.md 머리에 적는다. 라우팅(`skills:route`)이 설명문에
   의존하므로 발동 조건이 없는 스킬은 검색에서 헛돈다.
2. **본문은 절차, 참고는 분리**: SKILL.md 본문에는 실행 절차만. 긴 배경지식·표·예제는
   `references/` 하위 파일로 나누고 본문에서 링크한다 (dataviz 스킬의 references 7개 패턴).
3. **검증은 실행 스크립트로**: BENCHMARK.md의 판정 기준은 가능하면 눈대중 서술 대신
   실행 가능한 스크립트/명령으로 적는다 ("팔레트 유효성은 validate_palette 실행으로 판정" 패턴).
   blocked 스킬은 기존 원칙대로 참고자료 모드를 유지한다.
4. **변형은 별도 파일로**: 난이도·노력 수준별 변형이 필요하면 본문에 분기를 넣지 말고
   code-review 스킬의 low~max처럼 변형 파일을 나란히 둔다.

기존 19개 스킬에는 손볼 때 점진 적용한다(일괄 개편 아님).
