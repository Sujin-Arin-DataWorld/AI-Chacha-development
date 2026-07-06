---
source: 260112_OpenData-Leitfaden_Datenstandards.pdf
fetchedAt: 2026-07-05T20:04:30.622Z
kind: pdf-extract
---
## 추출 개요
- 파일: 260112_OpenData-Leitfaden_Datenstandards.pdf · 전체 8쪽 중 8쪽 추출
- 판별: digital (디지털 8 · 스캔 0 · 빈 페이지 0)
- 텍스트 9452자 (8쪽) · 표 7개 (의심 7) · 이미지 1개
- 경고: lines 전략 0개 → text 전략 재시도로 표 발견 — 눈으로 검증할 것

## p.1
Open Data-
Leitfaden
Datenstandards

### p.1 그림 1 (1408×768px, 1927578B) → /home/user/Uebung-macht-Meister/corpus/assets/opendata-leitfaden-datenstandards/p1-img1.png

## p.2
Leitfaden Datenstandards
Offene Daten fördern Transparenz, Innovation und die Zusammenarbeit zwischen Verwaltung, Wirt-
schaft und Zivilgesellschaft. Sie ermöglichen neue Anwendungen, stärken evidenzbasierte Entscheidungen
und erhöhen die Nachnutzbarkeit öffentlicher Informationen.
Dieser Leitfaden definiert kommunale Datenstandards und Merkmale: verbindliche Regeln,
klare Benennungen und Datentypen, Validierung sowie einen stabilen räumlichen Bezug. Als erster Bau-
stein wird der Ortsbezug über Ortsbezirke mit einer eindeutigen ID vereinheitlicht; weitere Merkmale
werden schrittweise ergänzt.
Alle Standards orientieren sich am Prinzip Open per Default: Daten werden grundsätzlich standardi-
siert bereitgestellt, sofern keine rechtlichen Hindernisse bestehen.
Datenstandard: Warum eigentlich?

Datenstandards sind das gemeinsame „Alphabet“ der Verwaltung: Sie legen fest, wie Informationen struk-
turiert, benannt und kodiert werden. Einheitliche Regeln (z. B. Spaltennamen, Datentypen, Trennzeichen)
machen Daten ohne Nacharbeit austauschbar, auswertbar und kombinierbar. Das reduziert Medienbrüche
und Fehlinterpretationen.
Nutzen im Alltag: Standardisierung steigert Datenqualität (klare Typen, Pflichtfelder, zulässige Werte),
beschleunigt Verarbeitung (automatisierte Prüfungen, robuste Joins) und erhöht Nachvollziehbarkeit —
wichtig für Prüfungen und Rechtssicherheit.
Strategisch: Standards verringern Abhängigkeiten von Tools/Dienstleistern, erleichtern Zusammenarbeit
und machen Daten unmittelbar nutzbar — intern wie als Open Data.
CSV Datenstandard

Dieser Standard legt die Anforderungen für CSV-Dateien fest, die auf der Open Data Plattform veröffent-
licht werden. Ziel ist es, eine einfache maschinelle Weiterverarbeitung ohne manuelle und individuelle
Anpassungen zu ermöglichen. CSV ist ein weit verbreitetes offenes Format und eignet sich besonders für
tabellarische Daten. Ziel ist es, künftig beim Hochladen Dateien die Transformation von Datensätzen ins
CSV-Format zu unterstützen und dieses Schema automatisiert auf folgende Vorgaben prüfen und ggf.
korrigieren zu lassen.
Zweck
Einheitliche, maschinenlesbare CSV-Dateien für Veröffentlichungen
(z. B. Open Data, Fachverfahren-Exporte, Austausch zwischen Ämtern).
Geltungsbereich
Alle Fachämter, alle CSV‑Exporte. Dieser Leitfaden definiert Mindeststandards;
strengere fachliche Vorgaben sind zulässig.
2

## p.3
Standardprofil – DE‑Excel (verbindlich)
Trennzeichen Semikolon (;), Dezimaltrennzeichen Komma (,).
Die Entscheidung zum deutschen CSV‑Standard
wurde bewusst entschieden, um maximale Excel-Kompatibilität
und geringe Einstiegshürden in der Verwaltung sicherzustellen.
1. Grundregeln auf Datei-Ebene

