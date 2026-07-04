# Chacha AI Router

Chacha 서버의 라우팅 순서:

```text
1. local_hints / knowledge / cache
2. Ollama local model
3. OpenAI-compatible remote provider, 기본은 NVIDIA NIM
4. 실패 시 가능한 다른 route로 fallback
```

핵심 라우팅 함수:

```js
routeAiRequest({ text, problemId, mode, studentCode, hasAttachment })
```

반환값:

```js
{
  provider,
  model,
  reason,
  confidence,
  allowRemote,
  retrievalNeeded,
  matchedKeywords,
  scores,
  costScore,
  latencyScore,
  qualityScore,
  valueScore
}
```

## 기본 정책

| 요청 | 기본 route |
|---|---|
| SQL/Python/debug/syntax/function/dialect | Ollama `qwen2.5-coder:3b` 우선 |
| 쉬운 설명, 비유, 독일어, 번역, 면접 표현, 요약 | Ollama `llama3.2:3b` 우선 |
| cleaning, geo, viz, maplibre | Ollama 우선, 코드/데이터 성격이면 Qwen |
| opendata, pipeline, api, pdf, wiesbaden, genesis, interview | NVIDIA/remote 우선 |
| 새 문제세트 생성 | NVIDIA/remote 우선, 실패하면 Ollama fallback |
| 질문에 `무료`, `로컬`, `Ollama`, `Qwen`, `Llama`가 있음 | Ollama 우선, Qwen/Llama 명시를 모델 선택에 반영 |
| 질문에 `NVIDIA`, `NIM`, `deep dive`, `딥다이브`, `깊게`가 있음 | remote 우선 |

라우터는 응답에 `routerIntent`를 포함한다. 이 값은 왜 Qwen/Llama/NVIDIA가 선택됐는지 디버깅하기 위한 규칙 기반 분류 결과다.

`valueScore`는 현재 다음 보수적 공식으로 계산한다:

```text
valueScore = qualityScore * 2 + intentScore * 3 - costScore - latencyScore + feedbackAdjustment
```

기본 profile은 Qwen `cost=1 latency=1 quality=8`, Llama `cost=1 latency=2 quality=8`, NVIDIA `cost=8 latency=5 quality=10`이다. 그래서 NVIDIA는 도메인/문서/생성 intent가 충분히 강할 때만 이기도록 설계되어 있다. `feedbackAdjustment`는 `AI_ROUTER_LEARNING=1`일 때만 적용된다.

## 환경 변수

```bash
AI_PROVIDER=nvidia
AI_PROVIDER_LABEL=NVIDIA NIM
AI_ALLOW_REMOTE=1
AI_ALLOW_PAID_PROVIDERS=0
AI_ROUTER=auto
AI_ROUTER_MIN_CONFIDENCE=0.6
AI_ROUTER_REMOTE_MIN_CONFIDENCE=0.72
AI_ROUTER_LOG=on
AI_ROUTER_LEARNING=0
AI_OLLAMA_BASE_URL=http://127.0.0.1:11434
AI_OLLAMA_MODEL=qwen2.5-coder:3b
AI_OLLAMA_STRONG_MODEL=qwen2.5-coder:3b
AI_LLAMA_MODEL=llama3.2:3b
AI_LOCAL_HELP_MODES=hint,debug,concept,syntax,function,dialect,cleaning,geo,viz,maplibre
AI_REMOTE_HELP_MODES=opendata,pipeline,api,pdf,wiesbaden,genesis,interview
```

`AI_ROUTER=ollama`로 두면 Ollama를 우선한다. `AI_ROUTER=remote`로 두면 NVIDIA 같은 원격 provider를 우선한다.
`AI_ALLOW_REMOTE=false`로 두면 API 키가 있어도 NVIDIA/remote 호출을 막는다.
GLM/Kimi 계열 유료 provider는 `AI_ALLOW_PAID_PROVIDERS=1`이 명시되지 않으면 비활성 상태로 둔다.
`AI_ROUTER_REMOTE_MIN_CONFIDENCE`보다 NVIDIA confidence가 낮으면 로컬 Llama/Qwen으로 내린다.
`AI_ROUTER_LEARNING=1`이면 `knowledge/router_learning.json`의 feedback adjustment를 valueScore에 더한다. 기본값은 안정성을 위해 off다.

