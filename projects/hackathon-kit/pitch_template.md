# Pitch-Template — 5-Minuten-Hackathon-Pitch

> **한국어 노트**: 이 파일은 해커톤 5분 발표의 골격이다. 슬라이드 제목·불릿은 **독일어**(실무 산출물), 발표자 노트는 **한국어**.
> 순서: ① Problem → ② Daten → ③ Demo → ④ Vorschlag → ⑤ Belastbarkeit/Ehrlichkeit.
> 채워 넣는 곳은 `〈…〉`. 킷의 실제 CLI만 인용하고, 없는 플래그·수치는 지어내지 않는다.

---

## Timing — 5분 배분 (총 300초)

| Slide | Abschnitt | Zeit | 누적 | 핵심 |
|---|---|---|---|---|
| 1 | **Problem** | 45s | 0:45 | 누구의 어떤 통증인가 — 숫자 하나로 |
| 2 | **Daten (Quelle · Stand)** | 40s | 1:25 | 출처·Stand·라이선스 (신뢰) |
| 3 | **Demo (Kit-Dashboard)** | 90s | 2:55 | 라이브. 말 줄이고 화면 보여주기 |
| 4 | **Vorschlag** | 60s | 3:55 | 이 데이터로 무엇을 바꾸나 |
| 5 | **Belastbarkeit / Ehrlichkeit** | 40s | 4:35 | 한계·비밀보호·인과 아님 |
| — | **Puffer / Frage** | 25s | 5:00 | 질문 여지 |

> **한국어 노트**: Demo(③)에 시간의 30%. 실패 대비 **오프라인 스크린샷** 백업 준비.
> 라이브가 막히면 `python run.py --offline` (번들 샘플, 네트워크 불필요)로 즉시 전환.

---

## Slide 1 — Problem

**Titel (DE):** 〈Ein Satz: Wer hat welches Problem?〉

**Bullets (DE):**
- 〈Betroffene Gruppe〉 〈…의 구체적 불편〉
- Heute: 〈현재 상태 — 데이터가 흩어져 있음 / 지도 없음 / 비교 불가〉
- Eine Zahl: 〈문제를 각인시키는 숫자 하나〉

**한국어 노트:**
- 첫 20초가 전부. "우리 도시의 X를 아무도 한눈에 못 본다" 식으로 시작.
- 통계청 청중이면: 어떤 **Fachfrage**에 답이 없는지 짚기.
- 아직 해결책·데이터 얘기 금지. 오직 통증.

---

## Slide 2 — Daten (Quelle · Stand)

**Titel (DE):** Datengrundlage — offen, nachvollziehbar

**Bullets (DE):**
- Quelle: 〈Portal〉 — z. B. Wiesbaden (piveau, opendata.cloud.wiesbaden.de) / Hessen (CKAN) / GovData
- Datensatz: 〈Titel des Datensatzes〉
- Stand: 〈Monat/Jahr aus dem Titel/Meta〉 · Lizenz: 〈z. B. DL-DE/BY-2.0 — falls im Portal angegeben〉
- Qualität automatisch geprüft (Gate) — siehe Slide 5

**한국어 노트:**
- **Stand(기준시점)를 반드시 말한다** — 공공통계 신뢰의 핵심.
- 라이선스는 포털에 표기된 것만 인용. 확인 못 했으면 "im Portal angegeben"으로 열어두고 단정 금지.
- 킷이 이 슬라이드 재료를 자동 생성: `out/meta.json`(출처·제목), `out/pruefbericht.json`(검사 결과).

---

## Slide 3 — Demo (Kit-Dashboard)

**Titel (DE):** Von Rohdaten zum Dashboard — ein Befehl

**라이브 명령 (검증된 CLI만):**

```bash
# 라이브: 포털 검색 → 막대그래프 + 표
python run.py --portal wiesbaden --q "〈Suchbegriff〉"

# 지도가 필요하면: Choropleth (구역별 색칠)
python run.py --q "〈Suchbegriff〉" \
  --geojson data/sample/ortsbezirke_illustrativ.geojson --join-prop name

# 네트워크 없이(백업): 번들 샘플로 end-to-end
python run.py --offline
```

**화면에서 보여줄 것 (DE, 말로 짚기):**
- Balkendiagramm + Tabelle: Top/Bottom, jeweils **vs. Ø**
- Kennzahlen: Summe · Ø (arithmetisch **oder** gewichtet) · Median · Spanne
- (optional) Choropleth-Karte der Ortsbezirke

