# Übung macht den Meister (MVP)

JD(채용공고)·학습 주제·분석하고 싶은 내용을 주면 **기초 → 심화 → 현업** 단계의
연습문제가 만들어지고, 브라우저에서 **바로 실행·채점**되는 학습 도구.

- **SQL (SQLite)**: `sql.js`(SQLite WASM)로 쿼리 실행 → 정답 쿼리와 **결과 행 집합 비교**(정답이 여러 개여도 출력이 같으면 통과). 공간 SQL은 SQLite 내장 수학함수(cos/sin/acos/radians)로 **Haversine 거리**까지 가능.
- **PostgreSQL**: `PGlite`(진짜 PostgreSQL을 WASM으로)로 실행 → 결과집합 비교. **LATERAL·DISTINCT ON·ordered-set(MODE/PERCENTILE)·ROLLUP/GROUPING·WIDTH_BUCKET·MATERIALIZED VIEW·EXCLUDE** 등 Postgres 전용 문법이 실제로 실행·채점됨(면접 문법 그대로). 최초 1회 PGlite 다운로드(수 초).
- **Python**: `Pyodide`(CPython WASM + pandas)로 코드 실행 → 테스트 케이스 채점.
- **R**: `WebR`(R WASM, base R)로 코드 실행 → `all.equal` 기반 채점(data.frame은 행/열 순서·rownames 에 둔감). dplyr/tidyverse는 미설치 — 동등 표현은 문제 FAQ에.
- 넷 다 **브라우저 안에서만** 실행 → 서버 코드 실행 없음 = 격리 위험 없음.
- **문제 생성 / Chacha AI 코치(선택)**: OpenAI-compatible API 키가 있으면 앱 안에서 새 문제 세트를 만들고, 각 문제에서 힌트·오류 분석·SQL/MySQL 차이·Python/R 함수 설명·독일 공공데이터·데이터 파이프라인·API 수집·PDF/표 추출·데이터 정제·Wiesbaden/GENESIS·Geodaten·MapLibre·시각화 코칭을 요청할 수 있음. 기본값은 NVIDIA NIM/Nemotron.
- **무료 우선 VS Code 루트**: API 키가 없어도 로컬 템플릿 힌트, 캐시, `npm run free:check`, Continue+Ollama 조합으로 기본 설명/검사를 먼저 처리할 수 있음.

## 실행 — 터미널에서 로컬호스트 띄우기

1. 터미널을 열고 이 저장소 폴더로 이동한다.

   ```bash
   cd /path/to/Uebung-macht-Meister   # 실제 클론한 경로로 바꾸기
   ```

2. 의존성 설치 + 프런트엔드 빌드 (최초 1회, 또는 `web/` 변경 후에만 다시).
   프런트엔드가 React/Vite로 이전되어 이 단계가 필요하다.

   ```bash
   npm install
   npm run web:build        # web/ 소스를 dist-web/ 로 빌드 (트레이너·허브·chacha)
   ```

3. 서버를 실행한다 (아래 둘 중 아무거나 — 결과는 같다).

   ```bash
   node server.js
   # 또는
   npm start
   ```

4. 터미널에 아래처럼 뜨면 정상 기동이다.

   ```
   ▶ Übung macht den Meister  http://localhost:3000
   ```

5. 브라우저에서 **http://localhost:3000** 접속.

6. 끌 때는 서버가 실행 중인 터미널에서 `Ctrl + C`.

> 기본 포트는 **3000**. 다른 포트로 띄우려면: `PORT=4000 node server.js` (Windows PowerShell은
> `$env:PORT=4000; node server.js`).
> Node 18+ 면 됨. 실행 엔진(sql.js·Pyodide)·에디터(CodeMirror)는 CDN에서 로드되므로 **인터넷 연결 필요**.
> Pyodide+pandas는 최초 1회 수 초~십수 초 다운로드(이후 캐시).
>
> **프런트엔드 개발 중**에는 두 터미널로: `npm start` (API 서버, :3000) + `npm run web:dev`
> (Vite dev 서버, :5173 — `/api`·`/ollama`·`/problems`·`/chacha/{data,office,problems}` 는
> :3000 으로 프록시됨). 트레이너·프로젝트·게이트·Power BI **전체 실행 방법**은
> **[RUN.md](RUN.md)** 참고.

### Chacha AI 코치 켜기 (선택)