Zeilen Jede Zeile repräsentiert genau einen Datensatz/Eintrag
(Tabellenzeile).
Zeilenende: LF (\n)
Spalten (Trennung) Werte sind durch das Semikolon (;) getrennt.
Anführungszeichen Felder mit Trennzeichen, Zeilenumbrüchen oder Anfüh-
rungszeichen werden in doppelten Anführungszeichen
(„) eingeschlossen. Doppelte Anführungszeichen im Feld
werden als „“ verdoppelt.
Leere/fehlende Werte Leeres Feld nutzen (z. B. ;;). Keine Platzhalter wie NA/n.v..
Dateinamen thema_datenbereitsteller_YYYYMMDD_vX.Y.csv
(ASCII, nur Kleinbuchstaben/Ziffern/Unterstriche). Beispiel:
baustellen_tiefbauamt_20250904_v1.0.csv.
Kodierung UTF‑8 ohne BOM. Abweichungen (z. B. Windows-1252)
explizit im Dateinamen kennzeichnen (…_cp1252.csv).
Keine Metadaten Keine Erläuterungen, Legenden oder Einheitenzeilen in der
in der CSV-Datei Datei selbst (sondern gehören in Metadaten).
3

## p.4
2. Kopfzeile und Spalten

Headerzeile Pflicht Erste Zeile enthält die stabilen Spaltennamen.
Benennung snake_case bevorzugt (einwohner_id, strassenname);
alternativ CamelCase (StrassenName) ist zulässig, keine
Leerzeichen und keine Umlaute. Einheitennamen ggf. im
Spaltennamen: flaeche_qm, laermpegel_db.
Reihenfolge fixieren Spaltenreihenfolge zwischen Versionen stabil halten und
Änderungen versioniert dokumentieren.
Primärschlüssel Stabile, nicht bedeutungstragende IDs in eigenen Spalten
(*_id, z. B. anlage_id).
3. Datentypen & Formate

Text UTF-8; keine Zeilenumbrüche im Feld
(wenn doch, dann Feld in „…“)
Ganzzahlen und - Keine Tausendertrennzeichen (1000 statt 1.000)
Fließkommazahlen - Dezimaltrennzeichen Komma (,)
Währungen - Option 1 (empfohlen): Zwei Spalten preis (numerisch)
und waehrung (z. B. EUR)
- Option 2: Einheit im Spaltennamen (z. B. preis_euro),
Werte numerisch
Führende Nullen Wenn erforderlich (z. B. amtlicher_schluessel), als Text
speichern und ggf. in Anführungszeichen: „0011“.
Boolesch true / false
Enumerationen (Katalogwerte) Nur vordefinierte Werte (z. B. status ∈ {aktiv, inaktiv, ge-
plant}) verwenden; Liste im README/Schema pflegen.
4

## p.5
Datum/Zeit (ISO 8601) - Datum: YYYY-MM-DD (z. B. 2025-09-04)
- D atum + Zeit (UTC bevorzugt):
YYYY-MM-DDThh:mm:ssZ oder mit Offset (z. B. +01:00)
- O ptional zusätzliche lokale Zeitspalte
(z. B. local_time für Europe/Berlin)
Geodaten - Punktdaten: Spalten lon,
lat in WGS 84 (EPSG:4326), Dezimalgrad
- Flächen/Linien: zusätzliche Spalte wkt
(WKT in EPSG:4326) oder separate GeoJSON-
Distribution bereitstellen
- Für große Geodatensätze wird GeoParquet empfohlen,
für 3D-Daten CityGML
4. Formatierungsrichtlinien (Detail)

4.1. Trennzeichen & Dezimaltrennung
Feldtrennzeichen Semikolon (;)
Dezimaltrennzeichen Komma (,)
Quoting-Regel Enthält ein Feld das Trennzeichen, Anführungszeichen oder
einen Zeilenumbruch, dann Feld in „…“, interne „ als „“.
Beispiel „Mueller, Thomas“;42;“Berlin“
4.2. Zahlen-, Einheiten- & Währungsformate
Keine Einheiten im Zahlenwert also 4 statt 4€
Einheiten über Spaltennamen (flaeche_qm) oder (waehrung)
oder Zusatzspalten
Negative Werte Vorzeichen - unmittelbar vor der Zahl (z. B. -12,5)
5

## p.6
5. Zeichenkodierung

Standard UTF-8 ohne BOM
Abweichungen Nur ausnahmsweise; in Metadaten und
Dateinamen ausweisen (z. B. _cp1252.csv)
6. Fehlende Werte & Sonderfälle

Fehlend/unbekannt Feld leer lassen.
Null vs. leeres Feld Wenn 0 eine gültige Zahl ist, unterscheidet sie sich vom
leeren Feld (unbekannt/nicht vorhanden).
Mehrfachwerte Nach Möglichkeit normalisieren (eine Zeile pro Einheit).
Wo unvermeidbar, Trennzeichen in Unterfeldern dokumen-
tieren (z. B. Pipe |) und konsistent anwenden.
7. Beispiel

