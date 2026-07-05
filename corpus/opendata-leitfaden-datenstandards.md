---
source: 260112_OpenData-Leitfaden_Datenstandards.pdf
fetchedAt: 2026-07-04T23:34:10.998Z
kind: pdf-extract
---
## p.1
Open Data- 
Leitfaden
Datenstandards

## p.2
2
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
	Datenstandard: Warum eigentlich?
Datenstandards sind das gemeinsame „Alphabet“ der Verwaltung: Sie legen fest, wie Informationen struk-
turiert, benannt und kodiert werden. Einheitliche Regeln (z. B. Spaltennamen, Datentypen, Trennzeichen) 
machen Daten ohne Nacharbeit austauschbar, auswertbar und kombinierbar. Das reduziert Medienbrüche 
und Fehlinterpretationen.
Nutzen im Alltag: Standardisierung steigert Datenqualität (klare Typen, Pflichtfelder, zulässige Werte), 
beschleunigt Verarbeitung (automatisierte Prüfungen, robuste Joins) und erhöht Nachvollziehbarkeit —
wichtig für Prüfungen und Rechtssicherheit.
Strategisch: Standards verringern Abhängigkeiten von Tools/Dienstleistern, erleichtern Zusammenarbeit 
und machen Daten unmittelbar nutzbar — intern wie als Open Data.
	CSV Datenstandard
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

## p.3
3
Standardprofil – DE‑Excel (verbindlich)
Trennzeichen Semikolon (;), Dezimaltrennzeichen Komma (,).
Die Entscheidung zum deutschen CSV‑Standard 
wurde bewusst entschieden, um maximale Excel-Kompatibilität  
und geringe Einstiegshürden in der Verwaltung sicherzustellen.
	1. Grundregeln auf Datei-Ebene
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
Keine Metadaten  
in der CSV-Datei
Keine Erläuterungen, Legenden oder Einheitenzeilen in der 
Datei selbst (sondern gehören in Metadaten).

## p.4
4
	2. Kopfzeile und Spalten
Headerzeile Pflicht Erste Zeile enthält die stabilen Spaltennamen.
Benennung snake_case bevorzugt (einwohner_id, strassenname);  
alternativ CamelCase (StrassenName) ist zulässig, keine 
Leerzeichen und keine Umlaute. Einheitennamen ggf. im 
Spaltennamen: flaeche_qm, laermpegel_db.
Reihenfolge fixieren Spaltenreihenfolge zwischen Versionen stabil halten und 
Änderungen versioniert dokumentieren.
Primärschlüssel Stabile, nicht bedeutungstragende IDs in eigenen Spalten 
(*_id, z. B. anlage_id).
	3. Datentypen & Formate
Text UTF-8; keine Zeilenumbrüche im Feld  
(wenn doch, dann Feld in „…“)
Ganzzahlen und  
Fließkommazahlen
- Keine Tausendertrennzeichen (1000 statt 1.000)
- Dezimaltrennzeichen Komma (,)
Währungen -  Option 1 (empfohlen): Zwei Spalten preis (numerisch) 
und waehrung (z. B. EUR)
-  Option 2: Einheit im Spaltennamen (z. B. preis_euro), 
Werte numerisch
Führende Nullen Wenn erforderlich (z. B. amtlicher_schluessel), als Text 
speichern und ggf. in Anführungszeichen: „0011“.
Boolesch true / false
Enumerationen (Katalogwerte) Nur vordefinierte Werte (z. B. status ∈ {aktiv, inaktiv, ge-
plant}) verwenden; Liste im README/Schema pflegen.

## p.5
5
Datum/Zeit (ISO 8601) - Datum: YYYY-MM-DD (z. B. 2025-09-04)
-  Datum + Zeit (UTC bevorzugt):  
YYYY-MM-DDThh:mm:ssZ oder mit Offset (z. B. +01:00)
-  Optional zusätzliche lokale Zeitspalte  
(z. B. local_time für Europe/Berlin)
Geodaten -  Punktdaten: Spalten lon,  
lat in WGS 84 (EPSG:4326), Dezimalgrad
-  Flächen/Linien: zusätzliche Spalte wkt  
(WKT in EPSG:4326) oder separate GeoJSON- 
Distribution bereitstellen
-  Für große Geodatensätze wird GeoParquet empfohlen,  
für 3D-Daten CityGML
	4. Formatierungsrichtlinien (Detail)
