# Anthropic Office 시스템 프롬프트 (레퍼런스)

출처: <https://github.com/asgeirtj/system_prompts_leaks/tree/main/Anthropic> (2026-07-04 다운로드)

이 파일들은 **학습 데이터가 아니라 Claude의 런타임 시스템 프롬프트**다.
Claude가 Word/Excel/PowerPoint/디자인 작업을 할 때 도구(Office.js, `edit_doc_text`,
`set_cell_range` 등)를 어떻게 조종하는지 지시하는 문서다.

## 이 프로젝트에서의 용도

`.agents/skills/office-*`, `design-html` 스킬 카드를 만들 때 **각색 소스**로만 사용한다.

- 가져온 것: 작업 규율(Excel "값 대신 수식", Word 스타일 상속 함정, PPT 레이아웃
  절제, 디자인 타이포/절제 원칙)
- 버린 것: Office.js 도구 호출, artifacts, Anthropic 전용 런타임 참조 — 로컬에는
  해당 도구가 없으며 python-docx/openpyxl/python-pptx가 그 자리를 대신한다.

| 파일 | 각색 반영처 |
| --- | --- |
| claude-for-word.md | `scripts/office/build_docx.py`, `.agents/skills/office-docx/` |
| claude-for-excel.md | `scripts/office/build_xlsx.py`, `.agents/skills/office-xlsx/` |
| claude-in-powerpoint.md | `scripts/office/build_pptx.py`, `.agents/skills/office-pptx/` |
| claude-design.md | `scripts/office/build_design_html.py`, `.agents/skills/design-html/` |
