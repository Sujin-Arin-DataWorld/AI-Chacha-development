"""빌더 4종 회귀 테스트: 예시 스펙 빌드 → 같은 라이브러리로 재오픈 검증.

실행: .venv/bin/python -m pytest scripts/office/tests
"""
import json
import subprocess
import sys
from pathlib import Path

import pytest

OFFICE = Path(__file__).resolve().parents[1]
EXAMPLES = OFFICE / "examples"
PY = sys.executable


def run(builder, spec_path, out_path=None, extra=None):
    cmd = [PY, str(OFFICE / builder), str(spec_path)]
    if out_path:
        cmd += ["-o", str(out_path)]
    cmd += extra or []
    # 빌더는 stdout을 UTF-8로 재설정해 한글 경로·경고를 낸다 — 부모도 UTF-8로 읽는다
    # (Windows 로케일 cp949 기본 디코딩 회피).
    proc = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace")
    return proc.returncode, json.loads(proc.stdout)


def test_docx(tmp_path):
    out = tmp_path / "r.docx"
    code, result = run("build_docx.py", EXAMPLES / "docx.spec.json", out)
    assert code == 0 and result["ok"]
    from docx import Document
    doc = Document(out)
    texts = [p.text for p in doc.paragraphs]
    assert "3월 프로젝트 진행 보고서" in texts
    assert len(doc.tables) == 1
    assert doc.tables[0].rows[0].cells[0].text == "작업"


def test_xlsx_formula_survives(tmp_path):
    out = tmp_path / "r.xlsx"
    code, result = run("build_xlsx.py", EXAMPLES / "xlsx.spec.json", out)
    assert code == 0 and result["ok"]
    from openpyxl import load_workbook
    ws = load_workbook(out)["매출"]
    assert ws["B1"].value == "매출"
    assert ws["C2"].value == "=B2*0.1"          # 수식이 값이 아니라 수식으로 보존
    assert ws["C4"].value == "=B4*0.1"          # fill_down 상대참조 확장
    assert ws["B6"].value == "=SUM(B2:B4)"
    assert ws["A6"].value == "합계"
    assert ws.freeze_panes == "A2"


def test_pptx(tmp_path):
    out = tmp_path / "r.pptx"
    code, result = run("build_pptx.py", EXAMPLES / "pptx.spec.json", out)
    assert code == 0 and result["ok"]
    from pptx import Presentation
    prs = Presentation(out)
    assert len(prs.slides) == 4
    assert prs.slides[0].shapes.title.text == "오픈데이터 해커톤 피치"


def test_design_html(tmp_path):
    out = tmp_path / "r.html"
    code, result = run("build_design_html.py", EXAMPLES / "design.spec.json", out)
    assert code == 0 and result["ok"]
    page = out.read_text(encoding="utf-8")
    assert "도시 데이터 리포트" in page
    assert "#0f766e" in page
    assert "http://" not in page and "https://" not in page  # 자체완결(외부 의존 0)


def test_pdf(tmp_path):
    out = tmp_path / "r.pdf"
    code, result = run("build_pdf.py", EXAMPLES / "pdf.spec.json", out)
    assert code == 0 and result["ok"]
    raw = out.read_bytes()
    assert raw[:5] == b"%PDF-" and b"%%EOF" in raw[-1024:]
    assert out.stat().st_size > 1000
    # CJK 폰트가 없는 환경에서는 경고로 정직하게 알린다 (윈도우 맑은 고딕에선 경고 없음)
    assert isinstance(result.get("warnings", []), list)


def test_invalid_spec_error_format(tmp_path):
    bad = tmp_path / "bad.json"
    bad.write_text(json.dumps({"type": "xlsx", "title": "x", "sheets": [
        {"name": "S", "formulas": [{"cell": "2C", "formula": "B2*0.1"}]}
    ]}), encoding="utf-8")
    code, result = run("build_xlsx.py", bad)
    assert code == 2 and not result["ok"]
    assert any("cell" in e and ":" in e for e in result["errors"])
    assert any("formula" in e for e in result["errors"])


def test_pptx_bullet_truncation(tmp_path):
    spec = tmp_path / "many.json"
    spec.write_text(json.dumps({"type": "pptx", "title": "t", "slides": [
        {"layout": "bullets", "title": "b", "bullets": [f"item {i}" for i in range(12)]}
    ]}), encoding="utf-8")
    out = tmp_path / "r.pptx"
    code, result = run("build_pptx.py", spec, out)
    assert code == 0 and result["warnings"]
    from pptx import Presentation
    body = Presentation(out).slides[0].placeholders[1]
    assert len(body.text_frame.paragraphs) == 8


def test_validate_only():
    code, result = run("build_docx.py", EXAMPLES / "docx.spec.json", extra=["--validate-only"])
    assert code == 0 and result["ok"] and "path" not in result