```bash
cp .env.example .env
# .env 안의 AI_API_KEY= 또는 provider별 API key 입력
node server.js
```

브라우저는 로컬 서버의 `/api/ai/*`만 호출하고, API 키는 서버 환경변수에서만 읽는다. 모델은
기본값 `nvidia/nemotron-3-ultra-550b-a55b`이며 `.env`의 `AI_MODEL` 또는 `NVIDIA_MODEL`로 바꿀 수 있다.
AI 코치는 정답을 바로 주지 않고, 개념 이름 → 다른 예시 → 직접 풀 질문 순서로 답한다.
같은 문제·같은 모드에서 3번 이상 막혔을 때만 작은 코드 조각을 허용한다.
한국어 설명은 항상 유지하고, 독일어는 `AI_DE_ASSIST=compact` 기본값에서 용어 1~3개와 짧은 핵심 표현만 덧붙인다.
문제 화면의 `DE 용어 · 핵심 표현` 박스는 기존 문제도 로컬 키워드로 최대 3개 용어를 추론하므로 API 토큰을 쓰지 않는다.
`DE Open Data` 모드는 GovData, DCAT-AP.de, piveau, GDI-DE, 라이선스, DSGVO/BStatG,
발행 전 품질검증 같은 독일 공공데이터 실무 맥락을 함께 설명한다.
`Pipeline`, `API 수집`, `PDF/표`, `정제`, `Wiesbaden`, `GENESIS` 모드는 수집→정제→검증→발행 흐름,
API 인제스트, PDF 표 추출, Wiesbaden Amt 업무, Destatis/Regionalstatistik 통계표 구조를 문제와 연결해 설명한다.
OpenAI-compatible 모델 실험은 코드 수정 없이 `.env`의 `AI_BASE_URL`, `AI_API_KEY`, `AI_MODEL`,
`AI_PROVIDER_LABEL`만 바꿔서 할 수 있다. `ZAI_API_KEY`, `MOONSHOT_API_KEY`, `KIMI_API_KEY` 같은
provider별 별칭도 지원한다. 자세한 운영법은 [docs/chacha-ops.md](docs/chacha-ops.md).

## 사용 흐름

1. 왼쪽에서 **문제 세트** 선택 → 단계별(기초/심화/현업) 문제 목록 표시
2. 문제 선택 → 에디터에 풀이 작성
3. **▶ 실행**: 결과/출력 확인(채점 아님) · **✓ 채점**: 통과/불일치 + 기대값 비교
4. 막히면 **💡 힌트 → 📖 해설 → ❓ Q&A** 순으로 펼쳐보기

## 새 문제 세트 만들기

상단 **＋ Chacha 새 세트** 버튼을 누르고 언어·문제 수·JD/주제를 입력하면 된다. 예:

- "이커머스 마케팅 분석가 JD야: [붙여넣기]. 이걸로 SQL 문제세트 만들어줘."
- "pandas 시계열 입문으로 Python 세트 9문제 만들어줘."

서버가 AI 응답을 JSON으로 검증한 뒤 `problems/<lang>/<slug>.json`에 저장하고
`problems/manifest.json`에 등록한다. 생성이 끝나면 새 세트로 바로 이동한다.

## Chacha Office — 로컬 AI 문서 생성 (Word/Excel/PPT/디자인)

로컬 Ollama 모델이 JSON 스펙을 쓰고, Python 빌더가 실제 파일을 만든다(API 키 불필요).
한국어·독일어·영어 요청 모두 지원(자동 감지, `--lang ko|de|en`으로 강제 가능).

```bash
npm run chacha:office -- "3월 매출 요약 엑셀 만들어줘"        # → out/office/*.xlsx (수식 살아있음)
npm run chacha:office -- "해커톤 피치덱 5장" --type pptx      # → out/office/*.pptx
npm run chacha:office -- "Erstelle einen Wochenbericht"       # → out/office/*.docx (독일어)
npm run chacha:office -- "팀 성과 인포그래픽" --type design    # → out/office/*.html
npm run office:smoke                                          # AI 없이 빌더 4종 스모크
```

- 스킬 카드: `.agents/skills/{office-docx,office-xlsx,office-pptx,design-html}/`
  (유출된 Claude Office 시스템 프롬프트를 로컬 도구용으로 각색 — `reference/anthropic-office-prompts/`)
