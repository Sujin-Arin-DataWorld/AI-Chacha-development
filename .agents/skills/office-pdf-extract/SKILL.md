---
name: office-pdf-extract
version: 1.0.0
description: PDF에서 텍스트·표·이미지를 추출한다 (선별→추출→검증 루프, pdfplumber+pypdf+OCR, 로컬 실행).
license: Internal. Methodology adapted from industry PDF-handling practice (reference/office-extraction/pdf-extraction-lehren.md).
---

# office-pdf-extract

PDF → 선별(디지털/스캔) → 텍스트+표(GFM)+이미지 계층 추출 → QA JSON 자가 검증 → 페이지 출처 보고.
방법론 교본: `reference/office-extraction/pdf-extraction-lehren.md` (round3 증류 소스).

## 언제 사용

- "이 PDF에서 표/데이터/텍스트 뽑아줘", PDF 내용을 코퍼스·분석에 넣고 싶을 때, 스캔본 OCR.
- 사용하지 말 것: PDF *생성*(→ office-pdf), 이후 편집용 문서(→ office-docx).

## 실행

```bash
# ① Chacha 자율 추출 (QA 요약 + Ollama 가용 시 검증 리포트)
npm run chacha:office:extract -- 문서.pdf [--no-ai] [--pages 1-20]

# ② 코퍼스 수집 (표·이미지 포함 corpus/<slug>.md + corpus/assets/<slug>/)
npm run chacha:corpus -- pdf 문서.pdf [--slug=이름]

# ③ 추출기 직접 호출 (윈도우는 .venv\Scripts\python)
.venv/bin/python scripts/office/extract_pdf_data.py 문서.pdf --auto --format json --qa-json qa.json
```

## 출력 계약

- md 모드(stdout): 맨 앞 `## 추출 개요`(QA 요약) → `## p.N` 텍스트 → `### p.N 표 k`(GFM)
  → `### p.N 그림 k`(메타). OCR 텍스트는 `## p.N (OCR)`로 구분 표기.
- json 모드(stdout 한 줄): QA JSON — triage(디지털/스캔 집계)·text·tables(행×열·빈셀 비율·
  의심 목록·다중 페이지 연속 후보)·images·ocr·warnings. `--out-md`로 마크다운 파일 분리.
- 종료 코드: 0 성공(페이지 단위 부분 실패 허용) / 2 입력 검증 실패 / 1 런타임 크래시.

## 함정

- 스캔 PDF는 OCR 없이는 텍스트가 안 나온다 — QA의 `triage.scanned_pages`와
  `ocr.unavailable`을 먼저 본다.
- 병합 셀 표는 빈 셀 비율 경고("병합 셀 의심")가 뜬다 — 해당 페이지를 원본과 눈으로 대조.
- lines 전략 0개 → text 전략 재시도 결과는 전부 "검증 필요" 의심 표기 — 오탐이 많다.
- 독일식 숫자 `1.234,56`는 원문 그대로 보존된다 — 로케일 변환은 소비 측 책임.
- 기본 200쪽 캡 — 큰 문서는 `--max-pages`/`--pages`로 명시하고 잘림 경고를 확인.

## 윈도우 tesseract 설치 (스캔 PDF OCR용 — 디지털 PDF만 다루면 불필요)

1. UB-Mannheim 인스톨러(github.com/UB-Mannheim/tesseract/wiki) 또는 `winget install UB-Mannheim.TesseractOCR`
2. 설치 마법사에서 언어팩 **German(deu)** + **Korean(kor)** 체크 (기본은 eng만)
3. 설치 후 PATH 등록 확인: `tesseract --list-langs`에 deu·eng·kor이 보여야 한다
4. 리눅스/컨테이너: `apt-get install tesseract-ocr tesseract-ocr-deu tesseract-ocr-kor`

## 검증

- `pytest scripts/office/tests/test_extract_pdf.py` (8케이스 — OCR은 tesseract 있을 때만)
- `npm run office:smoke` 6번째 케이스가 생성→추출 왕복을 상시 검증
- 실측 기준 문서: GENESIS-Webservices_Introduction.pdf (128쪽, 11초대, 표 다수·병합 셀 의심 경고)
