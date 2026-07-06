#!/usr/bin/env python3
"""extract_pdf_data — PDF 데이터 추출 (텍스트·표·이미지·OCR). 코퍼스 인제스트와 Chacha 자율 추출이 호출.

작업 루프 (한 번의 추출을 신뢰하지 않는다):
  1) 선별(triage): 페이지별 텍스트 문자수·이미지 커버리지로 digital/scanned/empty 판별
  2) 계층 추출: 텍스트(pdfplumber, pypdf 폴백) → 표(lines→text 전략 사다리) → 이미지(pypdf+Pillow)
     → 스캔 페이지 OCR(pypdfium2 래스터 + pytesseract)
  3) 자가 검증(QA): 표 행×열·빈셀 비율·1열 의심·다중 페이지 연속 표 후보를 기계가독 JSON으로
  4) 보고: 모든 블록에 페이지 출처(## p.N) — 출처 없는 추출은 검증 불가능하다

사용: .venv/bin/python scripts/office/extract_pdf_data.py <input.pdf> [옵션]
  (모드 플래그 없으면 --auto: 선별→텍스트+표+이미지+필요시 OCR 전체 루프)
  --text --tables --images       개별 선택 (조합 가능)
  --pages 1-20,35                페이지 선택 (1부터)
  --max-pages N                  기본 200 (초과분은 stderr 경고 + QA에 기록)
  --format md|json               기본 md (stdout=마크다운) / json (stdout=QA JSON 한 줄)
  --out-md PATH                  json 모드에서 마크다운을 파일로 저장
  --images-dir DIR               지정 시에만 이미지 파일 기록 (p{N}-img{k}.png)
  --qa-json PATH                 QA JSON을 파일로도 저장 (md 모드에서 유용)
  --table-strategy auto|lines|text  기본 auto: lines 우선, 문서 전체 0표면 text 재시도(의심 표기)
  --ocr / --no-ocr               auto에서 기본 켜짐. tesseract 부재 시 크래시 금지 — 경고 후 계속
  --min-image-px 32 --max-images 60 --max-table-rows 300

종료 코드: 0 성공(페이지 단위 부분 실패 허용) / 2 입력 검증 실패 / 1 런타임 크래시
의존성 강등 사다리(전부 경고, 크래시 금지): pdfplumber 없음→pypdf 텍스트 전용,
Pillow 없음→이미지 생략, pytesseract·tesseract 없음→OCR 생략.
"""
import argparse
import hashlib
import json
import re
import shutil
import sys
from pathlib import Path

# 윈도우 이식성: 콘솔 코드페이지(cp949)로 나가면 한글·독일어가 깨진다 (common.py와 동일 원칙)
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")
if hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(encoding="utf-8")

try:
    import pdfplumber
    HAS_PDFPLUMBER = True
except ImportError:
    HAS_PDFPLUMBER = False

try:
    from PIL import Image  # noqa: F401 — pypdf page.images가 내부에서 요구
    HAS_PIL = True
except ImportError:
    HAS_PIL = False

MAX_MD_CHARS = 300_000  # corpus 본문 캡과 동일 (chacha-corpus.js)
SCAN_TEXT_CHARS = 15    # 이 미만이면 텍스트 레이어 없음으로 간주
SCAN_IMAGE_COVERAGE = 0.5  # 페이지 면적 대비 이미지 면적 비율 — 스캔본 판별
TABLE_TEXT_SETTINGS = {"vertical_strategy": "text", "horizontal_strategy": "text"}
BOTTOM_MARGIN_PT = 60   # 표 하단이 이 여백 안이면 다음 페이지 연속 후보
TOP_MARGIN_PT = 100


