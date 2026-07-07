# 문제세트 생성 지침 (AI 생성용)

> Jin이 JD·학습 주제·분석하고 싶은 내용을 주면, AI 생성기가 이 지침을 따라
> 새 문제세트 JSON을 만들어 `problems/<lang>/<slug>.json`에 저장하고 `manifest.json`에 등록한다.
> 앱 안에서는 Chacha(OpenAI-compatible API, 기본값 NVIDIA NIM/Nemotron)가 이 역할을 수행한다.

## 입력 → 산출물

- 입력 예: "이커머스 분석가 JD", "pandas 시계열 입문", "이 CSV로 코호트 분석 연습"
- 공공데이터/현업 입력 예: "Wiesbaden Open Data API 수집", "GENESIS 통계표를 star schema로 적재", "PDF 보고서 표 추출 후 정제", "데이터 파이프라인 품질 게이트"
- 산출물: 위 스키마(`schema/problemset.schema.json`)를 만족하는 문제세트 1개
  - 보통 9문제(기초 3 · 심화 3 · 현업 3) 권장. 요청에 따라 조절.

## 난이도 루브릭 (반드시 고정 — 일관성의 핵심)

| 단계 | SQL | Python |
|---|---|---|
| **기초** | 단일 테이블 SELECT/WHERE/ORDER BY/LIMIT, 기본 집계(COUNT/SUM) | 변수·제어문·함수·list/dict, 문자열 처리 |
| **심화** | JOIN, GROUP BY/HAVING, 서브쿼리, CASE | 컴프리헨션, dict/set, pandas 기본(filter·groupby·merge 입문) |
| **현업** | 윈도우 함수, CTE, self-join, 더러운 데이터, 성능·코호트·리텐션 | pandas merge/pivot, 방어적 파싱(결측·이형), 엣지케이스, 비즈니스 모호성 |

## SQL 세트 작성 규칙

1. `dialect`는 `"sqlite"` (sql.js 기반). SQLite 문법만 사용(윈도우 함수·CTE 지원됨).
2. `seed_sql`: CREATE TABLE + INSERT를 **한 문자열**에 세미콜론으로 이어 붙인다.
   - 데이터는 현업 문제(재구매·코호트·NULL 등)가 의미를 갖도록 설계: 주문 없는 고객, 재구매 고객, 여러 달·여러 카테고리 등을 일부러 포함.
   - 날짜는 `'YYYY-MM-DD'` 문자열로.
3. 각 문제에 **정답 쿼리 `solution_sql`** 을 넣는다 → 채점은 유저 쿼리 결과와 이 쿼리 결과의 **행 집합 비교**.
   - `grader.type = "result_set"`, `order_matters`는 ORDER BY를 요구하는 문제만 `true`.
   - **컬럼명은 비교에서 무시**되지만 **컬럼 개수·순서·값은 비교됨** → prompt에 컬럼 순서를 명시.
4. `schema_note`에 테이블 구조를 사람이 읽기 쉽게 요약.

## Python 세트 작성 규칙

1. 각 문제는 유저가 `solve(...)` 함수를 정의하는 형태로 통일.
2. `grader.type = "io_cases"`, `grader.setup`에 필요한 import(예: `"import pandas as pd"`).
3. `cases[]`: `{ "call": "solve(...)", "expected": "<기대값을 만드는 파이썬 식>" }`.
   - 채점은 `eval(call)`과 `eval(expected)`를 비교(pandas Series/DataFrame은 인덱스/dtype에 덜 민감하게 비교).
   - **반환 타입은 list/dict/숫자/튜플 등 순수 파이썬 값으로 유도**하라(Series·DataFrame 직접 반환은 채점이 까다로움). prompt에 "dict로 반환" 식으로 명시.
   - 최소 2개 케이스 + 엣지케이스(빈 입력·결측 등) 1개 권장.
4. `expected`의 값은 **직접 손으로 계산**해 정확히 적는다. 부동소수는 깔끔한 값이 나오도록 입력 설계.

## R 세트 작성 규칙 (`lang: "r"`, 엔진 = WebR base R)

