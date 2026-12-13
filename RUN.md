# 실행 방법 (전체)

이 저장소는 **5가지**로 나뉜다: ① 브라우저 트레이너(매일), ② 품질 게이트(pandera), ③ PostGIS/DB 프로젝트, ④ 해커톤·Geo 플래그십, ⑤ Power BI 재료. + 읽는 문서들.

## 0. 준비
- 이미 로컬: `~/Developer/python-sql-trainer`. 다른 PC면: `gh repo clone Sujin-Arin-DataWorld/Uebung-macht-Meister` (private).
- 도구: **Node 18+**(트레이너) · **Python 3 + pip**(게이트) · **PostgreSQL+PostGIS**(PostGIS, 선택) · **Power BI Desktop/Windows**(BI, 선택).

---

## ① 브라우저 트레이너 ⭐ (핵심 — 매일 쓰는 것)
```bash
cd ~/Developer/python-sql-trainer
node server.js            # → http://localhost:3000  (Ctrl+C 로 종료)
```
- **설치 불필요**(무의존성 서버). 단 **인터넷 필요** — 실행 엔진·에디터를 CDN에서 로드.
- 브라우저에서: 왼쪽 **세트** 선택 → **문제** 선택 → 코드 작성 → **▶ 실행**(결과) / **✓ 채점**(통과·불일치) → 막히면 💡힌트→📖해설→❓Q&A.
- **Chacha AI(선택, NVIDIA NIM 기본값)**: `cp .env.example .env` 후 `.env`에 `AI_API_KEY=...` 또는 provider별 API 키를 넣고 서버를 다시 시작하면 새 세트 생성과 문제별 힌트·오류 분석·개념 설명을 바로 요청할 수 있다. 다른 OpenAI-compatible 모델 실험은 `AI_BASE_URL`/`AI_MODEL`만 바꾼다.
- **독일 취업용 표현 보조**: 기본값 `AI_DE_ASSIST=compact`는 한국어 설명을 유지하면서 독일어 용어 1~3개와 짧은 핵심 표현만 붙인다. 끄려면 `.env`에서 `AI_DE_ASSIST=off`.
- **돈 아끼는 무료 우선 루틴**: Chacha/NVIDIA를 부르기 전에 `npm run free:check`와 VS Code Continue+Ollama를 먼저 쓴다. 자세한 설정은 `docs/free-vscode.md`.
- 4엔진(SQLite·PostgreSQL·Python·R)은 **첫 채점 시 수 초 다운로드**(이후 캐시). 예: R 첫 채점은 WebR 로딩 ~10초.
- 사이드바 **📋 오늘 복습 N** = 간격반복(진행은 브라우저 localStorage 에 저장, 새로고침해도 유지).
- 규모: **36세트 235문제**(manifest 기준).

## ② Open-Data 품질 게이트 (실제 pandera 검증)
```bash
cd ~/Developer/python-sql-trainer/projects/opendata-quality-gate
./run.sh                  # venv 생성 + pandera 설치 + clean/broken 자동 검증
# 또는 수동:
pip install pandas pandera
python audit.py data/bevoelkerung_clean.csv     # → ✓ exit 0 (통과)
python audit.py data/bevoelkerung_broken.csv    # → ✗ exit 1 + pruefbericht.json
make audit        # clean 검증   |   make publish   # audit 통과가 전제
```
- **CI**: 이 폴더를 push 하면 GitHub Actions 가 자동 실행 → GitHub **Actions 탭**에서 green 확인(이미 검증됨).

## ③ PostGIS 미니 프로젝트 (실제 PostgreSQL+PostGIS)
```bash
export PATH="$(brew --prefix postgresql@16)/bin:$PATH"   # psql 이 PATH 에 없을 때만
cd ~/Developer/python-sql-trainer/projects/postgis-ortsbezirke
createdb postgis_demo     # 최초 1회
psql -d postgis_demo -f schema.sql      # 확장·테이블·시드·GiST 인덱스
psql -d postgis_demo -f queries.sql     # 6개 실전 쿼리(ST_Within 등)
# 또는:  ./run.sh
```
- 전제: PostgreSQL 서버 실행 중 + PostGIS 확장(로컬에서 3.6 확인됨).

