---
name: office-pdf
version: 1.0.0
description: JSON 스펙으로 인쇄용 .pdf 문서를 생성한다 (reportlab 순수 파이썬, 로컬 실행 — MS Office/LibreOffice 불필요).
license: Internal. Layout rules adapted from leaked Claude file-creation prompts (reference/anthropic-office-prompts/).
---

# office-pdf

한국어/영어/독일어 요청 → JSON 스펙 → `scripts/office/build_pdf.py` → `out/office/*.pdf`.

## 언제 사용

- "PDF로 만들어줘", 이력서(Lebenslauf)·공문·안내문·인쇄/제출용 확정 문서.
- 사용하지 말 것: 이후 편집이 필요한 문서(→ office-docx), 표 계산(→ office-xlsx), PDF *읽기*(→ office-pdf-extract).

## 실행

```bash
npm run chacha:office -- "독일 회사 제출용 이력서 PDF로 만들어줘"
# 스펙이 이미 있을 때 (윈도우는 .venv\Scripts\python):
.venv/bin/python scripts/office/build_pdf.py scripts/office/examples/pdf.spec.json
```

## 스펙 스키마 (pydantic: scripts/office/spec_models.py PdfSpec)

`prompt.md` 참조 — docx와 동일한 섹션 구조(heading/paragraphs/bullets/table) + subtitle/footer.

## 폰트 (한국어+움라우트)

빌더가 플랫폼별 폰트를 자동 탐색해 임베드한다: 윈도우 맑은 고딕 → 맥 AppleGothic →
리눅스 Nanum/Noto CJK. CJK 폰트가 전혀 없으면 Helvetica로 렌더하고 경고를 남긴다
(이 경우 한국어는 깨지고 ä·ö·ü·ß는 정상). 검증: 생성 후 PDF를 열어 한국어가 보이는지 확인.