1. 유저는 `solve <- function(...) { ... }` 형태로 정의. `grader.type = "io_cases"`, `cases[]` 는 Python과 동일(`call`/`expected`가 R 표현식).
2. 채점은 `isTRUE(all.equal(call, expected))`. **data.frame은 행/열 순서·rownames 에 둔감하게** 비교되니, aggregate/merge 결과를 그대로 반환해도 된다.
3. **base R만 사용**(dplyr/tidyr/data.table 금지 — 패키지 미설치). aggregate(=GROUP BY), merge(=JOIN), tapply/sapply, is.na, gsub, subset 등으로 푼다. dplyr 등가는 FAQ에.
4. `grader.setup`은 보통 "". 문자열엔 작은따옴표 사용(`'Mitte'`). data.frame 입력은 `stringsAsFactors = FALSE` 명시.
5. `expected`도 R 표현식(예: `c(12.5, 0, 100.25)`, `data.frame(bezirk = c('A','B'), n = c(1,2), stringsAsFactors = FALSE)`).

## PostgreSQL 세트 작성 규칙 (`lang: "postgres"`, 엔진 = PGlite)

1. 엔진은 PGlite(진짜 PostgreSQL WASM) — **SQLite 세트(`lang:"sql"`)와 별개**. Postgres 전용 문법을 마음껏 쓴다: LATERAL, DISTINCT ON, ordered-set(`WITHIN GROUP`: MODE/PERCENTILE_DISC/CONT), GROUPING/ROLLUP/CUBE, WIDTH_BUCKET, PERCENT_RANK/CUME_DIST, WITH RECURSIVE, EXCEPT/INTERSECT, string_agg/array_agg/jsonb_agg, 윈도우 EXCLUDE.
2. `grader.type = "result_set"`, seed_sql + `solution_sql` 로 채점(SQLite 세트와 동일). 채점 시 **public 스키마를 매번 리셋**하고 seed 재적재하므로 seed는 CREATE+INSERT 멀티문장 OK.
3. 채점 답안은 **SELECT 여야 함**(결과집합 비교). MATERIALIZED VIEW·CREATE INDEX 같은 DDL은 답이 아니라 **본체 SELECT**를 풀게 하고, 실제 DDL(`CREATE MATERIALIZED VIEW`/`REFRESH ... CONCURRENTLY`)은 FAQ/해설로.
4. SELECT 컬럼엔 **서로 다른 별칭**을 줘라(결과 추출이 컬럼명 기준이 아닌 배열모드라 충돌은 안 나지만 가독성·검증에 좋음). numeric은 문자열로 반환되니 양쪽(유저/정답) 같은 엔진이라 비교는 일관됨.
5. **PostGIS 확장은 PGlite에 없다** → 고급 공간(ST_*)은 Postgres 세트에 넣지 말고 `reference/`로. 실행 가능한 공간은 SQLite Geo 세트가 담당.
6. FAQ에 **Postgres 고유성**(QUALIFY 없음→서브쿼리/CTE 우회, DISTINCT ON vs ROW_NUMBER, PERCENTILE_DISC vs CONT, REFRESH CONCURRENTLY 등)을 담는다 — 면접 가산점 포인트.

## 공간 SQL(Geodatenbank) 세트 규칙

1. 엔진은 sql.js(순수 SQLite) — **PostGIS/SpatiaLite ST_* 함수는 없다**. 좌표(lat/lon REAL)와 내장 수학함수로 직접 구현한다.
2. 사용 가능: `cos/sin/acos/asin/radians/sqrt/min(x,y)/AVG/ROUND`. **`pow`는 없음** → 제곱은 `x*x`.
3. 거리는 Haversine: `6371*acos(min(1.0, cos(radians(la1))*cos(radians(la2))*cos(radians(lo2)-radians(lo1)) + sin(radians(la1))*sin(radians(la2))))`. `min(1.0,...)` 가드 필수(동일점 acos NaN 방지).
4. 주제: bounding-box 필터, 키 기반 공간조인, 구역별 집계, 반경검색(서브쿼리), 밀도, 최근접이웃(self-join+MIN), centroid(AVG), CTE. **각 문제 FAQ에 PostGIS 등가**(ST_MakeEnvelope/ST_Contains/ST_Distance·geography/ST_DWithin/ST_Area/ST_Centroid, SRID 4326·25832, GiST 인덱스)를 적는다.

