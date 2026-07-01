# 🗺️ Challenge 2 — Geo-Vergleich: 구역별 지표 비교 + 코로플레스 + Politik 1-Pager

> **4시간 솔로 스프린트.** 목표 = "새 Geodaten 한 세트 → 구역별로 비교 → 지도(코로플레스) → 정치·행정이 읽는 1-Pager". Geodaten 이 주인공. 킷(`projects/hackathon-kit/`)의 `--geojson` 경로를 정면으로 쓴다.
>
> 이건 알고리즘 문제가 아니라 **산출물 스프린트**다. 채점되는 로직 연습은 세트 `python-geodaten-integration`(브라우저)에서. 여기선 "데이터원 → 지도 → 결정문서" 전체를 시간 안에 끝내는 근육을 만든다.

---

## 왜 이 챌린지인가 (hack4gdi-de 연계)

`hack4gdi-de.md` 순위와 직결:

- **Ch.4 Zuständigkeitsfinder** — 주소→관할을 Point-in-Polygon 으로 푸는 게 본편이라면, 이 스프린트는 그 **결과를 구역 단위로 집계·지도화**하는 뒷단이다. 관할 경계 GeoJSON 을 그대로 코로플레스 밑판으로 재사용한다.
- **Ch.2 Flächenentsiegelung** — 후보면을 식별·평가한 뒤 **구역별로 비교**해서 "어디부터 손대나"를 정치에 보여주는 게 딱 1-Pager. 면적·다기준 결과를 값 컬럼으로 넣으면 그대로 지도가 된다.

즉 이 스프린트는 두 챌린지의 **공통 마지막 100m**(집계 → 시각화 → 결정문서)를 반복 연습하는 자리다. 어떤 챌린지를 고르든 마지막엔 이걸 해야 한다.

Geodaten 어휘·CRS·서비스(WFS/OGC API/GeoJSON [lon,lat]) 는 `hack4gdi-de.md` 의 "GDI-DE Geodaten 스택" 섹션을 먼저 손에 익히고 시작.

---

## 준비물 (스프린트 시작 전 5분)

- 킷 설치 확인: `pip install pandas pandera`, Python 3.
- 손풀기용 안전판: 네트워크 없이도 전체 파이프라인이 도는지 먼저 본다.
  ```
  python run.py --offline
  ```
- 코로플레스가 실제로 그려지는지 샘플 GeoJSON 으로 확인:
  ```
  python run.py --q "Bevölkerung" --geojson data/sample/ortsbezirke_illustrativ.geojson --join-prop name
  ```
  → 밑판 지도가 뜨면 `--geojson`/`--join-prop` 조합이 네 환경에서 산다는 뜻. 이걸 확인하고 본 스프린트 진입.

---

## 타임박스 (총 4h)

### ⏱ 0:00–0:30 — 데이터원 + 경계 확보 (30분)
- 주제 하나 확정(예: 구역별 인구·면적·환경지표 중 **하나**). 스코프 넓히지 마라 — 4시간이다.
- **경계 GeoJSON** 확보: Geoportal/GDI-DE WFS 또는 OSM 에서 구역 폴리곤을 GeoJSON 으로. 없으면 우선 샘플(`data/sample/ortsbezirke_illustrativ.geojson`)로 파이프라인부터 세우고 나중에 교체.
- **지표 CSV** 확보:
  ```
  python fetch.py list --portal wiesbaden --q "..."
  python fetch.py get --url <csv_url>
  ```
  또는 라이브 오케스트레이션으로 한 번에:
  ```
  python run.py --portal wiesbaden --q "Bevölkerung"
  ```
- ⚠ **조인 키 먼저 확정**: CSV 의 구역명 컬럼 ↔ GeoJSON 의 `properties.<이름>` 이 문자열로 **정확히** 일치해야 코로플레스가 채워진다. `--join-prop` 가 가리키는 속성명을 지금 확인해 둔다. 불일치 = 빈 지도. 이게 이 스프린트 1번 함정.

### ⏱ 0:30–1:30 — 클린 + 게이트 (60분)
- 독일 로캘·ID→text·숫자 파싱은 clean 단계에서:
  ```
  python clean.py <csv> --keep-text a,b --decimal-point
  ```
  (`--keep-text` = 코드처럼 보이지만 텍스트로 지킬 컬럼, `--decimal-point` = 소수점 표기 처리)
- **품질 게이트를 통과 조건으로 삼는다.** 지도 예쁘게 뽑기 전에 데이터가 신뢰 가능한지부터:
  ```
  python validate.py <csv> --strict
  ```
  exit 0 이어야 다음. HART(빈·완전결측·중복·numeric타입) 하나라도 걸리면 **멈추고 원인부터**. 이 "게이트를 세운다"가 통계청 관점의 핵심 차별점 — 1-Pager 에 "검증 통과" 한 줄이 들어간다.
