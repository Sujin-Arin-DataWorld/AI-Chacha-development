# 🐍 Python Meisterweg — 완전 기초 → 데이터 분석 + 데이터 엔지니어링 마스터

> 목표: 파이썬을 처음 보는 상태에서 시작해 **통계 분석 · 시각화 · Streamlit 대시보드 · 자동화 파이프라인 · 대용량 처리**까지
> 혼자 설계·구현·운영할 수 있는 수준(독일 기업 Datenanalyst · Data Engineer 실무 투입)에 도달한다.
>
> 예제 데이터: 새 세트(py-00~py-07)와 로컬 캡스톤은 **가전 판매 거래 데이터**(TransaktionsID·Datum·Monat·SKU·Region·Kanal·
> 판매/반품 수량·가격·원가·매출·총이익·Promotion) 형태를 쓴다. 기존 세트 일부는 Wiesbaden 통계 예제를 그대로 유지한다.
>
> 원칙: 브라우저 트레이너(Pyodide)에서 **채점되는 문제**로 개념을 익히고, 각 단계 끝에서 **로컬 프로젝트**로 진짜 도구를 쓴다.
> 브라우저에서 돌릴 수 없는 것(Streamlit 서버, 스케줄러, Spark)은 "로직은 트레이너, 실행은 로컬 프로젝트"로 나눈다.

## 한눈에 보기

| 단계 | 이름 | 핵심 역량 | 트레이너 세트 | 로컬 마무리 | 권장 기간 |
|---|---|---|---|---|---|
| ⓪ | 문법 기초 | (첫걸음: 예측·빈칸·고치기) 변수·문자열·컬렉션·조건·반복·함수·파일·CSV/JSON·정규식·날짜·예외·클래스·타입힌트 | py-00a · py-00 · py-01 · py-02a · py-02b · py-02c | VS Code + venv + Git(커밋·브랜치·.gitignore), 첫 스크립트 | 4주 |
| ① | 데이터 도구 | NumPy 벡터화, pandas 선택·groupby·merge·pivot·melt, 시계열·지수, 정제·독일 로캘 | py-03 · py-04a · py-04b · python-data-basics(복습) · py-04c · data-cleaning · de-standards · wiesbaden-statistik-python(체크포인트) | Jupyter에서 판매 CSV EDA | 5주 |
| ② | 통계 | 기술통계 → 분포 → 표본·신뢰구간 → 상관·회귀 → 가설검정 → 효과크기 | py-stats-01 ~ 07 · python-statistik(-advanced) | scipy/statsmodels 보고서 | 4주 |
| ③ | 시각화 · 대시보드 | 차트 선택 원칙, 차트용 집계, Streamlit 필터·KPI·캐시·상태, 지도 | py-05 · wiesbaden-viz · py-viz-geo-01~03 · geodaten-integration | `projects/streamlit-pipeline` 판매 대시보드 | 3주 |
| ④ | 엔지니어링 · 자동화 | API 인제스트, 품질 탐지, 검증 게이트, 참조 정규화, DAG·멱등·증분·재시도·설정·로그·테스트, 출처·메타데이터·비밀보호 | api-ingest · quality-detection · validation-gate · ortsbezirke-referenz · py-06 · lineage · dcat · geheimhaltung | 파이프라인 + pytest + GitHub Actions 스케줄, Docker(선택) | 4주 |
| ⑤ | 빅데이터 | 청크·dtype·스트리밍, 제너레이터·map-reduce·파티셔닝·외부 병합·샘플링, SQL(파라미터 쿼리·윈도우), 컬럼 포맷 | python-grossdaten · py-07 | DuckDB·Parquet·Polars, PySpark 로컬, Databricks(선택) | 3주 |
| ⑥ | 실무: 세일즈·SCM·수요예측 | 마진 분해·ABC-XYZ·재고회전·OTIF·안전재고·재주문점, 기준예측·지수평활·WMAPE·bias·백테스트, JD 리포팅, end-to-end 시나리오 | py-08 · py-09 · py-jd-ba · szenario-validierung · -bevoelkerung · -hitze | **포트폴리오 1**: 예측 + 재고 대시보드 | 4주 |
| 🏁 | 로컬 캡스톤 | 판매 CSV 6만 건 자동 파이프라인 + Streamlit, 포트폴리오 공개 | — | `projects/streamlit-pipeline/README.md` | 2주+ |