id;name;alter;stadt;preis;waehrung
1;Max;35;Berlin;9,99;EUR
2;Anna;28;Hamburg;14,50;EUR
3;Thomas;42;Koeln;7,89;EUR
4;Eva;31;Muenchen;5,00;EUR
6

## p.7
Standardisierung von Merkmalen

Standardisierte Merkmale (einheitliche Feldnamen, feste Katalogwerte, eindeutige IDs) machen Daten
vergleichbar, verknüpfbar und automatisierbar. Sie verhindern Tipp- und Schreibvarianten, reduzieren
manuelle Mappings und Fehlinterpretationen und erhöhen damit die Datenqualität.
Ortsbezirke

Ein häufiges Merkmal zur kleinräumigen Auswertung sind die Ortsbezirke in Wiesbaden.
Verpflichtende Felder
- ortsbezirk_nummer (Schlüssel, eindeutig, numerisch)
- ortsbezirk_name (Klartext, lesbar)
Referenz
Grundlage ist eine zentrale, versionierte Referenztabelle, die unter XXXX LINK XXXX bereitgestellt wird.
Umsetzung
‑ Neue und überarbeitete Datensätze müssen diese Felder verpflichtend enthalten.
- Bestandsdaten werden schrittweise gemappt.
- Damit wird ein stabiler räumlicher Bezug geschaffen,
auf dem weitere standardisierte Merkmale aufsetzen können.
id name id name 31
21
01 Mitte 22 Heßloch 32
02 Nordost 23 Kloppenheim 02 11 22
33
03 Südost 24 Igstadt
07
06 Rheingauviertel, 25 Nordenstadt 23
Hollerborn
26 Delkenheim 16 08 12 24 34
07 Klarenthal 27 Schierstein 06 01
08 Westend, 28
28 Frauenstein 03
Bleichstraße 25
31 Naurod
11 Sonnenberg 13
32 Auringen
12 Bierstadt 27 14
33 Medenbach 26
13 Erbenheim 51
34 Breckenheim
14 Biebrich
51 Amöneburg 52
16 Dotzheim
52 Kastel
21 Rambach 53
53 Kostheim
7

## p.8
Metadatenstandards

Alle CSV-Datensätze werden zusätzlich mit DCAT-AP.de -konformen Metadaten beschrieben.
Dies gewährleistet:
‑ Auffindbarkeit in nationalen/europäischen Portalen
- Standardisiertes Harvesting für weitere Portale wie Open Data Hessen oder GovData
- Einheitliche Beschreibung wie Quelle, Aktualität und Lizenz
Qualitätssicherung und Governance

Die Einhaltung der Datenstandards wird durch den Open Data Beauftragten (Amt für Statistik und
Stadtforschung) koordiniert und gewährleisten die Umsetzung von ‚Open per Default‘ für die Landeshaupt-
stadt Wiesbaden:
- Prüfung aller Standards vor Veröffentlichung
- Anonymisierung nach bewährten statistischen Verfahren
- Konsistenz zwischen internen und öffentlichen Datenbeständen
Aktualisierungen des Leitfadens
Dieser Leitfaden wird regelmäßig überprüft und an neue Standards oder Anforderungen angepasst. Änderungen werden auf
wiesbaden.de bereitgestellt unter https://www.wiesbaden.de/leben-in-wiesbaden/stadtportraet/open-data/leitfaeden.
IMPRESSUM
Herausgeber Landeshauptstadt Wiesbaden| Der Magistrat - Dezernat VII | Amt für Statistik und Stadtforschung (Amt 12)
Wilhelmstraße 32 | 65183 Wiesbaden | Open Data Beauftragter der Landeshauptstadt Wiesbaden
Vertretungsberechtigte Person: Oberbürgermeister Gert-Uwe Mende
Kontakt E-Mail: opendata@wiesbaden.de | Telefon: 0611 31-3285
Redaktionell verantwortlich
Amt für Statistik und Stadtforschung (12), Landeshauptstadt Wiesbaden
Gestaltung Wiesbaden Congress & Marketing GmbH
Lizenz Diese Publikation (Text und Gestaltung) steht unter der Lizenz Creative Commons
Namensnennung 4.0 International (CC BY 4.0). Volltext: https://creativecommons.org/licenses/by/4.0/

