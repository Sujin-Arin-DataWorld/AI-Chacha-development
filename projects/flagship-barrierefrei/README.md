# Barrierefrei-Radar Wiesbaden

**Wo klafft die Lücke zwischen Fuß- und Rollstuhl-Erreichbarkeit — und trifft sie die Älteren?**

Zwei Erreichbarkeitsbilder derselben Nahziele (ÖPNV-Haltestellen, Apotheken, Arztpraxen,
Supermärkte, Ämter): einmal **zu Fuß**, einmal **mit Rollstuhl/Rollator**. Die Differenz ist das
*barrierefreie Sackloch* — Raum, der zu Fuß erreichbar wäre, aber durch kartierte Barrieren
(Treppen, hohe Bordsteine, Sperren, `wheelchair=no/limited`) für Rollstuhl-Nutzung wegfällt.
Dieses Defizit wird **bivariat gegen die Älterendichte (65+)** gelegt: dort, wo die Lücke groß
*und* der Anteil Älterer hoch ist, hat der Handlungsbedarf die größte soziale Wirkung.

End-to-end mit **echten Live-Daten** (kein Mock): OSM Overpass + Eurostat, geopandas in
EPSG:25832, selbstenthaltendes HTML-Dashboard.

---

## Pitch (60 s)

> Barrierefreiheit ist in der amtlichen Statistik unterbelichtet, weil sie kleinräumig und
> qualitativ ist. Der Barrierefrei-Radar macht sie **kartierbar**: Er kontrastiert Fuß- und
> Rollstuhl-Catchment und zeigt Ortsbezirk für Ortsbezirk, wie viel erreichbarer Raum durch
> Barrieren verloren geht — und legt das gegen die 65+-Dichte, damit Priorisierung nicht nach
> Bauchgefühl, sondern nach *Lücke × Betroffene* läuft. Alles aus offenen Daten, reproduzierbar,
> mit ehrlich ausgewiesenen Grenzen.

---

## Datenquellen (live, 2026-07-02 per Python verifiziert)

| Ebene | Quelle | Details |
|---|---|---|
| Ortsbezirk-Grenzen | **OSM Overpass** | `boundary=administrative`, `admin_level=9`, echte Multipolygon-Geometrie (`out geom`) |
| Barriere-Merkmale | **OSM Overpass** | `highway=steps` (~890), `node[kerb=raised\|no]` (raised 82 / no 30; `lowered`/`flush` = barrierearm → **keine** Barriere), `wheelchair=no\|limited` (~1086), `node[barrier]` (~3692) |
| Nahziele / ÖPNV | **OSM Overpass** | `highway=bus_stop`, `amenity=pharmacy`, `amenity=doctors`, `shop=supermarket`, `amenity=townhall` |
| Ältere (65+) | **Eurostat** `demo_r_pjangrp3` | NUTS3 **DE714** (Wiesbaden), 65+ = Summe `Y65-69,Y70-74,Y75-79,Y80-84,Y_GE85`; amtlich, nur Stadtsumme |

Quelle/Stand jeder Ebene stehen in `out/analysis.json` und im Dashboard-Footer.

---

## Methode

1. **Reprojektion** 4326 → 25832 (ETRS89/UTM32N) — metrisch, korrekte Meter-Distanzen für Hessen.
2. **Fuß-Catchment**: Union aller Ziel-Punkte, gepuffert um **600 m** (≈ 8-Min-Fußweg Luftlinie).
3. **Rollstuhl-Catchment**: Fuß-Catchment **minus** eine Barriere-Zone (Union der Barriere-Punkte,
   gepuffert um **40 m** — der Nahbereich, den eine Treppe/ein hoher Bord/eine Sperre blockiert).
4. **Differenz** = Fuß ∖ Rollstuhl = **Barrierefrei-Lücke**.
5. Pro Ortsbezirk: `luecke_frac` = Fuß-Flächenanteil − Rollstuhl-Flächenanteil; `barriere_score` =
   `luecke_frac × 100`. Ältere flächenproportional verteilt → Dichte (65+/km²).
6. **Bivariate 3×3** (Terzile): Lücke × Älterendichte. Priorität = hohe Lücke **und** hohe Dichte.

---

## Ehrlichkeit (öffentliche Statistik)

- **OSM-Barriere-Tags sind crowdsourced und lückenhaft.** Wo niemand kartiert hat, erscheint Raum
  fälschlich barrierefrei → die Lücke wird eher **unterschätzt**, nicht übertrieben.
- **Barriere-Puffer ≠ echte Wegeunterbrechung; Luftlinie ≠ reale rollstuhltaugliche Route.** Bewusst
  transparente geometrische Näherung statt fragilem, serverlastigem Netz-Routing.
- **Ältere je Ortsbezirk sind flächenproportional geschätzt (illustrativ)** — amtlich liegt nur die
  Stadtsumme je NUTS3 vor.
- **Keine Kausalaussage.** Ein Lagebild der Barrierefreiheit-Nähe, kein Wirkungsnachweis.
- Werte sind **illustrativ**; Quelle & Stand werden je Ebene mitgeführt.

---

## Ausführen

```bash
# einmalig (oder flagship-erreichbarkeit/.venv wiederverwenden — enthält geopandas/shapely/pyproj)
python3 -m venv .venv && . .venv/bin/activate
pip install geopandas shapely pyproj requests

python run.py            # Live-Fetch → Analyse → Dashboard
python run.py --no-fetch # data/ wiederverwenden (offline)
open out/dashboard.html
```

Bei Overpass-`429`/`504` (öffentlicher Server) greift Exponential-Backoff; optional per Umgebungs-
variable ein Mirror: `OVERPASS_ENDPOINT=https://overpass.kumi.systems/api/interpreter`.
Schlägt ein Live-Fetch fehl, nutzt die Pipeline den letzten `data/`-Stand (protokolliert), statt
still zu scheitern.

## Struktur

```
fetch.py        Live-Fetch der 4 Ebenen → data/
analyze.py      geopandas-Analyse (EPSG:25832), Fuß ∖ Rollstuhl → out/
dashboard.py    selbstenthaltendes HTML (Inline-SVG-Bivariate) → out/dashboard.html
run.py          Ein-Knopf-Pipeline
connectors/     overpass.py + eurostat.py (aus hackathon-kit, live getestet)
```
