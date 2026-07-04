# Chacha 윈도우 노트북 런북 — 맥에서 이사하기

> **정직성 고지:** 이 절차로 Chacha의 행동·작업방식은 Fable 5에 가까워지지만,
> 로컬 7B는 물론 Nemotron 원격 경로가 상한이며 그것도 Fable 5는 아니다.
> 구현 계획·근거는 [chacha-fable-import-plan.md](chacha-fable-import-plan.md).
>
> **현재 상태(2026-07-04):** 맥 작업은 전부 커밋·푸시됨(`fable-learning-pipeline` 브랜치, 커밋 `87473f9`).
> 파이프라인은 ⑤평가/qwen 단계에서 맥 8GB 메모리 부족으로 중단 — **윈도우에서 재실행만 하면 이어진다.**
> 타임아웃 수정(keep_alive 유지, num_ctx 축소)은 이미 커밋되어 있다.

명령은 **PowerShell** 기준. `<사용자>`는 본인 윈도우 계정명으로 치환.

---

## 0. 사양 확인 (1분 — 모델 크기를 정하는 단계)

```powershell
systeminfo | findstr /C:"Total Physical Memory"     # 총 RAM
Get-CimInstance Win32_VideoController | Select-Object Name   # 그래픽카드 이름
nvidia-smi                                          # NVIDIA GPU면 VRAM 표시, 아니면 명령 없음/에러
Get-CimInstance Win32_Processor | Select-Object Name, NumberOfCores
```

"램 18에 그중 8이…" 라고 기억하는 부분을 여기서 확정한다:
- `nvidia-smi`가 **동작하고 VRAM이 표시되면** → NVIDIA GPU 있음 (아래 표의 GPU 행)
- 에러가 나면 → CPU 전용 (Intel/AMD 내장그래픽은 Ollama 가속에 사실상 무의미)

### 사양별 모델 추천표

| 사양 | 주력 코딩 | 언어/독일어 | 옵션(품질 우선) | 비고 |
|---|---|---|---|---|
| **CPU 전용, RAM 16~18GB** (예상 시나리오) | `qwen2.5-coder:7b` (Q4, ≈4.7GB) | `llama3.1:8b` (Q4, ≈4.9GB) | `qwen2.5-coder:14b` (≈9GB, 2~4토큰/초로 느림) | 7B가 3B보다 확실히 좋고 CPU에서 5~10토큰/초 — 코치 용도로 충분 |
| NVIDIA GPU VRAM 6GB+ | 위와 동일 모델이 **수 배 빠름** (전체 오프로드) | 동일 | 14B 부분 오프로드 | `ollama ps`로 GPU 사용 확인 |
| NVIDIA GPU VRAM 8GB+ | `qwen2.5-coder:14b`까지 실용적 | 동일 | — | |

> 3B 베이스 2개(`qwen2.5-coder:3b`, `llama3.2:3b`)도 **반드시 함께** 받는다 — 학습 파이프라인의
> `MODELS`가 현재 3B 베이스로 하드코딩되어 있어(`scripts/chacha-learn-fable.js` ≈:53) 1차 재실행은 3B로 돈다.
> 7B 승급 재빌드는 S3 세션(임포트 플랜 3장) 이후의 2단계다.

---

## 1. 설치 (winget)

```powershell
winget install Git.Git
winget install OpenJS.NodeJS.LTS
winget install Python.Python.3.12
winget install Ollama.Ollama
```

설치 후 **새 PowerShell 창**을 열고 확인: `git --version` · `node --version` (18+) · `python --version` · `ollama --version`

## 2. 클론 (두 저장소 나란히)

```powershell
cd $HOME\Developer     # 없으면: mkdir $HOME\Developer
git clone https://github.com/Sujin-Arin-DataWorld/Uebung-macht-Meister.git
git clone https://github.com/Sujin-Arin-DataWorld/get_my_smarty.git
cd Uebung-macht-Meister
git checkout fable-learning-pipeline    # 현재 파이프라인이 있는 브랜치 (main 머지 후엔 main으로)
```

> 이후 컨테이너 세션들의 신규 작업은 `claude/ai-model-progress-check-gj8z49` 브랜치에 쌓인다.
> 그 기능을 받으려면: `git fetch origin; git checkout claude/ai-model-progress-check-gj8z49`

## 3. 모델 받기 (인터넷·디스크 ≈15GB, 시간 걸림)

```powershell
ollama pull qwen2.5-coder:3b      # 파이프라인 베이스 (필수)
ollama pull llama3.2:3b           # 파이프라인 베이스 (필수)
ollama pull qwen2.5-coder:7b      # 일상 주력 (사양표 참조)
ollama pull llama3.1:8b           # 언어/독일어 주력
ollama list                       # 확인
```

## 4. NVIDIA API 401 해결 (맥에서 이미 발생하던 문제)

7/3 로그(`logs/router.jsonl`)에 `401 Authorization / Authentication failed`가 반복 — 키가 죽어 있다.

1. https://build.nvidia.com 로그인 → API 키 **재발급**
2. `.env` 준비: `Copy-Item .env.example .env` 후 `.env`에서 `AI_API_KEY=nvapi-...` 설정
3. 검증: `node server.js` 실행 → 브라우저 트레이너에서 Chacha 질문 1개 →
   `logs/router.jsonl` 마지막 줄에 401이 **없으면** 통과 (PowerShell: `Get-Content logs\router.jsonl -Tail 3`)