### p.2 표 1 (67×8, text 전략)
| Offene Daten för | dern Transpar | enz, Innovation und die Zus | amm | enarbeit zwis | chen | Verwaltun | g, Wirt- |
| --- | --- | --- | --- | --- | --- | --- | --- |
|  |  |  |  |  |  |  |  |
| schaft und Zivilgesel | lschaft. Sie er | möglichen neue Anwendung | en, | stärken eviden | zbasie | rte Entsch | eidungen |
|  |  |  |  |  |  |  |  |
| und erhöhen die Nac | hnutzbarkeit ö | ffentlicher Informationen. |  |  |  |  |  |
|  |  |  |  |  |  |  |  |
| Dieser Leitfade | n definiert kom | munale Datenstandard | s u | nd Merkma | le: v | erbindlich | e Regeln, |
|  |  |  |  |  |  |  |  |
| klare Benennungen | und Datentype | n, Validierung sowie einen s | tabi | len räumlichen | Bezu | g. Als erst | er Bau- |
|  |  |  |  |  |  |  |  |
| stein wird der Ortsbe | zug über Ort | sbezirke mit einer eindeu | tige | n ID vereinhe | itlich | t; weitere | Merkmale |
|  |  |  |  |  |  |  |  |
| werden schrittweise | ergänzt. |  |  |  |  |  |  |
|  |  |  |  |  |  |  |  |
| Alle Standards orien | tieren sich am | Prinzip Open per Defau | lt: | Daten werden | grund | sätzlich st | andardi- |
|  |  |  |  |  |  |  |  |
| siert bereitgestellt, s | ofern keine rec | htlichen Hindernisse besteh | en. |  |  |  |  |
|  |  |  |  |  |  |  |  |
|  |  |  |  |  |  |  |  |
| andard: W | arum | eigentlich? |  |  |  |  |  |
|  |  |  |  |  |  |  |  |
|  |  |  |  |  |  |  |  |
| Datenstandards sind | das gemeinsa | me „Alphabet“ der Verwaltu | ng: | Sie legen fest, | wie I | nformation | en struk- |
|  |  |  |  |  |  |  |  |
| turiert, benannt und | kodiert werde | n. Einheitliche Regeln (z. B. | Spa | ltennamen, Da | tenty | pen, Trenn | zeichen) |
|  |  |  |  |  |  |  |  |
| machen Daten ohne | Nacharbeit au | stauschbar, auswertbar und | ko | mbinierbar. Das | redu | ziert Medi | enbrüche |
|  |  |  |  |  |  |  |  |
| und Fehlinterpretati | onen. |  |  |  |  |  |  |
|  |  |  |  |  |  |  |  |
| Nutzen im Allta | g: Standardisi | erung steigert Datenqualität | (kl | are Typen, Pflic | htfel | der, zulässi | ge Werte) |
|  |  |  |  |  |  |  |  |
| beschleunigt Verarb | eitung (automa | tisierte Prüfungen, robuste | Join | s) und erhöht | Nach | vollziehbar | keit — |
|  |  |  |  |  |  |  |  |
| wichtig für Prüfunge | n und Rechtss | icherheit. |  |  |  |  |  |
|  |  |  |  |  |  |  |  |
| Strategisch: Stan | dards verringe | rn Abhängigkeiten von Tool | s/Di | enstleistern, er | leicht | ern Zusam | menarbei |
|  |  |  |  |  |  |  |  |
| und machen Daten u | nmittelbar nu | tzbar — intern wie als Open | Dat | a. |  |  |  |
|  |  |  |  |  |  |  |  |
|  |  |  |  |  |  |  |  |
| tenstanda | rd |  |  |  |  |  |  |
|  |  |  |  |  |  |  |  |
|  |  |  |  |  |  |  |  |
| Dieser Standard legt | die Anforderu | ngen für CSV-Dateien fest, | die | auf der Open D | ata Pl | attform v | eröffent- |
|  |  |  |  |  |  |  |  |
| licht werden. Ziel ist | es, eine einfac | he maschinelle Weiterverar | beit | ung ohne man | uelle | und indivi | duelle |
|  |  |  |  |  |  |  |  |
| Anpassungen zu erm | öglichen. CSV | ist ein weit verbreitetes off | enes | Format und e | ignet | sich beson | ders für |
|  |  |  |  |  |  |  |  |
| tabellarische Daten. | Ziel ist es, kün | ftig beim Hochladen Dateie | n di | e Transformati | on vo | n Datensät | zen ins |
|  |  |  |  |  |  |  |  |
| CSV-Format zu unte | rstützen und d | ieses Schema automatisiert | auf | folgende Vorg | aben | prüfen un | d ggf. |
|  |  |  |  |  |  |  |  |
| korrigieren zu lassen | . |  |  |  |  |  |  |
|  |  |  |  |  |  |  |  |
| Zweck |  |  |  |  |  |  |  |
|  |  |  |  |  |  |  |  |
| Einheitliche, maschi | nenlesbare CSV | -Dateien für Veröffentlichu | nge | n |  |  |  |
|  |  |  |  |  |  |  |  |
| (z. B. Open Data, Fac | hverfahren-Ex | porte, Austausch zwischen | Ämt | ern). |  |  |  |
|  |  |  |  |  |  |  |  |
| Geltungsbereich |  |  |  |  |  |  |  |
|  |  |  |  |  |  |  |  |
| Alle Fachämter, alle | CSV‑Exporte. | Dieser Leitfaden definiert Mi | nde | ststandards; |  |  |  |
|  |  |  |  |  |  |  |  |
| strengere fachliche | Vorgaben sind | zulässig. |  |  |  |  |  |