NVIDIA 호출 전에는 `knowledge/local_hints.json`, `knowledge/de_terms.json`, `knowledge/wrong_patterns.json`에서 top 1-3 snippets만 검색해 프롬프트에 붙인다. `.env`나 API key처럼 보이는 값은 모델 호출 전에 `[REDACTED_SECRET]`로 가린다.

라우터 로그는 `logs/router.jsonl`에 저장된다. 저장 필드에는 provider, model, reason, confidence, matchedKeywords, scores, valueScore, latencyMs, fallback이 포함된다. 학생 피드백은 `/api/ai/router-feedback`로 받아 `logs/router_feedback.jsonl`에 저장할 수 있다.

## 사실 기준

현재 설치된 Ollama 모델만 실제 route 후보가 된다. `AI_LLAMA_MODEL=llama3.2:3b`는 Llama가 설치되어 있을 때만 선택된다. 설치되어 있지 않으면 Qwen이나 다른 설치 모델로 내려간다.

상태 확인:

```bash
curl http://localhost:3000/api/ai/status
```

토큰을 쓰지 않고 라우팅만 확인:

```bash
curl -s http://localhost:3000/api/ai/route-preview \
  -H 'Content-Type: application/json' \
  -d '{"mode":"concept","question":"OLAP Cube를 쉽게 비유로 설명해줘"}'
```

라우터 eval:

```bash
npm run chacha:router:eval
```

라우터 사용량 리포트:

```bash
npm run chacha:router:report
```

라우터 HTML 대시보드:

```bash
npm run chacha:router:dashboard
```

출력 파일은 `out/chacha/router-dashboard.html`이다.

피드백 기반 learning 파일 생성:

```bash
npm run chacha:router:learn
npm run chacha:router:learn -- --write
```

첫 명령은 dry-run으로 provider별 feedback adjustment 후보만 보여준다. `--write`를 붙이면 `knowledge/router_learning.json`을 생성한다. 실제 라우팅에 적용하려면 `.env`에서 `AI_ROUTER_LEARNING=1`을 켠다.

## 원격 2차 폴백 체인 (2026-07-04 추가)

원격 1차(NIM Nemotron)가 실패(401/429/5xx)하면, `.env`에 `AI_FALLBACK_PROVIDER=groq` +
`GROQ_API_KEY`가 설정된 경우에만 원격 2차(Groq, OpenAI 호환)를 한 번 시도한다.
그것도 실패하면 기존대로 다음 후보(로컬)→로컬 템플릿 순. 라우터 로그에는
`remoteFallback:true`로 기록된다. 미설정 시 동작 변화 없음.
정직 노트: Groq 무료 티어도 한도가 있다 — 이중화지 무제한이 아니다.

## 신규 모드 보너스 (office/research/critic/architect)

- `office-xlsx`·`office-docx`·`design` → qwen +3 (단순 스펙은 로컬로 충분)
- `office-pptx`·`office-pdf`·`research` → nvidia +4 (레이아웃·인용 판단)
- `critic`·`architect` → nvidia +8 (명시적 심층 모드 — 코드 키워드의 qwen 우세를 뒤집는 크기)

## 검색 컨텍스트 확장 (RAG)

`retrieveContext`가 기존 지식 3종에 더해 청크 인덱스(knowledge/corpus_index.json)에서
공식문서 코퍼스(corpus/, 최대 2개)와 성공패턴 exemplar(문제 풀이, 최대 1개)를 병합한다.
학습자가 현재 풀고 있는 문제의 exemplar는 정답 유출 가드로 제외된다.
인덱스 재생성: `npm run chacha:corpus:index` · 성공패턴 갱신: `npm run chacha:exemplars`.