4.1. Trennzeichen & Dezimaltrennung
Feldtrennzeichen Semikolon (;)
Dezimaltrennzeichen Komma (,)
Quoting-Regel Enthält ein Feld das Trennzeichen, Anführungszeichen oder 
einen Zeilenumbruch, dann Feld in „…“, interne „ als „“.
Beispiel „Mueller, Thomas“;42;“Berlin“
4.2. Zahlen-, Einheiten- & Währungsformate
Keine Einheiten im Zahlenwert also 4 statt 4€
Einheiten über Spaltennamen 
oder Zusatzspalten
(flaeche_qm) oder (waehrung)
Negative Werte Vorzeichen - unmittelbar vor der Zahl (z. B. -12,5)

## p.6
6
	5. Zeichenkodierung
Standard UTF-8 ohne BOM
Abweichungen Nur ausnahmsweise; in Metadaten und  
Dateinamen ausweisen (z. B. _cp1252.csv)
	6. Fehlende Werte & Sonderfälle
Fehlend/unbekannt Feld leer lassen.
Null vs. leeres Feld Wenn 0 eine gültige Zahl ist, unterscheidet sie sich vom 
leeren Feld (unbekannt/nicht vorhanden).
Mehrfachwerte Nach Möglichkeit normalisieren (eine Zeile pro Einheit). 
Wo unvermeidbar, Trennzeichen in Unterfeldern dokumen-
tieren (z. B. Pipe |) und konsistent anwenden.
	7. Beispiel
id;name;alter;stadt;preis;waehrung
1;Max;35;Berlin;9,99;EUR
2;Anna;28;Hamburg;14,50;EUR
3;Thomas;42;Koeln;7,89;EUR
4;Eva;31;Muenchen;5,00;EUR

## p.7
7
	Standardisierung von Merkmalen
Standardisierte Merkmale (einheitliche Feldnamen, feste Katalogwerte, eindeutige IDs) machen Daten 
vergleichbar, verknüpfbar und automatisierbar. Sie verhindern Tipp- und Schreibvarianten, reduzieren 
manuelle Mappings und Fehlinterpretationen und erhöhen damit die Datenqualität.
	Ortsbezirke
Ein häufiges Merkmal zur kleinräumigen Auswertung sind die Ortsbezirke in Wiesbaden.
Verpflichtende Felder
- ortsbezirk_nummer (Schlüssel, eindeutig, numerisch)
- ortsbezirk_name (Klartext, lesbar)
Referenz
Grundlage ist eine zentrale, versionierte Referenztabelle, die unter XXXX LINK XXXX bereitgestellt wird.
Umsetzung
‑ Neue und überarbeitete Datensätze müssen diese Felder verpflichtend enthalten.
- Bestandsdaten werden schrittweise gemappt.
-  Damit wird ein stabiler räumlicher Bezug geschaffen,  
auf dem weitere standardisierte Merkmale aufsetzen können.
id name
01 Mitte
02 Nordost
03 Südost
06 Rheingauviertel,  
 Hollerborn
07 Klarenthal
08 Westend,  
 Bleichstraße
11 Sonnenberg
12 Bierstadt
13 Erbenheim
14 Biebrich
16 Dotzheim
21 Rambach
id name 
22 Heßloch
23 Kloppenheim
24 Igstadt
25 Nordenstadt
26 Delkenheim
27 Schierstein
28 Frauenstein
31 Naurod
32 Auringen
33 Medenbach
34 Breckenheim
51 Amöneburg
52 Kastel
53 Kostheim
01
02
03
06
07
08
11
12
13
14
16
21
23
22
25
24
26
27
28
31
32
33
34
51
52
53

## p.8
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
	Metadatenstandards
Alle CSV-Datensätze werden zusätzlich mit DCAT-AP.de -konformen Metadaten beschrieben.  
Dies gewährleistet:
‑ Auffindbarkeit in nationalen/europäischen Portalen
- Standardisiertes Harvesting für weitere Portale wie Open Data Hessen oder GovData
- Einheitliche Beschreibung wie Quelle, Aktualität und Lizenz
	Qualitätssicherung und Governance
Die Einhaltung der Datenstandards wird durch den Open Data Beauftragten (Amt für Statistik und
Stadtforschung) koordiniert und gewährleisten die Umsetzung von ‚Open per Default‘ für die Landeshaupt-
stadt Wiesbaden:
- Prüfung aller Standards vor Veröffentlichung
- Anonymisierung nach bewährten statistischen Verfahren
- Konsistenz zwischen internen und öffentlichen Datenbeständen
Aktualisierungen des Leitfadens
Dieser Leitfaden wird regelmäßig überprüft und an neue Standards oder Anforderungen angepasst. Änderungen werden auf 
wiesbaden.de bereitgestellt unter https://www.wiesbaden.de/leben-in-wiesbaden/stadtportraet/open-data/leitfaeden.
