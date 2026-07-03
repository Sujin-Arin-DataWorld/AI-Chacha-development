# Chacha AI Router

Chacha 서버의 라우팅 순서:

```text
1. local_hints / knowledge / cache
2. Ollama local model
3. OpenAI-compatible remote provider, 기본은 NVIDIA NIM
4. 실패 시 가능한 다른 route로 fallback
```

## 기본 정책

| 요청 | 기본 route |
|---|---|
| hint, debug, concept, syntax, function, dialect | Ollama 우선 |
| cleaning, geo, viz, maplibre | Ollama 우선 |
| opendata, pipeline, api, pdf, wiesbaden, genesis, interview | NVIDIA/remote 우선 |
| 새 문제세트 생성 | NVIDIA/remote 우선, 실패하면 Ollama fallback |
| 질문에 `무료`, `로컬`, `Ollama`, `Qwen`, `Llama`가 있음 | Ollama 우선 |
| 질문에 `NVIDIA`, `NIM`, `deep dive`, `딥다이브`, `깊게`가 있음 | remote 우선 |

## 환경 변수

```bash
AI_ROUTER=auto
AI_OLLAMA_BASE_URL=http://127.0.0.1:11434
AI_OLLAMA_MODEL=qwen2.5-coder:3b
AI_OLLAMA_STRONG_MODEL=qwen2.5-coder:7b
AI_LLAMA_MODEL=llama3.1:8b
AI_LOCAL_HELP_MODES=hint,debug,concept,syntax,function,dialect,cleaning,geo,viz,maplibre
AI_REMOTE_HELP_MODES=opendata,pipeline,api,pdf,wiesbaden,genesis,interview
```

`AI_ROUTER=ollama`로 두면 Ollama를 우선한다. `AI_ROUTER=remote`로 두면 NVIDIA 같은 원격 provider를 우선한다.

## 사실 기준

현재 설치된 Ollama 모델만 실제 route 후보가 된다. `AI_LLAMA_MODEL=llama3.1:8b`는 Llama가 설치되어 있을 때만 선택된다. 설치되어 있지 않으면 Qwen이나 다른 설치 모델로 내려간다.

상태 확인:

```bash
curl http://localhost:3000/api/ai/status
```
