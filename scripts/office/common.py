#!/usr/bin/env python3
"""common — Chacha Office 빌더 공통: 스펙 로드/검증, 결과 emit, 출력 경로.

빌더 계약(모든 build_*.py 동일):
  <spec.json> [-o out.ext] [--validate-only]
  exit 0 → {"ok": true, "path": "...", "warnings": [...]}
  exit 2 → {"ok": false, "errors": ["경로: 메시지", ...]}   (검증 실패, 모델이 수리 가능)
  exit 1 → 런타임 버그(트레이스백)
"""
import argparse
import json
import re
import sys
import unicodedata
from pathlib import Path

from pydantic import ValidationError

from spec_models import MODELS, flatten_errors

ROOT = Path(__file__).resolve().parents[2]
OUT_DIR = ROOT / "out" / "office"


def slugify(title: str, fallback: str = "document") -> str:
    text = unicodedata.normalize("NFKC", title).strip().lower()
    text = re.sub(r"[^\w가-힣äöüß-]+", "-", text).strip("-")
    return (text[:60] or fallback)


def default_out_path(spec, ext: str) -> Path:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    return OUT_DIR / f"{slugify(spec.title)}.{ext}"


def emit(ok: bool, path=None, errors=None, warnings=None) -> int:
    result = {"ok": ok}
    if path is not None:
        result["path"] = str(path)
    if errors:
        result["errors"] = errors[:5]
    if warnings:
        result["warnings"] = warnings
    # 윈도우 이식성: 콘솔 코드페이지(cp949/cp1252)로 나가면 Node가 UTF-8로 읽는 한글 경로가 깨진다.
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    print(json.dumps(result, ensure_ascii=False))
    return 0 if ok else 2


def run_builder(doc_type: str, build_fn, ext: str, argv=None) -> int:
    """스펙 로드→검증→빌드까지의 공통 CLI 본체. build_fn(spec, out_path) -> warnings 리스트."""
    ap = argparse.ArgumentParser(description=f"JSON 스펙 → .{ext}")
    ap.add_argument("spec", help="스펙 JSON 파일 경로")
    ap.add_argument("-o", "--out", default=None)
    ap.add_argument("--validate-only", action="store_true")
    args = ap.parse_args(argv)

    try:
        raw = json.loads(Path(args.spec).read_text(encoding="utf-8"))
    except FileNotFoundError:
        return emit(False, errors=[f"spec: file not found: {args.spec}"])
    except json.JSONDecodeError as e:
        return emit(False, errors=[f"spec: invalid JSON — {e.msg} (line {e.lineno})"])

    try:
        spec = MODELS[doc_type].model_validate(raw)
    except ValidationError as e:
        return emit(False, errors=flatten_errors(e))

    if args.validate_only:
        return emit(True, warnings=[])

    out_path = Path(args.out) if args.out else default_out_path(spec, ext)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    warnings = build_fn(spec, out_path) or []
    return emit(True, path=out_path, warnings=warnings)