## ④ Power BI Lagebild (Windows 전용)
- **macOS에선 실행 불가** — Power BI Desktop 은 Windows GUI.
- Windows에서 Power BI Desktop 열고 `projects/powerbi-lagebild/README.md` 순서대로:
  CSV 로드(de-DE) → 관계 2개 → 측정값 8개 붙여넣기 → 슬라이서 `jahr=2024` → **README 기대값 표와 대조**(맞으면 정확).

---

## ⑤ 캡스톤 — 원데이터→제안 end-to-end ⭐ (실무 투입 시뮬)
```bash
cd projects/capstone-wiesbaden
pip install pandas pandera
make run          # ingest→pandera 검증→KPI→SVG 지도 대시보드→3대상 산출물
make postgis      # (선택) PostGIS 변형: createdb postgis_demo 후
# 결과: out/dashboard.html(코로플레스) · deliverables/(시민·Politik·Fachbereich)
```
- 대시보드는 `python3 -m http.server` 로 열어 `projects/capstone-wiesbaden/out/dashboard.html` 접속(또는 파일 직접 열기).
- "실무 바로 투입" 기준은 `reference/job-ready-rubric.md`.

## ⑥ 고급 SQL·DB 엔지니어링 (실 PostgreSQL) ⭐
```bash
export PATH="$(brew --prefix postgresql@16)/bin:$PATH"
cd projects/postgres-advanced
createdb dbadv && make all       # 성능(EXPLAIN)·재귀·트리거·RLS·파티션·MatView
make concurrency                 # 2세션 동시성(데드락·잠금대기) 실증
```

## ⑦ 해커톤 스타터 킷 (새 오픈데이터 → 대시보드, 한 방) ⭐
```bash
cd projects/hackathon-kit
pip install pandas pandera
python run.py --offline                         # 네트워크 없이 번들 샘플로 end-to-end(첫 시도용)
python run.py --portal wiesbaden --q "Bevölkerung"   # 라이브: 실제 포털에서 fetch→대시보드
make serve                                       # out/ 정적서버(8000) → dashboard.html
```
- 파이프라인: fetch(재시도·캐시·오프라인폴백) → clean(독일 로캘·선행0 보존) → validate(pandera 게이트, 불량이면 발행 거부) → analyze(KPI) → dashboard(자체완결 HTML, geojson 있으면 코로플레스).
- 포털: `wiesbaden`(piveau)·`hessen`·`govdata`(CKAN). 목록: `python fetch.py list --portal wiesbaden --q "..."`.
- 코로플레스: `python run.py --q "..." --geojson data/sample/ortsbezirke_illustrativ.geojson --join-prop name`.
- **해커톤 준비 전체**(12주 커리큘럼·프랑크푸르트 씬·리허설·피치)는 루트 **[HACKATHON.md](HACKATHON.md)** + `projects/hackathon-kit/challenges/`.

## ⑧ Geo/Civic 플래그십 6종 (해커톤 데모 후보) ⭐
```bash
# 전체 감사(필요하면 /tmp 에 venv 자동 생성)
npm run audit:hackathon

# 개별 예시: 캐시/번들 데이터로 오프라인 재현
cd projects/flagship-zustaendigkeitsfinder && ../flagship-erreichbarkeit/.venv/bin/python run.py --skip-fetch
cd projects/flagship-hitze-potenzial && .venv/bin/python run.py --skip-fetch
```
- `flagship-hitze-potenzial` — Mainz/RLP ALKIS 기반 Entsiegelung/Hitze 후보지도.
- `flagship-hitze-gerechtigkeit` — Herne 실제 Hitze-WFS × 65+ 형평 지도.
- `flagship-zustaendigkeitsfinder` — Wiesbaden 관할찾기 + Behörden 도달성.
- `flagship-erreichbarkeit` — Wiesbaden 15분 도시 결핍지도.
- `flagship-barrierefrei` — Wiesbaden Barrierefrei-Radar.
- `flagship-oepnv-schatten` — Wiesbaden ÖPNV Schattenkarte.
- Python 의존성은 루트 `requirements-geo.txt`, hackathon-kit 의존성은 `requirements-hackathon.txt`.