> 📌 **병행 가능**: py-stats-01~06 은 표준 라이브러리(`statistics`·`math`)만 쓰므로 ⓪이 끝나면 ①과 함께 진행해도 된다. stats-07(scipy)과 python-statistik(numpy)은 py-03 이후.
> 📌 **2026-12-12 검토 반영**(에이전트 갭 리뷰): pandas 기초(py-04a)·파일/정규식/날짜(py-02b)·시계열(py-04c)·OOP/타입(py-02c) 신설, 테스트·설정·비밀은 py-06, 파라미터 쿼리·데이터 모델링은 py-07 에 편입. wiesbaden-statistik-python 은 ① 체크포인트, ortsbezirke-referenz·geheimhaltung 은 ④, geodaten-integration 은 ③ 으로 이동.

총 약 29주(주 10~12시간 기준). 단계마다 **70% 이상 풀면 다음 단계 권장**(트레이너 로드맵의 소프트 잠금과 같다).

---

## ⓪ 문법 기초 (Grundlagen)
- **py-00a 첫걸음 (예측·빈칸·고치기)**: 아무것도 기억나지 않는 상태용. 변수·조건문·리스트만, 문제마다 [① 예측] [② 빈칸] [③ 고치기] [④ 작성] [⑤ 업무 응용] 유형을 표시한다. 마지막 레슨은 `판단 연습`.
- **py-00 변수·연산·문자열**: int/float/str/bool, 형변환, 산술·비교·논리 연산, f-string, 슬라이싱, split/join/strip/replace.
- **py-01 컬렉션·제어흐름**: list/tuple/dict/set, 인덱싱, 조건문, for/while, range/enumerate/zip, 누적 패턴(합계·카운트·최댓값), 정렬(key=).
- **py-02a 함수·컴프리헨션·람다**: def·기본값·키워드 인자, 여러 값 반환, 컴프리헨션, lambda, 함수를 값으로, 순수 함수.
- **py-02b 파일·CSV·JSON·정규식·날짜**: csv/json 모듈, 중첩 JSON 평탄화, `;`·`,` CSV 쓰기, 정규식 추출·검증, dd.mm.yyyy → ISO, KW(주차), UTC 오프셋. 인코딩(utf-8-sig·cp1252)·pathlib.
- **py-02c 예외·클래스·타입힌트**: try/except/else/finally, 사용자 정의 예외, 클래스·dataclass·property, 조합(composition), typing.
- 로컬: Git 기초 — `git init`·commit·branch·`.gitignore`(데이터·비밀 제외), GitHub에 올리기.
- 로컬: Python 3.12+ 설치, `python -m venv .venv`, `pip install`, VS Code 실행·디버거.
- 체크: "for 루프로 딕셔너리 카운트를 만들 수 있다", "에러 메시지(Traceback)를 읽고 줄 번호를 찾을 수 있다".

## ① 데이터 도구 (NumPy · pandas)
- **py-03 NumPy**: ndarray·dtype·shape, 벡터화 연산, 불리언 마스크, 축(axis) 집계, 브로드캐스팅, `np.where`, 결측(nan) 처리.
- **py-04a pandas 기초**: Series/DataFrame, loc/iloc, 불리언 필터, 정렬, assign, `read_csv(sep=';', decimal=',', dtype=str)`, 결측 점검.
- **py-04b pandas 집계·결합**: groupby(named agg), value_counts, merge(how·validate), pivot_table, melt, transform 비중.
- **python-data-basics**: ①의 복습 세트(리스트·딕트 + groupby/merge 혼합).
- **py-04c 시계열·지수**: to_datetime, resample, rolling, 전월·전년 대비, 기준월=100 지수, 결측 날짜 채우기, 계절 평균.
- **python-data-cleaning · python-de-standards**: 결측·임퓨테이션, 독일 로캘(1.234,5), 선행 0 보존, 인코딩.
- 로컬: Jupyter/VS Code 노트북에서 공공 CSV 1개 EDA(`df.info()`, `describe()`, 결측 표).

## ② 통계 (Statistik)
- py-stats-01 기술통계 → 02 분포·z → 03 표본·신뢰구간 → 04 상관·회귀 → 05 가설검정 입문 → 06 효과크기 → 07 t검정·카이제곱·ANOVA(scipy).
- python-statistik / python-statistik-advanced: 추계·CAGR, 표준오차, 가중 통계.
- 로컬: `statsmodels` OLS 요약표 읽기, 결과를 비전문가에게 3문장으로 설명하기.

