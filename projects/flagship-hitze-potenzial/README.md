# Flagship — Entsiegelungs-Potenzial in Hitzezonen (Mainz)

End-to-end Geo-Data-Pipeline auf **echten** deutschen Open-Data-Geodaten:
Welche versiegelten Nutzungsflaechen liegen **ohne kuehlende Gruen-Nachbarschaft**
und sind damit hitze-exponierte, vorrangige **Entsiegelungs-Kandidaten**?

`fetch` (Live-OGC-API) -> `analyze` (geopandas, EPSG:25832) -> `dashboard` (offline-HTML).

> **Zielstadt:** urspruenglich fuer Wiesbaden geplant. Wiesbaden stellt **keine**
> offene Hitze-/Klimazonen-Ebene bereit und die CKAN-API ist per WAF fuer Skripte
> gesperrt (live geprueft, s. Abschnitt **Repointing**). Deshalb auf **Mainz (RLP)**
> repointet — dort gibt es reale ALKIS-Nutzungsdaten als OGC-API. Die Pipeline ist
> stadt-agnostisch: nur BBox + Quelle tauschen.

---

## Ergebnis (Live-Lauf, reproduzierbar)

| Kennzahl | Wert |
|---|---|
| Rohdaten geladen (OGC-API-Features) | **11.422** (16 Kacheln, 0 Ueberlauf, dedupliziert ueber `gml_id`) |
| Nutzungsarten (ALKIS) | **21** (z. B. Wohnbauflaeche 2.331, Strassenverkehr 1.971, …) |
| Kandidaten (**versiegelt**) | **6.582** (23.019.209 m² = 2.301,9 ha) |
| Kuehlend/gruen (Referenz) | **2.488** (26.656.332 m² = 2.665,6 ha) |
| Kandidaten **mit Score > 0** | **3.714 / 6.582** |
| davon **ganz ohne** kuehlendes Gruen im 50-m-Puffer | **2.185** |
| Top-1-Kandidat | `Nutzung.593235` (Industrie- und Gewerbeflaeche, „Produktion"), Score **244.681** (252.144 m², Kuehl-Defizit 97,0 %) |

> Zahlen stammen aus einem echten Lauf (`out/metrics.json`, `out/fetch_log.json`,
> Abruf `2026-07-02T13:54+0200`). Sie aendern sich, wenn RLP die ALKIS-Fortfuehrung
> aktualisiert (Feld `timePosition`: 2010-09-20 bis 2026-06-10, 433 distinct Daten).

**Befund (ehrlich):** Es gibt in Mainz/Wiesbaden **keinen amtlichen Hitze-Layer**.
Statt eine Hitzekarte zu *erfinden*, leiten wir das Hitze-Signal ausschliesslich aus
**derselben realen Nutzungs-Ebene** ab: eine grosse versiegelte Flaeche **ohne**
kuehlendes Gruen in der Nachbarschaft ist planerisch hitze-exponiert. Das ist
transparent und faelschungssicher — es ist eine **Priorisierung**, keine
Temperatur- oder Abkuehlungs-Messung.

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

# offline erneut rechnen (ohne Netz, nutzt out/raw/nutzung.geojson)
.venv/bin/python run.py --skip-fetch
```

Erzeugte Artefakte in `out/`:
- `dashboard.html` — selbst-enthaltene Choropleth (kein CDN, offline lauffaehig)
- `kandidaten_priorisiert.geojson` — 3.714 priorisierte Flaechen (WGS84)
- `metrics.json` — Kennzahlen
- `fetch_log.json` — Herkunft, Abrufzeit, Kachel-/Feature-Zahlen, Nutzungsarten (Anti-Halluzination)
- `raw/nutzung.geojson` — rohe OGC-API-Antwort (Polygone, CRS84/WGS84)

Getestet mit: Python 3.14, geopandas 1.1.4, shapely 2.1.2, pyproj 3.7.2 (macOS/arm64).

---

## Datenquelle & Stand

| | |
|---|---|
| Portal | **geoportal.rlp.de** — OGC API - Features („WFS RP ALKIS Vereinfacht") |
| Datensatz | **ALKIS Tatsaechliche Nutzung** (Collection `ave:Nutzung`) |
| Basis | `https://www.geoportal.rlp.de/spatial-objects/519` |
| Attribute je Feature | `gml_id`, `oid`, `gid`, `nutzart`, `bez`, `timePosition` (Stand) |
| CRS Antwort | **CRS84 (EPSG:4326, lon/lat)** — OGC-Default; metrische Flaechen erst in `analyze.py` per pyproj nach EPSG:25832 |
| Stadtgebiet | BBox `(8.20, 49.95, 8.32, 50.03)`, 4×4-Kachelraster (Server ignoriert `startindex`/`crs`) |
| Stand | ALKIS-Fortfuehrung je Feature (`timePosition` 2010-2026); Datenabruf 2026-07-02 (siehe `fetch_log.json`) |
| Lizenz | siehe geoportal.rlp.de Nutzungsbedingungen (ALKIS/GeoBasis-DE, Datenlizenz Deutschland) |

Live geprueft (2026-07-02): eine einzelne Kachel liefert z. B. `numberMatched=1351`,
Polygone mit gefuellten `nutzart`/`bez`/`timePosition`. Der Server akzeptiert nur
diskrete `limit`-Werte (1, 5, 10, …, 4000).

---

## Repointing — warum Mainz statt Wiesbaden, und wie man umstellt

**Warum nicht Wiesbaden (ehrlich, live geprueft am 2026-07-02):**

- Wiesbaden hat **keine offene Hitze-/Klimazonen-Ebene** im piveau-Portal
  (`opendata.cloud.wiesbaden.de`), Suche nach „Hitze"/„Klima" → count=0.
- Die CKAN-API des Portals ist per **Web Application Firewall fuer Skripte
  gesperrt** — `GET /api/3/action/package_search` liefert `HTTP 403
  "Request blocked — Invalid signature"` (im Browser sichtbar, per Skript nicht).
- Der direkte GeoServer-WFS von Wiesbaden antwortete mit `404`.
- Wiesbaden liefert zwar **Ortsbezirks-Grenzen** (GeoJSON), aber kein
  Versiegelungs-/Hitze-Signal — fuer dieses Thema nicht ausreichend.

**Warum Mainz/RLP funktioniert:**

- Mainz liegt in **Rheinland-Pfalz**; RLP stellt **ALKIS „Tatsaechliche Nutzung"**
  landesweit als **OGC-API-Features** bereit (`spatial-objects/519`,
  Collection `ave:Nutzung`) — reale Polygone mit Nutzungsart, live abrufbar.
- Damit ersetzen wir den fehlenden Hitze-Layer durch ein **abgeleitetes,
  transparentes** Signal (versiegelt ohne kuehlende Nachbarschaft), ohne
  irgendetwas zu erfinden.

**Wie man auf eine andere Stadt/Quelle repointet:**

- *Andere RLP-Stadt* (z. B. Koblenz, Trier, Ludwigshafen): in `fetch.py` nur
  `MAINZ_BBOX` auf die neue Stadt-BBox setzen (lon/lat). `GRID` ggf. anpassen,
  falls eine Kachel den Server-Limit von 4000 uebersteigt (`overflow`-WARN im Log).
- *Anderes Bundesland mit offenem ALKIS-OGC-API*: `OGC_BASE` + `COLLECTION` in
  `fetch.py` tauschen; `analyze.py` klassifiziert ueber die `nutzart`-Werte
  (`VERSIEGELT_NUTZART` / `KUEHLEND_NUTZART`) — diese ggf. an das neue Nutzarten-
  Vokabular anpassen (Live-Inventar steht in `fetch_log.json → nutzarten_count`).
- *Falls eine Stadt einen echten Hitze-/Klimazonen-Layer hat*: diesen als zweiten
  Fetch ergaenzen und in `analyze.py` als Gewicht einsetzen — dann wird aus der
  Heuristik eine datengetriebene Ueberlagerung. Solange es den Layer nicht gibt,
  bleibt es bei der ehrlich markierten Nutzungs-Heuristik.

---

## Ehrlichkeitshinweise (oeffentliche Statistik)

- **Keine Kausalaussage.** Der Score ist eine *Priorisierungs-Heuristik*, keine
  Messung einer Abkuehlungs-Wirkung. Er sagt „hier zuerst pruefen", nicht „hier
  wird es X °C kuehler".
- **Kein erfundener Hitze-Layer.** Es gibt keine amtliche Hitzezone fuer
  Mainz/Wiesbaden; das Hitze-Signal ist **rein aus der Nutzung abgeleitet**
  (versiegelt ohne kuehlende Nachbarschaft), aus **derselben realen Ebene**.
- **Illustrative Parameter, klar markiert.** Klassifikation (versiegelt/kuehlend)
  und Nachbarschafts-Puffer (50 m) sind Planungsannahmen, **nicht** amtlich
  kalibriert. In Dashboard und `metrics.json` als *illustrativ* gekennzeichnet.
- **Herkunft & Stand** bei jedem Artefakt mitgefuehrt; Kachel-/Feature-Zahlen und
  `numberMatched` je Kachel protokolliert, damit keine Flaeche stillschweigend
  fehlt und nichts erfunden ist.
- **Geheimhaltung** ist hier nicht betroffen (Geodaten ohne Personenbezug, kein n<3).
- **Reproduzierbar & metrisch korrekt:** Flaechen in EPSG:25832 (Meter), Karte in
  EPSG:4326; CRS-Transformation ueber pyproj/geopandas.

---

## Methodik (Kurzform)

1. **fetch.py** — Collection `ave:Nutzung` live als GeoJSON (4×4-Kachelraster wegen
   fehlendem Offset-Paging, Dedup ueber `gml_id`, Retry/Backoff, Kachel-Zahlen geloggt).
2. **analyze.py** — geopandas in EPSG:25832:
   - Klassifikation ueber `nutzart` → `versiegelt` (Kandidaten) / `kuehlend` (Gruen) /
     `sonstige` (konservativ ausgeschlossen).
   - Gruenflaechen zu einer Geometrie verschmolzen (`union_all`).
   - Je Kandidat: metrische Flaeche + kuehlendes Gruen im **50-m-Puffer** (illustrativ).
   - `kuehl_defizit = 1 − min(1, gruen_naehe_m2 / flaeche_m2)`;
     `score = flaeche_m2 · kuehl_defizit`; nach Score sortiert, Rang vergeben.
   - Export nach WGS84 fuer die Karte.
3. **dashboard.py** — reines Inline-SVG-Choropleth + Top-10-Tabelle + Methodik-Box; keine externen Abhaengigkeiten.

---

## 5-Minuten-Pitch (3 Zielgruppen)

**(0:00–0:30) Aufhaenger, fuer alle:**
> „Staedte werden heisser. Wo entsiegeln wir zuerst? Diese Pipeline nimmt echte
> offene ALKIS-Nutzungsdaten aus Rheinland-Pfalz (Mainz) und priorisiert versiegelte
> Flaechen nach fehlender kuehlender Gruen-Nachbarschaft — vollautomatisch,
> reproduzierbar, offline demonstrierbar."

**(0:30–2:00) Fach-Publikum / Jury (Data/Geo):**
- Quelle: geoportal.rlp.de OGC-API, Collection `ave:Nutzung`, CRS84 → EPSG:25832.
- 11.422 Features live geladen (16 Kacheln, 0 Ueberlauf); geopandas-Overlay + Puffer in Metern.
- Score = Flaeche × Kuehl-Defizit; 3.714/6.582 Kandidaten mit Score, 2.185 ganz ohne Gruen in 50 m.
- Ehrlich: kein amtlicher Hitze-Layer → Signal aus der Nutzung abgeleitet, nicht erfunden.

**(2:00–3:30) Verwaltung / Fachamt (Entscheider):**
- Ergebnis ist eine **Rangliste konkreter Flaechen** (mit ID, Nutzungsart, Groesse, Score) plus Karte.
- Direkt anschlussfaehig an Massnahmenplanung; Parameter (Klassifikation, Puffer) transparent
  und in wenigen Zeilen aenderbar.
- Grenzen klar benannt: Priorisierung, keine Wirkungsprognose.

**(3:30–4:30) Nicht-technisch / Buerger:innen:**
- „Rote Flaechen = grosse versiegelte Flaechen mit wenig Gruen ringsum. Dort lohnt
  sich Aufbrechen von Asphalt am ehesten." Karte zeigt es auf einen Blick.

**(4:30–5:00) Ausblick:** DWD-Lufttemperatur (Hessen/RLP-Stationen, Tropennaechte)
als Zusatz-Gewicht; weitere Staedte per gleicher Pipeline (nur BBox/Quelle tauschen);
Kosten-/Flaechen-Priorisierung; echter Hitze-Layer, sobald eine Kommune ihn offen bereitstellt.

---

## Dateien

```
flagship-hitze-potenzial/
├── fetch.py       # Live-OGC-API (Mainz ALKIS Nutzung) -> out/raw/nutzung.geojson + fetch_log.json
├── analyze.py     # geopandas Priorisierung -> kandidaten_priorisiert.geojson + metrics.json
├── dashboard.py   # offline-HTML Choropleth -> dashboard.html
├── run.py         # Ein-Klick-Pipeline (--skip-fetch moeglich)
├── README.md
└── out/           # erzeugte Artefakte (nicht versioniert)
```