**한국어 노트:**
- 파이프라인 5단계를 한 문장으로: **fetch → clean → validate → analyze → dashboard**.
- 대시보드는 **자체완결 HTML** (`out/dashboard.html`) — 서버 없이 브라우저로 열림. `make serve`(8000)로 띄워도 됨.
- 가중평균 데모하려면 `--weight 〈컬럼〉`. 상위 N은 `--top 〈수〉`.
- **여기서 킷의 진짜 셀링 포인트**: 데이터셋만 바꾸면 같은 명령이 그대로 돈다("재사용 스타터").
- 라이브 실패 시 즉시 `--offline`. 절대 당황하지 말고 백업 스크린샷.

---

## Slide 4 — Vorschlag

**Titel (DE):** Was wir daraus machen

**Bullets (DE):**
- Für 〈Zielgruppe〉: 〈이 대시보드가 가능케 하는 결정/행동 한 줄〉
- Nächster Schritt: 〈다음 데이터셋 / 다음 구역 / 다음 지표로 확장〉
- Aufwand: gering — Kit ist wiederverwendbar (neuer Datensatz = gleicher Befehl)

**한국어 노트:**
- "예쁜 차트"가 아니라 **누가 무엇을 결정하는가**로 말한다.
- 확장성 = 킷의 강점. "Bevölkerung 다음엔 Sozialwohnungen, Kita, Verkehr — 코드 변경 0" 식.
- 요청·필요(예산·인력)가 있으면 여기서 한 줄. 없으면 생략.

---

## Slide 5 — Belastbarkeit / Ehrlichkeit

**Titel (DE):** Grenzen — ehrlich

**Bullets (DE):**
- **Automatischer Gate** vor Veröffentlichung: HART blockiert → **kein Dashboard**, exit 1.
  - HART: H1 leer · H2 Geisterspalte (100% fehlend) · H3 Duplikate · H4 Numerik-Typ
  - WEICH (Warnung): W1 Kandidat-PK nicht eindeutig · W2 Lücken >50% · W3 negative Werte
- **Kein Personenbezug**: nur Aggregate (Ortsbezirks-Ebene), keine Einzeldaten → Datenschutz.
- **Korrelation ≠ Kausalität**: Karte zeigt *wo*, nicht *warum*.
- **Stand & Quelle** transparent (Slide 2); Roh-CSV + Prüfbericht reproduzierbar.

**한국어 노트:**
- 이 슬라이드가 통계청 청중에게 **가장 점수 높은 곳**. 한계를 먼저 말하는 사람이 신뢰받는다.
- 게이트는 실제 동작: 불량 CSV(중복 + 완전결측 + 음수)는 HART/WEICH로 걸려 **발행 자체를 막고** exit 1. → "우리는 나쁜 데이터를 대시보드로 만들지 않는다"를 시연/언급.
- 인과 주장 절대 금지. "지도는 *어디*를 보여줄 뿐, *왜*는 아니다."
- 개인정보: 집계 단위만 — 개인 식별 불가.

---

## 3-Zielgruppen — je ein Satz (같은 결과, 청중별 한 문장)

발표 직전 청중을 보고 **하나만** 골라 Slide 4 첫 줄에 쓴다.

- **Öffentlichkeit (DE):** „So sehen Sie auf einen Blick, wie sich 〈Thema〉 in Ihrem Ortsbezirk zu den anderen verhält."
- **Politik (DE):** „Eine belastbare, quellengeprüfte Grundlage, um 〈Entscheidung/Mittelverteilung〉 nach Ortsbezirken zu begründen."
- **Fachbereich (DE):** „Ein reproduzierbarer Pipeline-Lauf mit Qualitäts-Gate — Rohdaten, Prüfbericht und Dashboard aus einem Befehl."

**한국어 노트:** Öffentlichkeit=쉽게·나와의 관련성. Politik=근거·배분 정당화. Fachbereich=재현성·품질·프로세스.

---

## Häufige Fehler — 흔한 실수 (체크리스트)

- [ ] **Zu viele Folien.** 5개면 충분. 슬라이드당 불릿 3개 이하.
- [ ] **Demo zu spät / zu lang erklärt.** 말 줄이고 화면. 라이브 1개 + 오프라인 백업.
- [ ] **Stand vergessen.** 데이터 기준시점 안 말하면 신뢰 깎임.
- [ ] **Kausalität behaupten.** "X 때문에 Y" 금지. 상관·분포까지만.
- [ ] **Lizenz erfunden.** 포털에 없으면 단정 말고 "im Portal angegeben".
- [ ] **Kein Backup.** WLAN 실패 대비 `--offline` 리허설 + 스크린샷.
- [ ] **Grenzen verschwiegen.** Slide 5를 빼면 감점. 한계=신뢰 신호.
- [ ] **Nur schöne Charts, kein Nutzen.** Slide 4에서 "누가 무엇을 결정하나"로 착지.
- [ ] **Zeit überzogen.** 리허설로 4:35 안에. 마지막 25초는 질문용.

---

*킷 위치: `projects/hackathon-kit/`. 자세한 실행법은 같은 폴더의 README / `make demo` 참고.*