## ③ 시각화 · 대시보드
- **wiesbaden-viz**: 차트용 데이터 만들기(집계·정렬·비율·Top N).
- **py-viz-geo-01~03**: GeoJSON, 코로플레스 색 구간, 공간 집계.
- **py-05 Streamlit 로직**: 필터 → 데이터 슬라이스, KPI 카드 값(전년 대비 Δ), `st.cache_data` 캐시 키 개념, session_state 흐름, 다운로드용 CSV, 차트 스펙.
- 로컬: `projects/streamlit-pipeline` — `streamlit run app.py`로 필터(Region·Kanal·SKU·기간)·KPI(매출·마진·반품률, 전월 Δ)·차트가 있는 판매 대시보드.
- 시각화 원칙: 축 0 시작, 색 7개 이하, 제목에 결론, 단위·출처 표기.

## ④ 엔지니어링 · 자동화 (Pipelines)
- python-api-ingest: 페이지네이션·재시도·타임아웃. python-data-quality-detection · python-validation-gate: 검증 규칙과 발행 거부.
- python-lineage · python-dcat-metadata: 재현성·메타데이터.
- **py-06 파이프라인 자동화**: 작업 의존성(DAG 위상정렬), 멱등성(같은 입력 → 같은 결과), 증분 적재(워터마크), 지수 백오프 재시도, 구조화 로그, 설정 분리(env), 실행 결과 요약, 단위 테스트 가능한 순수 함수.
- 로컬: `projects/streamlit-pipeline/pipeline.py` + pytest + GitHub Actions cron(매일 실행) → 결과 CSV/Parquet 갱신 → 대시보드가 읽음. 확장: Prefect/Airflow, Docker.

## ⑤ 빅데이터 (Großdaten)
- python-grossdaten: 청크 읽기, dtype 축소, 스트리밍 집계.
- **py-07 빅데이터 패턴**: 제너레이터 파이프라인, map-reduce, 해시 파티셔닝, 외부 정렬 아이디어, SQLite로 SQL 집계, 근사 집계(샘플링), 컬럼형 사고(Parquet의 열 선택·조건 푸시다운).
- 로컬: DuckDB로 Parquet 직접 쿼리, Polars lazy API, PySpark 로컬 모드로 groupBy 1회.
- 클라우드 실습(선택): Databricks Free Edition에서 같은 판매 CSV를 Spark DataFrame으로 집계하고, Lakeflow Job으로 스케줄 — 노트북 → Job → 대시보드 흐름 체험.

## ⑥ 실무 · 캡스톤
- **py-08 세일즈·SCM 분석**: SKU·채널별 매출·마진, 가격-수량-믹스(PVM) 분해, ABC(누적 매출 80/95)·XYZ(변동계수), 재고회전율·재고일수(Reichweite), OTIF, 안전재고 z·σ·√L, 재주문점(Meldebestand), SKU별 재고 정책표.
- **py-09 디맨드 플래닝**: naive·계절 naive, 이동평균, 단순 지수평활, WMAPE, bias, rolling-origin 백테스트, 계절지수, SKU별 최적 방법 선택 + bias 경고.
- **py-jd-ba-sales-analytics / pg-jd-ba-sales-reporting**: JD 업무(KPI·PVM·주간/월간 리포트·시장점유율·MBO·월 타깃)를 Python과 SQL로.
- 🎯 **포트폴리오 1 (취업 지원 시점)**: 캡스톤에 예측 탭(py-09 방식)·재고 정책 탭(py-08 방식)을 붙여 공개. 여기까지 약 200~250시간.
- 시나리오 세트(검증 파이프라인·인구추계 2040·Hitze) — 여러 단계를 한 업무 흐름으로 묶어 푼다.
- 🏁 로컬 캡스톤: `projects/streamlit-pipeline` — 판매 CSV 6만 건을 월별 증분 적재 → 검증 10규칙 → KPI → Streamlit.
- 캡스톤 기준: ① 공개 데이터 자동 수집 ② 검증 게이트 ③ 통계 분석 ④ Streamlit 대시보드 ⑤ 스케줄 자동 실행 ⑥ README·테스트·재현 가능.

---

## 매주 루틴
1. 트레이너 📋 오늘 복습 → 이번 단계 세트 새 문제 5~10개.
2. 주 1회 로컬 실습(단계별 "로컬 마무리").
3. 막히면 Chacha 힌트 → 해설 → 개념 카드 순서. 틀린 이유는 `_PROGRESS_LOG.md`에 한 줄.

## 함께 쓰면 좋은 도구
- 에디터: VS Code + Python/Jupyter 확장, Ruff(포맷·린트), pytest.
- 데이터: pandas, NumPy, scipy, statsmodels, matplotlib/plotly, Streamlit, DuckDB, Polars, (선택) PySpark.
- 자동화: GitHub Actions(cron), (선택) Prefect/Airflow, Docker.

---