- 급하면 킷이 게이트→분석→대시보드를 묶어 돌린다. 단, HART 걸리면 대시보드를 **안 만들고 exit 1** 하는 게 정상 동작이다(그게 안전장치):
  ```
  python run.py --url <csv_url> --geojson <boundaries.geojson> --join-prop <속성명> --strict
  ```
  (진짜 더러운데도 끝까지 보고 싶으면 `--allow-dirty` — 단 1-Pager 엔 "미검증"으로 정직 표기)

### ⏱ 1:30–2:45 — 비교 분석 + 코로플레스 (75분)
- 구역별 비교 수치 뽑기(라벨·값 자동선택, vs 평균, Top):
  ```
  python analyze.py <csv> --label <구역컬럼> --value <지표컬럼> --top 5
  ```
  절대값이 규모에 휘둘리면 **가중평균**으로 1인당·면적당 비교:
  ```
  python analyze.py <csv> --label <구역컬럼> --value <지표컬럼> --weight <가중컬럼>
  ```
- **코로플레스 대시보드** 생성 — 이 스프린트의 심장:
  ```
  python run.py --q "..." --geojson <boundaries.geojson> --join-prop <속성명> --weight <가중컬럼>
  ```
  또는 지도 파트만 직접:
  ```
  python dashboard.py --geojson <boundaries.geojson> --join-prop <속성명>
  ```
- 산출물은 자체완결 HTML(SVG 코로플레스). 로컬로 띄워 확인:
  ```
  make serve
  ```
  → `http://localhost:8000` 에서 지도·표를 눈으로 검수. **빈 구역 없나 / 최고·최저 구역이 상식과 맞나 / 스케일이 왜곡 안 됐나** 세 가지를 본다.

### ⏱ 2:45–3:45 — Politik 1-Pager (60분)
정치·행정이 30초 안에 결정하도록 쓴다. **A4 한 장.** 독일어로.

- **Titel + Kernaussage** — 한 문장 결론. "Ortsbezirk X liegt bei <지표> um <값> unter dem Durchschnitt."
- **Karte** — 코로플레스 캡처 하나. 색 = 지표. 범례 명확히.
- **Top / Flop** — 상·하위 3구역 표(analyze 결과). "vs Ø" 컬럼 필수.
- **Datengrundlage & Prüfung** — 출처(포털·데이터셋명·Stand-Datum) + **"Qualitätsgate bestanden (validate --strict, exit 0)"**. 이 한 줄이 신뢰를 만든다.
- **Handlungsoption** — "그래서 뭘 하나" 1~2개. 예산·우선순위 근거로 쓸 수 있게.
- **Ehrlichkeit / Grenzen** — 알아서 밝힌다: 조인 커버리지(몇 구역이 매칭됐나), 미매칭 구역, 절대값 vs 1인당 차이, CRS/경계 출처. 감추면 심사에서 깨진다.

> 1-Pager 톤: 화려한 형용사 금지. **숫자 → 결론 → 옵션 → 한계**. 정치가 그대로 회의에 들고 갈 수 있게.

### ⏱ 3:45–4:00 — 리허설 + 회고 (15분)
- 5분 안에 소리 내어 발표해 본다: 문제 → 데이터·검증 → 지도 → 결론·옵션 → 한계.
- 회고 3줄: (1) 어디서 시간이 샜나(대개 조인 키 불일치), (2) 다음에 미리 확인할 것, (3) 이 세트에서 재사용할 스니펫.

---

## 흔한 함정 (Geodaten 특유)

- **빈 코로플레스** = 조인 키 불일치가 99%. CSV 구역명과 GeoJSON `properties` 값의 공백·대소문자·Umlaut 표기(ß/ss, ö/oe) 확인. `--join-prop` 가 맞는 속성을 가리키는지 재확인.
- **[lon,lat] vs [lat,lon]** — GeoJSON 은 [lon,lat]. WFS 에서 받은 좌표축이 뒤집혀 있으면 지도가 엉뚱한 곳에 뜬다(`hack4gdi-de.md` CRS 섹션 참조).
- **절대값 착시** — 인구 큰 구역이 무조건 "높게" 보인다. 1인당·면적당으로 `--weight` 걸어 재평가. 1-Pager 에 어떤 기준인지 명시.
- **게이트 우회 유혹** — 시간 없다고 `--allow-dirty` 로 넘기면, 발표에서 데이터 질문 하나에 무너진다. 게이트 통과를 **자산**으로 써라.

---

## 성공 기준 (스스로 채점)

- [ ] `validate.py --strict` exit 0 (또는 미검증임을 1-Pager 에 정직 표기)
- [ ] 코로플레스 HTML 이 실제로 구역별 색을 채운다(빈 구역 = 원인 규명 완료)
- [ ] analyze 로 Top/Flop + vs Ø 수치 확보
- [ ] A4 1-Pager: 결론·지도·표·출처+검증·옵션·한계 6요소
- [ ] 5분 발표 리허설 1회

---

## 링크

- 상위 연계 문서: [hack4gdi-de.md](./hack4gdi-de.md) — Ch.2/Ch.4, GDI-DE Geodaten 스택, 미니 리허설 프로토콜
- 킷 실행법: `projects/hackathon-kit/` (`make serve` 로 대시보드 미리보기, `make offline` 로 네트워크 없이)