### p.3 표 1 (40×4, text 전략)
| S | tandardprofil – DE‑Excel (verbindlich) |  |  |
| --- | --- | --- | --- |
|  |  |  |  |
| Tr | ennzeichen Semikolon (;), Dezimaltrennzeich | en Komma (,). |  |
|  |  |  |  |
| D | ie Entscheidung zum deutschen CSV‑Stand | ard |  |
|  |  |  |  |
| w | urde bewusst entschieden, um maximale Exc | el-Kompatibilität |  |
|  |  |  |  |
| u | nd geringe Einstiegshürden in der Verwaltung | sicherzustellen. |  |
|  |  |  |  |
|  |  |  |  |
| u | ndregeln auf Datei-E | bene |  |
|  |  |  |  |
|  |  |  |  |
|  | Zeilen | Jede Zeile repräsentiert genau einen Datensatz/Ei | ntrag |
|  |  | (Tabellenzeile). |  |
|  |  |  |  |
|  | Zeilenende: LF | (\\n) |  |
|  |  |  |  |
|  | Spalten (Trennung) | Werte sind durch das Semikolon (;) getrennt. |  |
|  |  |  |  |
|  | Anführungszeichen | Felder mit Trennzeichen, Zeilenumbrüchen oder A | nfüh- |
|  |  | rungszeichen werden in doppelten Anführungsze | ichen |
|  |  |  |  |
|  |  | („) eingeschlossen. Doppelte Anführungszeichen i | m Feld |
|  |  |  |  |
|  |  | werden als „“ verdoppelt. |  |
|  |  |  |  |
|  | Leere/fehlende Werte | Leeres Feld nutzen (z. B. ;;). Keine Platzhalter wie | NA/n.v.. |
|  |  |  |  |
|  | Dateinamen | thema_datenbereitsteller_YYYYMMDD_vX.Y.csv |  |
|  |  | (ASCII, nur Kleinbuchstaben/Ziffern/Unterstriche). | Beispie |
|  |  |  |  |
|  |  | baustellen_tiefbauamt_20250904_v1.0.csv. |  |
|  |  |  |  |
|  | Kodierung | UTF‑8 ohne BOM. Abweichungen (z. B. Windows- | 1252) |
|  |  | explizit im Dateinamen kennzeichnen (…_cp1252.c | sv). |
|  |  |  |  |
|  | Keine Metadaten | Keine Erläuterungen, Legenden oder Einheitenzeil | en in de |
|  | in der CSV-Datei | Datei selbst (sondern gehören in Metadaten). |  |

