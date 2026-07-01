# Amt 12 맥락 · 도구 생태계 · 역할 (T14, 비채점 참조)

> 입사 후 방향을 잡기 위한 맥락 정리 — 이 Amt 가 어디에 있고, 어떤 도구를 쓰며, 내 역할 경계는 어디까지인가.
> 근거: 본인 면접 자료(3 Rollen·Handout Werkzeug-vs-Mensch·Geodata·OpenData 제안).

## 이 조직
- **Amt für Statistik und Stadtforschung** (통계·**도시연구**청, 내부 'Amt 12'). Stadt**forschung**(도시 현상을 데이터로 조사·분석) ≠ Stadt**entwicklung**(도시계획·개발).
- **독일 최초 Smart-City-Dezernat** 소속. **abgeschottete Statistikstelle**(방화벽 통계기관): §16 BStatG Statistikgeheimnis 하에 Fachämter 의 개인데이터를 모아 익명화 → 그래서 Open Data 로 낼 수 있음.
- **Open per Default**(HODaG): 민감하지 않은 데이터는 기본 공개.

## 역할 경계 (3 Rollen)
| 역할 | 하는 일 | 내 위치 |
|---|---|---|
| **Mein Code / Analyst** | 값→분석·시각화, 파이프라인·품질·표준 (Maschinenraum) | ← 나 |
| **Portal-Betreiber** | piveau 인스턴스·서버 운영 | 별도 |
| **Amt 12(결정)** | 무엇을 공개·집계·비밀유지할지 결정 | 별도 |
- 자기규정: **neutraler Informationsdienstleister**(중립적 정보 서비스) · **Maschinenraum**(엔진룸). '무엇을 결정 안 하는가'(공개·비밀유지 = Amt 결정)를 명확히.
- **Vier-Augen-Prinzip**(4눈 원칙)·Fachbereich 협업: 데이터 제공자(Datenlieferant)와 zurückfragen 채널을 미리 파악.

## 도구 생태계
| 범주 | 도구 |
|---|---|
| **Open-Data 포털** | **piveau** (opendata.cloud.wiesbaden.de), DCAT-AP.de, GovData/Open Data Hessen 수집 |
| **지도·Geo** | **VC Map**, Mapbender, PostGIS, Nominatim(지오코딩), **ALKIS**(HVBG 지적), OSM/Overpass |
| **공식 통계** | **GENESIS**(Destatis, ffcsv), Regionalstatistik |
| **환경·실시간** | UBA(대기), HLNUG/DWD(기후), Tankerkönig(유가), Marktstammdatenregister(에너지) |
| **BI·분석** | (도구 티어 입사 시 확인) — Power BI 유력, SQL/Python 자동화, R |

## 입사 1–2주 온보딩 질문 (실제 스택에 맞춰 조정)
1. Python 자동화·파이프라인 현황은? (내 opendata-pipeline 개념이 어디 붙나)
2. BI 도구는 Power BI? Fabric 계획은? (PL-300 우선순위 조정)
3. Postgres/PostGIS·GENESIS 접근 권한·버전?
4. 30/90일 산출물 기대는? 시니어 페어링·리뷰 있나?
5. Git·문서·표준(Leitfaden) 관행은?

→ 이 답에 따라 THEMEN.md 의 P2/P3 우선순위를 재배치.

## 한 줄
> 나는 결정을 내리는 사람이 아니라 **결정을 가능하게 만드는 엔진룸** — 신뢰할 수 있고 재현 가능한 데이터를, 검증 게이트를 통과한 것만, 투명하게.
