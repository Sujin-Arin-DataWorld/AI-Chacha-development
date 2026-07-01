# Bereinigte Datentabelle + Methodik (Fachbereich)

| ID | Ortsbezirk | Kaufkraft/EW (€) | vs. Stadt-Ø | Einwohner |
|---|---|---:|---:|---:|
| 01 | Mitte | 35,775 | +2,671 | 20,000 |
| 05 | Südost | 38,000 | +4,896 | 17,000 |
| 08 | Westend/Bleichstraße | 28,000 | -5,104 | 17,000 |
| 14 | Biebrich | 30,000 | -3,104 | 39,000 |
| 19 | Sonnenberg | 42,000 | +8,896 | 8,000 |

**Methodik:**
- Ingest: CSV `;`-getrennt, dezimal `,`, Tausenderpunkt entfernt (parse_de), `ortsbezirk_id` als Text.
- Validierung: pandera (Pflichtfelder, PK-Eindeutigkeit, FK gegen Geo-Referenz, Wertebereiche, `strict`). Nur bei Bestehen weiter.
- Stadt-Ø: **einwohnergewichtet** (Σ kaufkraft·einwohner / Σ einwohner) = 33,104 €.
- Quelle/Stand: opendata.cloud.wiesbaden.de (CC BY 4.0) / 2026-04-20. Werte illustrativ.