## 시각화/대시보드 세트 규칙 (`lang: "python"`)

1. 차트 픽셀은 채점 못 함 → **차트가 요구하는 '데이터 모양'을 만드는 것**을 채점한다(반환은 list/dict/숫자).
2. 주제: Top-N(막대), 비율(파이/100%누적), 비닝(히스토그램), long↔wide(pivot/melt), 코로플레스 정규화(밀도/비율), 이동평균(추세), 다지표 KPI(대시보드 헤더).
3. **FAQ에 시각화 의사결정**(어떤 차트를 언제, 코로플레스 정규화/MAUP, tidy/long의 이유, chartjunk, 접근성)을 담는다 — 면접에서 묻는 건 코드보다 '왜 이 차트'.

## 데이터 수집/정제/GENESIS 세트 규칙

1. 데이터 파이프라인 문제는 `ingest → raw/cache → clean → validate → analyze → publish/dashboard` 흐름 중 어느 단계인지 prompt에 드러내고, lineage/source/date 같은 재현성 메타데이터를 FAQ에 포함한다.
2. API 수집 문제는 pagination, rate limit, retry/backoff, timeout, incremental `last_sync`, idempotent upsert, dedup, schema drift 대응 중 2개 이상을 다룬다.
3. PDF 자료/표 추출 문제는 digital PDF와 scanned OCR 차이, merged cells, footnotes, multi-page table, 페이지/출처 보존, 수동 QA를 정답이 아닌 설명/FAQ 맥락으로 담는다.
4. 데이터 정제 문제는 독일식 decimal comma, semicolon CSV, UTF-8, 결측 토큰(`-`, `n.v.`, `k.A.`), leading zero ID, 타입 변환, 중복, 이상치, 참조무결성 중 2개 이상을 포함한다.
5. Wiesbaden/GENESIS 문제는 Amt für Statistik und Stadtforschung, 26 Ortsbezirke, piveau/Open Data Hessen/GovData, Destatis/Regionalstatistik, Merkmale/Ausprägungen, Zeit/Raum 차원, quality flags, star schema를 업무 맥락으로 연결한다.

## 시나리오 세트 작성 규칙 (모의 업무 재현)

1. 개념 단위(atomic) 대신 **하나의 실제 업무를 6단계로 재현**. 서사는 `source`에(분석가 역할 + 상황), 데이터셋은 `seed_sql`(SQL/PG) 또는 io_cases 입력(Python/R)에.
2. 단계는 prompt에 **①②③… 로 번호**를 붙여, 레벨 그룹핑(기초→심화→현업)과 무관하게 흐름이 읽히게 한다. 각 단계는 독립 채점.
3. 난이도 아크: 기초 1–2(데이터 파악/정제) → 심화 2–3(집계/변환/판정) → 현업 2(추계/우선순위/품질·정합성).
4. **실제 수치·정책·방법론을 앵커**로(예: Wiesbaden 26 Ortsbezirke, 81% 가스·석유, KWP 2026-06-30, Rule of 3 §16 BStatG, Altenquotient=65+/20-64). FAQ에 DE/KR 면접 멘트.
5. 엔진 배정은 업무 성격에 맞춰: ETL/추계/QC=Python, 통계 SQL/공개·정합성=PostgreSQL, 지수·표준화=R, 공간=SQLite Geo.

## 공통 규칙

