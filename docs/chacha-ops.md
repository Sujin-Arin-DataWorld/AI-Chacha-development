
# Chacha 운영 노트

Chacha는 이 repo 안에서 세 가지 역할을 한다.

1. **학습 코치**: 트레이너 문제 화면에서 힌트, 오류 분석, Python/R 함수, SQL dialect, Open Data, Pipeline, API, PDF/표, 정제, Wiesbaden, GENESIS, Geo, MapLibre, 시각화를 설명한다.
2. **검증/피치 보조**: `npm run chacha:report`가 감사 결과를 읽고 검증 리포트, 해커톤 피치 초안, 모델 운영 메모를 만든다.
3. **모델 실험 하네스**: `npm run chacha:eval -- --models modelA,modelB`로 같은 테스트 프롬프트를 여러 OpenAI-compatible 모델에 던져 수동 점수표를 만든다.

돈을 아끼는 VS Code/로컬 우선 루트는 [free-vscode.md](free-vscode.md)를 먼저 본다.

## 기본 설정

`.env`에는 실제 키를 넣고, `.env.example`은 템플릿으로 둔다.

```bash
AI_COACH_NAME=Chacha
AI_PROVIDER=nvidia
AI_PROVIDER_LABEL=NVIDIA NIM
AI_PROFILE=wiesbaden-open-data-coach
AI_DE_ASSIST=compact
AI_FREE_FIRST=1
AI_LOCAL_FALLBACK=1
AI_CACHE=on
AI_CACHE_MAX=80
AI_API_KEY=...
AI_BASE_URL=https://integrate.api.nvidia.com/v1
AI_MODEL=nvidia/nemotron-3-ultra-550b-a55b
```

기존 `NVIDIA_API_KEY`, `NVIDIA_BASE_URL`, `NVIDIA_MODEL`도 계속 작동한다.

`AI_DE_ASSIST=compact`는 한국어 설명을 기본으로 유지하면서 답변 끝에 독일어 용어 1~3개와 짧은 업무 표현 1개만 붙이는 설정이다. 토큰을 아끼고 싶거나 집중 모드가 필요하면 `AI_DE_ASSIST=off`로 끈다.

`AI_FREE_FIRST=1`은 기본 개념 질문을 로컬 템플릿으로 먼저 처리한다. `AI_LOCAL_FALLBACK=1`이면 API 키가 없거나 원격 호출이 실패해도 기본 힌트는 계속 나온다. `AI_CACHE=on`은 같은 문제/질문/코드 조합의 답변을 메모리에서 재사용한다.

## 다른 모델 가능성 열어두기

모델을 바꾸고 싶을 때 코드를 고치지 말고 `.env`만 바꾼다.

```bash
AI_PROVIDER=openai-compatible
AI_PROVIDER_LABEL=My Test Provider
AI_API_KEY=...
AI_BASE_URL=https://example.com/v1
AI_MODEL=provider/model-id
```

`AI_API_KEY` 하나로 통일하는 것이 가장 단순하다. 그래도 provider별 키를 따로 관리하고 싶으면 `ZAI_API_KEY`, `MOONSHOT_API_KEY`, `KIMI_API_KEY`, `OPENAI_API_KEY`, `DEEPSEEK_API_KEY`, `OPENROUTER_API_KEY`도 읽는다.

이 repo의 판단 기준은 리더보드 순위가 아니라 실제 사용성이다.

| 기준 | 질문 |
|---|---|
| 정확도 | 문제 맥락과 실제 파일을 벗어나지 않는가? |
| 정답누출 방지 | 힌트 3단 규칙을 지키는가? |
| 초보자 설명력 | SQL/Python/R/Geo 개념을 다른 예시로 설명하는가? |
| 공공데이터 정직성 | 출처, Stand, 라이선스, Datenschutz, keine Kausalaussage를 챙기는가? |
| KO+DE 간결성 | 한국어가 중심이고 독일어는 핵심 용어/표현만 보조하는가? |
| 속도/비용 | 매일 쓰기에 부담 없는가? |

## 독일어 보조 규칙

Chacha의 기본 언어는 한국어다. 독일어는 취업 준비용으로만 짧게 붙인다.

권장 출력:

```text
개념: 품질 게이트
...
DE: Datenqualitätssicherung (데이터 품질 보증), Pflichtfeld (필수 필드) · Satz: Ich prüfe die Daten vor der Veröffentlichung.
```

새 문제세트를 생성할 때는 각 문제에 선택적으로 `de_terms`와 `de_phrase`가 들어간다. UI에서는 접힌 `DE 용어 · 핵심 표현` 박스로 보인다. 기존 문제에 이 필드가 없어도 앱이 문제 텍스트에서 JOIN, 품질검증, GENESIS, Geodaten 같은 단서를 찾아 로컬 용어를 최대 3개까지 추론한다. 이 추론은 API를 부르지 않으므로 토큰 비용이 없다.

## CLI

```bash
# API 호출 없이 context bundle만 생성
npm run chacha:report:dry

# 감사 실행 후 Chacha로 리포트/피치/model 운영 메모 생성
npm run chacha:report

# 모델 비교 입력 파일만 생성
npm run chacha:eval:dry

# 여러 모델 비교. 각 provider가 같은 base URL에서 지원될 때 사용.
npm run chacha:eval -- --models nvidia/nemotron-3-ultra-550b-a55b,nvidia/nemotron-3-super-120b-a12b
```

출력은 `out/chacha/` 아래에 저장된다. 이 폴더는 git에 커밋하지 않는다.

## VS Code Continue

`.continue/config.yaml.example`을 Continue 설정에 복사한다. 기본 모델은 Ollama 로컬 모델이라 키가 필요 없다. NVIDIA는 선택 fallback으로만 둔다.

무료 로컬 모델:

```bash
ollama pull qwen2.5-coder:7b
```

추천 질문:

- "이 파일에서 버그 가능성만 찾아줘."
- "이 SQL을 SQLite/PostgreSQL/MySQL 차이 관점에서 리뷰해줘."
- "이 README가 실제 코드와 다른 부분을 찾아줘."
- "이 dashboard 결과를 5분 해커톤 피치로 바꿔줘."

VS Code agent에게 큰 수정 권한을 주기보다, Chacha는 빠른 설명/리뷰/초안에 쓰고 실제 파일 수정·검증·커밋은 Codex 루프로 닫는 편이 안전하다.
