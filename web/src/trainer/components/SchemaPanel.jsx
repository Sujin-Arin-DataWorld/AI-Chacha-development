import { useState } from 'react'
import { parseSeedTables, isSqlLike } from '../data/aiCoach.js'
import { SqlTable } from './OutputParts.jsx'

// Ported from app.js's renderSchemaPanel()/bindSchemaPanel(): CREATE TABLE parse → table
// cards, "예시 3행" toggles a cached sample-rows fetch via the active SQL/PG runner.
export function SchemaPanel({ s, runner }) {
  const [samples, setSamples] = useState({}) // table -> {html: <SqlTable/>-ready result, error}
  const [open, setOpen] = useState({})

  if (isSqlLike(s.lang)) {
    const tables = parseSeedTables(s.seed_sql)
    const note = s.schema_note ? <div className="schema-note-line">{s.schema_note}</div> : null
    if (!tables.length) {
      return note ? (
        <div className="schema-panel">
          <div className="schema-panel-head">📋 테이블 구조</div>
          {note}
        </div>
      ) : null
    }

    async function toggleSample(table) {
      if (samples[table]) {
        setOpen((o) => ({ ...o, [table]: !o[table] }))
        return
      }
      setOpen((o) => ({ ...o, [table]: true }))
      try {
        const r = await runner.run.mutateAsync({ seed: s.seed_sql, query: `SELECT * FROM ${table} LIMIT 3` })
        setSamples((prev) => ({ ...prev, [table]: r }))
      } catch (e) {
        setSamples((prev) => ({ ...prev, [table]: { ok: false, error: String((e && e.message) || e) } }))
      }
    }

    return (
      <div className="schema-panel">
        <div className="schema-panel-head">
          📋 테이블 구조{' '}
          <span className="schema-panel-sub">어떤 컬럼을 쓸지 여기서 확인 — '예시 3행'으로 실제 데이터를 봅니다</span>
        </div>
        <div className="schema-tables">
          {tables.map((t) => (
            <div className="schema-table-card" key={t.name}>
              <div className="schema-table-head">
                <span className="schema-table-name">{t.name}</span>
                <button type="button" className="btn tiny sample-btn" onClick={() => toggleSample(t.name)}>
                  예시 3행
                </button>
              </div>
              <div className="schema-cols">
                {t.cols.map((c) => (
                  <span className="schema-col" key={c.name}>
                    <strong>{c.name}</strong>
                    {c.type ? <em> {c.type}</em> : null}
                  </span>
                ))}
              </div>
              {open[t.name] && (
                <div className="sample-out">
                  {!samples[t.name] ? (
                    <div className="muted">불러오는 중…</div>
                  ) : samples[t.name].ok ? (
                    <SqlTable result={samples[t.name].result} />
                  ) : (
                    <div className="muted">샘플 조회 실패: {samples[t.name].error}</div>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
        {note}
      </div>
    )
  }

  return s.schema_note ? (
    <details className="schema-panel schema-collapsible">
      <summary className="schema-panel-head">📋 데이터 구조 <span className="schema-panel-sub">펼쳐 보기</span></summary>
      <div className="schema-note-line">{s.schema_note}</div>
    </details>
  ) : null
}
