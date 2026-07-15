import { useState } from 'react'

import { CopyButton, ErrorBanner, LANGS, PreviewFrame, loadOfficeHistory, postJson, withDownloadName } from './shared.jsx'

// 🌐 번역 — 텍스트 번역(원문/번역 나란히) + 문서 번역(스펙 통째 번역→미리보기→재빌드).
// 문서 번역은 /api/ai/office/translate-spec — 수식·레이아웃은 보존되고 사람 글만 번역된다.

function TextTranslate() {
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('de')
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [out, setOut] = useState('')
  const [error, setError] = useState(null)

  async function submit() {
    if (busy || !text.trim()) return
    setBusy(true)
    setError(null)
    setOut('')
    try {
      // 스트리밍 지원 서버면 점진 렌더 (Content-Type 분기 — 구서버 호환).
      const r = await fetch('/api/ai/translate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: text.trim(), to, from: from || null, stream: true }),
      })
      const ctype = String(r.headers.get('content-type') || '')
      if (r.ok && ctype.includes('ndjson') && r.body) {
        const reader = r.body.getReader()
        const decoder = new TextDecoder()
        let buffer = ''
        let acc = ''
        for (;;) {
          const { done, value } = await reader.read()
          if (done) break
          buffer += decoder.decode(value, { stream: true })
          let idx
          while ((idx = buffer.indexOf('\n')) >= 0) {
            const line = buffer.slice(0, idx).trim()
            buffer = buffer.slice(idx + 1)
            if (!line) continue
            let evt
            try { evt = JSON.parse(line) } catch { continue }
            if (evt.event === 'delta' && evt.text) { acc += evt.text; setOut(acc) }
            else if (evt.event === 'done') { if (evt.answer) { acc = evt.answer; setOut(acc) } }
            else if (evt.event === 'error') throw new Error(evt.error || '번역 실패')
          }
        }
        if (!acc.trim()) throw new Error('빈 응답')
      } else {
        const data = await r.json()
        if (!r.ok) throw new Error(data.error || '번역 실패')
        setOut(data.translation || '')
      }
    } catch (e) {
      setError(e.message || String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className="chacha-office-form">
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <label style={{ flex: 1, minWidth: 120 }}>
            <div className="muted" style={{ marginBottom: 4 }}>원본 언어(선택)</div>
            <select value={from} onChange={(e) => setFrom(e.target.value)}>
              <option value="">자동 감지</option>
              {LANGS.map((l) => (
                <option value={l.value} key={l.value}>
                  {l.label}
                </option>
              ))}
            </select>
          </label>
          <label style={{ flex: 1, minWidth: 120 }}>
            <div className="muted" style={{ marginBottom: 4 }}>번역할 언어</div>
            <select value={to} onChange={(e) => setTo(e.target.value)}>
              {LANGS.map((l) => (
                <option value={l.value} key={l.value}>
                  {l.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label>
          <div className="muted" style={{ marginBottom: 4 }}>텍스트</div>
          <textarea placeholder="번역할 문장을 입력하세요" value={text} onChange={(e) => setText(e.target.value)} />
        </label>
        <button className="btn primary" disabled={busy || !text.trim()} onClick={submit} style={{ alignSelf: 'flex-start' }}>
          {busy ? '번역 중…' : '번역'}
        </button>
      </div>
      <ErrorBanner error={error} />
      {out && (
        <div className="office-translate-grid" style={{ marginTop: 12 }}>
          <div>
            <div className="muted" style={{ fontSize: 10, letterSpacing: '.1em', marginBottom: 4 }}>원문</div>
            <div className="office-translate-pane">{text}</div>
          </div>
          <div>
            <div className="muted" style={{ fontSize: 10, letterSpacing: '.1em', marginBottom: 4 }}>번역</div>
            <div className="office-translate-pane">{out}</div>
            <CopyButton text={out} />
          </div>
        </div>
      )}
    </>
  )
}

function DocTranslate() {
  const [to, setTo] = useState('de')
  const [specText, setSpecText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [result, setResult] = useState(null) // { spec, previewHtml, stats, warnings }
  const [sourcePreview, setSourcePreview] = useState(null)
  const [built, setBuilt] = useState(null)
  const history = loadOfficeHistory()

  function useHistory(h) {
    setSpecText(JSON.stringify(h.spec, null, 2))
    setResult(null)
    setBuilt(null)
  }

  async function run() {
    if (busy) return
    let spec
    try {
      spec = JSON.parse(specText)
    } catch {
      return setError('JSON ✗ — 스펙(JSON)을 붙여넣거나 히스토리에서 선택하세요')
    }
    setBusy(true)
    setError(null)
    setResult(null)
    setBuilt(null)
    try {
      const pv = await postJson('/api/ai/office/preview', { spec })
      setSourcePreview(pv.previewHtml || null)
    } catch {
      setSourcePreview(null)
    }
    try {
      const data = await postJson('/api/ai/office/translate-spec', { spec, to })
      setResult(data)
    } catch (e) {
      setError(e.message || String(e))
    } finally {
      setBusy(false)
    }
  }

  async function build() {
    if (!result || busy) return
    setBusy(true)
    setError(null)
    try {
      const data = await postJson('/api/ai/office/build', { type: result.docType, spec: result.spec })
      setBuilt({ ...data, spec: result.spec })
    } catch (e) {
      setError(e.message || String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className="muted" style={{ fontSize: 12, margin: '4px 0 8px' }}>
        생성한 문서(스펙 JSON)를 통째로 번역합니다 — 수식·표 구조·레이아웃은 보존, 사람 글만 번역.
      </div>
      {history.length > 0 && (
        <div className="office-actions" style={{ marginBottom: 8 }}>
          {history.slice(0, 5).map((h, i) => (
            <button key={i} className="office-hist-btn" onClick={() => useHistory(h)} title={h.request}>
              {String(h.type || '?').toUpperCase()} · {String(h.request || '').slice(0, 24)}
            </button>
          ))}
        </div>
      )}
      <div className="chacha-office-form">
        <label>
          <div className="muted" style={{ marginBottom: 4 }}>스펙 (JSON — 문서 탭 히스토리 ⇩Spec 또는 붙여넣기)</div>
          <textarea className="office-spec" value={specText} onChange={(e) => setSpecText(e.target.value)} spellCheck={false} placeholder='{"type":"docx","title":"…","sections":[…]}' />
        </label>
        <div style={{ display: 'flex', gap: 12, alignItems: 'flex-end', flexWrap: 'wrap' }}>
          <label>
            <div className="muted" style={{ marginBottom: 4 }}>번역할 언어</div>
            <select value={to} onChange={(e) => setTo(e.target.value)}>
              {LANGS.map((l) => (
                <option value={l.value} key={l.value}>
                  {l.label}
                </option>
              ))}
            </select>
          </label>
          <button className="btn primary" disabled={busy || !specText.trim()} onClick={run}>
            {busy ? '번역 중…' : '문서 번역'}
          </button>
        </div>
      </div>
      <ErrorBanner error={error} />
      {result && (
        <div style={{ marginTop: 12 }}>
          <div className="result-banner pass">
            ✓ 번역 완료 — 문자열 {result.stats?.strings ?? '?'}개 · 배치 {result.stats?.batches ?? '?'}회
            {result.stats?.fallbacks ? ` · 원문 유지 ${result.stats.fallbacks}개` : ''}
          </div>
          {(result.warnings || []).length > 0 && (
            <div className="office-warn">{result.warnings.map((w, i) => <div key={i}>⚠ {w}</div>)}</div>
          )}
          <div className="office-translate-grid" style={{ marginTop: 10 }}>
            <div>
              <div className="muted" style={{ fontSize: 10, letterSpacing: '.1em', marginBottom: 4 }}>번역 전</div>
              {sourcePreview ? <PreviewFrame html={sourcePreview} /> : <div className="muted" style={{ fontSize: 12 }}>(미리보기 없음)</div>}
            </div>
            <div>
              <div className="muted" style={{ fontSize: 10, letterSpacing: '.1em', marginBottom: 4 }}>번역 후</div>
              <PreviewFrame html={result.previewHtml} />
            </div>
          </div>
          <div className="office-actions" style={{ marginTop: 10 }}>
            <button className="btn primary" onClick={build} disabled={busy}>
              ▶ 번역본 빌드
            </button>
          </div>
          {built && built.downloadUrl && (
            <div style={{ marginTop: 8 }}>
              <div className="result-banner pass">✓ 생성 완료 — <code>{built.outputPath}</code></div>
              <a className="btn primary" style={{ marginTop: 6, display: 'inline-block' }} href={withDownloadName(built.downloadUrl, built.spec && built.spec.title, built.outputPath)} download>
                ⇩ 다운로드
              </a>
            </div>
          )}
        </div>
      )}
    </>
  )
}

export function TranslateTool() {
  const [mode, setMode] = useState('text')
  return (
    <>
      <h2 style={{ marginTop: 0 }}>🌐 번역</h2>
      <div className="office-actions" style={{ marginBottom: 10 }}>
        <button className={`btn ${mode === 'text' ? 'primary' : ''}`} onClick={() => setMode('text')}>
          텍스트
        </button>
        <button className={`btn ${mode === 'doc' ? 'primary' : ''}`} onClick={() => setMode('doc')}>
          문서 (스펙 통째)
        </button>
      </div>
      {mode === 'text' ? <TextTranslate /> : <DocTranslate />}
    </>
  )
}
