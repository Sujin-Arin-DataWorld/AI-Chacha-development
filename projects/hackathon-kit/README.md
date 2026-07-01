# hackathon-kit

**새 오픈데이터 한 개 → 검증된 대시보드까지, 한 명령으로.** 해커톤장에서 데이터셋만 바꿔 즉시 데모하는 재사용 스타터.

의존성 0에 가까운 표준 라이브러리 파이프라인(`fetch`·`clean`)에 `pandas`·`pandera`(`validate`·`analyze`)만 얹었다. 자체완결 HTML 대시보드라 USB·오프라인 발표도 된다.

---

## 새 데이터 → 30분 데모 흐름

```
① FETCH      포털 검색 or URL 직접 → CSV 확보(재시도·캐시·오프라인 폴백)
② CLEAN      독일 로캘 안전 로드 · 천단위 '.' / 소수 ',' 파싱 · ID→text 보존
③ VALIDATE   품질 게이트(HART/WEICH) — HART 걸리면 발행 거부, exit 1
④ ANALYZE    라벨·값 컬럼 자동 선택 · 합/평균/중앙/최대 · Top·Bottom · vs Ø
⑤ DASHBOARD  자체완결 HTML(막대+표), geojson 주면 SVG 코로플레스까지
```

한 명령(`run.py`)이 ①→⑤를 오케스트레이션한다. 새 도시 데이터가 생기면 `--portal` / `--url`만 바꾸면 된다. HART 게이트가 막으면 대시보드는 **만들지 않고** exit 1로 끝난다(불량 데이터는 발행하지 않는다).

---

## Quickstart

```bash
# 0) 의존성
pip install pandas pandera        # Python 3

# 1) 네트워크 없이 end-to-end 확인 (번들 샘플)
python run.py --offline

# 2) 결과를 브라우저로
make serve                         # out/ 을 http://localhost:8000 로 서빙 → dashboard.html

# 3) 라이브 데이터로 교체
python run.py --portal wiesbaden --q "Bevölkerung"
```

`--offline`은 해커톤장 와이파이가 죽어도 파이프라인 전체가 도는지 먼저 확인하는 용도다. 확인됐으면 `--q`로 라이브 포털을 친다.

---

## 모듈

| 파일 | 역할 | 의존성 |
|---|---|---|
| `fetch.py` | 포털 검색·CSV 다운로드. 지수 백오프 재시도, 디스크 캐시, 네트워크 실패 시 번들 샘플로 폴백 | 표준 라이브러리 |
| `clean.py` | 전 컬럼 str 로드 후 컬럼별 타입 추론. `parse_de`(천단위 `.`·소수 `,`), ID/PLZ류는 text 유지(선행0 보존), 결측 토큰(`-`·`x`·`n.v.`…)→None | pandas |
| `validate.py` | 런타임 스키마 추론 품질 게이트. HART 4종·WEICH 3종. pandera로 numeric 타입 동적 검증. exit 0/1 | pandas · pandera |
| `analyze.py` | 라벨(첫 text)·값(첫 numeric) 자동 선택. 가중평균 옵션, 각 행 vs 평균, Top/Bottom-N | pandas |
| `dashboard.py` | `analysis.json` → 외부 의존 0 HTML. 막대+표 기본, geojson+join 키 매칭 시 SVG 코로플레스 | 표준 라이브러리 |
| `run.py` | 위 5개를 ①→⑤ 오케스트레이션. HART면 대시보드 스킵 후 exit 1 | 위 전부 |
| `portals.py` | 포털 어댑터(piveau·CKAN). 검증된 포털만 등록 | 표준 라이브러리 |

각 모듈은 CLI로도, `import`로도 쓸 수 있다(`from fetch import fetch_csv`, `from validate import gate` 등).

---

## 품질 게이트 규칙

`validate.py`는 데이터셋이 매번 다르므로 컬럼을 고정하지 않고 런타임에 스키마를 추론한다.

**HART — 통과 못 하면 발행 거부(exit 1):**

| 규칙 | 검사 |
|---|---|
| H1 leer | 0 Zeilen |
| H2 Geisterspalte | 완전 결측 컬럼(100% NA) |
| H3 Duplikate | 완전 중복 행 |
| H4 Numerik-Typ | numeric 추론 컬럼이 pandera float 검증(coerce) 통과 |

**WEICH — 경고(`--strict` 주면 치명):**

| 규칙 | 검사 |
|---|---|
| W1 PK? | ID류 컬럼 값 중복(후보 PK 비유일) |
| W2 Lücken | 결측 >50% 컬럼 |
| W3 Negativ | 음수 포함 numeric 컬럼(공공통계 대개 ≥0) |

### 왜 게이트가 막나

