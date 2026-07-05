"""리포 전체 텍스트 파일의 UTF-8 no-BOM 보장 가드 (의존성 없음).

생성 경로는 구조적으로 BOM을 못 만든다 (Node fs는 BOM 미지원, 파이썬은
utf-8 명시 + 런처 PYTHONUTF8=1, utf-8-sig 사용처 0). 이 테스트는 그 보장이
미래에도 깨지지 않게 잡는다 — 에디터/PowerShell(`Out-File -Encoding utf8`은
PS 5.1에서 BOM을 붙인다)로 유입되는 회귀 포함.

검사: 추적 대상 확장자의 모든 텍스트 파일이 ① BOM 없이 시작하고
② UTF-8로 디코드 가능해야 한다 (cp1252 mojibake 가드).
"""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
TEXT_EXT = {
    ".json", ".jsonl", ".md", ".py", ".js", ".mjs", ".html", ".css",
    ".txt", ".yml", ".yaml", ".ipynb",
}
SKIP_DIRS = {".git", ".venv", "node_modules", ".pytest_cache", "__pycache__", "session"}
BOM = b"\xef\xbb\xbf"


def iter_text_files():
    for p in ROOT.rglob("*"):
        if not p.is_file() or p.suffix.lower() not in TEXT_EXT:
            continue
        if SKIP_DIRS & set(part.name for part in p.parents if part != p):
            continue
        yield p


def test_no_bom_and_utf8_decodable():
    bom_files = []
    broken_utf8 = []
    count = 0
    for p in iter_text_files():
        count += 1
        data = p.read_bytes()
        if data[:3] == BOM:
            bom_files.append(str(p.relative_to(ROOT)))
        else:
            try:
                data.decode("utf-8")
            except UnicodeDecodeError as e:
                broken_utf8.append(f"{p.relative_to(ROOT)} ({e})")
    assert count > 100, f"스캔 파일이 비정상적으로 적음({count}) — 경로 계산 확인"
    assert not bom_files, f"UTF-8 BOM 발견 ({len(bom_files)}개): " + ", ".join(bom_files[:10])
    assert not broken_utf8, f"UTF-8 디코드 불가 ({len(broken_utf8)}개): " + ", ".join(broken_utf8[:10])
