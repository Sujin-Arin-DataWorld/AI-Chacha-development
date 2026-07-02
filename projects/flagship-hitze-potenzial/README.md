# Flagship — Entsiegelungs-Potenzial in Hitzezonen (Herne)

End-to-end Geo-Data-Pipeline auf **echten** deutschen Open-Data-Geodaten:
Welche versiegelten Verkehrsflaechen liegen in oder nahe an staedtischen
**Hitzebelastungs-Zonen** und sind damit vorrangige **Entsiegelungs-Kandidaten**?

`fetch` (Live-WFS) -> `analyze` (geopandas, EPSG:25832) -> `dashboard` (offline-HTML).

---

## Ergebnis (Live-Lauf, reproduzierbar)

| Kennzahl | Wert |
|---|---|
| Rohdaten geladen (WFS-Features) | **10.955** (zone1 4.357 · zone2 6.229 · verkehrsflaechen 369) |
| Entsiegelungs-Kandidaten (Verkehrsflaechen) | **369** (5.762.064 m² = 576,2 ha) |
| davon in **25 m Naehe** einer Hitzezone | **290 / 369** |
| direkte Ueberlappung Verkehrsflaeche × Hitzezone | 19.515 m² (gering — s. Befund) |
| Naehe-Flaeche zu Hitzezonen gesamt | 7.472.278 m² |
| Top-1-Kandidat | `verkehrsflaechen.1108`, Score 770.163 |

> Zahlen stammen aus einem echten Lauf (`out/metrics.json`, `out/fetch_log.json`,
> Abruf `2026-07-02T09:11+0200`). Sie aendern sich, wenn die Stadt Herne den WFS aktualisiert.

**Befund (ehrlich):** Hitzezonen (v. a. dichte Bebauung) und Verkehrsflaechen
(Strassen/Plaetze) sind raeumlich weitgehend *komplementaer* — die direkte
Ueberlappung ist deshalb gering. Planungsrelevant ist die **Nachbarschaft**:
eine versiegelte Flaeche neben einer Hitzezone heizt diese mit auf. Der Score
basiert daher auf einem Nachbarschafts-Puffer (25 m, illustrativ), nicht nur
auf der Schnittflaeche.

---

## Ausfuehren (2 Minuten)

```bash
cd projects/flagship-hitze-potenzial

# einmalig: venv + Geo-Stack
python3 -m venv .venv
.venv/bin/pip install geopandas shapely pyproj requests

# alles auf einmal (fetch -> analyze -> dashboard)
.venv/bin/python run.py

# Ergebnis oeffnen
open out/dashboard.html          # macOS

# offline erneut rechnen (ohne Netz, nutzt out/raw/*)
.venv/bin/python run.py --skip-fetch
```

Erzeugte Artefakte in `out/`:
- `dashboard.html` — selbst-enthaltene Choropleth (kein CDN, offline lauffaehig)
- `kandidaten_priorisiert.geojson` — 290 priorisierte Flaechen (WGS84)
- `metrics.json` — Kennzahlen
- `fetch_log.json` — Herkunft, Abrufzeit, Feature-Zahlen (Anti-Halluzination)
- `raw/` — rohe WFS-GeoJSONs (EPSG:25832)

Getestet mit: Python 3.14, geopandas 1.1, shapely 2.1, pyproj 3.7 (macOS/arm64).

---

## Datenquelle & Stand

| | |
|---|---|
| Portal | GovData.de (CKAN) → GeoServer **Stadt Herne** (NRW) |
| Datensatz | **Klimafolgenanpassungskonzept (2019)** |
| WFS-Basis | `https://geodaten.herne.de/geoserver/klima/klimaanpassung` |
| Layer | `zone1` (sehr hohe Hitzebelastung), `zone2` (Hitzebelastung), `verkehrsflaechen` (versiegelt) |
| CRS Rohdaten | **EPSG:25832** (ETRS89 / UTM 32N) — angefragt per `SRSNAME` |
| Stand | Konzept 2019; Datenabruf am 2026-07-02 (siehe `fetch_log.json`) |
| Lizenz | siehe GovData-Datensatzseite (Datenlizenz Deutschland / GeoServer Stadt Herne) |

Auffindbar ueber GovData CKAN, z. B.:
`https://www.govdata.de/ckan/api/3/action/package_search?q=Klimafolgenanpassungskonzept%20Zone`

---

