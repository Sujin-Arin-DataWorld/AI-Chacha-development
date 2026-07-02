# Flagship: Zuständigkeitsfinder + Erreichbarkeit (Wiesbaden)

> **Wirklich laufendes** Geo-Miniprojekt: aus echten OpenStreetMap-Daten (via Overpass)
> baut die Pipeline eine Adresse→Zuständigkeit-Zuordnung (point-in-polygon) und eine
> Fußweg-Erreichbarkeits-Analyse je Ortsbezirk — Ergebnis ist ein **selbst-enthaltenes,
> offline lauffähiges HTML-Dashboard** (Choropleth + Behörden-Lookup, externe Deps 0).
>
> Leitfrage: *„In welchem Ortsbezirk liegt eine Adresse — und wie gut sind Behörden dort
> zu Fuß erreichbar?"*

한국어 한 줄: Wiesbaden Ortsbezirk 경계(폴리곤) + 관청(포인트)을 OSM에서 받아, point-in-polygon으로 관할 매핑하고 도보권 버퍼로 구역별 커버리지 갭을 지도+룩업으로 보여주는 end-to-end 실행 프로젝트.

---

## 실행 (Ausführen)

```bash
python3 -m venv .venv
./.venv/bin/python -m pip install geopandas shapely pyproj requests

# 한방 파이프라인 (fetch → analyze → dashboard):
./.venv/bin/python run.py                 # 실데이터를 Overpass에서 받아 out/dashboard.html 생성
./.venv/bin/python run.py --walk-m 1200   # 도보 반경 바꿔서
./.venv/bin/python run.py --skip-fetch    # 네트워크 없이(또는 429), 기존 out/*.geojson 재사용

# 개별 단계:
./.venv/bin/python fetch.py               # OSM → out/ortsbezirke.geojson, out/behoerden.geojson
./.venv/bin/python analyze.py --walk-m 800  # 공간분석 → out/deckung.geojson 등
./.venv/bin/python dashboard.py           # out/dashboard.html

# 결과 보기:
open out/dashboard.html                   # 브라우저에서 열림 (인터넷 불필요)
```

---

## 검증된 출력 (로컬 실행 결과 — 2026-07-02, echte Netzabfrage)

```
[fetch]  Ortsbezirk-Grenzen für Wiesbaden (Overpass admin_level=9) … → 26 Ortsbezirke
[fetch]  Behörden für Wiesbaden (townhall/government)             … → 62 Behörden
[analyze] Zuständigkeit: 62/62 Behörden einem Ortsbezirk zugeordnet (point-in-polygon)
[analyze] Erreichbarkeit: Fußweg-Puffer 800 m (illustrativ) → abgedeckte Fläche ≈ 44.33 km²
[analyze] Deckung: Stadtfläche ≈ 203.8 km², flächengewichteter Fußweg-Deckungsgrad ≈ 21.6 %
[analyze] Lücken (<50 % im Fußweg): 22 Ortsbezirke
[analyze] ohne eigene Behörde: 10 Ortsbezirke
✓ out/dashboard.html  (94.684 B)
```

Plausibilitäts-Check (Grounding): Summe der 26 Ortsbezirks-Flächen = **203,8 km²** —
das entspricht der realen Fläche der Stadt Wiesbaden (~204 km²). Bestätigt, dass die
Polygon-Rekonstruktion aus den OSM-Relationen korrekt ist. Alle 26 Polygone `is_valid`.

---

## 구성 (Aufbau)

| Datei | Rolle |
|---|---|
| `fetch.py` | **Overpass-Connector** (stdlib only): `area(admin_level=6, Wiesbaden)` → `relation(admin_level=9)` `out geom;` → member-ways zu Polygonringen stitchen; Behörden `out center tags;`. Backoff-Retry gegen 429/504. → `out/*.geojson` + `fetch_meta.json` (Quelle·Stand) |
| `analyze.py` | **geopandas/shapely**: (1) point-in-polygon `sjoin` Behörde→Ortsbezirk, (2) Fußweg-Puffer (EPSG:25832, metrisch), (3) Deckungsgrad je Ortsbezirk (∩ Puffer-Union / Fläche). CRS 4326↔25832 via pyproj. |
| `dashboard.py` | **selbst-enthaltenes HTML** (externe Deps 0): Inline-SVG-Choropleth (equirectangular), Behörden-Punkte, Puffer-Overlay, Klick-Lookup Ortsbezirk→Behörden. |
| `run.py` | Ein-Kommando-Pipeline `fetch → analyze → dashboard` + Kurzbilanz. `--skip-fetch` für offline. |
| `out/` | Artefakte: `ortsbezirke.geojson`, `behoerden.geojson`, `zustaendigkeit.geojson`, `erreichbarkeit.geojson`, `deckung.geojson`, `*_meta.json`, `dashboard.html`. |

