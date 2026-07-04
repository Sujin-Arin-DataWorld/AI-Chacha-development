#!/usr/bin/env python3
"""build_docx — DocxSpec JSON → .docx (python-docx).

claude-for-word.md 각색 규칙(코드에 내장):
- 내장 스타일만 사용(Title, Heading 1~3, List Bullet, Normal) — 런 단위 직접 서식 금지.
  (스타일 상속 함정: 직접 서식은 이후 편집·테마 변경 시 깨진다.)
- 표는 내장 'Table Grid' 스타일 + 헤더 행 bold.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from docx import Document

from common import run_builder


def build(spec, out_path):
    warnings = []
    doc = Document()
    doc.add_heading(spec.title, level=0)  # Title 스타일

    for i, sec in enumerate(spec.sections):
        if sec.heading:
            doc.add_heading(sec.heading, level=sec.level)
        for para in sec.paragraphs:
            doc.add_paragraph(para)
        for bullet in sec.bullets:
            doc.add_paragraph(bullet, style="List Bullet")
        if sec.table:
            ncols = len(sec.table.headers)
            table = doc.add_table(rows=1, cols=ncols)
            table.style = "Table Grid"
            for c, head in enumerate(sec.table.headers):
                cell = table.rows[0].cells[c]
                cell.text = str(head)
                for run in cell.paragraphs[0].runs:
                    run.bold = True
            for row in sec.table.rows:
                if len(row) != ncols:
                    warnings.append(f"sections[{i}].table: row padded/truncated to {ncols} cols")
                    row = (list(row) + [""] * ncols)[:ncols]
                cells = table.add_row().cells
                for c, val in enumerate(row):
                    cells[c].text = "" if val is None else str(val)

    doc.save(out_path)
    return warnings


if __name__ == "__main__":
    sys.exit(run_builder("docx", build, "docx"))
