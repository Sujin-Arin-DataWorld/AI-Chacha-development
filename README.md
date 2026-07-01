# Übung macht den Meister (MVP)

JD(채용공고)·학습 주제·분석하고 싶은 내용을 주면 **기초 → 심화 → 현업** 단계의
연습문제가 만들어지고, 브라우저에서 **바로 실행·채점**되는 학습 도구.

- **SQL (SQLite)**: `sql.js`(SQLite WASM)로 쿼리 실행 → 정답 쿼리와 **결과 행 집합 비교**(정답이 여러 개여도 출력이 같으면 통과). 공간 SQL은 SQLite 내장 수학함수(cos/sin/acos/radians)로 **Haversine 거리**까지 가능.
- **PostgreSQL**: `PGlite`(진짜 PostgreSQL을 WASM으로)로 실행 → 결과집합 비교. **LATERAL·DISTINCT ON·ordered-set(MODE/PERCENTILE)·ROLLUP/GROUPING·WIDTH_BUCKET·MATERIALIZED VIEW·EXCLUDE** 등 Postgres 전용 문법이 실제로 실행·채점됨(면접 문법 그대로). 최초 1회 PGlite 다운로드(수 초).
- **Python**: `Pyodide`(CPython WASM + pandas)로 코드 실행 → 테스트 케이스 채점.
- **R**: `WebR`(R WASM, base R)로 코드 실행 → `all.equal` 기반 채점(data.frame은 행/열 순서·rownames 에 둔감). dplyr/tidyverse는 미설치 — 동등 표현은 문제 FAQ에.
- 넷 다 **브라우저 안에서만** 실행 → 서버 코드 실행 없음 = 격리 위험 없음.
- **문제 생성 / 자유 Q&A**: Claude Code가 담당(영구 무료, API 키 불필요). 앱은 문제 JSON을 로드하고 문제별 힌트·해설·FAQ를 보여줌.

## 실행

```bash
cd Uebung-macht-Meister
node server.js          # 또는: npm start
# → http://localhost:3000
```

> 의존성 없음(`npm install` 불필요). Node 18+ 면 됨.
> 실행 엔진(sql.js·Pyodide)·에디터(CodeMirror)는 CDN에서 로드되므로 **인터넷 연결 필요**.
> Pyodide+pandas는 최초 1회 수 초~십수 초 다운로드(이후 캐시).
>
> 트레이너·프로젝트·게이트·Power BI **전체 실행 방법**은 **[RUN.md](RUN.md)** 참고.

## 사용 흐름

1. 왼쪽에서 **문제 세트** 선택 → 단계별(기초/심화/현업) 문제 목록 표시
2. 문제 선택 → 에디터에 풀이 작성
3. **▶ 실행**: 결과/출력 확인(채점 아님) · **✓ 채점**: 통과/불일치 + 기대값 비교
4. 막히면 **💡 힌트 → 📖 해설 → ❓ Q&A** 순으로 펼쳐보기

## 새 문제 세트 만들기 (무료)

Claude Code에게 JD/주제를 주면 됨. 예:

> "이커머스 마케팅 분석가 JD야: [붙여넣기]. 이걸로 SQL 문제세트 만들어줘."
> "pandas 시계열 입문으로 Python 세트 9문제 만들어줘."

Claude Code는 `prompts/generate-problemset.md`(난이도 루브릭 + JSON 계약)를 따라
`problems/<lang>/<slug>.json`을 만들고 `problems/manifest.json`에 등록한다.
브라우저를 새로고침하면 새 세트가 사이드바에 나타난다.

## 구조

