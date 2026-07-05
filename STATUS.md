# Chacha 프로젝트 현재 상태

> **이 파일이 진입점이다.** 새 세션(클로드 앱·VS Code·컨테이너·노트북 어디서든)은 이 파일을
> 먼저 읽으면 전체 상태를 파악한다. 자동 생성: `npm run chacha:status` — 아래 수치는 전부
> 생성 시점의 실측이다. 클로드 앱(저장소 접근 없음)에서는 이 파일 내용을 붙여넣으면 된다.

- 생성: 2026-07-05T12:51:12.693Z · 브랜치 `claude/ai-model-progress-check-gj8z49` · HEAD `0b56c5a feat: STATUS.md 자동 생성 진입점 — 어떤 세션이든 파일 1개로 전체 상태 파악`
- 동기화: `## claude/ai-model-progress-check-gj8z49...origin/claude/ai-model-progress-check-gj8z49`

## 최근 커밋

```
0b56c5a feat: STATUS.md 자동 생성 진입점 — 어떤 세션이든 파일 1개로 전체 상태 파악
15aa084 feat: '성공 즉시 저장' 원칙 전면 적용 + 오케스트레이션 플레이북 + CLAUDE.md 세션 규율
d54cecb fix(distill): 섹션별 격리+성공분 캐시+잘림 대응 — 라운드2 1차 실패 3결함 수정
3514e76 docs(traces): 세션 D 기록 — NVIDIA 403 해결·.env 키 정리·round2 정정의 정정
13d01be chore: 문서 실측 정정 3건 + 라운드2 원커맨드 스크립트
49026c4 merge: NvidiaSkill 카탈로그 통합 합류 (스킬 3종·힌트 4건·정직성 픽스처 14개·LoRA 2종 생성기)
```

## 모델 현황 (파이프라인 등록 7종 — 상세: docs/fable-learning-plan.md)

| 모델 | 역할 | 상태 근거 (이 저장소에서 측정 가능한 것만) |
|---|---|---|
| Nemotron 550B (원격 NIM, 40RPM) | teacher·복잡 작업 | 요청 시 페르소나 주입 (server.js) — 키는 .env (저장소 밖) |
| chacha-qwen-fable / llama-fable (3B) | 라운드1 완료판 | coach 페르소나 내장 (라운드1: 4.13 / 3.08점) |
| chacha-qwen35-fable / llama8-fable (9B/8B) | 신세대 주력 | 노트북 Ollama에 존재 (traces 세션 D 실측) — 라운드2 증류 대기 |
| chacha-*-fable-**ft** (QLoRA판) | 진짜 파인튜닝 | GGUF 없음 — Colab 미실행 (finetune.md 실행기록 비어있음) |

- 페르소나 파일 (라운드2 산출물): coach ✅ · coding ❌ · office ❌ · design ❌ · research ❌
- 학습 파이프라인 마지막 런: fable-2026-07-05T12-13-19-000Z — 마지막 이벤트 2026-07-05T12:50:56.746Z [distill] 섹션 codex-plan-mode 증류 완료 (규칙 5개 → coding)
- 증류 캐시: 29개 섹션 저장됨 (재실행 시 재사용)

## 자산 수치 (실측)

| 자산 | 수치 |
|---|---|
| 행동 픽스처 | 14개 (eval/fable_behavior_fixtures.json) |
| RAG 평가 케이스 | 10개 · 라우터 평가 23개 |
| 로컬 힌트 | 13개 · exemplar 268건 |
| corpus 문서 | 7개 (공식 PDF 추출 3 + 시드 4 — 시드는 공식 URL 교체 대상) |
| 설치 스킬 | 18개 (skills-lock.json) |
| 파이프라인 로그 | 122행 (logs/learning_pipeline.jsonl) |

## 문서 지도 (필요할 때만 따라가기)

- 실행 절차: docs/chacha-windows-runbook.md (재증류는 4.5·5절)
- 학습 계획·이력: docs/fable-learning-plan.md · 파인튜닝: docs/chacha-finetune.md
- 결정 기록: docs/chacha-fable-import-plan.md · NvidiaSkill: docs/nvidia-skill-teaching.md
- 작업 방식: .agents/skills/chacha-process/ (SKILL.md 색인, traces.md 세션 기록)
- 세션 공통 규칙: CLAUDE.md

<!-- MANUAL:START (이 블록은 자동 생성이 보존한다 — 세션이 직접 갱신) -->
### 다음 할 일 (우선순위순)
1. **노트북: 라운드2 재증류** — `npm run chacha:learn:round2:distill`(75~90분, 끊기면 같은 명령 재실행=성공분 캐시 재사용) → `npm run chacha:learn:round2:finish` → 산출물(knowledge/·logs/) 커밋·푸시
2. Colab QLoRA 파인튜닝 (별도 세션, docs/chacha-finetune.md)
3. corpus 시드 4종 공식 URL 교체 — 윈도우에서 `chacha:corpus add <URL>` (컨테이너는 네트워크 차단)
4. PR #2 머지 판단 (사용자)

### 최근 결정 (겹치는 판단 방지용)
- Groq 폴백 제거(사용자 지시) — 원격은 NIM 단일 경로, teacher 교체는 .env 3변수로
- 교차 심판은 Gemini judge 권장 (AI_JUDGE_* 3변수, .env.example 예시)
- 증류 규칙은 한국어 유지 (영어화 제안 기각 — 페르소나가 최종 제품이므로)
- NVIDIA 40 = 크레딧 아니라 RPM 한도 (오판 정정 기록: traces.md 세션 C)
<!-- MANUAL:END -->
