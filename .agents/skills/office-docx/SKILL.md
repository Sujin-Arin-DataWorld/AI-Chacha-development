---
name: office-docx
version: 1.0.0
description: JSON 스펙으로 실제 .docx 보고서/문서를 생성한다 (python-docx, 로컬 실행).
license: Internal. Adapted from leaked Claude Word system prompt (reference/anthropic-office-prompts/claude-for-word.md).
---

# office-docx

한국어/영어/독일어 요청 → JSON 스펙 → `scripts/office/build_docx.py` → `out/office/*.docx`.

## 언제 사용

- "보고서 만들어줘", "워드 문서로 정리해줘" 같은 실제 .docx 파일 산출 요청.
- 사용하지 말 것: 문서 *읽기/검색*(→ nemo-retriever), 단순 텍스트 답변으로 충분한 경우.

## 실행

```bash
npm run chacha:office -- "3월 진행 보고서 만들어줘"          # 전체 파이프라인
.venv/bin/python scripts/office/build_docx.py spec.json     # 스펙이 이미 있을 때
```

## 스펙 스키마 (pydantic: scripts/office/spec_models.py DocxSpec)

```json
{"type":"docx","title":"제목","lang":"ko",
 "sections":[{"heading":"절 제목","level":1,
              "paragraphs":["문단"],"bullets":["불릿"],
              "table":{"headers":["A","B"],"rows":[["1","2"]]}}]}
```

- `sections` 최소 1개, 각 섹션은 heading/paragraphs/bullets/table 중 하나 이상.
- 예시: `scripts/office/examples/docx.spec.json` (프롬프트 one-shot과 동일 파일).

## 품질 규칙 (claude-for-word.md 각색, 빌더 코드에 내장)

- 내장 스타일만 사용(Title, Heading 1–3, List Bullet) — 런 단위 직접 서식 금지.
  원문 교훈: 직접 서식은 스타일 상속을 깨서 이후 편집·테마 변경 시 문서가 망가진다.
- 표는 Table Grid + 헤더 bold. ragged row는 실패 대신 패딩+경고.
- Office.js 도구 참조는 전부 폐기 — 로컬은 python-docx가 그 역할.
