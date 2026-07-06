import { useState } from 'react'
import { Reveal } from '../../shared/motion.jsx'

// Ported (scoped down per plan's recommendation) from public/chacha/index.html's OFFICE
// tab — a request form posting to the existing /api/ai/office endpoint (backed by
// scripts/lib/office-pipeline.js). Links to the generated file rather than re-rendering a
// document preview in React, to avoid duplicating document-layout logic in two places.
const TYPES = [
  { value: '', label: '자동 감지' },
  { value: 'docx', label: 'Word 문서' },
  { value: 'xlsx', label: 'Excel 표' },
  { value: 'pptx', label: 'PowerPoint 슬라이드' },
  { value: 'design', label: '디자인 One-Pager' },
]

export function OfficeTab() {
  const [type, setType] = useState('')
  const [request, setRequest] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState(null)
  const [error, setError] = useState(null)

  async function submit() {
    if (busy || !request.trim()) return
    setBusy(true)
    setError(null)
    setResult(null)
    try {
      const r = await fetch('/api/ai/office', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ request: request.trim(), type: type || null }),
      })
      const data = await r.json()
      if (!r.ok) throw new Error(data.error || '문서 생성 실패')
      setResult(data)
    } catch (e) {
      setError(e.message || String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Reveal as="div" className="chacha-card">
      <h2>📄 Office — 문서 생성</h2>
      <div className="chacha-office-form">
        <label>
          <div className="muted" style={{ marginBottom: 4 }}>
            문서 유형
          </div>
          <select value={type} onChange={(e) => setType(e.target.value)}>
            {TYPES.map((t) => (
              <option value={t.value} key={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          <div className="muted" style={{ marginBottom: 4 }}>
            요청 내용
          </div>
          <textarea
            placeholder="예: 3월 프로젝트 진행 보고서 만들어줘"
            value={request}
            onChange={(e) => setRequest(e.target.value)}
          />
        </label>
        <button className="btn primary" disabled={busy || !request.trim()} onClick={submit} style={{ alignSelf: 'flex-start' }}>
          {busy ? '생성 중…' : '생성'}
        </button>
      </div>

      {error && (
        <div className="result-banner err" style={{ marginTop: 12 }}>
          ⚠ {error}
        </div>
      )}
      {result && (
        <div className="result-banner pass" style={{ marginTop: 12 }}>
          ✓ 생성 완료 — <code>{result.outputPath}</code>
        </div>
      )}
    </Reveal>
  )
}
