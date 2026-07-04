---
name: office-pptx
version: 1.0.0
description: JSON 스펙으로 .pptx 슬라이드 덱을 생성한다 (python-pptx, 로컬 실행).
license: Internal. Adapted from leaked Claude PowerPoint system prompt (reference/anthropic-office-prompts/claude-in-powerpoint.md).
---

# office-pptx

한국어/영어/독일어 요청 → JSON 스펙 → `scripts/office/build_pptx.py` → `out/office/*.pptx`.

## 언제 사용

- "발표자료 만들어줘", "피치덱", "슬라이드로 정리" 같은 실제 .pptx 산출 요청.

## 실행

```bash
npm run chacha:office -- "해커톤 피치덱 5장"
.venv/bin/python scripts/office/build_pptx.py spec.json
```

## 스펙 스키마 (PptxSpec) — 레이아웃 4종 고정

```json
{"type":"pptx","title":"덱 제목",
 "slides":[{"layout":"title","title":"...","subtitle":"..."},
           {"layout":"bullets","title":"...","bullets":["..."]},
           {"layout":"two-col","title":"...","left":["..."],"right":["..."]},
           {"layout":"table","title":"...","table":{"headers":[],"rows":[]}}]}
```

- 예시: `scripts/office/examples/pptx.spec.json`.

## 품질 규칙 (claude-in-powerpoint.md 각색, 빌더 코드에 내장)

- 스톡 레이아웃의 placeholder만 사용, 자유 텍스트박스 금지 — 테마·크기 일관성 유지.
- 6x6 절제: 슬라이드당 불릿 최대 8개, 불릿당 90자 초과분은 빌더가 잘라내고 경고.
- 레이아웃 enum 밖의 값은 검증 단계에서 거부된다.