## Ehrlichkeitshinweise (oeffentliche Statistik)

- **Keine Kausalaussage.** Der Score ist eine *Priorisierungs-Heuristik*, keine
  Messung einer Abkuehlungs-Wirkung. Er sagt "hier zuerst pruefen", nicht "hier
  wird es X °C kuehler".
- **Illustrative Parameter, klar markiert.** Gewichte (Zone 1 = 1,0, Zone 2 = 0,5)
  und Nachbarschafts-Puffer (25 m) sind Planungsannahmen, **nicht** amtlich
  kalibriert. Im Dashboard und in `metrics.json` als *illustrativ* gekennzeichnet.
- **Herkunft & Stand** bei jedem Artefakt mitgefuehrt; Feature-Zahlen protokolliert,
  damit nichts erfunden ist.
- **Geheimhaltung** ist hier nicht betroffen (Geodaten ohne Personenbezug, kein n<3).
- **Reproduzierbar & metrisch korrekt:** Flaechen in EPSG:25832 (Meter), Karte in
  EPSG:4326; CRS-Transformation ueber pyproj/geopandas.

---

## Methodik (Kurzform)

1. **fetch.py** — drei WFS-Layer live als GeoJSON (mit Retry/Backoff), Feature-Zahlen geloggt.
2. **analyze.py** — geopandas in EPSG:25832:
   - Verkehrsflaechen = Kandidaten, `flaeche_m2` = metrische Flaeche.
   - Hitzezonen 1/2 je zu einer Geometrie verschmolzen (`union_all`).
   - direkte Ueberlappung (Schnittflaeche) **und** Nachbarschaft (25-m-Puffer × Zone).
   - `score = naehe_zone1 · 1,0 + naehe_zone2 · 0,5`; nach Score sortiert, Rang vergeben.
   - Export nach WGS84 fuer die Karte.
3. **dashboard.py** — reines Inline-SVG-Choropleth + Top-10-Tabelle + Methodik-Box; keine externen Abhaengigkeiten.

---

## 5-Minuten-Pitch (3 Zielgruppen)

**(0:00–0:30) Aufhaenger, fuer alle:**
> "Staedte werden heisser. Wo entsiegeln wir zuerst? Diese Pipeline nimmt echte
> offene Klima- und Flaechendaten der Stadt Herne und priorisiert versiegelte
> Flaechen nach ihrer Naehe zu Hitzebelastungs-Zonen — vollautomatisch,
> reproduzierbar, offline demonstrierbar."

**(0:30–2:00) Fach-Publikum / Jury (Data/Geo):**
- Quelle: GovData → WFS Herne, `Klimafolgenanpassungskonzept 2019`, EPSG:25832.
- 10.955 Features live geladen; geopandas-Overlay + Puffer-Analyse in Metern.
- Score = gewichtete Naehe-Flaeche; 290/369 Kandidaten in 25 m Naehe.
- Ehrlich: direkte Ueberlappung ist gering → Nachbarschafts-Metrik statt reinem Schnitt.

**(2:00–3:30) Verwaltung / Fachamt (Entscheider):**
- Ergebnis ist eine **Rangliste konkreter Flaechen** (mit ID, Groesse, Score) plus Karte.
- Direkt anschlussfaehig an Massnahmenplanung; Parameter (Gewichte, Puffer) transparent
  und in einer Zeile aenderbar.
- Grenzen klar benannt: Priorisierung, keine Wirkungsprognose.

**(3:30–4:30) Nicht-technisch / Buerger:innen:**
- "Rote Flaechen = dort lohnt sich Aufbrechen von Asphalt am ehesten, weil es
  gleich nebenan besonders heiss ist." Karte zeigt es auf einen Blick.

**(4:30–5:00) Ausblick:** DWD-Lufttemperatur als Zusatz-Gewicht; weitere Staedte
per gleicher Pipeline (nur WFS-URL tauschen); Kosten-/Flaechen-Priorisierung.

---

## Dateien

```
flagship-hitze-potenzial/
├── fetch.py       # Live-WFS -> out/raw/*.geojson + fetch_log.json
├── analyze.py     # geopandas Priorisierung -> kandidaten_priorisiert.geojson + metrics.json
├── dashboard.py   # offline-HTML Choropleth -> dashboard.html
├── run.py         # Ein-Klick-Pipeline (--skip-fetch moeglich)
├── README.md
└── out/           # erzeugte Artefakte (nicht versioniert)
```
