# Demo-Checkliste — kurz vor der Präsentation

> Direkt vor dem Live-Demo Punkt für Punkt abhaken.
> 독일어 = 발표장에서 그대로 쓸 실무 항목 / 한국어 = 나를 위한 주석.
> Grundsatz: Lieber ehrlich „offline / gerundet" zeigen als eine Zahl erfinden.

---

## 1. Technik läuft — auch ohne Netz

- [ ] **Offline-Fallback getestet:** `python run.py --offline` läuft sauber durch (fetch → clean → validate → analyze → dashboard).
  - 한국어: 무대에서 Wi-Fi 끊겨도 되는지 미리 확인. 번들 샘플로 end-to-end 통과해야 함.
- [ ] **Dashboard öffnet sich:** `out/dashboard.html` lädt im Browser, Balken + Tabelle sind sichtbar.
  - 한국어: 자체완결 HTML(외부 의존 0). USB에 담아도 열림.
- [ ] **Serve-Weg bereit:** `python3 -m http.server -d out` (oder `make serve`, Port 8000) → `dashboard.html` erreichbar.
  - 한국어: 파일 직접 열기 안 되면 로컬 서버로. 둘 중 하나는 반드시 됨.
- [ ] **Ohne Internet bewiesen:** WLAN aus, dann `python run.py --offline` erneut → geht trotzdem.
  - 한국어: 진짜로 랜선/Wi-Fi 끄고 한 번 리허설. „됩니다" 대신 실제로 봤다.

## 2. Herkunft & Stand sichtbar

- [ ] **Quelle steht im Dashboard:** Zeile „Quelle: …" ist gefüllt (nicht „—").
  - 한국어: dashboard `.sub`에 출처 URL/소스 표시됨. 빈 값이면 meta 확인.
- [ ] **Offline-Kennzeichnung ehrlich:** Bei Sample-Daten erscheint „⚠ Offline-Sample" im Dashboard.
  - 한국어: 오프라인 폴백이면 배지가 뜬다. 라이브인 척하지 않기.
- [ ] **Stand/Datum genannt:** Titel bzw. Ansage macht klar, aus welchem Zeitraum die Daten stammen.
  - 한국어: „Juli 2025" 식으로 Stand를 말/화면에 명시. 오래된 데이터를 최신처럼 X.

## 3. Datenehrlichkeit (Statistik-Disziplin)

- [ ] **Gate respektiert:** Bei HART-Befund kein Dashboard erzwingen; `--allow-dirty` nur bewusst und angesagt.
  - 한국어: HART면 발행 안 함(exit 1)이 기본. 억지로 우회하면 청중에 알린다.
- [ ] **Geheimhaltung n<3:** Keine Einzelfälle offenlegen, bei denen Fallzahlen zu klein sind.
  - 한국어: 셀 빈도 너무 작으면(소수 사례 식별 위험) 공개 금지. 공공통계 기본.
- [ ] **Rundung ausgewiesen:** Gerundete Werte als gerundet kennzeichnen, nicht als exakt verkaufen.
  - 한국어: 반올림한 수치는 „gerundet"라고. 정밀도 과장 X.
- [ ] **Interpretation getrennt:** „Werte wie Quelle; Interpretation eigenverantwortlich" — Aussage von Rohzahl trennen.
  - 한국어: 원자료 ≠ 내 해석. 결론은 내 책임임을 분명히.

## 4. Hardware & Backup

- [ ] **Laptop geladen** + Netzteil dabei.
  - 한국어: 충전 100% + 어댑터. 발표 중 방전 방지.
- [ ] **HDMI/Adapter getestet:** An echtem Beamer/Monitor vorher angeschlossen.
  - 한국어: USB-C ↔ HDMI 변환기 실제 화면에 연결해 봄.
- [ ] **Backup: Screenshots** des fertigen Dashboards (Balken, Tabelle, ggf. Karte).
  - 한국어: 데모 깨져도 보여줄 정지 화면. 최악의 경우 대비.
- [ ] **Backup: PDF** des Dashboards (Print → PDF) auf Desktop + USB.
  - 한국어: HTML을 PDF로 인쇄해 두 곳에 저장. 노트북·USB 이중화.
- [ ] **USB-Stick** mit `out/` (HTML + Screenshots + PDF) griffbereit.
  - 한국어: 완전 오프라인 백업. 남의 노트북에서도 열림.

---

**Letzter Blick (30 Sek.):** Netz aus → `python run.py --offline` → `out/dashboard.html` offen → Quelle + Stand sichtbar → Backup-PDF griffbereit. Los. 🎤