- 각 문제에 `hints`(2~4개, 점진적), `explanation`(왜 이렇게 푸는지), `faq`(흔한 오해 1~2개)를 채운다 → 이게 앱 내 Q&A 역할.
- `id`는 `q1, q2, …`. 세트 `id`/파일 슬러그는 소문자-하이픈.
- 한국어는 항상 기본이다. 독일어는 전체 번역이 아니라 취업/실무용 보조로만 쓴다.
- 각 문제에 선택적으로 `de_terms`를 넣을 수 있다. 최대 3개, `"Datenqualitätssicherung — 데이터 품질 보증"`처럼 독일어 용어와 한국어 뜻을 한 줄에 담는다.
- 각 문제에 선택적으로 `de_phrase`를 넣을 수 있다. 면접/업무에서 말할 짧은 독일어 표현 1문장만 넣고, 90자 이내를 권장한다.
- `de_terms`/`de_phrase`에는 문제 정답 단서를 넣지 않는다. 용어 학습과 표현 연습만 담당한다.

### 힌트 3단 규약 (정답 비노출 — 2026-07-02 Jin 정책)

> **2026-07-06 갱신**: 힌트는 이제 **1개(개념 방향)로 최소화**하고 개념 설명은 `concept` 카드가
> 담당한다 — 아래 "★ 정답 은닉 강화 + 힌트 최소화" 절이 최신 규범이다. 이 3단 규약의 **정답
> 비노출 원칙(금지 목록)**은 그대로 유효하되, 힌트를 3개까지 늘리지 않는다.

힌트의 역할은 "이 문제의 정답을 알려주는 것"이 아니라 **"개념을 다른 재료로 가르쳐서 스스로 조립하게 하는 것"**:

1. **힌트1 — 개념 명명**: 지금 연습하는 개념·테마가 무엇인지 이름을 붙여준다.
   예: "이 문제는 윈도우 함수의 ratio-to-report(구성비) 패턴이다."
2. **힌트2 — 다른 예시로 시연**: 같은 개념이 어떻게 작동하는지 이 문제와 **다른 데이터·변수·맥락**의
   미니 예시(입력→출력 모양)로 보여준다. 예시 코드는 완성형이어도 되지만, **이 문제의 테이블·컬럼·
   변수명·조건·값은 절대 사용 금지.** 학습자는 예시를 보고 자기 문제로 옮겨 적는(transfer) 과정에서 배운다.
   예: (그룹합계 문제라면) "`aggregate(preis ~ obst, df, sum)` 은 과일별 가격 합계를 낸다 — 같은 패턴을 이 문제 데이터에 적용해보라."
3. **힌트3(선택) — 함정 경고**: 경계값 포함/제외, 정규식 함정(`fixed=TRUE`), NULL/NA 처리 같은
   **개념적 주의점**만. 이 문제의 리터럴 조건식(`WHERE jahr = 2023` 등)은 금지.

**금지 목록** (하나라도 있으면 위반):
- 이 문제 solution 의 조각: 조건식·return 문·완성 표현식·정확한 함수 호출 체인
- `starter` 주석에 공식·의사코드·변수명 골격 (starter 는 시그니처 + 목표 한 줄 주석만)
- `faq`/`explanation` 에 정확한 예외 타입 나열 등 복붙 가능한 정답 재료
- **판정 기준: 힌트들을 그대로 이어붙였을 때 이 문제의 정답이 완성되면 위반.**

### 스타터 유출 금지 — 기계 게이트 (2026-07-05 Jin 정책, 고질병 근절)

`starter`는 **학습자가 채울 빈칸**이다. 정답을 미리 적어두면 문제가 아니라 베껴쓰기가 된다.
b4e8f40에서 14세트 76문제의 프리필을 손으로 걷어냈지만 게이트가 없어
wiesbaden-pg-advanced-ops(6/6)·wiesbaden-pg-recursive(5/6) 등에서 재발했다 —
그래서 이 규칙은 텍스트가 아니라 **기계 게이트**로 존재한다.

**규칙 (sql/postgres — grader=result_set):**
1. starter는 뼈대(SELECT/FROM 골격) + placeholder(`/* ??? */`, `-- TODO`, `____`)만 담는다.
2. 정규화(주석·공백 제거) 후 solution_sql 전체가 starter에 포함되면 위반.
3. placeholder가 하나도 없는데 solution_sql과 유사도 ≥ 0.88이면 위반.

