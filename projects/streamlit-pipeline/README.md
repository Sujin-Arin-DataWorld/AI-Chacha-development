# 🏁 로컬 캡스톤 — 판매 데이터 자동 파이프라인 + Streamlit 대시보드

Python Meisterweg 마지막 단계(🏁). 트레이너에서 로직으로 익힌 것을 **진짜 도구**로 돌린다:
월별로 도착하는 판매 거래 CSV → 검증 → 집계 → 대시보드 → 매일 자동 실행.

| 파일 | 하는 일 | 트레이너에서 미리 연습한 세트 |
|---|---|---|
| `split_source.py` | 원본 CSV(6만 건)를 월별 파일 `data/raw/YYYY-MM.csv` 로 나눔 — "매달 새 파일 도착" 재현 | py-02b 파일·CSV |
| `pipeline.py` | DAG(extract→validate→transform→load), 워터마크 증분 적재, 멱등 upsert, 재시도, 검증 게이트 10규칙, JSON 로그 | py-06 · py-07 · python-validation-gate |
| `app.py` | Streamlit: 필터(Region·Kanal·SKU·기간), KPI(매출·총이익·마진·반품률 + 전월 Δ), 차트 4종, CSV 다운로드 | py-05 · py-04b |
| `tests/` | pytest 13개 — 검증 규칙별, 합계÷합계 비율, 멱등, 증분 end-to-end | py-06 ⑧ 테스트 |
| `workflow.example.yml` | GitHub Actions 매일 실행 예시(복사해야 동작) | ④ 자동화 |

## 데이터
가전 판매 거래 CSV(구분자 `;`, 소수점 `,`, UTF-8 BOM). 컬럼:
`TransaktionsID; Datum(dd.mm.yyyy); Monat(YYYY-MM); SKU; Region; Kanal; BruttoAbsatz; Retouren; NettoAbsatz;
ListenpreisEUR; NettoStückpreisEUR; StückkostenEUR; NettoumsatzEUR; WareneinsatzEUR; BruttogewinnEUR; Promotion`.
원본과 산출물은 **커밋하지 않는다**(`.gitignore`). 원본 경로는 `--source` 또는 환경변수 `SALES_CSV` 로 준다.

## 실행 (Windows PowerShell)
```powershell
cd projects/streamlit-pipeline
uv venv .venv; .venv\Scripts\activate          # 또는 python -m venv .venv
uv pip install -r requirements.txt              # 또는 pip install -r requirements.txt
python split_source.py --source "C:\경로\Sales.csv" --until 2025-06   # 18개월만 먼저 도착
python pipeline.py                                                      # 1차 적재
python split_source.py --source "C:\경로\Sales.csv"                     # 나머지 6개월 도착
python pipeline.py                                                      # 증분: 새 6개월만 읽음
python pipeline.py --full                                               # 전체 재처리 — 결과 행 수 동일(멱등)
pytest -q
streamlit run app.py
```

> ⚠️ Windows 경로 길이: 프로젝트 폴더 경로가 매우 길면 `.venv` 안의 pyarrow DLL 이 "파일 이름이 너무 깁니다"로
> 로드되지 않아 차트가 실패할 수 있다. 이때는 짧은 경로(예: `C:\venvs\capstone`)에 venv 를 만든다.

## 2026-12-12 실측 (원본 60,000건)
- 검증: 60,000건 전부 10개 규칙 통과(격리 0건).
- 증분: 18개월(42,780건) → +6개월(17,220건만 읽음) → 집계 5,728행. `--full` 재처리도 5,728행(중복 0).
- 대조: 집계 합계와 원본 합계 차이 0.00 € (매출 101,358,179.82 € · 총이익 29,847,790.18 € · 반품 5,168개 · 거래 60,000건).
- 대시보드 2025-12 vs 2025-11: 매출 5,444,221 € (−11.5 %), 마진 26.3 %, 반품률 3.14 % — 원본에서 직접 다시 계산한 값과 같음.
- 품질 게이트: Ruff 0 · Pyright 0 errors · pytest 13 passed.

## 다음 확장 (⑤ 빅데이터 · ④ 운영)
- DuckDB 로 `data/raw/*.csv` 를 SQL 로 바로 집계 → pandas 결과와 대조.
- Parquet 로 저장(열 단위 읽기) · Polars lazy API 로 같은 집계.
- Databricks(무료 Community/Free Edition)에서 같은 CSV 를 Spark DataFrame 으로 groupBy → Lakeflow Job 으로 스케줄.
- `workflow.example.yml` 을 `.github/workflows/` 로 복사해 매일 자동 실행.
