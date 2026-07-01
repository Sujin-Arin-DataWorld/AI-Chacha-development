# 🏁 challenges/ — 킷으로 뛰는 해커톤 챌린지 + 자가채점

> 이 폴더 = **"새 오픈데이터 → 대시보드"를 실제 이벤트 시나리오에 붙이는 곳.**
> 킷(`../`)은 fetch→clean→validate→analyze→dashboard 를 한 명령으로 돌린다. 여기선 **무엇을 만들고, 어떻게 스스로 점수 매기고, 시간을 어떻게 쪼갤지**를 다룬다.
> 원칙: 문제를 볼 때 정답이 바로 옆에 있으면 안 된다. 아래 챌린지엔 **기대 수치·계산 결과를 적지 않는다** — 네가 돌려서 직접 확인하라.

---

## 이 폴더의 문서

| 파일 | 내용 |
|---|---|
| `README.md` (이 파일) | 챌린지 개요 · 자가채점 루브릭 · 타임박스 전략 |
| [`hack4gdi-de.md`](hack4gdi-de.md) | 실재 이벤트 **#hack4GDI_DE**(BKG·HS Mainz·i3mainz, Mainz=비스바덴 옆) 7 Geodaten 챌린지 dossier — 기술·데이터원 매핑 + 리허설 프로토콜. **Geo 챌린지는 여기부터.** |

---

## 킷으로 만드는 것 (End-to-End PoC)

킷 하나로 **탐색 → 품질 게이트 → 스토리 있는 대시보드**까지 나온다. 검증된 흐름:

```bash
# 라이브: 포털에서 검색 → 막대차트 + 표 대시보드
python run.py --portal wiesbaden --q "Bevölkerung"

# 네트워크 없이 (해커톤장 WLAN 폴백) — 번들 샘플로 end-to-end
python run.py --offline

# 아는 CSV URL 직접
python run.py --url <csv_url> --label <라벨컬럼> --value <값컬럼>

# 코로플레스(구역 지도): GeoJSON + 조인 속성
python run.py --q "..." --geojson data/sample/ortsbezirke_illustrativ.geojson --join-prop name
```

단계별로 쪼개서 디버깅할 때:

```bash
python fetch.py list --portal wiesbaden --q "..."   # 데이터셋 목록
python fetch.py get --url ...                        # 원본 CSV 받기 (--offline 폴백)
python clean.py <csv> [--keep-text a,b] [--decimal-point]
python validate.py <csv> [--strict]                 # exit 0/1 — 게이트
python analyze.py <csv> [--label --value --weight --top]
python dashboard.py --geojson ... --join-prop ...
```

가중평균·정제 옵션: `--weight <컬럼>` · `--strict` · `--allow-dirty` · `--keep-text a,b` · `--decimal-point`.
`make demo Q=... PORTAL=...` / `make offline` / `make list` / `make serve`(8000) / `make clean` 로도 동일.

**게이트 규칙(정직성의 핵심)**: `validate` 가 HART 를 잡으면 `run.py` 는 **대시보드를 만들지 않고 exit 1**. 불량 데이터는 발행하지 않는다. 탐색 중이라면 `--allow-dirty` 로 경고를 무시하고 계속.

검증된 포털: **wiesbaden**(piveau) · **hessen** · **govdata**(CKAN). Frankfurt(offenedaten.frankfurt.de)는 CKAN 404 — 미지원(정직하게 표기).

---

## 챌린지 트랙

### Track A — 열린 데모 챌린지 (아무 오픈데이터)
> 목표: **낯선 데이터셋 하나를 30분 안에 신뢰할 수 있는 대시보드로.**

1. 포털에서 주제 하나 고른다 (`make list Q=...`).
2. `python run.py --portal <포털> --q "<주제>"` 로 한 방에 돌린다.
3. 게이트가 무엇을 잡았는지 읽는다 (HART/WEICH). 잡혔으면 **왜**인지 설명할 수 있어야 한다.
4. 라벨·값 컬럼 자동선택이 틀렸으면 `--label/--value` 로 잡는다.
5. 대시보드에 **한 문장 스토리**를 붙인다 (Top·Spanne·vs Ø).

세부 셀프체크는 아래 루브릭.

### Track B — Geodaten (#hack4GDI_DE)
> 목표: **구역 경계 + 지표 → 코로플레스**, 실전 이벤트 리허설.

- dossier: [`hack4gdi-de.md`](hack4gdi-de.md) — 7 챌린지 중 너에게 맞는 순위·데이터원·연습 매핑이 이미 있다. **중복 문서 만들지 말고 그걸 따라라.**
- 킷 데모화: `python run.py --q "..." --geojson <features.geojson> --join-prop <속성명>`.
- 번들 GeoJSON 로 손 풀기: `--geojson data/sample/ortsbezirke_illustrativ.geojson --join-prop name`.

---

## 🎯 자가채점 루브릭 (100점)

발표 전 스스로 매긴다. **각 항목은 "돌아가는 증거"가 있어야 점수.** 기억이 아니라 출력·파일로 확인.

### ① 작동 데모 — 40점
| 구간 | 기준 |
|---|---|
| 0–15 | 부분만 돈다. 에러로 중간에 멈춤. 대시보드 안 나옴 |
| 16–30 | `run.py` 가 end-to-end 로 대시보드 HTML 생성. 열면 차트·표 보임 |
| 31–40 | 위 + **폴백 검증됨**(`--offline` 로도 처음부터 끝까지 돎) + 코로플레스 or 가중평균 등 **한 단계 심화** |

셀프체크:
- [ ] `python run.py ...` 가 exit 0 으로 끝나고 `out/dashboard.html` 이 생겼다
- [ ] `make serve` → 브라우저에서 실제로 열린다
- [ ] `python run.py --offline` 이 네트워크 없이 동일하게 돈다 (장에서 WLAN 죽어도 데모 가능)

