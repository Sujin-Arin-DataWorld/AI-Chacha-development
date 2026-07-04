#!/usr/bin/env python3
"""build_pdf — PdfSpec JSON → .pdf (reportlab, 순수 파이썬 — MS Office/LibreOffice 불필요).

폰트 전략 (한국어 + 독일어 움라우트 동시 해결):
- 윈도우: 맑은 고딕(C:/Windows/Fonts/malgun.ttf) — 기본 탑재, 별도 설치 불필요.
- 맥: AppleGothic / AppleSDGothicNeo.
- 리눅스: Nanum/Noto CJK 계열이 있으면 사용.
- 아무 CJK 폰트도 없으면 Helvetica로 렌더하되 한국어 글자가 깨진다는 경고를 남긴다
  (움라우트 ä·ö·ü·ß는 Helvetica로도 정상).
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from common import run_builder

FONT_CANDIDATES = [
    ("MalgunGothic", "C:/Windows/Fonts/malgun.ttf"),
    ("MalgunGothicBold", "C:/Windows/Fonts/malgunbd.ttf"),
    ("AppleGothic", "/System/Library/Fonts/Supplemental/AppleGothic.ttf"),
    ("NanumGothic", "/usr/share/fonts/truetype/nanum/NanumGothic.ttf"),
    ("NotoSansKR", "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc"),
    ("NotoSansKR", "/usr/share/fonts/truetype/noto/NotoSansKR-Regular.ttf"),
]


def register_font(warnings):
    for name, path in FONT_CANDIDATES:
        if name.endswith("Bold"):
            continue
        if Path(path).exists():
            try:
                pdfmetrics.registerFont(TTFont(name, path))
                return name
            except Exception as e:  # ttc 미지원 등 — 다음 후보
                warnings.append(f"font: {path} 등록 실패({type(e).__name__}) — 다음 후보 시도")
    warnings.append("font: CJK 폰트를 찾지 못해 Helvetica 사용 — 한국어 글자가 깨질 수 있음 (움라우트는 정상)")
    return "Helvetica"


def build(spec, out_path):
    warnings = []
    font = register_font(warnings)

    def style(name, size, leading, bold=False, color="#111111", space_after=4):
        return ParagraphStyle(
            name,
            fontName=font,
            fontSize=size,
            leading=leading,
            textColor=colors.HexColor(color),
            spaceAfter=space_after,
        )

    title_style = style("title", 20, 26, space_after=6)
    subtitle_style = style("subtitle", 12, 16, color="#555555", space_after=12)
    heading_styles = {
        1: style("h1", 15, 20, space_after=6),
        2: style("h2", 13, 17, space_after=5),
        3: style("h3", 11.5, 15, space_after=4),
    }
    body_style = style("body", 10.5, 15)
    bullet_style = ParagraphStyle("bullet", parent=body_style, leftIndent=8 * mm, bulletIndent=3 * mm)
    footer_style = style("footer", 8.5, 11, color="#888888")

    story = [Paragraph(spec.title, title_style)]
    if spec.subtitle:
        story.append(Paragraph(spec.subtitle, subtitle_style))
    else:
        story.append(Spacer(1, 6))

    for i, sec in enumerate(spec.sections):
        if sec.heading:
            story.append(Paragraph(sec.heading, heading_styles.get(sec.level, heading_styles[1])))
        for para in sec.paragraphs:
            story.append(Paragraph(para, body_style))
        for bullet in sec.bullets:
            story.append(Paragraph(bullet, bullet_style, bulletText="•"))
        if sec.table:
            ncols = len(sec.table.headers)
            data = [[Paragraph(str(h), body_style) for h in sec.table.headers]]
            for row in sec.table.rows:
                if len(row) != ncols:
                    warnings.append(f"sections[{i}].table: row padded/truncated to {ncols} cols")
                    row = (list(row) + [""] * ncols)[:ncols]
                data.append([Paragraph("" if v is None else str(v), body_style) for v in row])
            table = Table(data, hAlign="LEFT")
            table.setStyle(
                TableStyle(
                    [
                        ("FONTNAME", (0, 0), (-1, -1), font),
                        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#eef1f5")),
                        ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#c9ced6")),
                        ("VALIGN", (0, 0), (-1, -1), "TOP"),
                        ("TOPPADDING", (0, 0), (-1, -1), 3),
                        ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
                    ]
                )
            )
            story.append(Spacer(1, 3))
            story.append(table)
        story.append(Spacer(1, 8))

    if spec.footer:
        story.append(Spacer(1, 10))
        story.append(Paragraph(spec.footer, footer_style))

    doc = SimpleDocTemplate(
        str(out_path),
        pagesize=A4,
        title=spec.title,
        leftMargin=20 * mm,
        rightMargin=20 * mm,
        topMargin=18 * mm,
        bottomMargin=18 * mm,
    )
    doc.build(story)
    return warnings


if __name__ == "__main__":
    sys.exit(run_builder("pdf", build, "pdf"))