```
server.js                  # 무의존성 정적 서버 + 문제세트 API
public/
  index.html  styles.css
  app.js                   # UI(세트→문제→실행→채점→힌트/해설/FAQ)
  sql-runner.js            # sql.js(SQLite) 실행 + 결과집합 채점
  pg-runner.js             # PGlite(PostgreSQL) 실행 + 결과집합 채점
  python-runner.js         # Pyodide 실행 + io_cases 채점
  r-runner.js              # WebR 실행 + io_cases 채점(base R)
  progress.js              # 진행추적·간격반복 복습(localStorage, 사이드바 📋 오늘 복습)
problems/
  manifest.json            # 세트 목록
  sql/       ecommerce-analyst, wiesbaden-statistik, wiesbaden-geo(공간)
  postgres/  wiesbaden-pg-analytics(Tier1), wiesbaden-pg-stats(Tier2),
             wiesbaden-pg-window-functions(윈도우), wiesbaden-pg-setops-audit(집합·정합성),
             wiesbaden-lagebild-kpi(Lagebild KPI), wiesbaden-pg-star-schema(OLAP·차원모델),
             wiesbaden-pg-recursive(재귀·그래프), wiesbaden-pg-jsonb(JSONB), wiesbaden-pg-window-advanced(윈도우심화),
             wiesbaden-szenario-waerme, wiesbaden-szenario-opendata   # 시나리오
  python/    python-data-basics, wiesbaden-statistik, wiesbaden-viz(시각화),
             python-data-cleaning(정제), python-data-quality-detection(품질탐지),
             python-de-standards(독일표준·파싱), wiesbaden-ortsbezirke-referenz(이름/ID),
             python-api-ingest(인제스트 견고성), python-validation-gate(검증 게이트),
             python-statistik(추계·회귀·상관), python-statistik-advanced(SE·CI·가중),
             python-geheimhaltung(비밀보호), python-lineage(재현성·출처),
             python-grossdaten(대용량), python-dcat-metadata(메타데이터·발행),
             wiesbaden-szenario-bevoelkerung, wiesbaden-szenario-hitze,
             wiesbaden-szenario-validierung(검증 파이프라인 WAP)  # 시나리오
  r/         wiesbaden-r(base R), wiesbaden-r-statistik(회귀·상관),
             wiesbaden-szenario-sozialindex        # 시나리오
  # 시나리오 세트 = 실제 Amt 업무를 ①~⑥ 다단계로 재현(서사는 source, 단계는 prompt ①②③…)
reference/   tier3-explain-indexe.md, tier4-postgis-advanced.md, geodaten-postgis-real.md,
             quality-gate-pandera-dbt.md, statistik-literacy.md, powerbi-pl300-start.md,
             amt-kontext-tools.md, ci-scheduling.md, job-ready-rubric.md  # 비채점 학습지
projects/postgis-ortsbezirke/    # 실제 Postgres+PostGIS 미니 프로젝트(브라우저 밖, 검증됨)
projects/opendata-quality-gate/  # 실제 pandera 검증 게이트 + GitHub Actions CI(green 검증)
projects/postgres-advanced/      # 실 Postgres: 성능(EXPLAIN)·트랜잭션/동시성·PL/pgSQL·RLS·파티션·MatView
projects/capstone-wiesbaden/     # end-to-end: 원데이터→검증→Geodaten 대시보드→3대상 산출물
projects/hackathon-kit/          # 해커톤 스타터: 실제 오픈데이터 API→대시보드 한 방(+리허설 챌린지·피치)
projects/powerbi-lagebild/       # Power BI 빌드 재료(DAX·M·스타스키마·CSV, 기대값 검증)
prompts/generate-problemset.md   # 생성 엔진(루브릭+계약)
schema/problemset.schema.json    # 문제세트 JSON 스키마
```

## 채점 방식 메모

- **SQL**: 유저 쿼리와 `solution_sql`을 각각 seed DB에 실행해 결과 행을 비교.
  컬럼명은 무시(별칭 차이 허용), 컬럼 개수·값·(필요 시)순서는 비교.
- **Python**: 유저가 정의한 `solve(...)`를 각 케이스로 호출해 반환값을 기대값과 비교.
  pandas Series/DataFrame은 인덱스/dtype 차이에 덜 민감하게 비교하지만,
  **반환은 list/dict/숫자 같은 순수 파이썬 값**으로 맞추는 걸 권장.

## 알려진 한계 (2단계 후보)

- 정답(`solution_sql`/`expected`)은 브라우저로 전송되는 JSON 안에 있어, UI엔 안 보여도
  개발자도구로는 볼 수 있다. 개인 학습용으론 충분하지만 공개 배포 시엔 서버 채점이 필요.
- 인앱 실시간 생성·자유 Q&A는 Anthropic API 키를 꽂으면 켜지는 별도 단계(현재 미구현).
- 진행상황·복습 일정은 **localStorage 에 저장**(새로고침해도 유지, `progress.js`). 단 브라우저/기기 간 동기화는 안 됨(같은 브라우저에서만).

## 학습 로드맵

이 트레이너를 엔진으로 쓰는 7월→12월 마스터 로드맵은 **[ROADMAP.md](ROADMAP.md)** 참고.
입사 후 심화용 **테마 랜드카드**(15 테마·우선순위)는 **[THEMEN.md](THEMEN.md)**.
2026년 10월 **해커톤**(Civic Tech·Open Data) 준비 — 12주 커리큘럼·프랑크푸르트 씬·스타터 킷·리허설은 **[HACKATHON.md](HACKATHON.md)**.
반성 로그는 `_PROGRESS_LOG.md`, 외부자료 복습 추적은 `_REVIEW_QUEUE.csv`.