def parse_pages_arg(spec, total):
    """'1-20,35' → 1-based 페이지 번호 집합. 잘못된 형식은 ValueError."""
    if not spec:
        return None
    picked = set()
    for part in spec.split(","):
        part = part.strip()
        if not part:
            continue
        m = re.fullmatch(r"(\d+)(?:-(\d+))?", part)
        if not m:
            raise ValueError(f"--pages 형식 오류: '{part}' (예: 1-20,35)")
        lo = int(m.group(1))
        hi = int(m.group(2)) if m.group(2) else lo
        if lo < 1 or hi < lo:
            raise ValueError(f"--pages 범위 오류: '{part}'")
        picked.update(range(lo, min(hi, total) + 1))
    return picked


def escape_cell(value):
    """셀 → GFM 안전 문자열. None(병합 셀)은 ''로 — 수치 파싱·변환은 하지 않는다 (1.234,56 원문 보존)."""
    if value is None:
        return ""
    return str(value).replace("\\", "\\\\").replace("|", "\\|").replace("\n", " ").strip()


def table_to_gfm(rows, max_rows):
    """행 배열 → GFM 표 마크다운 + 셀 통계. 첫 행을 헤더로 쓴다."""
    cols = max(len(r) for r in rows)
    total_cells = 0
    empty_cells = 0
    lines = []
    body = rows[:max_rows]
    for idx, row in enumerate(body):
        cells = [escape_cell(row[i]) if i < len(row) else "" for i in range(cols)]
        total_cells += cols
        empty_cells += sum(1 for c in cells if not c)
        lines.append("| " + " | ".join(cells) + " |")
        if idx == 0:
            lines.append("|" + "|".join([" --- "] * cols) + "|")
    if len(rows) > max_rows:
        lines.append("| " + " | ".join(["…(잘림)"] + [""] * (cols - 1)) + " |")
    ratio = round(empty_cells / total_cells, 3) if total_cells else 0.0
    return "\n".join(lines), cols, ratio, len(rows) > max_rows


def classify_page(text_chars, image_coverage, has_large_image):
    if text_chars >= SCAN_TEXT_CHARS:
        return "digital"
    if image_coverage > SCAN_IMAGE_COVERAGE or has_large_image:
        return "scanned"
    return "empty"


def ocr_language():
    """설치된 tesseract 언어 ∩ {deu,eng,kor} → 'deu+eng+kor' 형식. 교집합 없으면 eng 시도."""
    import pytesseract
    try:
        available = set(pytesseract.get_languages(config=""))
    except Exception:
        available = set()
    picked = [l for l in ("deu", "eng", "kor") if l in available]
    return "+".join(picked) if picked else "eng"


def extract_images_for_page(pypdf_page, page_no, state, opts):
    """pypdf 임베디드 이미지 추출 — 개별 실패 격리, 해시 중복 제거, 크기·개수 캡."""
    records = []
    try:
        images = pypdf_page.images
    except Exception as e:
        state["warnings"].append(f"p.{page_no} 이미지 목록 실패: {type(e).__name__}")
        return records
    for k, img in enumerate(images, 1):
        if state["img_count"] >= opts.max_images:
            state["img_skipped_capped"] += 1
            continue
        try:
            pil = img.image  # Pillow 필요
            if pil is None:
                continue
            w, h = pil.size
            if min(w, h) < opts.min_image_px:
                state["img_skipped_small"] += 1
                continue
            digest = hashlib.sha1(img.data).hexdigest()
            if digest in state["img_hashes"]:
                state["img_skipped_dup"] += 1
                continue
            state["img_hashes"].add(digest)
            rec = {"page": page_no, "index": k, "width": w, "height": h, "bytes": len(img.data)}
            if opts.images_dir:
                out_dir = Path(opts.images_dir)
                out_dir.mkdir(parents=True, exist_ok=True)
                out_path = out_dir / f"p{page_no}-img{k}.png"
                if pil.mode in ("P", "CMYK"):
                    pil = pil.convert("RGB")
                pil.save(out_path, format="PNG")
                rec["path"] = str(out_path)
            records.append(rec)
            state["img_count"] += 1
        except Exception as e:  # JBIG2 등 개별 이미지 실패는 건너뛰고 계속
            state["warnings"].append(f"p.{page_no} 그림 {k} 추출 실패: {type(e).__name__}")
    return records


