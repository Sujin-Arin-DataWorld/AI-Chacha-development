# Chacha Website — Drop-in für Uebung-macht-Meister

Browser-Lernwebsite: Quests · Trainer (SQLite/PGlite/Pyodide/WebR, echt ausgeführt & bewertet)
· Übersicht (gelernt/offen/wiederholen) · Roadmap · Hackathon-Zentrale · Wissen ·
**Chacha Office** (Word/Excel/PPT/Design aus einer Anfrage) · Chacha-AI-Dock (♥).
DE 주 표기 / KO 보조 · 소프트 다크 네이비 + 앰버.

## Ins Repo einbauen / 레포에 넣기

```bash
cd Uebung-macht-Meister
# ZIP-Inhalt als Ordner chacha-website/ ins Repo-Root legen, dann:
git checkout -b feat/chacha-website
git add chacha-website
git commit -m "feat: Chacha Website (Trainer, Quests, Office, Roadmap, Chacha AI)"
git push -u origin feat/chacha-website
```

## Starten / 실행 — WICHTIG: Server im REPO-ROOT

Die Website liest die große Aufgabenbibliothek des Repos (`../problems`, 36 Sets · 235 Aufgaben)
zusätzlich zu ihren eigenen Sets. Darum den Server im Repo-Root starten:

```bash
cd Uebung-macht-Meister
python3 -m http.server 8080
# → http://localhost:8080/chacha-website/
```

(VS Code Live Server: Repo-Root als Workspace öffnen, dann chacha-website/index.html „Open with Live Server".)

Engines per CDN (Internet nötig): sql.js · PGlite (echtes PostgreSQL) · Pyodide (+pandas bei Bedarf)
· WebR · MapLibre. Bewertung wie im Repo-Trainer: result_set-Vergleich bzw. io_cases (smart_eq).

## Chacha AI + Set-Generator + Office (Ollama)

```bash
OLLAMA_ORIGINS="*" ollama serve
ollama pull qwen2.5-coder:3b
```

- **Coach**: rechtes Dock (♥-Button), kennt die aktuelle Aufgabe + deinen Code.
- **Set-Generator**: Trainer → „⚗ Neues Set von Chacha" — erzeugt ein Set je Kategorie,
  Lösungen werden vor dem Speichern in der echten Engine verifiziert.
  Gespeichert im Browser; per „⇩ JSON" exportieren → `problems/` + Manifest = dauerhaft.
- **Chacha Office**: Tab OFFICE — Anfrage → Typ-Erkennung (Stichwörter) → Modell liefert NUR
  die JSON-Spec → Validierung (+1 Reparatur) → deterministische Builder
  (python-docx/openpyxl/python-pptx in Pyodide, Design=HTML) → echte Datei.
  Ohne Ollama: „Beispiel bauen" nutzt die Golden-Specs aus `office/examples/`.
  Excel-Regel: berechnete Werte immer als Formel — rechnen beim Öffnen.

Ohne erreichbares Ollama läuft der Offline-Coach (Hinweise rotieren mit den Versuchen).

## Struktur

```
index.html               ← die App
support.js               ← Runtime (nicht editieren)
problems/manifest.json   ← eigene Website-Sets + Kategorien
problems/*.json          ← eigene Sets (bilingual, VS Code로 편집)
data/config.json         ← Ziel, Meilensteine, Ollama, repo-Anbindung
data/hackathon.json      ← Pitch-Timer, Checkliste, Antipatterns
office/prompts.json      ← Office-Skill-Karten (Systemprompts + Keywords)
office/examples/*.json   ← Golden-Specs (One-Shot-Beispiele + Demo-Modus)
office/builders.py       ← deterministische Builder (läuft in Pyodide)
```

Eigene Sets: Schema in den vorhandenen JSONs; Repo-Sets nutzen das Repo-Schema
(`schema/problemset.schema.json`) und werden automatisch adaptiert (inkl. Level,
Hints-Rotation, Erklärungen nach dem Lösen).

Fortschritt (XP, Streak, Review-Queue, eigene Sets, Office-Verlauf):
localStorage `chachaTrainer.v1`. Reset: Übersicht → „Zurücksetzen".