**규칙 (python/r — grader=io_cases):**
1. starter는 함수 시그니처 + 목표 한 줄 주석 + stub(`...`, `pass`)만 담는다.
2. grader `expected` 리터럴이 starter 비주석 코드에 그대로 있으면 위반.

**최종 판정 기준: starter를 아무것도 고치지 않고 그대로 실행해 채점을 통과하면 무조건 위반.**

게이트 위치 (전부 자동 — 우회 불가):
- `scripts/lib/starter-gate.js` (단일 원천) + `scripts/problemset/validate_problem.py` (미러)
- 서버 생성 저장 시: `server.js validateGeneratedSet` — 유출 세트는 저장 거부
- 저장소 전수: `npm run problems:audit` · LoRA 게이트: `npm run problemset:gate`

### prompt·starter 정답어 차등 규칙 (2026-07-05 — 함수명 노출 사각지대 보강)

힌트 3단 규약은 `hints`/`starter` 주석/`faq`를 다루지만 **`prompt` 본문의 함수명 노출은
비워 두었다** — 그래서 `prompt`가 "이산 중앙값(PERCENTILE_DISC)…"처럼 정답 함수를 직접
명명하는 사각지대가 남았다(wiesbaden-pg-stats·advanced-ops 재발 원인). 아래로 메운다.

- **`level == "기초"`**: `prompt`와 `starter` 주석에서 정답 함수/연산자/메서드명과 문법 토큰을
  **직접 명명하지 않는다**(PERCENTILE_DISC·MODE·ROLLUP·LAG·NTILE·string_agg·EXCEPT·`->>`·`@>`·
  generate_series·FILTER, "WITHIN GROUP"·"OVER"·np.polyfit·aggregate()·gsub() 등). 산출물의
  **의미·형태**로만 서술한다(예 "이산 중앙값=실제 존재하는 값").
- **`level == "심화"·"현업"`**: `prompt`에 함수명을 남겨도 된다("무엇을 쓰는지는 알고 조립을
  연습"). 단 `starter` 주석은 **시그니처 + 목표 한 줄**만 두고 완성형 문법 골격(WITHIN GROUP·
  ::numeric 캐스팅·소수 자리 순서·의사코드)은 넣지 않는다.
- **전 난이도 공통**: `starter`가 `solution`과 표현식까지 사실상 같으면(완성 정답 프리필) 위반 —
  핵심 표현식만 `/* ??? */`(SQL)·`# TODO`(Py/R)로 가린다. 리터럴 `\n`이 텍스트로 새면 실제 개행으로.
- **자동 게이트**: `npm run chacha:audit:leakage` 가 계층1(starter≈solution)·계층2(prompt·starter
  함수명, 난이도 반영)를 검출한다. 세트 추가·수정 후 반드시 통과(위반 0)시킨다.

### ★ 정답 은닉 강화 + 힌트 최소화 (2026-07-06 Jin 재지시 — 위 차등 규칙을 대체)

사용자 재지시: **"내가 써야 할 starter 공간에 정답이 아직 많이 보인다. 답이 적혀있지 않게,
힌트도 최소화하라."** 바로 위 '차등 규칙'(기초만 함수명 제거, 심화·현업은 prompt 함수명 허용)을
**철회**하고 전 난이도에 동일하게 더 강한 은닉을 적용한다. 근거: `concept` 카드가 개념 설명을
전담하게 되어(스키마 필수 필드), 힌트·starter 골격에 개념을 얹을 이유가 사라졌다.

- **starter = 시그니처/최소 뼈대만 (전 난이도)**: 절 골격(SELECT/FROM/WHERE/ORDER BY/WITH
  RECURSIVE/OVER/PARTITION BY 등)·함수·표현식을 미리 채우지 않는다. 학습자가 채울 여백을 최대화.
  - SQL·postgres: `-- 여기에 <목표 한 줄> 쿼리를 작성하세요` 한 줄. 반환 컬럼·별칭은 `prompt`가
    "컬럼: …"로 이미 명시하므로 starter에 프리필하지 않는다.
  - Python: `def solve(<인자>):\n    ...` — 인자명(채점 계약)만 유지, 본문은 stub(`...`).
  - R: `solve <- function(<인자>) {\n\n}`.
  - starter-gate는 여전히 통과한다(빈/시그니처는 규칙 ①). "골격 과다"는 게이트가 아니라 이
    저작 규범이 막는다.