## ⑨ Chacha 운영 자동화 (리포트·피치·모델 실험)
```bash
npm run free:check       # 무료/로컬 검사: node --check + 설치된 Ruff/pytest/Ollama 등
npm run chacha:report:dry   # API 호출 없이 audit context bundle 생성
npm run chacha:report       # out/chacha/audit-report.md, pitch-draft.md, model-ops.md
npm run chacha:eval:dry     # 모델 비교 fixture 확인
npm run chacha:eval -- --models nvidia/nemotron-3-ultra-550b-a55b,nvidia/nemotron-3-super-120b-a12b
```
- `chacha:report`는 `npm run audit:hackathon` 결과와 플래그십 산출물을 읽어 검증 리포트, 5분 피치 초안, 모델 운영 메모를 만든다.
- `chacha:eval`은 같은 테스트 프롬프트를 여러 모델에 던지고 `out/chacha/model-evals/`에 수동 점수표를 만든다. 점수표에는 KO+DE 간결성도 포함된다.
- VS Code Continue 예시는 `.continue/config.yaml.example`, 운영 메모는 `docs/chacha-ops.md`.

## ⑩ Python Meisterweg 캡스톤 — 판매 파이프라인 + Streamlit ⭐
```powershell
cd projects/streamlit-pipeline
uv venv .venv; .venv\Scripts\activate; uv pip install -r requirements.txt
python split_source.py --source "C:\경로\Sales.csv" --until 2025-06; python pipeline.py
python split_source.py --source "C:\경로\Sales.csv"; python pipeline.py      # 증분
pytest -q; streamlit run app.py
```
- 로드맵 전체(⓪ 문법 → ① NumPy·pandas → ② 통계 → ③ 시각화·Streamlit → ④ 파이프라인 → ⑤ 빅데이터 → ⑥ 시나리오 → 🏁 캡스톤): **[docs/python-roadmap.md](docs/python-roadmap.md)**. 트레이너 홈의 로드맵 카드에서 **Python** 탭.

## ⑪ 서버 없이 쓰기 — 정적 트레이너 (GitHub Pages) ⭐

localhost·`npm start` 없이 브라우저만으로 문제를 풀 수 있다. Python(Pyodide)·SQL(sql.js/PGlite)은
브라우저에서 돌고, **공부한 기록은 채점할 때마다 그 브라우저(localStorage)에 자동 저장**된다.

- 온라인: `main`에 머지되면 `.github/workflows/pages.yml`이 배포 → `https://sujin-arin-dataworld.github.io/AI-Chacha-development/`
  (최초 1회 리포 Settings → Pages → Source = "GitHub Actions" 필요)
- 직접 빌드: `npm run web:static` → `dist-static/` (아무 정적 호스트에 올려도 됨. `file://` 더블클릭은 브라우저가 막아 안 됨)
- 기기 이동: 홈 하단 **💾 백업 받기 / 백업 불러오기** (JSON 파일, 기존보다 앞선 기록만 합쳐짐)
- 서버 전용이라 정적판에서 빠지는 것: AI 코치(Chacha에게 묻기)·새 세트 생성·허브(오피스 도구)·기기 간 자동 동기화

## 읽는 것 (실행 아님)
- **HACKATHON.md** — 해커톤(Civic Tech·Open Data) 12주 준비 · **ROADMAP.md** — 7월→12월 학습 시간축 · **THEMEN.md** — 15 테마 지도(우선순위)
- **reference/** — 비채점 학습지 8종(EXPLAIN·PostGIS·pandera/dbt·통계·PL-300·Amt맥락·CI 등)
- **_ENTSCHEIDUNGSPROTOKOLL.md**(결정 로그)·**_PROGRESS_LOG.md**(반성 로그) — 실무·학습 기록 템플릿

## 새 문제 만들기
- 앱 상단 **＋ Chacha 새 세트**에서 주제/JD 를 주면 `prompts/generate-problemset.md` 규칙에 맞춰 세트를 만들고 `problems/manifest.json` 에 등록 → 생성 후 바로 사이드바에 등장.

## 매일 루틴 (요약)
1. `node server.js` → localhost:3000 → 📋 오늘 복습부터 → 새 문제 인터리빙.
2. 틀린 건 `_PROGRESS_LOG.md` 에 '왜 틀렸나' 한 줄.
3. 주 1회 ②③ 프로젝트로 실무 감각, 문서로 방향 점검.
