import { InlineMd } from '../../shared/MiniMarkdown.jsx'
import { pythonErrorHelp, pythonResultHint } from '../data/aiCoach.js'
// Ported from app.js's banner()/sqlTable()/case-row string builders — same markup/classes,
// now as JSX so React escapes text content instead of app.js's manual escapeHtml() calls.
export function Banner({ kind, children }) {
  const cls = { pass: 'pass', fail: 'fail', err: 'err', info: 'info' }[kind] || 'info'
  return <div className={`result-banner ${cls}`}>{children}</div>
}

export function SqlTable({ result }) {
  if (!result || !result.columns || !result.columns.length) {
    return <div className="muted">행 없음 (결과 0건 또는 컬럼 없음)</div>
  }
  return (
    <div className="tbl-wrap">
      <table className="rs">
        <thead>
          <tr>
            {result.columns.map((c, i) => (
              <th key={i}>{c}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {(result.values || []).map((row, ri) => (
            <tr key={ri}>
              {row.map((cell, ci) =>
                cell === null ? (
                  <td className="null" key={ci}>
                    NULL
                  </td>
                ) : (
                  <td key={ci}>{String(cell)}</td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function SqlErrorHelp({ tips, title = '빠른 점검' }) {
  if (!tips.length) return null
  return (
    <div className="sql-help">
      <div className="sql-help-title">{title}</div>
      <ul>
        {tips.map((t, i) => (
          <li key={i}><InlineMd text={t} /></li>
        ))}
      </ul>
    </div>
  )
}

export function CaseRows({ cases }) {
  return (
    <>
      {cases.map((c, i) => {
        if (c.error) {
          return (
            <div className="case-row fail" key={i}>
              <div className="case-mark">✗</div>
              <div className="case-body">
                <div>
                  <span className="lbl">호출:</span> <code>{c.call}</code>
                </div>
                <div className="lbl">예외 발생:</div>
                <pre className="errbox" style={{ margin: '4px 0 0' }}>
                  {c.error}
                </pre>
                <SqlErrorHelp title="💡 이 오류는 이런 뜻이에요" tips={pythonErrorHelp(c.error, '')} />
              </div>
            </div>
          )
        }
        return (
          <div className={`case-row ${c.pass ? 'pass' : 'fail'}`} key={i}>
            <div className="case-mark">{c.pass ? '✓' : '✗'}</div>
            <div className="case-body">
              <div>
                <span className="lbl">호출:</span> <code>{c.call}</code>
              </div>
              <div>
                <span className="lbl">내 결과:</span> <code>{c.got}</code>
              </div>
              {!c.pass && (
                <div>
                  <span className="lbl">기대값:</span> <code>{c.want}</code>
                </div>
              )}
              {!c.pass && pythonResultHint(c.got) && <div className="result-hint">💡 <InlineMd text={pythonResultHint(c.got)} /></div>}
            </div>
          </div>
        )
      })}
    </>
  )
}
