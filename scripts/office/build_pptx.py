#!/usr/bin/env python3
"""build_pptx — PptxSpec JSON → .pptx (python-pptx).

claude-in-powerpoint.md 각색 규칙(코드에 내장):
- 스톡 레이아웃의 placeholder만 사용, 자유 텍스트박스 금지(테마·크기 일관성).
- 6x6 절제: 슬라이드당 불릿 최대 8개·불릿당 90자 초과분은 잘라내고 경고.
- 레이아웃 4종 고정: title / bullets / two-col / table.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from pptx import Presentation
from pptx.util import Inches

from common import run_builder

MAX_BULLETS = 8
MAX_CHARS = 90

# python-pptx 기본 템플릿 스톡 레이아웃 인덱스
L_TITLE, L_CONTENT, L_TWO_CONTENT, L_TITLE_ONLY = 0, 1, 3, 5


def _clip_bullets(bullets, where, warnings):
    if len(bullets) > MAX_BULLETS:
        warnings.append(f"{where}: truncated to {MAX_BULLETS} bullets")
        bullets = bullets[:MAX_BULLETS]
    out = []
    for b in bullets:
        if len(b) > MAX_CHARS:
            warnings.append(f"{where}: bullet clipped to {MAX_CHARS} chars")
            b = b[: MAX_CHARS - 1] + "…"
        out.append(b)
    return out


def _fill_body(placeholder, bullets):
    tf = placeholder.text_frame
    tf.clear()
    for i, text in enumerate(bullets):
        para = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        para.text = text
        para.level = 0


def build(spec, out_path):
    warnings = []
    prs = Presentation()

    for i, slide_spec in enumerate(spec.slides):
        where = f"slides[{i}]"
        if slide_spec.layout == "title":
            slide = prs.slides.add_slide(prs.slide_layouts[L_TITLE])
            slide.shapes.title.text = slide_spec.title or spec.title
            if slide_spec.subtitle:
                slide.placeholders[1].text = slide_spec.subtitle
        elif slide_spec.layout == "bullets":
            slide = prs.slides.add_slide(prs.slide_layouts[L_CONTENT])
            slide.shapes.title.text = slide_spec.title or ""
            _fill_body(slide.placeholders[1], _clip_bullets(slide_spec.bullets, where, warnings))
        elif slide_spec.layout == "two-col":
            slide = prs.slides.add_slide(prs.slide_layouts[L_TWO_CONTENT])
            slide.shapes.title.text = slide_spec.title or ""
            body_phs = [ph for ph in slide.placeholders if ph.placeholder_format.idx != 0]
            _fill_body(body_phs[0], _clip_bullets(slide_spec.left, f"{where}.left", warnings))
            if len(body_phs) > 1:
                _fill_body(body_phs[1], _clip_bullets(slide_spec.right, f"{where}.right", warnings))
        elif slide_spec.layout == "table":
            slide = prs.slides.add_slide(prs.slide_layouts[L_TITLE_ONLY])
            slide.shapes.title.text = slide_spec.title or ""
            t = slide_spec.table
            ncols = len(t.headers)
            nrows = len(t.rows) + 1
            shape = slide.shapes.add_table(
                nrows, ncols, Inches(0.5), Inches(1.6), Inches(9.0), Inches(0.4) * nrows)
            table = shape.table
            for c, head in enumerate(t.headers):
                table.cell(0, c).text = str(head)
            for r, row in enumerate(t.rows, start=1):
                if len(row) != ncols:
                    warnings.append(f"{where}.table: row padded/truncated to {ncols} cols")
                    row = (list(row) + [""] * ncols)[:ncols]
                for c, val in enumerate(row):
                    table.cell(r, c).text = "" if val is None else str(val)

    prs.save(out_path)
    return warnings


if __name__ == "__main__":
    sys.exit(run_builder("pptx", build, "pptx"))
