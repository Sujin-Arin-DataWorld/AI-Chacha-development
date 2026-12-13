import { MiniMarkdown } from '../../shared/MiniMarkdown.jsx'

const LANG_LABEL = { sql: 'SQL', postgres: 'PG', python: 'PYTHON', r: 'R' }

// Ported from app.js's renderSetInfo() — set title/schema-note/lessons/JD-source card.
export function SetInfo({ s }) {
  const lessons = Array.isArray(s.lessons) ? s.lessons : []
  return (
    <div className="set-info-card">
      <h2>
        {s.title} <span className={`lang-tag ${s.lang}`}>{LANG_LABEL[s.lang] || s.lang}</span>
      </h2>
      {s.schema_note && <div className="schema-box">{s.schema_note}</div>}
      {lessons.length > 0 && (
        <div className="lessons">
          {lessons.map((l, i) => (
            <details className="lesson-card" open={i === 0} key={i}>
              <summary>📚 {l.title || `수업 ${i + 1}`}</summary>
              <div className="lesson-body">
                <MiniMarkdown text={l.body || ''} />
                {l.example && <pre className="concept-example">{l.example}</pre>}
              </div>
            </details>
          ))}
        </div>
      )}
      {s.source && (
        <details className="jd">
          <summary>JD / 출처 보기</summary>
          <div className="jd-body">{s.source}</div>
        </details>
      )}
    </div>
  )
}
