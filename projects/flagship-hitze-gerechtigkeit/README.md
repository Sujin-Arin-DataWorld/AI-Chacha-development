# 🔥 HitzeGerechtigkeit — Hitze × soziale Verwundbarkeit (Herne, NRW)

> **Flagship-Geo-Projekt** des python-sql-trainer. End-to-end aus **drei echten
> Open-Data-Quellen** → bivariate Karte, die zeigt, **wo** Hitzebelastung auf
> **soziale Verwundbarkeit** (Ältere 65+) trifft. Ein Befehl, ein self-contained
> HTML-Dashboard, volle Quellen-/Stand-Angabe.
>
> **Übungsprojekt** (civic-tech, Vorbereitung amtliche Statistik). Keine
> Kausalaussage, relative Normwerte, Verteilung Älterer *illustrativ* — s. unten.

---

## Was es tut (한 줄)

„Welche Stadtbezirke sollten bei der **Hitzeanpassung** Priorität bekommen?" —
Verschneidet reale **Hitzezonen** mit der **Altersstruktur** und rankt die
Bezirke nach einem einstellbaren **Gerechtigkeits-Index (GRE = w·EXP + (1−w)·VUL)**.

**Ergebnis (Lauf 2026-07-02, Herne):** Von 4 Stadtbezirken sind **Wanne** und
**Herne-Mitte** die Priorität — hohe Hitze *und* hoher Anteil betroffener Älterer
(bivariat 3-3 / 2-2). Sodingen (viel Grün, peripher) am wenigsten belastet.

---

## Datenquellen (alle **live** am 2026-07-02 geprüft)

| Layer | Quelle | Was | Stand |
|---|---|---|---|
| **Grenzen** | OpenStreetMap via Overpass | 4 Stadtbezirke (admin_level=9) | OSM live |
| **Hitze-Exposition** | Stadt Herne, GeoServer **WFS** — Klimafolgenanpassungskonzept 2019 | `zone1` sehr hohe Hitze (4357), `zone2` Hitze (6229), `zone4` Grün/Kühlung (3982) | Konzept 2019 |
| **Verwundbarkeit** | **Eurostat** `demo_r_pjangrp3`, `geo=DEA56` (Herne NUTS3) | 65+ Anteil = **25,0 %** (314.167 EW · 78.569 65+) | 2025, updated 2026-06-11 |

Kontrollzahl: Summe der Bezirksflächen = **51,4 km²** — reale Fläche Herne = 51,42 km²
(unabhängige Bestätigung von Geometrie + CRS-Projektion).

---

## Warum Herne — und nicht Wiesbaden/Mainz? (Datenlücke, ehrlich)

Es lag nahe, dieses Flagship auf **Wiesbaden** (oder **Mainz/RLP**) umzustellen.
Der Versuch wurde **live geprüft** (Netz-Proben 2026-07-02, unabhängig erneut
bestätigt) und **bewusst nicht erzwungen** — die tragende Schicht dieses Projekts,
die **Hitze-Exposition** (kleinräumige Hitzezonen *innerhalb* der Stadt), hat für
keine der beiden Städte ein reales offenes Äquivalent:

| Schicht | Wiesbaden | Mainz / RLP | Herne (genutzt) |
|---|---|---|---|
| Grenzen (Ortsbezirke) | erreichbar (Overpass `admin_level=9`: **26** Ortsbezirke, live geprüft: Mitte, Westend/Bleichstraße, …) | erreichbar | **live** (4 Bezirke) |
| **Hitze-Exposition** | **keine** — Portal-Datensatzsuche (`.../api/hub/search/search?filter=dataset`) liefert für `Hitze`, `Hitzebelastung`, `Klima`, `Wärme` jeweils **count = 0** (HTTP 200, kein WAF nötig). Ein direkter Wiesbaden-GeoServer-WFS ist **nicht erreichbar** (`geoportal.wiesbaden.de` → HTTP 404, `geodaten.wiesbaden.de` → DNS n/a) | **keine** — RLP OGC-API `spatial-objects/519/collections` liefert nur **3 ALKIS-Kataster-Collections** (`Flurstueck`, `GebaeudeBauwerk`, `Nutzung`), keine Hitzezonen | **WFS live** (zone1=4357 · zone2=6229 · zone4=3982) |
| Verwundbarkeit (65+) | Eurostat NUTS3 vorhanden | Eurostat `DEB35` (Mainz) **live geprüft, OK** (TOTAL + Altersbänder vorhanden) | Eurostat `DEA56` — live (25,0 %) |

