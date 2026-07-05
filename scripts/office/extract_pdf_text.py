#!/usr/bin/env python3
"""extract_pdf_text — PDF 텍스트 추출 (pypdf). 코퍼스 인제스트(chacha-corpus.js pdf)가 호출.

사용: .venv/bin/python scripts/office/extract_pdf_text.py <input.pdf> [--max-pages N]
출력: 페이지 텍스트를 페이지 구분 헤딩(## p.N)과 함께 stdout으로.
"""
import argparse
import sys

from pypdf import PdfReader


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("pdf")
    ap.add_argument("--max-pages", type=int, default=200)
    args = ap.parse_args()

    reader = PdfReader(args.pdf)
    pages = reader.pages[: args.max_pages]
    for i, page in enumerate(pages, 1):
        try:
            text = (page.extract_text() or "").strip()
        except Exception as e:  # 개별 페이지 실패는 건너뛰고 계속
            print(f"## p.{i}\n(추출 실패: {type(e).__name__})\n", flush=True)
            continue
        if text:
            print(f"## p.{i}\n{text}\n", flush=True)
    if len(reader.pages) > args.max_pages:
        print(f"\n(주의: 전체 {len(reader.pages)}쪽 중 {args.max_pages}쪽까지만 추출)", file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
