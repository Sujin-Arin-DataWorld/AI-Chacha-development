import { useEffect, useState } from 'react'

import { ErrorBanner, PreviewFrame, postJson, withDownloadName } from './shared.jsx'

// 🗄 실데이터 조회 — /api/ai/data 배선 (감사 R6). read-only 2중 안전판(SELECT/WITH만 +
// 읽기 전용 트랜잭션), 근거(실행 SQL·행수)는 항상 노출. AI_DATA_DB 미설정이면 서버가 501로
// 정직하게 알려준다 — 탭을 숨기지 않고 그 메시지를 그대로 보여준다(능력 위장 금지).

export function DataTool() {
  const [status, setStatus] = useState('probe') // probe | ready | off
  const [offMessage, setOffMessage] = useState('')
  const [tables, setTables] = useState(null)
  const [sql, setSql] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [result, setResult] = useState(null)
  const [xlsx, setXlsx] = useState(null)

  useEffect(() => {
    let cancelled = false
    postJson('/api/ai/data', { action: 'tables' })
      .then((data) => {
        if (cancelled) return
        setStatus('ready')
        setTables(Array.isArray(data.tables) ? data.tables : data.rows || null)
      })
      .catch((e) => {
        if (cancelled) return
        if (e.status === 501) {
          setStatus('off')
          setOffMessage(e.message || 'AI_DATA_DB 미설정')
        } else {
          setStatus('ready') // 조회 자체 실패는 실행 시점에 다시 드러난다
        }
      })
    return () => { cancelled = true }
  }, [])

  async function run() {
    if (busy || !sql.trim()) return
    setBusy(true)
    setError(null)
    setResult(null)
    setXlsx(null)
    try {
      const data = await postJson('/api/ai/data', { sql: sql.trim() })
      setResult(data)
    } catch (e) {
      setError(e.message || String(e))
    } finally {
      setBusy(false)
    }
  }

  async function toExcel() {
    if (!result || busy) return
    setBusy(true)
    setError(null)
    try {
      const conv = await postJson('/api/ai/office/compose/convert', {
        from: 'data',
        to: 'xlsx',
        result: { columns: result.columns, rows: result.rows, sql: result.sql },
      })
      const built = await postJson('/api/ai/office/build', { type: 'xlsx', spec: conv.spec })
      setXlsx({ ...built, spec: conv.spec })
    } catch (e) {
      setError(e.message || String(e))
    } finally {
      setBusy(false)
    }
  }

  if (status === 'off') {
    return (
      <>
        <h2 style={{ marginTop: 0 }}>🗄 실데이터 조회</h2>
        <div className="result-banner err" style={{ marginTop: 8 }}>
          ⚠ 이 기능은 지금 꺼져 있습니다 — {offMessage}
        </div>
        <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>
          .env에 <code>AI_DATA_DB</code>(read-only 연결 문자열)를 설정하면 켜집니다 (런북 9절).
        </div>
      </>
    )
  }

  return (
    <>
      <h2 style={{ marginTop: 0 }}>🗄 실데이터 조회 (read-only)</h2>
      <div className="muted" style={{ fontSize: 12, marginBottom: 8 }}>
        SELECT/WITH만 실행됩니다 (쓰기 영구 미지원). 실행된 SQL과 행수가 근거로 함께 표시됩니다.
      </div>
      {status === 'probe' && <div className="muted" style={{ fontSize: 12 }}>연결 확인 중…</div>}
      {Array.isArray(tables) && tables.length > 0 && (
        <details style={{ marginBottom: 8 }}>
          <summary className="muted" style={{ cursor: 'pointer', fontSize: 12 }}>테이블 {tables.length}개</summary>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
            {tables.map((t, i) => {
              const name = typeof t === 'string' ? t : (Array.isArray(t) ? t[0] : t.name || JSON.stringify(t))
              return (
                <button key={i} className="office-hist-btn" onClick={() => setSql((s) => s || `SELECT * FROM ${name} LIMIT 20`)}>
                  {name}
                </button>
              )
            })}
          </div>
        </details>
      )}
      <div className="chacha-office-form">
        <label>
          <div className="muted" style={{ marginBottom: 4 }}>SQL (SELECT/WITH)</div>
          <textarea value={sql} onChange={(e) => setSql(e.target.value)} placeholder="SELECT … FROM … LIMIT 20" spellCheck={false} style={{ fontFamily: 'ui-monospace, monospace' }} />
        </label>
        <button className="btn primary" disabled={busy || !sql.trim()} onClick={run} style={{ alignSelf: 'flex-start' }}>
          {busy ? '조회 중…' : '실행'}
        </button>
      </div>
      <ErrorBanner error={error} />
      {result && (
        <div style={{ marginTop: 12 }}>
          <div className="result-banner pass">
            ✓ {result.rowCount ?? (result.rows || []).length}행 — <code>{result.sql}</code>
          </div>
          {result.honesty && <div className="muted" style={{ fontSize: 11, marginTop: 4 }}>ℹ {result.honesty}</div>}
          <div style={{ overflowX: 'auto', marginTop: 8 }}>
            <table className="office-data-table">
              <thead>
                <tr>{(result.columns || []).map((c, i) => <th key={i}>{c}</th>)}</tr>
              </thead>
              <tbody>
                {(result.rows || []).slice(0, 100).map((r, i) => (
                  <tr key={i}>{(Array.isArray(r) ? r : [r]).map((c, j) => <td key={j}>{c == null ? '' : String(c)}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </div>
          {(result.rows || []).length > 100 && <div className="muted" style={{ fontSize: 11 }}>…상위 100행만 표시 (전체는 Excel로)</div>}
          <div className="office-actions" style={{ marginTop: 8 }}>
            <button className="btn" onClick={toExcel} disabled={busy}>
              ▦ Excel로
            </button>
          </div>
          {xlsx && xlsx.downloadUrl && (
            <div style={{ marginTop: 8 }}>
              <div className="result-banner pass">✓ Excel 생성 — <code>{xlsx.outputPath}</code></div>
              <div className="office-actions" style={{ marginTop: 6 }}>
                <a className="btn primary" href={withDownloadName(xlsx.downloadUrl, xlsx.spec && xlsx.spec.title, xlsx.outputPath)} download>
                  ⇩ 다운로드
                </a>
              </div>
              {xlsx.previewHtml && (
                <div className="office-preview-wrap">
                  <PreviewFrame html={xlsx.previewHtml} />
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </>
  )
}