## 5. 파이프라인 재실행 (맥에서 중단된 지점부터)

증류(③)는 이미 커밋된 결과물(`knowledge/coach_persona_fable.json`)을 재사용하고,
내장(④)→평가(⑤)→피드백(⑥)→라우터학습(⑦)→대시보드(⑧)를 다시 돈다:

```powershell
node scripts/chacha-learn-fable.js --skip-stage=distill --source="$HOME\Developer\get_my_smarty\Anthropic\claude-fable-5.md"
```

- `--source`는 **필수** — 기본 경로가 맥 경로(`/Users/sujinpark/Downloads/...`)로 하드코딩되어 있다.
  get_my_smarty를 2단계에서 클론했으므로 그 안의 캡처 파일을 그대로 쓴다.
- 소요 예상: 3B×2 모델 × fixture 10개, CPU에서 수십 분. 중간에 끊기면 `--resume` 플래그로 재개.
- 한국어 진행 로그: 터미널 + `logs/learning_pipeline.jsonl`

### 완료 검증 체크리스트 (⑥~⑧이 처음으로 실행되는 것)

| 확인 | 기대 |
|---|---|
| `ollama list` | `chacha-qwen-fable`, **`chacha-llama-fable`** (맥에선 후자가 안 만들어졌음) |
| `logs/learning_pipeline.jsonl` 끝부분 | qwen/llama 평가가 timeout 없이 점수 기록 |
| `logs/router_feedback.jsonl` | 새로 생성됨 (⑥) |
| `knowledge/router_learning.json` | 새로 생성됨 (⑦) |
| `out/chacha/learning-dashboard.html` | 브라우저로 열면 모델×단계 타임라인·judge 점수표 (⑧) |

## 6. .env 전환 — 학습된 모델을 실사용에 투입

`.env`에서 (주석 예시가 이미 준비되어 있음):

```ini
AI_OLLAMA_MODEL=chacha-qwen-fable
AI_LLAMA_MODEL=chacha-llama-fable
AI_PERSONA_FILE=knowledge/coach_persona_fable.json
AI_ROUTER_LEARNING=1
```

서버 재시작 후 확인:

```powershell
node server.js
# 다른 창에서:
Invoke-RestMethod http://localhost:3000/api/ai/status | ConvertTo-Json -Depth 4
```

`persona` 필드가 로드되어 있고 모델명이 `chacha-*-fable`이면 완료.

## 7. VS Code — Claude 없이 코딩 (Continue + Ollama)

1. VS Code 확장 설치: **Continue** (+ 저장소 추천: Python, Ruff, ESLint, SQLTools — `.vscode/extensions.json`)
2. `.continue/config.yaml.example`을 Continue 설정으로 복사 (Continue 사이드바 → 설정 → YAML 열기)
3. 사양표대로 모델 교체: `qwen2.5-coder:3b` → **`qwen2.5-coder:7b`** (주력), 학습 모델을 쓰려면 `chacha-qwen-fable`
4. S3 세션 이후에는 코딩 페르소나 `systemMessage`가 example에 반영된다 — 그때 재복사

> 원리는 [free-vscode.md](free-vscode.md) 그대로: 로컬 검사(node --check·Ruff·pytest)가 1차,
> Continue+Ollama가 2차, Chacha/NVIDIA는 필요할 때만.

## 8. 일일 루틴 (학습 루프를 계속 먹이는 것)

1. `node server.js` → 트레이너 사용 (ROADMAP.md의 P1 루틴)
2. Chacha 답변마다 **👍👎 피드백 클릭** — 이것이 라우터 학습 데이터가 된다
3. 주 1회: `npm run chacha:router:learn -- --write` → 라우팅 가중치 갱신 (`AI_ROUTER_LEARNING=1`일 때 적용)
4. 대시보드 재생성: `npm run chacha:learn:dashboard`

## 9. 앞으로 추가될 기능 (컨테이너 세션 S1~S6 이후)

| 세션 후 | 윈도우에서 할 일 |
|---|---|
| S1~S2 (문서생성) | `git pull` → `python -m venv .venv; .venv\Scripts\pip install -r requirements-office.txt` → `npm run office:smoke` → 트레이너/CLI에서 "엑셀 만들어줘" 사용 가능 |
| S3 (증류 라운드 2) | 파이프라인 재실행(5절과 동일 명령, 이번엔 7B 베이스 env 설정 포함) → Continue 설정 재복사 |
| S4 (교차 평가) | `.env`에 `AI_JUDGE_MODEL` 추가 후 평가 단계만 재실행 — 자기채점 ⚠ 배지가 사라지는지 확인 |
| S5 (리서치 모드) | `/api/ai/research`로 출처 표기 리포트 생성 |

**폰트 메모:** PDF·PPT 생성은 맑은 고딕(`C:\Windows\Fonts\malgun.ttf`)을 임베드하도록 구현된다 —
한국어와 독일어 움라우트(ä·ö·ü·ß)가 동시에 깨지지 않는 조합. 별도 설치 불필요.

**메모리 메모:** 파이프라인 실행 중에는 브라우저 등 큰 앱을 닫는다(맥에서의 교훈).
18GB면 7B 2개를 번갈아 로드해도 여유가 있지만, 14B 실험 시에는 다른 앱을 정리할 것.
