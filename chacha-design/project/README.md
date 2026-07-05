# Chacha Trainer — Inhalte & Betrieb / 콘텐츠·운영 가이드

Browser-Lerntrainer (SQL · Python · Viz · Geo · Hackathon) mit Quests, Streak, Review-Queue und Chacha-AI-Coach.
브라우저 학습 트레이너 — 퀘스트·스트릭·복습 큐·Chacha AI 코치 포함.

## Struktur / 구조

```
Chacha Trainer.dc.html   ← die App (im Browser öffnen)
problems/manifest.json   ← Kategorien + Set-Registry (hier neue Sets eintragen)
problems/*.json          ← je ein Aufgaben-Set (VS Code로 편집)
data/config.json         ← Ziel-Datum, Meilensteine, Ollama-URL/-Modell
```

Fortschritt (XP, Streak, gelöste Aufgaben, Review-Queue) liegt im Browser-localStorage
unter dem Schlüssel `chachaTrainer.v1`. Löschen = Reset. 진행상황은 localStorage에 저장됩니다.

## Neues Set anlegen / 새 세트 추가 (VS Code)

1. `problems/mein-set.json` anlegen — Minimalschema:

```json
{
  "id": "mein-set",
  "engine": "sql | python | quiz",
  "title_de": "…", "title_ko": "…",
  "beschreibung_de": "…", "beschreibung_ko": "…",
  "theory_de": "…", "theory_ko": "…",
  "setup": "CREATE TABLE … / Python-Setup-Code",
  "tasks": [
    {
      "id": "t1",
      "q_de": "…", "q_ko": "…",
      "hint_de": "…", "hint_ko": "…",
      "starter": "…",
      "solution": "…",
      "ordered": true
    }
  ]
}
```

2. In `problems/manifest.json` unter `sets` registrieren:
   `{ "id": "mein-set", "category": "sql", "file": "problems/mein-set.json" }`
3. Seite neu laden. Fertig. — 저장 후 새로고침하면 반영됩니다.

Regeln / 규칙:
- **SQL**: Bewertet wird durch Vergleich *deiner Ergebniszeilen* mit denen der `solution` —
  keine erwarteten Werte pflegen. `"ordered": true`, wenn die Sortierung Teil der Aufgabe ist.
- **Python**: Vergleich der `print()`-Ausgabe (stdout) mit der der `solution`. Nur Standardbibliothek.
- **Quiz**: statt `starter/solution`: `options` (Array aus `{de, ko}`), `correct` (Index), `explain_de/ko`.
- **Geo-Sets**: `"geo": true` + `"pois": [{name, lat, lon}]` → Karten-Button (MapLibre) erscheint.

## Lokal ausführen / 로컬 실행 (VS Code)

- Am einfachsten: VS Code Extension **Live Server** → „Open with Live Server".
- Oder: `python3 -m http.server 8000` im Projektordner → http://localhost:8000
- Die Ausführungs-Engines kommen per CDN (Internet nötig):
  sql.js (SQLite) · Pyodide (Python) · MapLibre GL (Karte).

## Chacha AI (Ollama)

Der Coach ruft `data/config.json → ollama.url` auf (Standard `http://localhost:11434`).
Damit der Browser zugreifen darf, Ollama mit CORS-Freigabe starten:

```bash
OLLAMA_ORIGINS="*" ollama serve
ollama pull qwen2.5-coder:3b
```

Ohne erreichbares Ollama läuft automatisch der **Offline-Coach**
(Hinweise aus den Set-JSONs, Themen-Erklärungen, Motivation). — Ollama가 없으면
오프라인 코치가 자동으로 대응합니다.

## Engine-Hinweise / 엔진 참고

- SQL läuft auf SQLite (sql.js). Fenster-Funktionen ✓. Fehlen Mathe-Funktionen
  (acos …), registriert die App sie automatisch nach.
- Pyodide lädt beim ersten Python-Check (~8 MB, einmalig pro Sitzung).
- PGlite (echtes PostgreSQL im Browser) ist der nächste Ausbauschritt —
  Sets sind vorbereitet als `planned` im Manifest.
