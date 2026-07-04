#!/usr/bin/env python3
"""build_xlsx — XlsxSpec JSON → .xlsx (openpyxl).

claude-for-excel.md 각색 규칙(코드에 내장):
- 값 대신 수식: 파생 수치는 수식 문자열로 기록 → 파일을 열면 실제로 계산된다.
  (스펙 구조가 이미 강제: 계산값은 rows 금지, formulas로만.)
- 셀 위생: 헤더 행 bold + freeze panes(A2), 열 번호 포맷은 columns[].format.
- ragged rows는 실패 대신 패딩+경고.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from openpyxl import Workbook
from openpyxl.formula.translate import Translator
from openpyxl.styles import Font
from openpyxl.utils import column_index_from_string, get_column_letter
from openpyxl.utils.cell import coordinate_from_string

from common import run_builder


def build(spec, out_path):
    warnings = []
    wb = Workbook()
    wb.remove(wb.active)

    for si, sheet in enumerate(spec.sheets):
        ws = wb.create_sheet(title=sheet.name)
        ncols = len(sheet.columns)

        if sheet.columns:
            for c, col in enumerate(sheet.columns, start=1):
                cell = ws.cell(row=1, column=c, value=col.name)
                cell.font = Font(bold=True)
            ws.freeze_panes = "A2"

        data_start = 2 if sheet.columns else 1
        for r, row in enumerate(sheet.rows):
            if ncols and len(row) != ncols:
                warnings.append(f"sheets[{si}].rows[{r}]: padded/truncated to {ncols} cols")
                row = (list(row) + [None] * ncols)[:ncols]
            for c, val in enumerate(row, start=1):
                ws.cell(row=data_start + r, column=c, value=val)

        for c, col in enumerate(sheet.columns, start=1):
            if col.format:
                letter = get_column_letter(c)
                for r in range(data_start, data_start + len(sheet.rows)):
                    ws[f"{letter}{r}"].number_format = col.format
            ws.column_dimensions[get_column_letter(c)].width = max(12, len(col.name) + 4)

        last_data_row = data_start + len(sheet.rows) - 1
        for fi, f in enumerate(sheet.formulas):
            ws[f.cell] = f.formula
            if f.label:
                letter, rownum = coordinate_from_string(f.cell)
                col_idx = column_index_from_string(letter)
                if col_idx > 1 and ws.cell(row=rownum, column=col_idx - 1).value is None:
                    label_cell = ws.cell(row=rownum, column=col_idx - 1, value=f.label)
                    label_cell.font = Font(bold=True)
                else:
                    warnings.append(f"sheets[{si}].formulas[{fi}]: label skipped (left cell occupied)")
            if f.fill_down:
                letter, rownum = coordinate_from_string(f.cell)
                if rownum >= last_data_row:
                    warnings.append(f"sheets[{si}].formulas[{fi}]: fill_down skipped (no rows below)")
                    continue
                for r in range(rownum + 1, last_data_row + 1):
                    ws[f"{letter}{r}"] = Translator(f.formula, origin=f.cell).translate_formula(f"{letter}{r}")

    wb.save(out_path)
    return warnings


if __name__ == "__main__":
    sys.exit(run_builder("xlsx", build, "xlsx"))
