# OpenAI GPT-5.5 / Codex 프롬프트 캡처 (참고용)

Chacha 학습 파이프라인(`scripts/chacha-learn-fable.js`)의 **복합 증류 소스** — Fable 5의 행동에
Codex/GPT-5.5의 강점(실용주의 엔지니어링, 결정-완결 플래닝, 신뢰성 규율)을 겹쳐 배운다.
`reference/anthropic-office-prompts/`와 같은 원칙: 개인용 행동 증류의 참고 원문일 뿐,
재배포·재게시 금지. 도구 JSONSchema·정체성 문장은 증류 프롬프트가 버린다.

| 파일 | 원본 | 증류 타깃 | 쓰는 것 |
|---|---|---|---|
| `codex-personality-pragmatic.md` | Codex `personality_pragmatic` (2026-04-26 캡처) | coding | 명료·실용·엄밀 3가치, 직설적 협업 톤 |
| `codex-plan-mode.md` | Codex Plan Mode | coding | 결정-완결(decision-complete) 계획, 비변경 탐색 허용/변경 금지 구분 |
| `gpt-5.5-codex-desktop.md` | Codex 데스크톱 전체 프롬프트 (11k줄) | coding + design | Engineering judgment, Editing constraints, Autonomy·persistence, 중간보고/최종답변 규칙 / Frontend·Design 지침 |
| `gpt-5.5-thinking.md` | ChatGPT 5.5 Thinking | coach | Trustworthiness·Factuality, Writing Style |
| `gpt-5.5-pro-api.md` | GPT-5.5 Pro API 시스템 | **제외** | 16줄 API 설정(oververbosity 채널)뿐 — 행동 규칙 없음. 기록용으로만 보관 |
