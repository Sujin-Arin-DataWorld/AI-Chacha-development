---
name: office-xlsx
version: 1.0.0
description: JSON 스펙으로 수식이 살아있는 .xlsx 스프레드시트를 생성한다 (openpyxl, 로컬 실행).
license: Internal. Adapted from leaked Claude Excel system prompt (reference/anthropic-office-prompts/claude-for-excel.md).
---

# office-xlsx

한국어/영어/독일어 요청 → JSON 스펙 → `scripts/office/build_xlsx.py` → `out/office/*.xlsx`.

## 언제 사용

- "엑셀로 만들어줘", "표 계산 시트" 같은 실제 .xlsx 파일 산출 요청.
- 사용하지 말 것: 데이터 분석 답변만 필요한 경우(pandas/일반 답변으로).

## 실행

```bash
npm run chacha:office -- "1분기 매출 정리 엑셀"
.venv/bin/python scripts/office/build_xlsx.py spec.json
```

## 스펙 스키마 (XlsxSpec)

```json
{"type":"xlsx","title":"제목",
 "sheets":[{"name":"시트명","columns":[{"name":"열","format":"#,##0"}],
            "rows":[["값",123]],
            "formulas":[{"cell":"C2","formula":"=B2*0.1","fill_down":true},
                        {"cell":"B6","formula":"=SUM(B2:B4)","label":"합계"}]}]}
```

- `cell`은 A1 형식(`^[A-Z]{1,3}[0-9]+$`), `formula`는 반드시 `=` 시작.
- 예시: `scripts/office/examples/xlsx.spec.json`.

## 품질 규칙 (claude-for-excel.md 각색 — 핵심 원칙)

- **값 대신 수식**: 파생 수치(합계·세금·비율)는 rows에 계산된 숫자로 넣지 않는다.
  formulas 항목으로만 표현 → 파일을 열면 수식이 실제로 계산되고, 사용자가 셀을
  클릭해 근거를 추적할 수 있다(감사 가능성 — 원문 프롬프트의 1급 규칙).
- 스키마가 이 원칙을 구조적으로 강제한다. 헤더 bold + freeze panes(A2)는 빌더가 자동 처리.
- fill_down은 openpyxl Translator로 상대참조를 정확히 확장한다.
