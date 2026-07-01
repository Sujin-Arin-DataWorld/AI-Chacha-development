# Power BI · Lagebild 미니 대시보드 (빌드 재료)

> **정직한 한계**: Power BI Desktop 은 Windows 전용 GUI 라 이 환경(macOS·헤드리스)에서 **바이너리 `.pbix` 를 만들거나 실행·검증할 수 없다.** 그래서 여기엔 `.pbix` 대신 **Power BI Desktop 에서 15분이면 조립되는 완전한 재료**가 들어 있다.
> 제가 검증한 것: **① 데이터 CSV 유효성**(파싱 OK) + **② DAX 측정값의 기대 결과**(Python 으로 동일 계산 → 아래 표). Power BI 에서 이 숫자가 나오면 측정값이 맞는 것.
> (PostGIS·pandas 게이트 프로젝트처럼 "제가 직접 green 확인"은 여기선 불가 — Windows/Power BI 에서 Sori 가 확인.)

## 전제
- **Power BI Desktop**(Windows 무료).

## 빌드 순서 (약 15분)
1. **데이터 가져오기**: 각 `data/*.csv` 를 `powerquery.m` 방식으로 로드(구분자 `;`·로캘 `de-DE`·`ortsbezirk_id`=텍스트).
2. **관계 설정**: `model.md` 대로 dim→fakt 두 관계(1:多) 연결.
3. **날짜 테이블**: `dim_zeit` 를 datum 으로 "날짜 테이블로 표시".
4. **측정값**: `measures.dax` 의 8개를 `fakt_bevoelkerung` 에 하나씩 추가.
5. **시각화**: 
   - 지도/막대: 구역별 `Einwohner` + `vs Stadt-Ø`(발산형).
   - 매트릭스: 구역행 × [`Einwohner`,`YoY %`,`Anteil an Stadt %`,`Rang nach Einwohner`].
   - 슬라이서: `dim_zeit[jahr]`.
6. **슬라이서 2024** 선택 → 아래 기대값과 대조.
7. (선택) 실 Wiesbaden 데이터(opendata.cloud.wiesbaden.de)로 교체 → 포트폴리오·PL-300 연습.

## 검증된 기대값 (슬라이서 jahr = 2024)
> Einwohner Gesamt **68.100** · Ø Stadt **17.025**

| Bezirk | Einwohner | vs Stadt-Ø | YoY % | Anteil % | Rang |
|---|---|---|---|---|---|
| Biebrich | 23.000 | +5.975 | 2,22 | 33,8 | 1 |
| Mitte | 20.000 | +2.975 | 2,56 | 29,4 | 2 |
| Südost | 17.000 | −25 | 3,03 | 25,0 | 3 |
| Sonnenberg | 8.100 | −8.925 | 1,25 | 11,9 | 4 |

→ Power BI 에서 이 숫자가 나오면 DAX·모델이 정확한 것(= 트레이너 `wiesbaden-lagebild-kpi` l1–l6 과 동일 결과).

## 파일
| 파일 | 역할 | 검증 |
|---|---|---|
| `data/fakt_bevoelkerung.csv` | 팩트(구역×연도 인구·외국인비율) | 파싱 OK ✅ |
| `data/dim_ortsbezirk.csv`·`data/dim_zeit.csv` | 차원(구역·시간) | ✅ |
| `measures.dax` | 8개 DAX 측정값 | 기대값 Python 검증 ✅ |
| `powerquery.m` | 독일 로캘 CSV 로드(M) | — |
| `model.md` | 스타 스키마 관계 | — |

## DAX ↔ 내가 아는 것
- `vs Stadt-Ø` = SQL `wert - AVG() OVER ()` (lagebild-kpi l3)
- `YoY %` = `LAG` 전년比 · `Rang` = `RANK() OVER` · `Anteil` = `SUM() OVER (PARTITION BY jahr)`
- 스타 스키마 = `wiesbaden-pg-star-schema`. **Power Query Applied Steps = 재현 가능한 파이프라인(lineage).**

## 면접/실무 멘트 (DE)
> „Das Sternschema kenne ich aus GENESIS; DAX-Measures wie 'vs. Stadtdurchschnitt' entsprechen meinen SQL-Fensterfunktionen, und Power Query mit Applied Steps ist meine reproduzierbare ETL."