- **prompt = 정답 함수/연산자명 전 난이도 제거**. "무엇을 구하는지"와 반환 스펙(컬럼명·정렬·
  타입·소수 자리)만 남긴다 — 그건 채점 대상이라 학습자가 맞춰야 한다.
- **hints = 1개로 최소화**: 개념 '방향' 한 줄만(위 힌트1 '개념 명명' 수준). 예시·함정 나열
  금지. **개념 설명은 `concept` 카드가 담당**한다. 이 문제 컬럼/변수/리터럴/함수명 사용 금지.
- **concept 필드**로 개념 이름·요약·다른 데이터 예시를 담아 힌트 축소를 보완한다(스키마 필수).
- **자동 게이트**: `chacha:audit:leakage`(계층2p를 전 난이도로 강화) + `problems:audit`
  (starter-gate) + `problems:verify`(starter 실행 시 채점 통과하면 유출). 위반 0.

### concept 카드 저작 (2026-07-06 — 힌트 최소화의 짝)

힌트를 1개로 줄인 대신 **개념 설명은 `concept` 카드가 전담**한다. **모든 문제에 `concept`를
둔다**(없으면 신설). 형식은 세 필드다:

```json
"concept": { "name": "…", "summary": "…", "example": "…" }
```

- **name**: 개념 이름 한 줄. 예: `"WHERE — 조건으로 거르기"`, `"리스트 컴프리헨션 — 걸러서 새 리스트"`,
  `"WITH RECURSIVE — 계층 구조를 따라 내려가기"`.
- **summary**: 그 개념이 무엇이고 왜·언제 쓰는지 2~4문장. **함수명·문법을 설명에 써도 된다** —
  concept는 개념을 가르치는 카드이지 문제의 정답이 아니기 때문이다.
- **example**: 개념을 보여주는 **이 문제와 다른 데이터**의 미니 예시(완성 코드/식이어도 된다).
  **이 문제의 테이블·컬럼·변수·리터럴 값은 절대 쓰지 않는다** — 힌트 3단 규약과 같은 정신으로,
  학습자가 예시를 보고 자기 문제로 옮겨 적게(transfer) 한다. 예: 그룹합계 개념이면 이 문제의
  컬럼 대신 과일 데이터로 `aggregate(preis ~ obst, df, sum)`.

**concept가 힌트를 대신한다**: 학습자는 concept 카드로 개념을 배우고, 힌트 1개로 방향만 얻어
자기 문제에 적용한다. 그래서 concept.example은 개념을 충분히 보여주되(완성 예시 OK), 이 문제의
정답을 베낄 수는 없어야 한다(다른 데이터). **판정: `concept.example`이 이 문제의 컬럼/변수/
리터럴을 쓰면 위반**(그건 정답 노출이다).

### 검증 파이프라인 (문제를 만들거나 고친 뒤 반드시 통과)

한 세트를 만들거나 정답 노출을 고친 뒤에는 다음 게이트를 **전부** 통과시킨다. 채점 데이터
(`solution_sql`/`solution_code`/`grader`/`seed_sql`)는 **한 글자도 바꾸지 않는다** — 손대는 것은
`starter`·`prompt`·`hints`·`concept`뿐이다.

1. **정적 유출 게이트** `npm run problems:audit` — starter-gate(starter가 정답을 담았는지)·중복
   id·필수 필드·고아 파일. 위반 0.
2. **정답어 게이트** `node scripts/chacha-audit-leakage.js --strict` — starter≈solution·prompt/
   starter 함수명·hints 조립. 게이트 0.