- 빌더/스펙 검증: `scripts/office/` (pydantic + python-docx/openpyxl/python-pptx)
- 웹 UI 연결점: `POST /api/ai/office` body `{request, type?, lang?, model?}`
- **파인튜닝 모델**: `ollama list`의 `chacha-office` — 이 레포의 스펙 형식으로 LoRA 학습된
  전용 모델. `.env`에 `AI_OFFICE_MODEL=chacha-office`로 기본 지정.
  학습/재학습 절차: [docs/office-lora-notes.md](docs/office-lora-notes.md)

## 전체 감사

```bash
npm run audit:hackathon
```

이 명령은 Node 문법, 문제 manifest(36세트 235문제), `hackathon-kit` 보안 테스트/오프라인 실행,
Geo 플래그십 6종의 캐시 기반 대시보드 재생성을 한 번에 확인한다. 필요한 Python 패키지는
`/tmp` 아래 임시 venv에 설치한다. 이미 환경이 준비돼 있으면 `npm run audit:hackathon:no-install`로
설치 없이 검사할 수 있다.

Chacha로 감사 결과를 리포트/피치 초안으로 바꾸려면:

```bash
npm run free:check       # 무료/로컬 검사 먼저
npm run chacha:report:dry   # API 호출 없이 context bundle만 생성
npm run chacha:report       # audit-report.md, pitch-draft.md, model-ops.md 생성
npm run chacha:eval:dry     # 모델 비교 fixture 확인
```

## 구조

```
server.js                  # 무의존성 정적 서버 + 문제세트 API
public/
  index.html  styles.css
  app.js                   # UI(세트→문제→실행→채점→힌트/해설/FAQ/Chacha AI 코치)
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
projects/flagship-hitze-potenzial/        # Mainz/RLP ALKIS 기반 Entsiegelung/Hitze 후보지도
projects/flagship-hitze-gerechtigkeit/    # Herne 실제 Hitze-WFS × 65+ 형평 지도
projects/flagship-zustaendigkeitsfinder/  # Wiesbaden 관할찾기 + Behörden 도달성
projects/flagship-erreichbarkeit/         # Wiesbaden 15분 도시 결핍지도
projects/flagship-barrierefrei/           # Wiesbaden Barrierefrei-Radar
projects/flagship-oepnv-schatten/         # Wiesbaden ÖPNV Schattenkarte
projects/powerbi-lagebild/       # Power BI 빌드 재료(DAX·M·스타스키마·CSV, 기대값 검증)
requirements-hackathon.txt       # hackathon-kit 감사/실행 의존성
requirements-geo.txt             # Geo 플래그십 감사/실행 의존성
scripts/audit-hackathon.js       # trainer + hackathon/flagship end-to-end 감사
scripts/free-first-check.js      # 무료/로컬 도구 우선 검사
scripts/chacha-report.js         # 감사 결과 → Chacha 검증 리포트/피치/model 운영 메모
scripts/chacha-model-eval.js     # OpenAI-compatible 모델 비교 실험 하네스
docs/chacha-ops.md               # Chacha 운영·모델 실험·VS Code Continue 설정
docs/free-vscode.md              # 구독 없이 쓰는 VS Code 무료 우선 환경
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
- Chacha AI 코치는 현재 문제·작성 코드·최근 출력만 보조 설명용으로 보낸다. 공개 서비스로 확장하려면 사용량 제한, 로그 정책, 서버 채점 분리가 필요하다.
- 진행상황·복습 일정은 **localStorage 에 저장**(새로고침해도 유지, `progress.js`). 단 브라우저/기기 간 동기화는 안 됨(같은 브라우저에서만).

## 학습 로드맵

이 트레이너를 엔진으로 쓰는 7월→12월 마스터 로드맵은 **[ROADMAP.md](ROADMAP.md)** 참고.
입사 후 심화용 **테마 랜드카드**(15 테마·우선순위)는 **[THEMEN.md](THEMEN.md)**.
2026년 10월 **해커톤**(Civic Tech·Open Data) 준비 — 12주 커리큘럼·프랑크푸르트 씬·스타터 킷·리허설은 **[HACKATHON.md](HACKATHON.md)**.
반성 로그는 `_PROGRESS_LOG.md`, 외부자료 복습 추적은 `_REVIEW_QUEUE.csv`.