### Methodik in einem Absatz
Die Ortsbezirks-**Grenzen** kommen als OSM-Boundary-Relationen (`admin_level=9`),
räumlich auf die Stadtfläche (`admin_level=6`) gefiltert, damit Nachbargemeinden
ausgeschlossen sind. Aus den `outer`/`inner` member-ways werden geschlossene Ringe
zusammengesetzt (kein GDAL — reines Vektor-Stitching). **Behörden** kommen als
`amenity=townhall | office=government | office=administrative`. Jeder Behörden-Punkt
wird per `within`-Join genau einem Ortsbezirk zugeordnet. Für Meter-korrekte Puffer und
Flächen wird nach **EPSG:25832** (ETRS89/UTM 32N) projiziert; das Web-GeoJSON bleibt
EPSG:4326.

---

## Ehrlichkeit / Grenzen (§ öffentliche Statistik)

- **Quelle & Stand:** OpenStreetMap contributors (ODbL), via Overpass API; Stand =
  `osm3s.timestamp_osm_base` (im Dashboard & `*_meta.json` ausgewiesen).
- **illustrativ:** Der Fußweg-Puffer ist eine **Luftlinie** (800 m ≈ 10 min), **kein
  Straßennetz-Routing** — er **überschätzt** die reale Erreichbarkeit. Im Dashboard als
  `illustrativ` markiert.
- **Kein amtliches Verzeichnis:** OSM ist crowdsourced → keine Vollständigkeits-/
  Aktualitätsgarantie. Die Behörden-Liste ist keine offizielle Zuständigkeitsauskunft.
  (Für Produktion: gegen amtliche Verwaltungsgrenzen z. B. Hessen/BKG und ein
  gepflegtes Behördenverzeichnis tauschen — Connector-Schnittstelle bleibt gleich.)
- **Kein Kausalschluss:** Kennzahlen beschreiben Standorte/Flächen, keine Ursache-Wirkung.
- **Geheimhaltung (n<3):** hier nicht betroffen — es werden keine personenbezogenen
  Werte, nur Standorte/Grenzen dargestellt.

---

## 5-Minuten-Pitch — 3 Zielgruppen

> Slide-Titel/Bullets **DE** (Arbeitsprodukt), Sprecher-Notizen **KR**. Nur echte CLI/
> Zahlen zitieren, nichts erfinden. Demo = Herzstück; Offline-Backup: `run.py --skip-fetch`.

### A) Statistikamt / Datenanalyst-Interview (Fach)
1. **Problem (40s):** „Welche Behörde ist für eine Adresse zuständig, und wo sind
   Fußweg-Lücken?" — heute in getrennten Quellen, keine Karte. 한국어: Fachfrage 하나로 시작.
2. **Daten (30s):** OSM via Overpass, Stand ausgewiesen; Ortsbezirk-Grenzen (Polygon) +
   Behörden (Punkt). CRS 4326↔25832 sauber getrennt.
3. **Demo (90s):** `run.py` live → Choropleth; Klick auf Ortsbezirk → Behörden-Lookup.
   26 Ortsbezirke, 62 Behörden, 62/62 zugeordnet.
4. **Methode (60s):** point-in-polygon `sjoin`; metrische Puffer in 25832; Flächen-Check
   203,8 km² = reale Stadtfläche → Validierung.
5. **Ehrlichkeit (40s):** Luftlinie ⇒ illustrativ; OSM kein amtliches Verzeichnis; kein
   Kausalschluss. → Produktions-Upgrade: amtliche Grenzen + Behördenverzeichnis.

### B) Hackathon-Jury (Wirkung)
1. **Problem:** Bürger:innen finden Zuständigkeit/Weg schwer; Verwaltung sieht Lücken nicht.
2. **Lösung:** eine Karte, ein Klick → Zuständigkeit + Erreichbarkeit.
3. **Demo:** dark-grün = zentrale Mitte (viele Ämter), rote Randbezirke = Lücke; **10**
   Ortsbezirke ohne eigene Behörde.
4. **Skalierung:** `--city` tauschbar; Connector-Muster wiederverwendbar (andere POI:
   Kita, Apotheke).
5. **Belastbarkeit:** offline lauffähig, 0 externe Deps, Quelle/Stand transparent.

### C) Öffentlichkeit / Bürgerdialog (Klarheit)
1. „Wo ist welches Amt — und komme ich zu Fuß hin?"
2. Farbkarte: grün = gut zu Fuß erreichbar, rot = weiter Weg.
3. Klick auf den eigenen Ortsbezirk → Liste der Ämter dort.
4. Ehrlich: Luftlinie, kein echter Fußweg; Daten aus OpenStreetMap.
5. Nutzen: zeigt, wo Wege lang sind — Grundlage für Gespräch, keine Wertung.

---

## Reproduzieren / Anpassen
- Andere Stadt: `python run.py --city Mainz` (setzt admin_level=6-Name in OSM voraus).
- Anderer Fußweg-Radius: `--walk-m 500|1200`.
- Andere POI statt Behörden: `fetch.BEHOERDEN_TAGS` anpassen (z. B. `amenity=pharmacy`).
- Offline-Demo: einmal `run.py`, danach immer `run.py --skip-fetch`.
