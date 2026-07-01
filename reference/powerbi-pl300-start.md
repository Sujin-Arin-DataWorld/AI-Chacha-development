# Power BI · PL-300 착수 가이드 (비채점 참조)

> **PL-300 (Power BI Data Analyst Associate)** — 이 직무 적정 자격증. 현행(2026-04-20 갱신), 시험 100분, 자습 38–50h.
> 배치: ROADMAP §6 대로 **입사 후(8월~9월)**. 7월엔 SQL/Python 우선, Power BI 는 수동 시청만.
> 강점: 이미 SQL·Python·통계·차원모델을 하니 Power Query/DAX 는 **수개월 아닌 3–4주** 학습.

## 시험 4개 도메인 (MS 기준)
| 도메인 | 비중 | 내가 이미 아는 것과의 연결 |
|---|---|---|
| **Prepare data** | ~25–30% | = ETL/정제. Power Query(M) ≈ pandas 정제·독일 로캘 파싱(de-standards) |
| **Model data** | ~25–30% | = 차원모델! 스타 스키마·관계·계층 = pg-star-schema 그대로 |
| **Visualize & analyze** | ~25–30% | = 차트 선택·KPI vs 평균 = lagebild-kpi·viz. DAX measures |
| **Manage & secure** | ~15–20% | = RLS(Row-Level Security)·거버넌스 = Geheimhaltung/권한 사고 |

## 핵심 3개만 먼저
1. **Power Query (M)** — 데이터 가져오기·정제. "Applied Steps"가 곧 **재현 가능한 파이프라인**(lineage!). 독일 CSV: 구분자 ';'·소수 ','·인코딩 설정.
2. **데이터 모델** — 스타 스키마(fakt + dim), 관계(1:다), 계층(연도>분기>월, 구역>시). **star-schema 세트 그대로가 Power BI 모델링.**
3. **DAX** — measures. SQL 집계의 사고와 동일:
   ```DAX
   Einwohner Gesamt = SUM(bevoelkerung[einwohner])
   vs Stadt-Ø = [Einwohner Gesamt] - AVERAGEX(ALL(dim_ortsbezirk), [Einwohner Gesamt])   // = lagebild-kpi l3
   Vorjahr = CALCULATE([Einwohner Gesamt], DATEADD(dim_zeit[datum], -1, YEAR))            // = LAG/YoY
   ```
   `CALCULATE` + `ALL`/`FILTER` = SQL 의 WHERE·윈도우를 DAX 로. `AVERAGEX`/`SUMX` = 행 컨텍스트 반복.

## 2주 착수 플랜 (입사 후, 6–8h/주)
| 주 | 할 것 |
|---|---|
| 1주 | MS Learn "Get started with Power BI" + Power Query 로 Wiesbaden CSV(kaufkraft·bevoelkerung) 가져와 정제. Applied Steps 익히기. |
| 2주 | 스타 스키마 모델링(fakt+dim 관계) + 첫 DAX measures(합·vs평균·전년比) + 간단 대시보드 1개(구역 KPI). |
| 이후 | RLS(공개 vs 내부 데이터) → 모의고사 → 응시(9월말/10월). |

## 검증된 자료 (무료)
- **MS Learn PL-300 경로**: learn.microsoft.com/credentials/certifications/data-analyst-associate
- **Exam Readiness Zone** (4부작 영상): learn.microsoft.com/shows/exam-readiness-zone (Prepare/Model/Visualize/Manage)
- 연습 데이터: opendata.cloud.wiesbaden.de(CSV) 로 실데이터 대시보드 → 포트폴리오 겸용

## Fabric(DP-600)은?
**유보**(2027). Fabric 은 Power BI + 레이크하우스 전제라 순서상 뒤. 대부분 독일 지자체가 아직 Power BI 중심 → PL-300 이 직무 적정. 고용주가 Fabric 전략 신호를 주면 그때.

## 면접/실무 멘트 (DE)
> „Power Query ist im Grunde meine ETL-Pipeline mit Applied Steps — reproduzierbar und nachvollziehbar. Das Sternschema kenne ich aus GENESIS, und DAX-Measures wie 'vs. Stadtdurchschnitt' entsprechen meinen SQL-Fensterfunktionen."