## 🎯 JD 매핑 — Business Analyst Assistant (m/w/d), 가전(CE/HA) 판매법인

목표 직무의 업무를 **Python·SQL로 실제로 하는 일**로 풀고, 어느 단계·세트에서 연습하는지 연결한다.
전용 세트: **py-jd-ba-sales-analytics**(Python ⑥) · **pg-jd-ba-sales-reporting**(PostgreSQL ③). 로컬: `projects/streamlit-pipeline`.

| JD 업무 | Python에서 하는 일 | SQL에서 하는 일 | 연습 위치 |
|---|---|---|---|
| Kontinuierliche Überwachung der KPIs | KPI 함수(매출·총이익·마진·반품률 = 합계÷합계), 임계값 알림 플래그, Streamlit 대시보드 | KPI 뷰(`CREATE VIEW`), 일·주·월 집계 | py-05 · py-jd ① · pg-jd ①⑧ · 캡스톤 app.py |
| Umsatz- & Profitanalyse (Modell·Kanal·Monat) | `groupby(['SKU','Kanal','Monat'])` named agg, pivot_table, 순위 | `GROUP BY` + `ROUND(..)`·`NULLIF`, `ROW_NUMBER() OVER (PARTITION BY kanal ...)` | py-04b · pg-jd ①④ · wiesbaden-pg-window-functions |
| Wochen-/Monatsreporting (Umsatz, Marktanteil, Trends) | ISO 주차 집계(`isocalendar`), MoM/YoY, rolling, 자동 리포트(파이프라인 → CSV/Excel) | `LAG()` MoM·YoY, `date_trunc('week', ...)` | py-04c · py-jd ②③ · pg-jd ②③ · py-06 |
| Marktforschungs-/Marktdaten-Auswertung | 시장 규모 표 merge → 점유율, 추세 플래그, 상관·회귀 | `JOIN markt` → 점유율 | py-04b · py-stats-04 · py-jd ⑥ · pg-jd ⑤ |
| Business Development (neue Kategorien) | 출시월 이후 경과월 기준 코호트 성과, 카니발라이제이션 점검 | `JOIN produkt` + 출시 후 개월 수 | py-jd ⑤ · pg-jd ⑦ |
| Wettbewerbsbeobachtung | 경쟁사 가격표 정제(독일 숫자·날짜), 가격 지수(기준=100), 가격 갭 | 가격 비교 조인, 기간별 최저가 | py-02b · py-04c 지수 · python-de-standards |
| Performance-Analyse der Teams (MBO) | 목표 대비 달성률(Ist/Soll), 신호등(≥100 / 90–100 / <90), 순위 | `JOIN ziel` + `CASE` 신호등 | py-jd ⑦ · pg-jd ⑥ |
| Präsentationen für Geschäftsleitung | 결론형 차트 제목, Top-N+기타, 차트 스펙, 수치 독일식 표기, (로컬) matplotlib/plotly → PowerPoint | 프레젠테이션용 최종 집계 쿼리(정렬·반올림 고정) | py-05 · wiesbaden-viz · 캡스톤 |
| Internes Berichtswesen | 재현 가능한 리포트 파이프라인(멱등·증분·로그), 출처 기록 | 보고용 뷰·CTE 파이프라인 | py-06 · python-lineage · pg-jd ⑧ |
| Monatliches Target-Setting (Preis, Modelmix, Kanalmix, Profitabilität) | **PVM 브리지**(가격·물량·믹스 효과 분해), 채널·모델 믹스 변화(pp), 최근 3개월 평균 × 계절계수 × (1+성장률) 타깃 | 믹스 비중 윈도우 `SUM() OVER ()`, 계절 평균 | py-jd ④⑤⑧ · py-04c 계절 평균 |
| Schnittstelle Supply Chain | 판매(sell-out)와 재고 비교 → 재고 일수, 결품 위험 플래그 | 재고 조인·커버리지 계산 | py-04b · (확장) 캡스톤에 재고 표 추가 |
| Kommunikation mit HQ/Controlling | 정합성 대조(집계 합 = 원본 합, 0.00 € 차이), 검증 게이트, Excel 출력(`sep=';'`, `decimal=','`) | 대조 쿼리(`EXCEPT`, 합계 비교) | python-validation-gate · wiesbaden-pg-setops-audit · 캡스톤 실측 대조 |
| MS Excel·PowerPoint 필수 | pandas → Excel(openpyxl, 서식), 차트 이미지 → PPT(python-pptx) — 로컬 | — | 로컬 과제(아래) |
| Deutsch · Englisch · Koreanisch | 세트마다 `de_terms`·`de_phrase`(Umsatz, Marge, Retourenquote, Zielerreichung …) | 같은 용어로 컬럼·별칭 | 전 세트 + 독일어 C1 트랙 |

