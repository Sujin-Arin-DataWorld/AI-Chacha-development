# 무료 우선 VS Code 환경

목표는 간단하다.

```text
로컬 검사/로컬 AI가 먼저 처리
→ 그래도 설명이 필요할 때만 Chacha/NVIDIA 호출
→ 같은 질문은 캐시 재사용
→ 긴 파일 전체는 보내지 않기
```

트레이너 서버 안의 Ollama/NVIDIA 자동 분배는 [chacha-ai-router.md](chacha-ai-router.md)를 본다.

## 1. VS Code에서 쓰는 기본 흐름

1. VS Code 확장 추천을 확인한다.
   - Continue
   - Python
   - Ruff
   - ESLint
   - SQLTools

2. 무료 로컬 AI가 필요하면 Ollama를 설치하고 모델을 받는다.

```bash
ollama pull qwen2.5-coder:3b
```

3. `.continue/config.yaml.example`을 Continue 설정으로 복사한다. 첫 모델은 `Local Qwen Coder 3B`라서 API 키가 필요 없다. Mac 메모리가 넉넉하면 나중에 `qwen2.5-coder:7b`로 올리면 된다.

4. VS Code Command Palette에서 `Tasks: Run Task`를 열고 먼저 이것을 실행한다.

```text
Free-first local check
```

## 2. 비용 절약 규칙

| 상황 | 먼저 쓸 것 | Chacha/NVIDIA 호출 여부 |
|---|---|---|
| JS 문법 오류 | `node --check` | 보통 불필요 |
| Python 문법/이름 오류 | Ruff | 보통 불필요 |
| SQL 파일 lint | SQLFluff | 보통 불필요 |
| 테스트 통과 여부 | pytest / trainer 채점 | 보통 불필요 |
| 코드 한 파일 설명 | Continue + Ollama | 불필요한 경우 많음 |
| 문제 맥락 3단 힌트 | Chacha | 필요할 때만 |
| 새 문제세트 생성 | Chacha/NVIDIA | 필요 |
| 피치/검증 리포트 생성 | `chacha:report` | 필요하지만 dry-run 먼저 |

## 3. Repo 안 무료 검사

```bash
npm run free:check
```

이 명령은 설치된 무료 도구만 실행한다.

- 항상 실행: `node --check`
- 있으면 실행: Ruff, SQLFluff, pytest, ESLint, Ollama
- 없으면 실패하지 않고 설치 힌트만 보여준다

## 4. Chacha 서버의 무료 우선 설정

`.env` 기본값:

```bash
AI_FREE_FIRST=1
AI_LOCAL_FALLBACK=1
AI_CACHE=on
AI_CACHE_MAX=80
AI_DE_ASSIST=compact
```

효과:

- `GROUP BY`, `JOIN`, `RANK`, `NULL`, API 수집, DCAT, Geheimhaltung, Geodaten 같은 기본 질문은 로컬 템플릿으로 먼저 답한다.
- 같은 문제/같은 질문/비슷한 코드 요청은 캐시에서 재사용한다.
- API 키가 없어도 기본 로컬 힌트는 작동한다.
- 새 문제세트 생성과 긴 맞춤 코칭은 원격 모델이 필요하다.

원격 모델을 강제로 쓰고 싶을 때는 질문에 `Chacha/NVIDIA로 깊게 설명해줘`처럼 적는다.

## 5. 추천 루틴

```text
1. trainer에서 실행/채점
2. npm run free:check
3. Continue + Ollama로 파일 단위 설명
4. 그래도 막히면 Chacha에게 문제 맥락 질문
5. 새 세트 생성/리포트/피치는 꼭 필요할 때만
```

지금 돈이 없을 때의 원칙은 이것이다.

> AI를 선생님으로 쓰기 전에, 로컬 도구를 채점관과 문법 선생님으로 먼저 세운다.