3. **실행 게이트** `npm run problems:verify` — 정답을 진짜 엔진(postgres=PGlite·sql=sqlite·
   python=python3)에서 실행해 결정적으로 통과하는지, 그리고 **starter를 그대로 실행하면 채점을
   통과하지 못하는지**(=정답 아님)를 확인. 시그니처만 남은 starter는 여기서 유출로 안 잡힌다.
4. 채점 불변 대조: `git show HEAD:<파일>`과 파싱값으로 `solution*`/`grader`/`seed_sql` 0 diff.

### 힌트 운용 보강 (2026-07-05 — 튜터링 프롬프트 분석 반영)

`docs/smarty-integration-analysis.md` 항목 1에서 확인한 튜터링 모드 원문 규칙을 코치 응대에 적용한다:

1. **턴당 질문 1개**: 힌트를 줄 때 되묻는 질문은 한 번에 하나만. 질문 여러 개를 쏟아내지 않는다.
2. **오답 에스컬레이션**: 같은 단계에서 2~3회 오답이거나 학습자가 좌절을 표현하거나 직접
   요청하면, 다음 힌트 단계로 해제한다. 진도가 원칙보다 우선이다 — 단, 전체 정답은 여전히 금지
   (기존 `attemptCount>=3` 소조각 허용 규칙과 동일 선상).
3. **질문 유형 구분 응대**:
   - **수렴형**(정답이 있는 문제 풀이): 힌트 3단 사다리를 그대로 적용해 단계별 유도.
   - **발산형**(개념 탐구, "윈도우 함수가 뭐야?"): 설명 + 이해 확인 질문 1개. 사다리를 강요하지 않는다.
   - **직접형**(단순 사실, "SQLite에 pow 있어?"): 그냥 답한다. 문서·전문가 수준 질문에
     교육용 스캐폴딩을 붙이지 않는다.

## 채점·해설 규범 (2026-07-05 — 코딩 에이전트 프롬프트 분석 반영)

`docs/smarty-integration-analysis.md` 항목 5에서 확인한 검증·범위 규칙을 해설(`explanation`)
작성과 코치의 채점 피드백에 적용한다:

1. **판정은 대조 후에만**: "정답/오답" 판정은 `grader` 실행 결과와 대조한 뒤에만 말한다.
   실행·확인하지 못한 부분은 "확인하지 못했다"고 밝히고 맞다고 주장하지 않는다.
2. **요구 밖 감점 금지**: 문제가 요구하지 않은 것(더 일반적인 처리, 방어 코드, 스타일 취향)을
   이유로 감점하거나 고치라고 하지 않는다. 개선 제안은 "선택"임을 명시한다.
3. **발견사항 우선, 심각도순**: 피드백은 문제점을 심각도 순으로 먼저, 각각 어느 부분(줄/절)인지
   짚어서 말한다. 총평·칭찬은 그 뒤에 짧게. 문제가 없으면 "정답"임을 명시하고,
   남은 엣지케이스·리스크가 있으면 함께 언급한다.
4. **해설 주석 규칙**: `explanation`과 starter 주석에는 코드가 *무엇을* 하는지 서술하지 않는다.
   *왜* 이렇게 푸는지, 비자명한 함정·의도만 담는다.

## 저장 & 등록 절차

1. `problems/sql/<slug>.json` 또는 `problems/python/<slug>.json`로 저장.
2. `manifest.json`의 `sets[]`에 `{ id, lang, title, file, count }` 추가.
3. (권장) 저장 전 스키마 자가검증: 필수 필드, level 값(기초/심화/현업), grader 타입 일치.
4. SQL이면 `solution_sql`이 SQLite에서 실제로 도는지, Python이면 `expected` 계산이 맞는지 점검.
5. 브라우저 새로고침 → 새 세트가 사이드바에 등장.

## 자유 Q&A

앱 내 Q&A는 문제별 hints/explanation/faq와 NVIDIA AI 코치로 커버한다. AI 코치는 현재 문제,
작성 중인 코드, 최근 실행/채점 출력만 받아 힌트·오류 분석·개념 설명을 제공한다.
