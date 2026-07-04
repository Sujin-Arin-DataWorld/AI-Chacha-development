---
name: design-html
version: 1.0.0
description: JSON 스펙으로 자체완결 디자인 페이지(HTML+SVG, 외부 의존 0)를 생성한다.
license: Internal. Adapted from leaked Claude design system prompt (reference/anthropic-office-prompts/claude-design.md).
---

# design-html

한국어/영어/독일어 요청 → JSON 스펙 → `scripts/office/build_design_html.py` → `out/office/*.html`.

## 언제 사용

- "랜딩 페이지", "리포트 페이지", "인포그래픽", "포스터 느낌 한 장" 같은 시각 산출물 요청.
- 사용하지 말 것: 데이터 대시보드 파이프라인(→ projects/hackathon-kit), 앱 UI 개발.

## 실행

```bash
npm run chacha:office -- "상반기 데이터 현황 리포트 페이지"
.venv/bin/python scripts/office/build_design_html.py spec.json
```

## 스펙 스키마 (DesignSpec) — 블록 어휘 5종 고정

```json
{"type":"design","title":"제목","theme":{"accent":"#0f766e"},
 "blocks":[{"kind":"hero","title":"...","subtitle":"..."},
           {"kind":"stats","items":[{"label":"...","value":"..."}]},
           {"kind":"bars","title":"...","data":[{"label":"...","value":12}]},
           {"kind":"table","headers":[],"rows":[]},
           {"kind":"text","heading":"...","body":"..."}]}
```

- 예시: `scripts/office/examples/design.spec.json`.

## 품질 규칙 (claude-design.md 각색)

- 절제 원칙을 **고정 CSS 시스템으로 코드에 내장**: 타입 스케일·간격·단일 강조색·
  max-width 컨테이너. 모델은 내용과 강조색 hex 하나만 고른다 → 촌스러운 출력이
  구조적으로 불가능. (원문의 "AI-slop 시각 클리셰 금지" 원칙의 로컬 구현.)
- 외부 리소스(폰트/CDN/이미지 URL) 금지 — 파일 하나로 오프라인 동작.
- 모든 텍스트 HTML 이스케이프(빌더 처리). hackathon-kit dashboard.py 패턴 일반화.