### JD 대비 로컬 과제 (포트폴리오용, 캡스톤 확장)
1. **월간 리포트 자동 생성**: `pipeline.py` 산출물 → `report.py`가 Excel(시트: KPI·채널·SKU Top10·PVM)과 PPT 3장(결론형 제목)을 만든다.
2. **PVM 브리지 차트**: 전월 → 당월 매출 변화를 가격·물량·믹스로 분해한 워터폴 차트(Streamlit 탭 추가).
3. **타깃 제안 탭**: 채널별 다음 달 목표(3개월 평균 × 계절계수 × 성장률)와 MBO 신호등.
4. **SQL 버전**: 같은 KPI를 PostgreSQL(또는 DuckDB)로 계산해 pandas 결과와 0.00 € 차이로 대조.
5. **면접 대비**: 각 결과를 독일어 3문장으로 요약(Ergebnis · Ursache · Empfehlung).

---

## 📄 개편 계획서(2026-12-12, "Chacha Python 학습 콘텐츠 전면 개편 계획") 반영 현황

계획서의 10단계를 이 로드맵 단계로 옮긴 표. **반영**은 이번 작업에서 실제로 만든 것, **남음**은 아직 없는 것이다.

| 계획서 단계 | 이 로드맵 | 반영 | 남음 |
|---|---|---|---|
| 1. Python 첫걸음 | ⓪ py-00a · py-00 ~ py-02c | 예측·빈칸·고치기 유형(py-00a), 판매 예제 | 1·3·7일 뒤 복습 알림(앱 기능) |
| 2. 데이터 다루기 (+SQL·Git) | ① py-03 ~ py-04c, PostgreSQL 트랙, ⓪ 로컬 Git | pandas·SQL 윈도우 함수 | — |
| 3. 시각화 | ③ py-05 · 로컬 캡스톤 | 차트 선택·Streamlit 로직, 브라우저에서 matplotlib 자동 로드 | matplotlib 채점 문제(차트는 점검표로 확인) |
| 4. 통계 | ② py-stats-01 ~ 07 | 기존 세트 재배치 | 프로모션 효과 검정을 판매 데이터로 바꾼 문제 |
| 5. 세일즈·SCM 분석 | ⑥ py-08 | ABC-XYZ·재고회전·OTIF·안전재고·ROP | 발주·납품 데이터가 있는 가상 회사 공통 데이터셋 |
| 6. 디맨드 플래닝 | ⑥ py-09 | 기준 예측·지수평활·WMAPE·bias·백테스트, 포트폴리오 1 정의 | ARIMA(statsmodels, 로컬) |
| 7. ML 모델링 | (신설 예정 ⑦) | 브라우저에서 scikit-learn·statsmodels 자동 로드 | 채점 세트(특성·누수·시계열 CV·RF/GBM), 포트폴리오 비교 |
| 8. 대시보드 완성 | ③ + 캡스톤 | 필터·캐시·KPI·다운로드 | 여러 페이지·what-if·배포(포트폴리오 2) |
| 9. 자동화 파이프라인 | ④ py-06 + 캡스톤 | DAG·멱등·증분·재시도·설정·로그·테스트, Actions 예시 | 이상 알림(포트폴리오 3) |
| 10. 빅데이터 | ⑤ py-07 | 제너레이터·파티션·SQL, DuckDB·Spark·Databricks 안내 | 같은 분석을 pandas·DuckDB·Spark로 비교 과제 |

**레슨 형식**: 앱이 이제 레슨·해설의 Markdown(제목·굵게·코드·목록·표)을 렌더링한다. 새 세트는 업무 장면 → 쉬운 설명(비유+표) → 예제 → 자주 하는 실수 → 세 줄 요약 순서로 쓰고, 마지막 레슨 `판단 연습`에 정답이 하나가 아닌 질문과 점검표(가정·지표·대안·위험), 모범 답안을 둔다. 판단 문제는 채점하지 않는다.

**계획서의 "시작 전에 정할 것"**: 이번에는 다음과 같이 가정했다. 다르면 알려주면 바꾼다.
- 주당 시간: 10시간
- 설명 언어: 한국어 + 독일어 용어(영어는 필요할 때)
- 먼저 노리는 직무: Business/Sales Analyst. 붙여 준 JD 기준이며, Demand Planner는 py-09가 다리 역할을 한다.
- 순서: 계획서의 4(통계)는 py-stats로 앞당겨 병행할 수 있게 두었다.
