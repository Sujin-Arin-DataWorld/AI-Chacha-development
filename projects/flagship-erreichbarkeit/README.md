# Flagship — 15-Minuten-Erreichbarkeit: Defizitkarte Wiesbaden

**Wo in Wiesbaden ist die Nahversorgung des täglichen Bedarfs nicht im Gehradius?**
End-to-end aus echten Open Data: OSM-Ortsbezirksgrenzen + Nahversorgungs-POI +
amtliche Einwohnerzahl → räumliche Analyse (geopandas) → Ampel-Choroplethe als eine
offline lauffähige HTML-Datei.

> Lagebild der POI-Nähe, **kein** Wirkungsnachweis. Werte teils illustrativ (s. Methodik).

---

## Schnellstart

```bash
python3 -m venv .venv
.venv/bin/pip install requests shapely pyproj geopandas networkx
.venv/bin/python run.py            # live: fetch → analyze → dashboard
# oder ohne Netz, auf vorhandenem data/-Stand:
.venv/bin/python run.py --no-fetch
```

Ergebnis: **`out/dashboard.html`** (im Browser öffnen) + `out/analysis.json` +
`out/districts_scored.geojson`.

---

## Was es tut (Pipeline)

| Schritt | Datei | Inhalt |
|---|---|---|
| **fetch** | `fetch.py` | 3 Live-Quellen → `data/`. Retry/Backoff gegen 429/504. |
| **analyze** | `analyze.py` | geopandas, Reprojektion 4326→**EPSG:25832**, 800 m-Gehpuffer, Defizit-Score je Ortsbezirk. |
| **dashboard** | `dashboard.py` | selbstenthaltendes HTML, Inline-SVG-Choroplethe (0 externe Deps). |
| **run** | `run.py` | Ein-Knopf-Orchestrierung (`--no-fetch` für offline). |

Konnektoren `connectors/overpass.py` + `connectors/eurostat.py` sind aus dem
hackathon-kit übernommen (dort live getestet) — nur Standardbibliothek.

---

## Datenquellen (live verifiziert 2026-07-02)

| Layer | Quelle | Details |
|---|---|---|
| Ortsbezirk-Grenzen | **OpenStreetMap** (ODbL) via Overpass | `boundary=administrative, admin_level=9`, 26 Polygone, echte Multipolygon-Geometrie (`out geom`). |
| Nahversorgungs-POI | **OpenStreetMap** (ODbL) via Overpass | `shop=supermarket`, `amenity=pharmacy/kindergarten/doctors`, `highway=bus_stop`. |
| Einwohner | **Eurostat** `demo_r_pjangrp3` | NUTS3 **DE714** = Wiesbaden, kreisfreie Stadt; Gesamtbevölkerung neuestes Jahr. |

Aktueller Lauf (Stand siehe Dashboard-Footer): 26 Ortsbezirke · **1.916 POI**
(Supermarkt 189 · Apotheke 87 · Kita 186 · Arztpraxis 216 · ÖPNV-Haltestelle 1.238) ·
Einwohner Wiesbaden **288.850** (Jahr 2025, Eurostat, Stand 2026-06-11).

---

## Methodik & Grenzen (ehrlich)

- **Erreichbarkeit = Luftlinien-Puffer** (800 m ≈ 10-Min-Fußweg), **kein**
  Straßennetz-Isochrone. `networkx` ist installiert, aber ein stadtweites
  Fußwegnetz aus OSM zu bauen wäre schwer & fragil; der Puffer ist die
  transparente, robuste Näherung. Der kleine Radius (800 statt ~1.100 m eines
  echten 15-Min-Wegs) kompensiert bewusst den Umweg-Faktor Luftlinie→Weg.
- **Defizit-Score 0–100** = mittlerer *ungedeckter* Flächenanteil über alle 5
  Kategorien. Ampel: grün <20 · gelb 20–50 · rot >50. `wellserved_frac`
  (Fläche, die von *allen* Kategorien gedeckt ist) wird zusätzlich geführt.
- **Einwohner je Ortsbezirk** sind **flächenproportional geschätzt** (illustrativ),
  da die amtliche Quelle nur die Stadtsumme je NUTS3 liefert. Klar gekennzeichnet.
- **Keine Kausalaussage.** OSM ist crowdsourced (Vollständigkeit/Aktualität nicht
  garantiert). Quelle & Stand je Layer stehen im Dashboard-Footer.

---

## 5-Minuten-Pitch (3 Zielgruppen)

**① Öffentlichkeit (30 s):** „Diese Karte zeigt für jeden Wiesbadener Ortsbezirk,
wie viel der Fläche *nicht* zu Fuß (≈10 Min) einen Supermarkt, eine Apotheke, eine
Kita, eine Arztpraxis und eine ÖPNV-Haltestelle erreicht. Grün = gut, Rot = Lücke.
Die Innenstadt ist grün, die Randorte (Auringen, Breckenheim, Medenbach) sind rot.“

**② Politik (1-Pager):** Rund **204.000** der geschätzten Einwohner leben in als
„rot“ eingestuften Ortsbezirken (mittlerer Defizit-Score >50). Häufigster Engpass:
**Apotheke** und **Arztpraxis** am Stadtrand. Nutzen: Ressourcen (Standortförderung,
mobile Angebote, ÖPNV-Takt) **gezielt nach Ortsbezirk** priorisieren. Strukturelles
Lagebild, kein Tageswert — belastbar für Standortdiskussionen, keine Kausalaussage.

**③ Fachbereich (Reproduzierbarkeit):** `run.py` reproduziert alles aus offenen
Quellen. CRS sauber (EPSG:25832 für Meter-Distanzen), Methode & Näherungen offen
dokumentiert, Score-Definition explizit, Quelle/Stand je Layer in `analysis.json`.
Parameter (Radius, Kategorien, bbox) sind an einer Stelle in `analyze.py`/`fetch.py`
zentralisiert und leicht anpassbar (z. B. echte 1.100 m, weitere Kategorien).

---

## Dateien

```
flagship-erreichbarkeit/
├─ fetch.py                     # Live-Fetch der 3 Quellen → data/
├─ analyze.py                   # geopandas-Analyse (25832, Gehpuffer, Score)
├─ dashboard.py                 # self-contained HTML + Inline-SVG-Choroplethe
├─ run.py                       # Pipeline (fetch → analyze → dashboard)
├─ connectors/                  # overpass.py, eurostat.py (stdlib, verifiziert)
├─ data/                        # ortsbezirke.geojson, pois.geojson, einwohner.json
└─ out/                         # analysis.json, districts_scored.geojson, dashboard.html
```
