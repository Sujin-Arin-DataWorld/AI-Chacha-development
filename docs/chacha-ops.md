# Chacha 운영 노트

Chacha는 이 repo 안에서 세 가지 역할을 한다.

1. **학습 코치**: 트레이너 문제 화면에서 힌트, 오류 분석, Python/R 함수, SQL dialect, Open Data, Pipeline, API, PDF/표, 정제, Wiesbaden, GENESIS, Geo, MapLibre, 시각화를 설명한다.
2. **검증/피치 보조**: `npm run chacha:report`가 감사 결과를 읽고 검증 리포트, 해커톤 피치 초안, 모델 운영 메모를 만든다.
3. **모델 실험 하네스**: `npm run chacha:eval -- --models modelA,modelB`로 같은 테스트 프롬프트를 여러 OpenAI-compatible 모델에 던져 수동 점수표를 만든다.

## 기본 설정

`.env`에는 실제 키를 넣고, `.env.example`은 템플릿으로 둔다.

```bash
AI_COACH_NAME=Chacha
AI_PROVIDER=nvidia
AI_PROVIDER_LABEL=NVIDIA NIM
AI_PROFILE=wiesbaden-open-data-coach
AI_API_KEY=...
AI_BASE_URL=https://integrate.api.nvidia.com/v1
AI_MODEL=nvidia/nemotron-3-ultra-550b-a55b
```

기존 `NVIDIA_API_KEY`, `NVIDIA_BASE_URL`, `NVIDIA_MODEL`도 계속 작동한다.

## 다른 모델 가능성 열어두기

모델을 바꾸고 싶을 때 코드를 고치지 말고 `.env`만 바꾼다.

```bash
AI_PROVIDER=openai-compatible
AI_PROVIDER_LABEL=My Test Provider
AI_API_KEY=...
AI_BASE_URL=https://example.com/v1
AI_MODEL=provider/model-id
```

이 repo의 판단 기준은 리더보드 순위가 아니라 실제 사용성이다.

| 기준 | 질문 |
|---|---|
| 정확도 | 문제 맥락과 실제 파일을 벗어나지 않는가? |
| 정답누출 방지 | 힌트 3단 규칙을 지키는가? |
| 초보자 설명력 | SQL/Python/R/Geo 개념을 다른 예시로 설명하는가? |
| 공공데이터 정직성 | 출처, Stand, 라이선스, Datenschutz, keine Kausalaussage를 챙기는가? |
| 한국어 자연스러움 | Sori가 바로 이해하고 다시 시도할 수 있는가? |
| 속도/비용 | 매일 쓰기에 부담 없는가? |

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

`.continue/config.yaml.example`을 Continue 설정에 복사하고 `apiKey`만 실제 키로 바꾼다.

추천 질문:

- "이 파일에서 버그 가능성만 찾아줘."
- "이 SQL을 SQLite/PostgreSQL/MySQL 차이 관점에서 리뷰해줘."
- "이 README가 실제 코드와 다른 부분을 찾아줘."
- "이 dashboard 결과를 5분 해커톤 피치로 바꿔줘."

VS Code agent에게 큰 수정 권한을 주기보다, Chacha는 빠른 설명/리뷰/초안에 쓰고 실제 파일 수정·검증·커밋은 Codex 루프로 닫는 편이 안전하다.