def find_page_tables(plumber_page, strategy):
    settings = TABLE_TEXT_SETTINGS if strategy == "text" else None
    return plumber_page.find_tables(settings)


def main() -> int:
    ap = argparse.ArgumentParser(add_help=True)
    ap.add_argument("pdf")
    ap.add_argument("--auto", action="store_true")
    ap.add_argument("--text", action="store_true")
    ap.add_argument("--tables", action="store_true")
    ap.add_argument("--images", action="store_true")
    ap.add_argument("--pages", default=None)
    ap.add_argument("--max-pages", type=int, default=200)
    ap.add_argument("--format", choices=("md", "json"), default="md")
    ap.add_argument("--out-md", default=None)
    ap.add_argument("--images-dir", default=None)
    ap.add_argument("--qa-json", default=None)
    ap.add_argument("--table-strategy", choices=("auto", "lines", "text"), default="auto")
    ocr_group = ap.add_mutually_exclusive_group()
    ocr_group.add_argument("--ocr", dest="ocr", action="store_true", default=None)
    ocr_group.add_argument("--no-ocr", dest="ocr", action="store_false")
    ap.add_argument("--min-image-px", type=int, default=32)
    ap.add_argument("--max-images", type=int, default=60)
    ap.add_argument("--max-table-rows", type=int, default=300)
    args = ap.parse_args()

    def fail_input(errors):
        if args.format == "json":
            print(json.dumps({"ok": False, "errors": errors}, ensure_ascii=False))
        else:
            for e in errors:
                print(e, file=sys.stderr)
        return 2

    pdf_path = Path(args.pdf)
    if not pdf_path.is_file():
        return fail_input([f"pdf: 파일이 없습니다: {args.pdf}"])

    # 모드 결정: 개별 플래그가 하나도 없으면 auto (선별→전체 계층 추출)
    auto = args.auto or not (args.text or args.tables or args.images)
    want_text = auto or args.text
    want_tables = auto or args.tables
    want_images = auto or args.images
    want_ocr = args.ocr if args.ocr is not None else auto

    warnings = []
    if not HAS_PDFPLUMBER:
        warnings.append("pdfplumber 미설치 — 텍스트 전용(pypdf)으로 강등, 표·선별·OCR 생략 "
                        "(requirements-office.txt 재설치)")
        want_tables = False
        want_ocr = False
    if want_images and not HAS_PIL:
        warnings.append("Pillow 미설치 — 이미지 추출 생략")
        want_images = False

    # pypdf는 이미지 추출·텍스트 폴백에 사용
    pypdf_reader = None
    try:
        from pypdf import PdfReader
        pypdf_reader = PdfReader(str(pdf_path))
        if pypdf_reader.is_encrypted:
            try:
                pypdf_reader.decrypt("")
            except Exception:
                return fail_input(["pdf: 암호화 문서 — 빈 패스워드 해제 실패"])
    except Exception as e:
        if not HAS_PDFPLUMBER:
            return fail_input([f"pdf: 열기 실패 ({type(e).__name__})"])
        warnings.append(f"pypdf 열기 실패({type(e).__name__}) — 이미지·텍스트 폴백 불가")

    plumber_doc = None
    if HAS_PDFPLUMBER:
        try:
            plumber_doc = pdfplumber.open(str(pdf_path))
        except Exception as e:
            if pypdf_reader is None:
                return fail_input([f"pdf: 열기 실패 ({type(e).__name__})"])
            warnings.append(f"pdfplumber 열기 실패({type(e).__name__}) — pypdf 텍스트 전용으로 강등")
            want_tables = False
            want_ocr = False

    total_pages = len(plumber_doc.pages) if plumber_doc else len(pypdf_reader.pages)
    try:
        picked = parse_pages_arg(args.pages, total_pages)
    except ValueError as e:
        return fail_input([str(e)])

    page_numbers = [n for n in range(1, total_pages + 1) if picked is None or n in picked]
    truncated = len(page_numbers) > args.max_pages
    page_numbers = page_numbers[: args.max_pages]

    # ---------- 1) 선별 + 2) 계층 추출 (페이지 단위 실패 격리) ----------
    md_pages = []
    triage = {"digital": 0, "scanned": 0, "empty": 0}
    text_stats = {"chars": 0, "pages_with_text": 0, "failed_pages": []}
    tables_meta = []
    tables_suspicious = []
    multipage_candidates = []
    images_records = []
    ocr_state = {"needed_pages": [], "attempted_pages": [], "lang": None, "unavailable": False}
    img_state = {"img_count": 0, "img_skipped_small": 0, "img_skipped_dup": 0,
                 "img_skipped_capped": 0, "img_hashes": set(), "warnings": warnings}
    doc_table_count = 0
    strategy_used = "lines" if args.table_strategy in ("auto", "lines") else "text"
    prev_table_near_bottom = None  # (page_no) — 다중 페이지 연속 표 후보 추적

    ocr_ready = False
    if want_ocr:
        if shutil.which("tesseract") is None:
            ocr_state["unavailable"] = True
        else:
            try:
                import pytesseract  # noqa: F401
                ocr_ready = True
                ocr_state["lang"] = ocr_language()
            except ImportError:
                ocr_state["unavailable"] = True

    def page_text_via_pypdf(no):
        if pypdf_reader is None:
            return ""
        return (pypdf_reader.pages[no - 1].extract_text() or "").strip()

    for no in page_numbers:
        page_md = []
        text = ""
        image_coverage = 0.0
        has_large_image = False
        plumber_page = plumber_doc.pages[no - 1] if plumber_doc else None

        # -- 텍스트 (pdfplumber → pypdf 폴백, 실패는 페이지 격리) --
        try:
            if plumber_page is not None:
                text = (plumber_page.extract_text() or "").strip()
                if not text:
                    text = page_text_via_pypdf(no)
            else:
                text = page_text_via_pypdf(no)
        except Exception as e:
            text_stats["failed_pages"].append(no)
            page_md.append(f"## p.{no}\n(추출 실패: {type(e).__name__})")
            md_pages.append("\n".join(page_md))
            continue

        # -- 선별 재료: 이미지 커버리지 --
        if plumber_page is not None:
            try:
                area = float(plumber_page.width) * float(plumber_page.height) or 1.0
                covered = 0.0
                for im in plumber_page.images:
                    w = max(0.0, float(im["x1"]) - float(im["x0"]))
                    h = max(0.0, float(im["bottom"]) - float(im["top"]))
                    covered += w * h
                    if w * h > 0.5 * area:
                        has_large_image = True
                image_coverage = min(1.0, covered / area)
            except Exception:
                pass

        cls = classify_page(len(text), image_coverage, has_large_image)
        triage[cls] += 1

        # -- 스캔 페이지 OCR --
        ocr_used = False
        if cls == "scanned" and want_ocr:
            ocr_state["needed_pages"].append(no)
            if ocr_ready and plumber_page is not None:
                try:
                    import pytesseract
                    img = plumber_page.to_image(resolution=300).original
                    ocr_text = (pytesseract.image_to_string(img, lang=ocr_state["lang"]) or "").strip()
                    if ocr_text:
                        text = ocr_text
                        ocr_used = True
                    ocr_state["attempted_pages"].append(no)
                except Exception as e:
                    warnings.append(f"p.{no} OCR 실패: {type(e).__name__}")

        if want_text and text:
            heading = f"## p.{no} (OCR)" if ocr_used else f"## p.{no}"
            page_md.append(f"{heading}\n{text}")
            text_stats["chars"] += len(text)
            text_stats["pages_with_text"] += 1
        elif want_text and not text and cls != "empty":
            page_md.append(f"## p.{no}\n(텍스트 없음 — {cls})")

        # -- 표 --
        if want_tables and plumber_page is not None:
            try:
                found = find_page_tables(plumber_page, strategy_used)
                # 이전 페이지 하단 표 + 이 페이지 상단 표 = 연속 후보
                if prev_table_near_bottom is not None and found:
                    first_top = min(t.bbox[1] for t in found)
                    if first_top < TOP_MARGIN_PT:
                        multipage_candidates.append([prev_table_near_bottom, no])
                prev_table_near_bottom = None
                for k, t in enumerate(found, 1):
                    rows = t.extract()
                    if not rows or not any(any(escape_cell(c) for c in r) for r in rows):
                        continue
                    gfm, cols, empty_ratio, row_cut = table_to_gfm(rows, args.max_table_rows)
                    meta = {"page": no, "index": k, "rows": len(rows), "cols": cols,
                            "empty_cell_ratio": empty_ratio, "strategy": strategy_used}
                    tables_meta.append(meta)
                    doc_table_count += 1
                    if cols == 1:
                        tables_suspicious.append({"page": no, "index": k, "reason": "단일 열 — 오탐 가능"})
                    elif len(rows) == 1:
                        tables_suspicious.append({"page": no, "index": k, "reason": "단일 행 — 오탐 가능"})
                    if empty_ratio > 0.5:
                        warnings.append(f"p.{no} 표 {k}: 빈 셀 비율 {int(empty_ratio * 100)}% — 병합 셀 의심")
                    if row_cut:
                        warnings.append(f"p.{no} 표 {k}: {len(rows)}행 중 {args.max_table_rows}행까지만 기록")
                    page_md.append(f"### p.{no} 표 {k} ({len(rows)}×{cols})\n{gfm}")
                    if t.bbox[3] > float(plumber_page.height) - BOTTOM_MARGIN_PT:
                        prev_table_near_bottom = no
            except Exception as e:
                warnings.append(f"p.{no} 표 추출 실패: {type(e).__name__}")

        # -- 이미지 --
        if want_images and pypdf_reader is not None and no <= len(pypdf_reader.pages):
            for rec in extract_images_for_page(pypdf_reader.pages[no - 1], no, img_state, args):
                images_records.append(rec)
                where = f" → {rec['path']}" if "path" in rec else ""
                page_md.append(f"### p.{no} 그림 {rec['index']} ({rec['width']}×{rec['height']}px, "
                               f"{rec['bytes']}B){where}")

        if page_md:
            md_pages.append("\n\n".join(page_md))

    # -- 표 전략 사다리: auto에서 문서 전체 0표면 text 전략 1회 재시도 --
    if want_tables and plumber_doc is not None and doc_table_count == 0 and args.table_strategy == "auto":
        strategy_used = "text"
        retry_md = []
        for no in page_numbers:
            plumber_page = plumber_doc.pages[no - 1]
            try:
                for k, t in enumerate(find_page_tables(plumber_page, "text"), 1):
                    rows = t.extract()
                    if not rows or len(rows) < 2:
                        continue
                    gfm, cols, empty_ratio, _ = table_to_gfm(rows, args.max_table_rows)
                    if cols < 2:
                        continue
                    tables_meta.append({"page": no, "index": k, "rows": len(rows), "cols": cols,
                                        "empty_cell_ratio": empty_ratio, "strategy": "text"})
                    tables_suspicious.append({"page": no, "index": k,
                                              "reason": "text 전략 재시도 결과 — 격자선 없음, 검증 필요"})
                    retry_md.append(f"### p.{no} 표 {k} ({len(rows)}×{cols}, text 전략)\n{gfm}")
                    doc_table_count += 1
            except Exception:
                continue
        if retry_md:
            warnings.append("lines 전략 0개 → text 전략 재시도로 표 발견 — 눈으로 검증할 것")
            md_pages.extend(retry_md)

    if plumber_doc is not None:
        plumber_doc.close()

    if truncated:
        print(f"(주의: 대상 {total_pages}쪽 중 {args.max_pages}쪽까지만 추출)", file=sys.stderr)
    if ocr_state["unavailable"] and ocr_state["needed_pages"]:
        warnings.append(f"스캔 페이지 {len(ocr_state['needed_pages'])}쪽 감지 — tesseract 미설치로 OCR 생략 "
                        "(office-pdf-extract 스킬 카드 설치 절 참조)")
    elif ocr_state["unavailable"] and want_ocr and triage["scanned"] > 0:
        warnings.append("스캔 페이지 감지 — tesseract 미설치로 OCR 생략")

    # ---------- 3) 자가 검증 QA ----------
    qa = {
        "ok": True,
        "file": str(pdf_path),
        "pages_total": total_pages,
        "pages_extracted": len(page_numbers),
        "pages_truncated": truncated,
        "triage": {
            "classification": ("digital" if triage["scanned"] == 0 and triage["digital"] > 0
                               else "scanned" if triage["digital"] == 0 and triage["scanned"] > 0
                               else "mixed" if triage["scanned"] > 0 else "empty"),
            "digital_pages": triage["digital"],
            "scanned_pages": triage["scanned"],
            "empty_pages": triage["empty"],
        },
        "text": text_stats,
        "tables": {"count": len(tables_meta), "per_table": tables_meta,
                   "suspicious": tables_suspicious, "multipage_candidates": multipage_candidates},
        "images": {"count": len(images_records), "skipped_small": img_state["img_skipped_small"],
                   "skipped_duplicate": img_state["img_skipped_dup"],
                   "skipped_capped": img_state["img_skipped_capped"],
                   "dir": args.images_dir},
        "ocr": {"needed_pages": ocr_state["needed_pages"], "attempted_pages": ocr_state["attempted_pages"],
                "lang": ocr_state["lang"], "unavailable": ocr_state["unavailable"]},
        "warnings": warnings,
    }

    # ---------- 4) 보고 ----------
    overview = [
        "## 추출 개요",
        f"- 파일: {pdf_path.name} · 전체 {total_pages}쪽 중 {len(page_numbers)}쪽 추출"
        + (" (잘림)" if truncated else ""),
        f"- 판별: {qa['triage']['classification']} (디지털 {triage['digital']} · 스캔 {triage['scanned']}"
        f" · 빈 페이지 {triage['empty']})",
        f"- 텍스트 {text_stats['chars']}자 ({text_stats['pages_with_text']}쪽) · 표 {len(tables_meta)}개"
        f" (의심 {len(tables_suspicious)}) · 이미지 {len(images_records)}개"
        + (f" · OCR {len(ocr_state['attempted_pages'])}쪽" if ocr_state["attempted_pages"] else ""),
    ]
    if warnings:
        overview.append("- 경고: " + " | ".join(warnings[:8]))
    markdown = "\n".join(overview) + "\n\n" + "\n\n".join(md_pages) + "\n"

    if args.qa_json:
        Path(args.qa_json).parent.mkdir(parents=True, exist_ok=True)
        Path(args.qa_json).write_text(json.dumps(qa, ensure_ascii=False, indent=2), encoding="utf-8")

    if args.format == "md":
        print(markdown[:MAX_MD_CHARS], flush=True)
        for w in warnings:
            print(f"경고: {w}", file=sys.stderr)
    else:
        if args.out_md:
            out_md = Path(args.out_md)
            out_md.parent.mkdir(parents=True, exist_ok=True)
            out_md.write_text(markdown, encoding="utf-8")
            qa["markdown_path"] = str(out_md)
        else:
            qa["markdown"] = markdown[:MAX_MD_CHARS]
        print(json.dumps(qa, ensure_ascii=False), flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
