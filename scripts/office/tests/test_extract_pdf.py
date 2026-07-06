"""extract_pdf_data 회귀 테스트: 밀폐형 픽스처 PDF(reportlab 생성) → 선별·표·이미지·OCR·QA 검증.

실행: .venv/bin/python -m pytest scripts/office/tests
OCR 해피패스는 tesseract 바이너리가 있을 때만 실행 (없으면 skip — 경고 경로는 별도 테스트).
"""
import json
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

OFFICE = Path(__file__).resolve().parents[1]
EXTRACTOR = OFFICE / "extract_pdf_data.py"
PY = sys.executable
HAS_TESSERACT = shutil.which("tesseract") is not None


def run(*args):
    # 추출기는 stdout을 UTF-8로 재설정해 한국어를 낸다 — 부모도 UTF-8로 읽어야 한다.
    # (text=True 기본 디코딩은 Windows에서 로케일 인코딩 cp949라 한글 UTF-8 바이트에서 깨진다.)
    proc = subprocess.run([PY, str(EXTRACTOR), *[str(a) for a in args]],
                          capture_output=True, text=True, encoding="utf-8", errors="replace")
    return proc.returncode, proc.stdout, proc.stderr


@pytest.fixture(scope="session")
def digital_pdf(tmp_path_factory):
    """2쪽 디지털 PDF: 알려진 문장 + 격자 표(독일식 숫자 1.234,56) + 소형 임베디드 이미지."""
    base = tmp_path_factory.mktemp("pdfs")
    png = base / "logo.png"
    from PIL import Image
    Image.new("RGB", (64, 64), (200, 30, 30)).save(png)

    from reportlab.lib import colors
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import getSampleStyleSheet
    from reportlab.platypus import (Image as RLImage, PageBreak, Paragraph,
                                    SimpleDocTemplate, Table, TableStyle)
    out = base / "digital.pdf"
    styles = getSampleStyleSheet()
    table = Table([
        ["Posten", "Betrag", "Anteil"],
        ["Miete", "1.234,56", "40 %"],
        ["Strom", "k.A.", ""],
        ["Summe", "2.000,00", "100 %"],
    ], style=TableStyle([("GRID", (0, 0), (-1, -1), 0.6, colors.black)]))
    SimpleDocTemplate(str(out), pagesize=A4).build([
        Paragraph("Uebung macht den Meister — Testdokument", styles["Title"]),
        Paragraph("Dieser Absatz prueft die Textextraktion.", styles["Normal"]),
        table,
        RLImage(str(png), width=48, height=48),
        PageBreak(),
        Paragraph("Seite zwei Inhalt fuer die Extraktion.", styles["Normal"]),
    ])
    return out


@pytest.fixture(scope="session")
def scanned_pdf(tmp_path_factory):
    """스캔본 모조 PDF: 텍스트 레이어 0 + 전면 이미지 안에 'HALLO 123' (OCR 해피패스용)."""
    base = tmp_path_factory.mktemp("scan")
    from PIL import Image, ImageDraw, ImageFont
    img = Image.new("RGB", (1240, 1754), "white")
    draw = ImageDraw.Draw(img)
    try:
        font = ImageFont.load_default(size=120)
    except TypeError:  # 구형 Pillow: 기본 비트맵 폰트 (작지만 300dpi 래스터로 보완)
        font = ImageFont.load_default()
    draw.text((150, 700), "HALLO 123", fill="black", font=font)
    png = base / "page.png"
    img.save(png)

    from reportlab.lib.pagesizes import A4
    from reportlab.pdfgen import canvas
    out = base / "scanned.pdf"
    c = canvas.Canvas(str(out), pagesize=A4)
    c.drawImage(str(png), 0, 0, width=A4[0], height=A4[1])
    c.showPage()
    c.save()
    return out


def test_text_pages_md(digital_pdf):
    code, stdout, _ = run(digital_pdf)
    assert code == 0
    assert "## 추출 개요" in stdout               # QA 요약이 선두 (300k 캡 생존 위치)
    assert "## p.1" in stdout and "## p.2" in stdout
    assert "Textextraktion" in stdout and "Seite zwei Inhalt" in stdout


def test_table_gfm_german_numbers(digital_pdf):
    code, stdout, _ = run(digital_pdf, "--tables")
    assert code == 0
    assert "### p.1 표 1" in stdout
    assert "| Posten | Betrag | Anteil |" in stdout
    assert "| --- |" in stdout                     # GFM 구분행
    assert "1.234,56" in stdout                    # 독일식 숫자 원문 보존 (파싱·변환 금지)
    assert "k.A." in stdout


def test_images_extracted(digital_pdf, tmp_path):
    img_dir = tmp_path / "assets"
    code, stdout, _ = run(digital_pdf, "--images", "--images-dir", img_dir)
    assert code == 0
    pngs = list(img_dir.glob("p1-img*.png"))
    assert pngs and pngs[0].stat().st_size > 0
    assert "### p.1 그림" in stdout and "64×64px" in stdout


def test_json_qa_contract(digital_pdf, tmp_path):
    out_md = tmp_path / "doc.md"
    code, stdout, _ = run(digital_pdf, "--auto", "--format", "json", "--out-md", out_md)
    assert code == 0
    qa = json.loads(stdout)
    assert qa["ok"] is True
    assert qa["pages_total"] == 2 and qa["pages_extracted"] == 2
    assert qa["triage"]["classification"] == "digital"
    assert qa["tables"]["count"] >= 1
    t = qa["tables"]["per_table"][0]
    assert t["rows"] == 4 and t["cols"] == 3 and t["strategy"] == "lines"
    assert qa["images"]["count"] == 0 or qa["images"]["dir"] is None  # dir 미지정 시 파일 미기록
    assert qa["markdown_path"] == str(out_md) and out_md.exists()


def test_missing_file_exit2(tmp_path):
    code, stdout, _ = run(tmp_path / "없는파일.pdf", "--format", "json")
    assert code == 2
    result = json.loads(stdout)
    assert result["ok"] is False and result["errors"]


def test_scanned_triage(scanned_pdf):
    code, stdout, _ = run(scanned_pdf, "--format", "json")
    assert code == 0
    qa = json.loads(stdout)
    assert qa["triage"]["scanned_pages"] == 1 and qa["triage"]["digital_pages"] == 0
    if HAS_TESSERACT:
        assert qa["ocr"]["attempted_pages"] == [1] and not qa["ocr"]["unavailable"]
    else:  # 크래시 금지 — 구조화 경고로 강등
        assert qa["ocr"]["unavailable"] is True
        assert any("OCR" in w for w in qa["warnings"])


@pytest.mark.skipif(not HAS_TESSERACT, reason="tesseract 바이너리 없음 — OCR 해피패스 생략")
def test_ocr_happy_path(scanned_pdf):
    code, stdout, _ = run(scanned_pdf)
    assert code == 0
    assert "(OCR)" in stdout
    assert "HALLO" in stdout.upper()


def test_max_pages_truncation(digital_pdf):
    code, stdout, stderr = run(digital_pdf, "--format", "json", "--max-pages", "1")
    assert code == 0
    qa = json.loads(stdout)
    assert qa["pages_truncated"] is True and qa["pages_extracted"] == 1
    assert "1쪽까지만" in stderr
