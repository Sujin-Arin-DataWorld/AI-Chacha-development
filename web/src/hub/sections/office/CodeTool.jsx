import { useState } from 'react'

import { CopyButton, ErrorBanner, postJson } from './shared.jsx'

// 💻 코딩 생성 + 🔍 Critic 검수 (2026-07-14: /api/ai/critic 배선 — 감사 R6).
// critic은 실제 검사(문법·린터) → 원격 critic → 수정 → 재검사 루프. 키 없으면 실제 검사만
// 정직 반환한다 — honesty 필드를 그대로 노출한다.

function CriticPanel({ critic }) {
  if (!critic) return null
  return (
    <div style={{ marginTop: 10 }}>
      <div className={`result-banner ${critic.ok ? 'pass' : 'err'}`}>
        {critic.ok ? '✓ 검사 통과' : '⚠ 검사에서 문제 발견'}
      </div>
      {(critic.rounds || []).map((round, i) => (
        <div key={i} className="office-critic-round">
          <div className="muted" style={{ fontSize: 11, fontWeight: 700 }}>라운드 {round.round}</div>
          {round.check && (round.check.findings || []).length > 0 && (
            <ul style={{ margin: '4px 0 4px 16px', padding: 0, fontSize: 12 }}>
              {round.check.findings.map((f, j) => (
                <li key={j}>{typeof f === 'string' ? f : f.message || JSON.stringify(f)}</li>
              ))}
            </ul>
          )}
          {round.check && !(round.check.findings || []).length && (
            <div className="muted" style={{ fontSize: 12 }}>실제 검사: 발견 없음</div>
          )}
          {round.critic && round.critic.analysisKo && (
            <div style={{ fontSize: 12, marginTop: 4, whiteSpace: 'pre-wrap' }}>{round.critic.analysisKo}</div>
          )}
          {round.critic && round.critic.remainingRisksKo && (
            <div className="muted" style={{ fontSize: 11, marginTop: 2 }}>잔여 위험: {round.critic.remainingRisksKo}</div>
          )}
          {round.criticError && <div className="muted" style={{ fontSize: 11 }}>critic 호출 실패: {round.criticError}</div>}
        </div>
      ))}
      {critic.finalCode && critic.changed !== false && (
        <details style={{ marginTop: 8 }} open>
          <summary className="muted" style={{ cursor: 'pointer', fontSize: 12 }}>수정본 (finalCode)</summary>
          <pre className="office-code-pre">{critic.finalCode}</pre>
          <CopyButton text={critic.finalCode} />
        </details>
      )}
      {critic.honesty && (
        <div className="muted" style={{ fontSize: 11, marginTop: 6 }}>ℹ {critic.honesty}</div>
      )}
    </div>
  )
}

export function CodeTool() {
  const [lang, setLang] = useState('python')
  const [request, setRequest] = useState('')
  const [busy, setBusy] = useState(false)
  const [answer, setAnswer] = useState('')
  const [meta, setMeta] = useState(null)
  const [error, setError] = useState(null)
  const [criticBusy, setCriticBusy] = useState(false)
  const [critic, setCritic] = useState(null)
  const [criticError, setCriticError] = useState(null)

  async function submit() {
    if (busy || !request.trim()) return
    setBusy(true)
    setError(null)
    setAnswer('')
    setMeta(null)
    setCritic(null)
    try {
      // 스트리밍 지원 서버면 점진 렌더, 아니면 기존 JSON (Content-Type 분기 — 구서버 호환).
      const r = await fetch('/api/ai/code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ request: request.trim(), lang: lang.trim() || null, stream: true }),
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
            if (evt.event === 'meta') setMeta({ model: evt.model, provider: evt.provider })
            else if (evt.event === 'delta' && evt.text) { acc += evt.text; setAnswer(acc) }
            else if (evt.event === 'done') { if (evt.answer) { acc = evt.answer; setAnswer(acc) } }
            else if (evt.event === 'error') throw new Error(evt.error || '코드 생성 실패')
          }
        }
        if (!acc.trim()) throw new Error('빈 응답')
      } else {
        const data = await r.json()
        if (!r.ok) throw new Error(data.error || '코드 생성 실패')
        setAnswer(data.answer || '')
        setMeta({ model: data.model, provider: data.provider })
      }
    } catch (e) {
      setError(e.message || String(e))
    } finally {
      setBusy(false)
    }
  }

  async function runCritic() {
    if (criticBusy || !answer.trim()) return
    setCriticBusy(true)
    setCriticError(null)
    setCritic(null)
    try {
      const data = await postJson('/api/ai/critic', { code: answer, lang: lang.trim() || null, request: request.trim() || null, rounds: 2 })
      setCritic({ ...data, changed: data.finalCode !== answer })
    } catch (e) {
      setCriticError(e.message || String(e))
    } finally {
      setCriticBusy(false)
    }
  }

  return (
    <>
      <h2 style={{ marginTop: 0 }}>💻 코딩 생성</h2>
      <div className="chacha-office-form">
        <label>
          <div className="muted" style={{ marginBottom: 4 }}>언어</div>
          <input value={lang} onChange={(e) => setLang(e.target.value)} placeholder="python, sql, r, javascript…" />
        </label>
        <label>
          <div className="muted" style={{ marginBottom: 4 }}>요청 내용</div>
          <textarea
            placeholder="예: CSV를 읽어 결측치를 채우고 월별 평균을 구하는 pandas 코드"
            value={request}
            onChange={(e) => setRequest(e.target.value)}
          />
        </label>
        <button className="btn primary" disabled={busy || !request.trim()} onClick={submit} style={{ alignSelf: 'flex-start' }}>
          {busy ? '생성 중…' : '코드 생성'}
        </button>
      </div>
      <ErrorBanner error={error} />
      {answer && (
        <div style={{ marginTop: 12 }}>
          <pre className="office-code-pre">{answer}</pre>
          {meta && (
            <div className="muted" style={{ fontSize: 12 }}>
              {meta.provider || ''} · {meta.model || ''}
            </div>
          )}
          <div className="office-actions" style={{ marginTop: 8 }}>
            <CopyButton text={answer} />
            <button className="btn" disabled={criticBusy || busy} onClick={runCritic} style={{ marginTop: 8 }} title="실제 검사(문법·린터) → critic → 수정 → 재검사">
              {criticBusy ? '검수 중…' : '🔍 Critic 검수'}
            </button>
          </div>
          <ErrorBanner error={criticError} />
          <CriticPanel critic={critic} />
        </div>
      )}
    </>
  )
}
