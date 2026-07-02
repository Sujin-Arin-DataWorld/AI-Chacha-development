# Flagship — ÖPNV-Schattenkarte Wiesbaden

**Wo in Wiesbaden liegt Fläche im „Schatten" des ÖPNV — ohne Haltestelle in Gehnähe —
und wie schwer wiegt das angesichts hoher Motorisierung?**
End-to-end aus echten Open Data: OSM-Ortsbezirksgrenzen + OSM-Haltestellen
(`public_transport=platform`) + Eurostat-Pkw-Bestand + amtliche Einwohnerzahl →
räumliche Catchment-Analyse (geopandas) → Choroplethe mit Haltestellen-Overlay als
eine offline lauffähige HTML-Datei.

> Lagebild räumlicher ÖPNV-**Nähe**, **kein** Wirkungsnachweis und **keine**
> Bedienhäufigkeit (Takt/Fahrplan bleiben außen vor). Werte teils illustrativ (s. Methodik).

---

## Schnellstart

```bash
python3 -m venv .venv
.venv/bin/pip install requests shapely pyproj geopandas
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
| **fetch** | `fetch.py` | 4 Live-Quellen → `data/`. Retry/Backoff gegen 429/504. |
| **analyze** | `analyze.py` | geopandas, Reprojektion 4326→**EPSG:25832**, 300/600 m-Catchment je Haltestelle, Schatten- & Hotspot-Score je Ortsbezirk. |
| **dashboard** | `dashboard.py` | selbstenthaltendes HTML, Inline-SVG-Choroplethe + Haltestellen-Punkte (0 externe Deps). |
| **run** | `run.py` | Ein-Knopf-Orchestrierung (`--no-fetch` für offline). |

Konnektoren `connectors/overpass.py` + `connectors/eurostat.py` sind aus dem
hackathon-kit/flagship übernommen (dort live getestet) — nur Standardbibliothek.

---

## Datenquellen (live verifiziert 2026-07-02)

| Layer | Quelle | Details |
|---|---|---|
| Ortsbezirk-Grenzen | **OpenStreetMap** (ODbL) via Overpass | `boundary=administrative, admin_level=9`, 26 Polygone, echte Multipolygon-Geometrie (`out geom`). |
| ÖPNV-Haltestellen | **OpenStreetMap** (ODbL) via Overpass | `public_transport=platform` (node + way center) im Wiesbadener bbox. |
| Pkw-Bestand | **Eurostat** `tran_r_vehst` | NUTS2 **DE71** (Darmstadt, enthält Wiesbaden), `vehicle=CAR`, `unit=P_THAB` (Pkw je 1000 EW). |
| Einwohner | **Eurostat** `demo_r_pjangrp3` | NUTS3 **DE714** = Wiesbaden, kreisfreie Stadt; Gesamtbevölkerung neuestes Jahr. |

Aktueller Lauf (Stand siehe Dashboard-Footer): 26 Ortsbezirke · **1.346 Haltestellen**
(`public_transport=platform`) · Pkw **612/1000 EW** (Eurostat DE71, 2024) ·
Einwohner Wiesbaden **288.850** (Jahr 2025, Eurostat, Stand 2026-06-11). Ø Schattenanteil
(600 m, einwohner-gewichtet) **43,7 %** · Ampel **9 rot / 9 gelb / 8 grün** ·
geschätzt **126.224** Einwohner im 600-m-Schatten.

> **Overpass-Ratelimit (Gotcha):** Der öffentliche `overpass-api.de`-Endpoint hat
> nur wenige Slots und wirft bei zu schneller Folge `429/504`. `fetch.py` fängt das mit
> Retry/Backoff ab (im aktuellen Lauf: 1× `504`, dann erfolgreich). Ein verifizierter
> Mirror lässt sich per `OVERPASS_ENDPOINT`-Umgebungsvariable setzen (gleiche OSM-Daten).
> Einzelne Layer neu ziehen: `python fetch.py --only haltestellen && python run.py --no-fetch`.

---

## Methodik & Grenzen (ehrlich)

- **Catchment = Luftlinien-Puffer** je Haltestelle: **300 m** (komfortabel) und
  **600 m** (max. akzeptierte Zugangsdistanz, VDV-Praxis). **Kein** Straßennetz und
  **kein** Fahrplan/Takt — es geht ausschließlich um die *räumliche Nähe* zum nächsten
  Bahnsteig, nicht um Bedienhäufigkeit. Transparente, robuste Näherung.
- **Schatten** = Ortsbezirksfläche *außerhalb* des 600-m-Catchments (Zusatzindikator:
  Anteil außerhalb 300 m). Ampel auf dem 600-m-Schatten: grün <20 % · gelb 20–50 % · rot >50 %.
- **Hotspot-Score 0–100** = Schattenanteil × **Kfz-Gewicht**, relativ zum Maximum skaliert.
  Das Kfz-Gewicht `1 + (612 − 580)/580 ≈ 1,055` ist ein **regionaler** Motorisierungs-
  Multiplikator (NUTS2-Konstante, **kein** Bezirkswert; DE-Referenz ~580 Pkw/1000 EW).
- **Keine Einwohnerdichte im Score.** Die amtliche Quelle liefert nur die *Stadtsumme*
  je NUTS3; eine flächenproportionale Verteilung macht die abgeleitete Dichte je Bezirk
  ~konstant (= Stadtmittel) und **differenziert nicht** — sie ginge zirkulär in den Score
  ein. Sie wird daher nur als illustrativer Kontext geführt. Als *echte* kleinräumige
  Kennzahl weist die Analyse zusätzlich die **Haltestellendichte** (Punkte-in-Polygon
  je km²) aus (variiert real von 0,0 in Breckenheim bis 31,6/km² in Mitte).
- **Keine Kausalaussage.** OSM ist crowdsourced (Vollständigkeit/Aktualität nicht
  garantiert). Quelle & Stand je Layer stehen im Dashboard-Footer.

> **Ehrliche Einschränkung zum Tag-Filter:** Nur `public_transport=platform` wird gezogen.
> Manche (v. a. periphere) Haltepunkte sind in OSM ausschließlich als `highway=bus_stop`
> getaggt, ohne `platform`. „Breckenheim = 100 % Schatten, 0 Haltestellen" ist damit teils
> ein echter Peripherie-Befund (nächster `platform`-Bahnsteig ≈ 2,6 km) **und** teils eine
> Folge uneinheitlichen OSM-Taggings. Für ein Bedienungs-Lagebild ließe sich der Filter um
> `highway=bus_stop`/`public_transport=stop_position` erweitern (eine Stelle in `fetch.py`).

---

## 5-Minuten-Pitch (3 Zielgruppen)

**① Öffentlichkeit (30 s):** „Diese Karte zeigt für jeden Wiesbadener Ortsbezirk, wie
viel Fläche *keine* ÖPNV-Haltestelle in Gehnähe (600 m) hat — der ‚Schatten'. Punkte =
echte Haltestellen; wo keine sind, sieht man die Lücke. Die Innenstadt (Mitte, Westend,
Rheingauviertel) ist grün, die Randorte (Breckenheim, Delkenheim, Rambach, Frauenstein,
Igstadt) liegen im Schatten."

**② Politik (1-Pager):** Geschätzt **126.000** Einwohner leben in Bezirken, deren
Fläche zu über 50 % außerhalb der 600-m-Haltestellen-Nähe liegt (9 von 26 Ortsbezirken
„rot"). Bei regional hoher Motorisierung (**612 Pkw/1000 EW**, über DE-Schnitt) verschärft
das die Abhängigkeit vom Auto in genau diesen Randlagen. Nutzen: Takt-/Linien-Ausbau
und Zubringer (On-Demand/Bürgerbus) **gezielt nach Ortsbezirk** priorisieren.
Strukturelles Lagebild, keine Kausalaussage.

**③ Fachbereich (Reproduzierbarkeit):** `run.py` reproduziert alles aus offenen Quellen.
CRS sauber (EPSG:25832 für Meter-Distanzen), Methode & Näherungen offen dokumentiert,
Score-Definition explizit, Quelle/Stand je Layer in `analysis.json`. Der (potenziell
zirkuläre) Dichte-Faktor wurde **bewusst entfernt** und durch eine echte, variierende
Haltestellendichte als Kontext ersetzt — die Grenzen des flächenproportionalen
Einwohner-Splits sind transparent gemacht. Parameter (300/600 m, bbox, Tag-Filter,
Kfz-Referenz) sind zentralisiert und leicht anpassbar.

---

## Warum Wiesbaden — und wie auf andere Städte umstellen

Alle vier Layer sind für Wiesbaden am 2026-07-02 live per Python verifiziert. Das Design
ist quellen-agnostisch: In `fetch.py` genügen `WIESBADEN_BBOX`, der Overpass-
`area["name"="Wiesbaden"]`-Filter, `NUTS3_WIESBADEN` (`DE714`) und `NUTS2_DARMSTADT`
(`DE71`, `tran_r_vehst`-Ebene) anzupassen. `analyze.py`/`dashboard.py` bleiben unverändert
— sie lesen nur `data/*.geojson` bzw. `data/*.json`.

---

## Dateien

```
flagship-oepnv-schatten/
├─ fetch.py                     # Live-Fetch der 4 Quellen → data/
├─ analyze.py                   # geopandas-Analyse (25832, 300/600 m-Catchment, Schatten/Hotspot)
├─ dashboard.py                 # self-contained HTML + Inline-SVG-Choroplethe + Haltestellen-Overlay
├─ run.py                       # Pipeline (fetch → analyze → dashboard)
├─ connectors/                  # overpass.py, eurostat.py (stdlib, verifiziert)
├─ data/                        # ortsbezirke.geojson, haltestellen.geojson, kfz.json, einwohner.json
└─ out/                         # analysis.json, districts_scored.geojson, dashboard.html
```
