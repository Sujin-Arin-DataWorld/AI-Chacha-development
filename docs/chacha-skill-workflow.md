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

## 비용 절약 원칙

NVIDIA를 많이 호출하는 것이 목표가 아니다. NVIDIA로 좋은 설명을 만든 뒤, 검증된 설명을 `knowledge/local_hints.json`으로 승격해서 다음 호출을 줄이는 것이 목표다.