> **Präzisierung zur Wiesbaden-Portalsuche (§0):** Die generische Suche
> `.../search/search?q=Klima` (ohne `filter=dataset`) liefert scheinbar „10 Treffer",
> das sind aber **EU-Vokabular-Konzepte** (z. B. „Directorate-General for Climate
> Action"), **keine Wiesbaden-Datensätze**. Erst `filter=dataset` zeigt die reale
> Datensatzzahl — und die ist für alle Hitze-/Klima-Begriffe **0**. Der einzige
> Ortsbezirks-Datensatz („Ortsbezirke in Wiesbaden") hat zudem nur eine
> **CSV**-Distribution (keine GeoJSON-Geometrie), weshalb der Repoint für Grenzen
> ohnehin über **Overpass** liefe.

**Fazit (§0 — keine erfundenen Quellen):** Für Wiesbaden/Mainz ließen sich Grenzen
und 65+ real umstellen, aber **die eigentliche Hitze-Schicht nicht**. DWD-Tages­klima
(erreichbar, **575** Stationen `kl/recent`, heute geprüft) ist ein
**Stations-Zeitreihen-Proxy** (Punkt, Tropennächte), **kein** kleinräumiges
Hitze-*Polygon* — es als Flächen-Hitzesignal auszugeben würde genau die räumliche
Aussage **fabrizieren**, auf der die Karte beruht.
Deshalb bleibt das Flagship bei **Herne**, wo alle drei Schichten **echt und live**
sind (`python run.py --refresh` am 2026-07-02 erneut end-to-end bestätigt: Overpass
**4 Bezirke** (Wanne, Eickel, Sodingen, Herne-Mitte), WFS **4357/6229/3982** Features,
Eurostat **25,01 %**; Dashboard mit 4 Bezirk-Polygonen neu erzeugt).

### Umstellen auf eine andere Stadt (Repoint-Rezept)

Sobald eine Stadt **eine reale, offene Hitzezonen-Schicht** (WFS/OGC-API/GeoJSON)
veröffentlicht, ist der Umbau lokal auf `fetch.py` begrenzt — Analyse/Dashboard sind
stadt-agnostisch:

1. **Grenzen** — in `fetch_bezirke()` die Overpass-Query anpassen:
   `area["name"="Herne"]["admin_level"="6"]` → Zielstadt; ggf. `admin_level` der
   Ortsbezirke prüfen (Wiesbaden nutzt ebenfalls `9`).
2. **Hitze** — `HERNE_WFS` + `HITZE_LAYERS` auf den neuen Dienst zeigen (Rollen­abbildung
   `heat_very_high` / `heat` / `cooling` beibehalten; liefert der Dienst nur *eine*
   Hitzeklasse, `zone2`/`zone4` leer lassen — `analyze.py` verträgt fehlende Rollen).
   Für eine **OGC-API**-Quelle statt WFS den Kit-Connector nutzen:
   `projects/hackathon-kit/connectors/ogc_features.py` (`get_items(base=…, collection=…)`).
3. **Verwundbarkeit** — `HERNE_NUTS3` auf den NUTS3-Code der Stadt setzen
   (Mainz = `DEB35`, live geprüft). Rest von `fetch_population()` bleibt gleich.
4. Labels/Stand in `analyze.py` (`"city": "Herne (NRW)"`) und dieser README-Tabelle
   nachziehen. `python run.py --refresh` → Erfolg, wenn `n_bezirke` Polygone im
   Dashboard erscheinen.

> Bis dahin gilt: **Werte illustrativ**, **Quelle + Stand** ausgewiesen, **keine
> Kausalaussage** — s. Abschnitt *Ehrlichkeit* unten.

---

## Ausführen

```bash
cd projects/flagship-hitze-gerechtigkeit
python3 -m venv .venv && source .venv/bin/activate
pip install geopandas shapely pyproj requests

python run.py            # fetch (Cache) → analyze → dashboard
python run.py --refresh  # Quellen neu aus dem Netz laden
python run.py --w-exp 0.7  # Priorisierung stärker auf Hitze

open out/dashboard.html  # self-contained, funktioniert offline
```

Einzelschritte:
```bash
python fetch.py --refresh   # nur Quellen holen (+ Zeilen/Feature-Zahlen loggen)
python analyze.py           # nur Analyse (geopandas, EPSG:4326↔25832)
python dashboard.py         # nur HTML aus out/*.json + out/bezirke.geojson
```

**Artefakte** (`out/`):
- `analysis.json` — Bezirks-Indizes, bivariate Klassen, Gewichte, Quellen, Methodennotizen
- `bezirke.geojson` — Grenzen + Metriken als Properties (EPSG:4326)
- `dashboard.html` — bivariate Karte (inline SVG) + Gewichts-Regler + Legende + Quellen

---

## Pipeline

```
fetch.py     Overpass (Bezirke) · Herne WFS (Hitze zone1/2/4) · Eurostat (65+)
                │  (defensiv: Timeout, Backoff, Overpass-Mirror-Fallback)
                ▼
analyze.py   geopandas: 4326→25832, zonal join (Fläche je Bezirk × Hitze/Kühlung),
             EXP = minmax(sev·Hitze − w_cool·Kühlung), VUL = minmax(65+-Dichte),
             GRE = w·EXP + (1−w)·VUL, bivariate 3×3-Klassen (terciles)
                │
                ▼
dashboard.py self-contained HTML: SVG-Choropleth + Regler (Client-JS re-rankt GRE)
```

Geteilt mit `hitze-potenzial` / `zonal-join`: der **zonal-join-Kern** (Bezirk ×
Flächen-Verschneidung, CRS-Handling) und das **self-contained-Dashboard-Muster**.

---

## Pitch — 5 Minuten (Gerüst)

**Slide 1 — Problem (45 s).** Hitzewellen treffen nicht alle gleich. Ältere sind
verwundbarer. Wo überlagern sich beide? → Anpassungsmittel gezielt einsetzen.

**Slide 2 — Daten (45 s).** Drei offene Quellen, live geprüft, mit Stand
(Tabelle oben). „Grenzen OSM, Hitze Stadt Herne 2019, Alter Eurostat 2025."

**Slide 3 — Methode (60 s).** Verschneidung in EPSG:25832 (Flächen in m²),
zwei normalisierte Indizes, bivariate 3×3-Karte. „Kontrollzahl 51,4 km² = reale
Stadtfläche — die Geometrie stimmt."

**Slide 4 — Demo (90 s).** Karte zeigen → dunkelrote Bezirke = Priorität.
Regler ziehen → Rangfolge ändert sich, Politik kann Gewichtung begründen.

**Slide 5 — Grenzen & Ehrlichkeit (60 s).** *Relative* Normwerte (kein absolutes
Risiko). 65+ ist ein **stadtweiter** Eurostat-Wert; die Bezirksverteilung ist
**illustrativ** (Modell nach Wohn-Hitzefläche). Hitzezonen Stand 2019. **Keine
Kausalaussage.** → „Grenzen offen nennen = Vertrauen."

### 3 Zielgruppen — je ein Satz (같은 결과, 청중별 한 문장)

- **Öffentlichkeit:** „So sehen Sie auf einen Blick, welche Stadtteile bei Hitze
  am stärksten belastet *und* verwundbar sind."
- **Politik:** „Eine quellengeprüfte Grundlage, um Mittel für Kühlung, Trinkbrunnen
  und Begrünung nach Bezirken zu priorisieren — mit einstellbarer Gewichtung."
- **Fachbereich:** „Ein reproduzierbarer Pipeline-Lauf (`python run.py --refresh`)
  aus drei Open-Data-APIs, mit CRS-korrektem zonal join und Methodennotizen."

**한국어 노트:** Öffentlichkeit=관련성·직관. Politik=우선순위·배분 근거. Fachbereich=재현성·CRS·방법.

---

## Ehrlichkeit (amtliche Statistik)

- **EXP/VUL sind relative min-max-Normwerte** (Vergleich *innerhalb* Herne),
  keine absoluten Risiken oder Prozentzahlen.
- **65+ ist ein stadtweiter NUTS3-Einzelwert** (Eurostat liefert keine
  sub-städtische Geometrie). Die Verteilung auf Bezirke nach Wohn-Hitzefläche ist
  **ILLUSTRATIV/Modell** — im Dashboard und in `analysis.json` gekennzeichnet.
- **Hitzezonen: Konzeptstand 2019.** **Keine Kausalaussage** — die Karte zeigt
  *wo*, nicht *warum*. Aggregatebene, keine Personendaten (kein Geheimhaltungsproblem).
- **Lizenzen** wie in den Portalen angegeben; nicht erfunden.

---

## Dateien

```
fetch.py        3 Quellen holen (stdlib urllib, defensiv), Cache in data/cache/
analyze.py      geopandas zonal join + Indizes + bivariate Klassen  → out/analysis.json, out/bezirke.geojson
dashboard.py    self-contained HTML (inline SVG, 0 externe Abhängigkeiten) → out/dashboard.html
run.py          Ein-Kommando-Orchestrierung fetch → analyze → dashboard
```