### ② 데이터 정직성 — 20점
| 구간 | 기준 |
|---|---|
| 0–7 | 게이트 결과를 안 봄. 결측·중복을 숨기고 예쁜 차트만 |
| 8–14 | `validate` 를 돌리고 HART/WEICH 를 읽었다. 무엇을 왜 걸렀는지 말할 수 있다 |
| 15–20 | 위 + **정제 선택을 정당화**(`--keep-text`/`--decimal-point`/`--weight` 이유) + 발표에 "이 데이터의 한계" 슬라이드 |

셀프체크:
- [ ] `python validate.py <csv>` 의 exit code 와 HART/WEICH 항목을 안다
- [ ] HART 가 있었다면 발행을 막았고, `--allow-dirty` 를 썼다면 **왜 써도 되는지** 설명 가능
- [ ] 출처·기간·단위를 대시보드/발표에 명시했다 (예: "…nach Ortsbezirken, Juli 2025")

### ③ 스토리 — 20점
| 구간 | 기준 |
|---|---|
| 0–7 | 숫자만 나열. "그래서 뭐?"에 답 못 함 |
| 8–14 | 문제→데이터→발견 한 줄이 있다 (Top·Spanne·vs Ø 중 하나 인용) |
| 15–20 | 위 + **의사결정에 붙는 결론**(누가·무엇을 할지) + 5분 피치 흐름이 매끈 |

셀프체크:
- [ ] 한 문장으로: "이 데이터가 보여주는 건 ___, 그래서 ___ 해야 한다"
- [ ] `analyze` 출력의 Top/Spanne/평균대비 값 중 최소 하나를 스토리에 썼다
- [ ] 발표 순서: 문제 → 데이터(출처·정직성) → 데모 → 결론

### ④ 재현성 / 코드 — 20점
| 구간 | 기준 |
|---|---|
| 0–7 | 손으로 만진 단계가 있어 남이 다시 못 돌림 |
| 8–14 | 명령 하나(`run.py`)로 재현된다. README 에 실행법 적음 |
| 15–20 | 위 + **정확한 명령·플래그를 기록**(포털·쿼리·컬럼) + 의존성 한 줄(`pip install pandas pandera`) + 오프라인 폴백까지 문서화 |

셀프체크:
- [ ] 내가 쓴 **정확한 명령**을 복붙 가능하게 적어놨다 (지어낸 플래그 없이)
- [ ] `pip install pandas pandera`, Python 3 만으로 남이 재현 가능
- [ ] 캐시/산출물은 `out/`·`data/cache/` 에 격리되고 `make clean` 으로 리셋된다

**합격선(개인 기준)**: 발표 가능 = **≥70**. ①에서 30 미만이면 다른 데 점수 있어도 데모부터 고친다.

---

## ⏱️ 타임박스 지키는 법

해커톤은 시간이 적. **완성도보다 "끝까지 도는 얇은 파이프라인"이 먼저.**

### 2일 이벤트 골격
| 블록 | 할 것 | 함정 |
|---|---|---|
| 첫 2h | **주제·데이터셋 확정.** `make list` 로 실제 존재하는 CSV 만 후보에 | "완벽한 데이터" 찾다 반나절 날림 |
| 다음 1h | **얇게 관통.** `run.py` 한 방으로 게이트까지. 못 돌면 `--offline` 폴백 확보 | 정제 세부에 먼저 빠지기 |
| 중반 | **게이트 읽고 정직성 확정.** HART/WEICH 대응, 컬럼·가중치 결정 | 경고를 무시하고 예쁜 차트로 직행 |
| 후반 | **스토리 + 코로플레스/심화 한 개.** 없으면 막대차트로 마감 | 지도에 욕심내다 데모 자체를 잃음 |
| 마지막 1h | **발표 리허설 + 재현 명령 기록.** `--offline` 로 최종 데모 리허설 | 라이브 API·WLAN 에 데모 운명을 맡김 |

### 규칙
1. **가장 먼저 얇은 end-to-end 를 성립시켜라.** `--offline` 로라도 대시보드가 한 번 나오면, 그때부터는 개선이지 도박이 아니다.
2. **폴백을 30분 안에 확보.** 라이브가 안 되면 즉시 `--offline`. 장에서 네트워크는 믿지 마라.
3. **타임박스 초과 시 축소, 취소 아님.** 코로플레스 안 되면 막대차트. 심화 한 개를 못 넣어도 ①의 16–30 은 지킨다.
4. **게이트를 존중.** HART 를 억지로 `--allow-dirty` 로 뚫으면 ②가 무너진다. 정직성이 스토리보다 싸게 무너지지 않게.
5. **마지막 한 시간은 만들지 말고 다듬어라.** 새 기능 금지, 재현 명령 기록 + 리허설만.

### 주말 미니 리허설 (4h, 솔로)
1. 30분 — 주제·데이터셋 하나 확정 (`make list`).
2. 1h — `run.py` 로 게이트까지 관통. `--offline` 폴백 확인.
3. 1h — 스토리 한 문장 + 대시보드(코로플레스면 `--geojson`).
4. 1h — 5분 피치 + 위 루브릭으로 자가채점. 70 미만이면 가장 낮은 항목 하나만 보강.
5. (Geo 라면 상세 프로토콜은 [`hack4gdi-de.md`](hack4gdi-de.md) 하단 참조.)

---

## 링크
- 킷 실행·모듈 설명: `../` (run.py · fetch.py · clean.py · validate.py · analyze.py · dashboard.py)
- Geodaten 이벤트 dossier: [`hack4gdi-de.md`](hack4gdi-de.md)