### p.4 표 1 (40×5, text 전략)
| Headerzeile Pflicht | Erste Zeile enthält d | ie stabilen | Spaltennamen. |  |
| --- | --- | --- | --- | --- |
|  |  |  |  |  |
| Benennung | snake_case bevorzu | gt (einwohn | er_id, strassennam | e); |
|  | alternativ CamelCa | se (Strassen | Name) ist zulässig, | keine |
|  |  |  |  |  |
|  | Leerzeichen und ke | ine Umlaut | e. Einheitennamen | ggf. i |
|  |  |  |  |  |
|  | Spaltennamen: flae | che_qm, la | ermpegel_db. |  |
|  |  |  |  |  |
| Reihenfolge fixieren | Spaltenreihenfolge | zwischen Ve | rsionen stabil halt | en un |
|  | Änderungen version | iert dokum | entieren. |  |
|  |  |  |  |  |
| Primärschlüssel | Stabile, nicht bedeu | tungstrage | nde IDs in eigenen | Spalte |
|  | (*_id, z. B. anlage_i | d). |  |  |
|  |  |  |  |  |
|  |  |  |  |  |
| entypen & Formate |  |  |  |  |
|  |  |  |  |  |
|  |  |  |  |  |
| Text | UTF-8; keine Zeilen | umbrüche i | m Feld |  |
|  | (wenn doch, dann F | eld in „…“) |  |  |
|  |  |  |  |  |
| Ganzzahlen und | - Keine Tausendert | rennzeichen | (1000 statt 1.000) |  |
|  |  |  |  |  |
| Fließkommazahlen | - Dezimaltrennzeic | hen Komma | (,) |  |
|  |  |  |  |  |
| Währungen | - Option 1 (empfo | hlen): Zwei | Spalten preis (num | erisch |
|  | und waehrung (z. | B. EUR) |  |  |
|  |  |  |  |  |
|  | - Option 2: Einheit | im Spalten | namen (z. B. preis_e | uro), |
|  |  |  |  |  |
|  | Werte numerisch |  |  |  |
|  |  |  |  |  |
| Führende Nullen | Wenn erforderlich ( | z. B. amtlich | er_schluessel), als | Text |
|  | speichern und ggf. i | n Anführun | gszeichen: „0011“. |  |
|  |  |  |  |  |
| Boolesch | true / false |  |  |  |
|  |  |  |  |  |
| Enumerationen (Katalogwerte) | Nur vordefinierte W | erte (z. B. s | tatus ∈ {aktiv, inak | tiv, g |
|  | plant}) verwenden; | Liste im RE | ADME/Schema pfle | gen. |

### p.5 표 1 (47×4, text 전략)
| Datum/Zeit (ISO 8601) | - Datum: YYYY-MM | -DD (z. B. 20 | 25-09-04) |
| --- | --- | --- | --- |
|  |  |  |  |
|  | - D atum + Zeit (UT | C bevorzugt): |  |
|  |  |  |  |
|  | YYYY-MM-DDThh | :mm:ssZ oder | mit Offset ( |
|  |  |  |  |
|  | - O ptional zusätzlic | he lokale Zeit | spalte |
|  |  |  |  |
|  | (z. B. local_time f | ür Europe/Berl | in) |
|  |  |  |  |
| Geodaten | - Punktdaten: Spa | lten lon, |  |
|  | lat in WGS 84 (E | PSG:4326), D | ezimalgrad |
|  |  |  |  |
|  | - Flächen/Linien: z | usätzliche Sp | alte wkt |
|  |  |  |  |
|  | (WKT in EPSG:43 | 26) oder sepa | rate GeoJSO |
|  |  |  |  |
|  | Distribution bere | itstellen |  |
|  |  |  |  |
|  | - Für große Geodat | ensätze wird | GeoParquet |
|  |  |  |  |
|  | für 3D-Daten Cit | yGML |  |
|  |  |  |  |
|  |  |  |  |
| matierungsrichtlinien | (Detail) |  |  |
|  |  |  |  |
|  |  |  |  |
| 4.1. Trennzeichen & Dezimaltrennung |  |  |  |
|  |  |  |  |
| Feldtrennzeichen | Semikolon (;) |  |  |
|  |  |  |  |
| Dezimaltrennzeichen | Komma (,) |  |  |
|  |  |  |  |
| Quoting-Regel | Enthält ein Feld da | s Trennzeiche | n, Anführun |
|  | einen Zeilenumbru | ch, dann Feld | in „…“, inter |
|  |  |  |  |
| Beispiel | „Mueller, Thomas“; | 42;“Berlin“ |  |
|  |  |  |  |
| 4.2. Zahlen-, Einheiten- & Währungsform | ate |  |  |
|  |  |  |  |
| Keine Einheiten im Zahlenwert | also 4 statt 4€ |  |  |
|  |  |  |  |
| Einheiten über Spaltennamen | (flaeche_qm) oder | (waehrung) |  |
|  |  |  |  |
| oder Zusatzspalten |  |  |  |
|  |  |  |  |
| Negative Werte | Vorzeichen - unmit | telbar vor der | Zahl (z. B. -1 |

### p.6 표 1 (36×7, text 전략)
|  |  |  |  |  |  |  |
| --- | --- | --- | --- | --- | --- | --- |
|  | 5. Ze | i | chenkodierung |  |  |  |
|  |  |  |  |  |  |  |
|  |  |  |  |  |  |  |
|  |  |  | Standard | UTF-8 ohne | BOM |  |
|  |  |  |  |  |  |  |
|  |  |  | Abweichungen | Nur ausnahm | sweise; in | Metadaten |
|  |  |  |  | Dateinamen | ausweisen | (z. B. _cp12 |
|  |  |  |  |  |  |  |
|  |  |  |  |  |  |  |
|  | 6. Fe | h | lende Werte & Sonder | fälle |  |  |
|  |  |  |  |  |  |  |
|  |  |  |  |  |  |  |
|  |  |  | Fehlend/unbekannt | Feld leer lass | en. |  |
|  |  |  |  |  |  |  |
|  |  |  | Null vs. leeres Feld | Wenn 0 eine | gültige Za | hl ist, unter |
|  |  |  |  | leeren Feld ( | unbekannt/ | nicht vorha |
|  |  |  |  |  |  |  |
|  |  |  | Mehrfachwerte | Nach Möglic | hkeit norm | alisieren (ei |
|  |  |  |  | Wo unverme | idbar, Tren | nzeichen in |
|  |  |  |  |  |  |  |
|  |  |  |  | tieren (z. B. P | ipe \|) und | konsistent |
|  |  |  |  |  |  |  |
|  |  |  |  |  |  |  |
|  | 7. Bei |  | spiel |  |  |  |
|  |  |  |  |  |  |  |
|  |  |  |  |  |  |  |
|  |  | id | ;name;alter;stadt;preis;waehrung |  |  |  |
|  |  |  |  |  |  |  |
|  |  | 1 | ;Max;35;Berlin;9,99;EUR |  |  |  |
|  |  |  |  |  |  |  |
|  |  | 2 | ;Anna;28;Hamburg;14,50;EUR |  |  |  |
|  |  |  |  |  |  |  |
|  |  | 3 | ;Thomas;42;Koeln;7,89;EUR |  |  |  |
|  |  |  |  |  |  |  |
|  |  | 4 | ;Eva;31;Muenchen;5,00;EUR |  |  |  |

### p.7 표 1 (61×7, text 전략)
|  |  |  |  |  |  |  |
| --- | --- | --- | --- | --- | --- | --- |
|  | Standar |  | disierung von | Merkmalen |  |  |
|  |  |  |  |  |  |  |
|  |  |  |  |  |  |  |
|  |  | S | tandardisierte Merkmale (einh | eitliche Feldnamen, feste K | atalogwerte, e | indeutige IDs) ma |
|  |  |  |  |  |  |  |
|  |  | v | ergleichbar, verknüpfbar und | automatisierbar. Sie verhind | ern Tipp- und | Schreibvarianten, |
|  |  |  |  |  |  |  |
|  |  | m | anuelle Mappings und Fehlin | terpretationen und erhöhen | damit die Dat | enqualität. |
|  |  |  |  |  |  |  |
|  |  |  |  |  |  |  |
|  | Ortsbez | i | rke |  |  |  |
|  |  |  |  |  |  |  |
|  |  |  |  |  |  |  |
|  |  | Ei | n häufiges Merkmal zur klein | räumigen Auswertung sind | die Ortsbezirke | in Wiesbaden. |
|  |  |  |  |  |  |  |
|  |  | V | erpflichtende Felder |  |  |  |
|  |  |  |  |  |  |  |
|  |  | - | ortsbezirk_nummer (Schlüsse | l, eindeutig, numerisch) |  |  |
|  |  |  |  |  |  |  |
|  |  | - | ortsbezirk_name (Klartext, le | sbar) |  |  |
|  |  |  |  |  |  |  |
|  |  | R | eferenz |  |  |  |
|  |  |  |  |  |  |  |
|  |  | G | rundlage ist eine zentrale, ver | sionierte Referenztabelle, d | ie unter XXXX | LINK XXXX bereit |
|  |  |  |  |  |  |  |
|  |  | U | msetzung |  |  |  |
|  |  |  |  |  |  |  |
|  |  | ‑ | Neue und überarbeitete Date | nsätze müssen diese Felder | verpflichtend e | nthalten. |
|  |  |  |  |  |  |  |
|  |  | - | Bestandsdaten werden schrit | tweise gemappt. |  |  |
|  |  |  |  |  |  |  |
|  |  | - | Damit wird ein stabiler räuml | icher Bezug geschaffen, |  |  |
|  |  |  |  |  |  |  |
|  |  |  | auf dem weitere standardisie | rte Merkmale aufsetzen kön | nen. |  |
|  |  |  |  |  |  |  |
| id | name |  | id name |  |  | 31 |
|  |  |  |  |  |  | 21 |
| 01 | Mitte |  | 22 Heßloch |  |  |  |
| 02 | Nordost |  | 23 Kloppenheim |  | 02 | 22 |
| 03 | Südost |  | 24 Igstadt |  | 11 |  |
|  |  |  |  | 07 |  |  |
|  |  |  |  |  |  |  |
| 06 | Rheingauviertel, |  | 25 Nordenstadt |  |  | 23 |
|  | Hollerborn |  | 26 Delkenheim | 16 |  | 12 |
| 07 | Klarenthal |  | 27 Schierstein |  | 08 06 01 |  |
|  |  |  |  | 28 |  |  |
| 08 | Westend, |  | 28 Frauenstein |  | 0 | 3 |
|  | Bleichstraße |  |  |  |  |  |
|  |  |  | 31 Naurod |  |  |  |
| 11 | Sonnenberg |  | 32 Auringen |  |  | 13 |
| 12 | Bierstadt |  |  | 27 | 14 |  |
|  |  |  | 33 Medenbach |  |  |  |
| 13 | Erbenheim |  |  |  |  | 51 |
|  |  |  | 34 Breckenheim |  |  |  |
| 14 | Biebrich |  |  |  |  |  |
|  |  |  | 51 Amöneburg |  |  | 52 |
| 16 | Dotzheim |  |  |  |  |  |
|  |  |  | 52 Kastel |  |  |  |
| 21 | Rambach |  |  |  |  | 53 |
|  |  |  | 53 Kostheim |  |  |  |

### p.8 표 1 (54×7, text 전략)
| Metadat  | enstand | ards |  |  |  |  |
| --- | --- | --- | --- | --- | --- | --- |
|  |  |  |  |  |  |  |
|  |  |  |  |  |  |  |
| A | lle CSV-Datensätz | e werden zusätzlich | mit DCAT- | AP.de -konform | en Metadat | en beschrieb |
|  |  |  |  |  |  |  |
| D | ies gewährleistet: |  |  |  |  |  |
|  |  |  |  |  |  |  |
| ‑ | Auffindbarkeit in | nationalen/europäis | chen Portal | en |  |  |
|  |  |  |  |  |  |  |
| - | Standardisiertes | Harvesting für weiter | e Portale w | ie Open Data H | essen oder | GovData |
|  |  |  |  |  |  |  |
| - | Einheitliche Besc | hreibung wie Quelle, | Aktualität | und Lizenz |  |  |
|  |  |  |  |  |  |  |
|  |  |  |  |  |  |  |
| Qualität  | ssicheru | ng und G | overn | ance |  |  |
|  |  |  |  |  |  |  |
|  |  |  |  |  |  |  |
| D | ie Einhaltung der | Datenstandards wird | durch den | Open Data Bea | uftragten ( | Amt für Stat |
|  |  |  |  |  |  |  |
| St | adtforschung) ko | ordiniert und gewäh | rleisten die | Umsetzung von | ‚Open per | Default‘ für |
|  |  |  |  |  |  |  |
| st | adt Wiesbaden: |  |  |  |  |  |
|  |  |  |  |  |  |  |
| - | Prüfung aller Sta | ndards vor Veröffentl | ichung |  |  |  |
|  |  |  |  |  |  |  |
| - | Anonymisierung | nach bewährten stat | istischen Ve | rfahren |  |  |
|  |  |  |  |  |  |  |
| - | Konsistenz zwisc | hen internen und öff | entlichen D | atenbeständen |  |  |
|  |  |  |  |  |  |  |
| Aktualisierungen de | s Leitfadens |  |  |  |  |  |
|  |  |  |  |  |  |  |
| Dieser Leitfaden wird re | gelmäßig überpr | üft und an neue Stan | dards oder | Anforderungen | angepasst. | Änderungen |
|  |  |  |  |  |  |  |
| wiesbaden.de bereitges | tellt unter https:// | www.wiesbaden.de/ | leben-in-w | iesbaden/stadtp | ortraet/ope | n-data/leitf |
|  |  |  |  |  |  |  |
| IMPRESSUM |  |  |  |  |  |  |
|  |  |  |  |  |  |  |
| Herausgeber Landesh | auptstadt Wiesba | den\| Der Magistrat - | Dezernat VII | \| Amt für Statis | tik und Stad | tforschung ( |
|  |  |  |  |  |  |  |
| Wilhelmstraße 32 \| 6518 | 3 Wiesbaden \| Op | en Data Beauftragter | der Landesh | auptstadt Wiesb | aden |  |
|  |  |  |  |  |  |  |
| Vertretungsberechtigte P | erson: Oberbürger | meister Gert-Uwe Me | nde |  |  |  |
|  |  |  |  |  |  |  |
| Kontakt E-Mail: opend | ata@wiesbaden.d | e \| Telefon: 0611 31- | 3285 |  |  |  |
|  |  |  |  |  |  |  |
| Redaktionell verant | wortlich |  |  |  |  |  |
|  |  |  |  |  |  |  |
| Amt für Statistik und Sta | dtforschung (12), | Landeshauptstadt Wi | esbaden |  |  |  |
|  |  |  |  |  |  |  |
| Gestaltung Wiesbade | n Congress & Mark | eting GmbH |  |  |  |  |
|  |  |  |  |  |  |  |
| Lizenz Diese Publikatio | n (Text und Gestal | tung) steht unter der | Lizenz Creat | ive Commons |  |  |
|  |  |  |  |  |  |  |
| Namensnennung 4.0 Inte | rnational (CC BY | 4.0). Volltext: https://c | reativecom | mons.org/license | s/by/4.0/ |  |