**불량 데이터를 대시보드로 발행하는 것이 노-데이터보다 나쁘기 때문.** 빈 데이터셋, 유령 컬럼(100% 결측), 중복 행, 숫자여야 할 자리의 문자열 — 이런 것이 그대로 KPI·지도로 흘러가면 발표에서 잘못된 숫자를 주장하게 된다. HART가 걸리면 `run.py`는 `④ ANALYZE`·`⑤ DASHBOARD`로 넘어가지 않고 exit 1로 끝낸다. WEICH는 경고만 남기고 계속하되, `--strict`로 WEICH도 치명으로 승격할 수 있다. 리허설·탐색 단계에서 게이트를 뚫고 봐야 하면 `--allow-dirty`로 HART를 무시하고 진행한다(발행용은 아니다).

`out/pruefbericht.json`에 검사 결과(bestanden·befunde)가 기록된다.

---

## 오프라인 폴백

해커톤장 와이파이는 자주 죽는다. 두 층으로 대비한다.

- **명시적**: `--offline` / `make offline` → 포털을 아예 건드리지 않고 `data/sample/`의 번들 CSV로 ①→⑤ 전 과정을 돈다.
- **자동**: 라이브(`--q`/`--url`) 중 네트워크가 실패하면 `fetch.py`가 재시도(지수 백오프) 후에도 안 되면 번들 샘플로 폴백하고 `meta['fallback']=True`를 표시한다. 대시보드 상단에 `⚠ Offline-Sample` 배지가 뜬다.

성공한 라이브 다운로드는 `data/cache/`에 저장돼 재실행 시 재다운로드하지 않는다.

---

## CLI 예시 (검증된 것만)

**run.py — 한 방 파이프라인**

```bash
python run.py --portal wiesbaden --q "Bevölkerung"          # 라이브: 막대+표
python run.py --offline                                     # 번들 샘플로 네트워크 없이 end-to-end
python run.py --url <csv_url> --label <컬럼> --value <컬럼>  # URL 직접 + 컬럼 지정
python run.py --q "..." --geojson data/sample/ortsbezirke_illustrativ.geojson --join-prop name   # 코로플레스
python run.py --q "..." --weight <컬럼>                     # 가중평균
python run.py --q "..." --strict                            # WEICH 도 실패로
python run.py --q "..." --allow-dirty                       # HART 무시하고 계속(리허설용)
python run.py --q "..." --keep-text <a,b>                   # 지정 컬럼 text 강제
python run.py --url <csv_url> --decimal-point               # '.'=소수(영어권·좌표 CSV)
```

**개별 모듈**

```bash
python fetch.py list --portal wiesbaden --q "..."           # 데이터셋 목록(CSV 표시)
python fetch.py get --url <csv_url>                         # 첫 CSV 매치를 캐시로
python fetch.py get --offline                               # 번들 샘플

python clean.py <csv> --keep-text <a,b> --decimal-point     # 정제 + 타입 추론 미리보기
python validate.py <csv> --strict                           # 품질 게이트 → exit 0/1
python analyze.py <csv> --label <col> --value <col> --weight <col> --top <N>
python dashboard.py --geojson <f.geojson> --join-prop <name>
```

**make**

```bash
make demo Q="Bevölkerung" PORTAL=wiesbaden   # 라이브 파이프라인
make offline                                 # 번들 샘플 end-to-end
make list                                    # 포털 데이터셋 목록
make serve                                   # out/ 정적 서버(포트 8000)
make clean                                   # out/ · 캐시 삭제
```

---

## 포털 (정직 표기)

`portals.py`에는 이 스타터에서 **실제로 검증한 포털만** 등록돼 있다.

| `--portal` | 포털 | 종류 | 상태 |
|---|---|---|---|
| `wiesbaden` (기본) | opendata.cloud.wiesbaden.de | piveau | 검증됨 |
| `hessen` | opendata.hessen.de | CKAN | 검증됨 |
| `govdata` | www.govdata.de/ckan | CKAN | 검증됨 |
| — | offenedaten.frankfurt.de | CKAN | **미지원**: action API가 404(구성이 다름) |

새 포털은 `PORTALS` dict에 어댑터 인스턴스를 추가하면 `fetch`/`run`이 그대로 쓴다.

---

## 파일 트리

```
hackathon-kit/
├── README.md
├── Makefile
├── run.py              # ① → ⑤ 오케스트레이션
├── fetch.py            # 포털 검색·다운로드·캐시·오프라인 폴백
├── clean.py            # 독일 로캘 파싱 + 타입 추론
├── validate.py         # 품질 게이트(HART/WEICH, pandera)
├── analyze.py          # 라벨·값 자동 선택, KPI
├── dashboard.py        # 자체완결 HTML(+ SVG 코로플레스)
├── portals.py          # 포털 어댑터(piveau · CKAN)
├── challenges/
│   └── hack4gdi-de.md  # Geodaten 챌린지 도시에
├── data/
│   ├── sample/         # 번들 오프라인 샘플(CSV · meta · geojson)
│   └── cache/          # 다운로드 캐시 (gitignore)
└── out/                # 실행 산출물: dashboard.html · analysis.json · pruefbericht.json (gitignore)
```

`out/`과 `data/cache/`는 `.gitignore`에 있다 — 재현은 커밋된 산출물이 아니라 `run.py`로.
