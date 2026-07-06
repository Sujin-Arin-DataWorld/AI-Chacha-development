import { useState } from 'react'
import { motion } from 'framer-motion'
import { Banner } from './OutputParts.jsx'
import { useGenerateSetEvents } from '../hooks/useGenerateSetEvents.js'
import { invalidateSetCache } from '../hooks/useApi.js'

// Ported from app.js's renderNewSetForm()/generateSetWithNvidia() — Chacha-generated new
// problem set, progress driven by the SSE hook. The width transition is now a Framer Motion
// animate instead of a plain CSS transition (already-animatable per styles.css's --progress).
export function GenerateSetPanel({ onCancel, onCreated, onManifestReload }) {
  const [lang, setLang] = useState('python')
  const [count, setCount] = useState(9)
  const [topic, setTopic] = useState('')
  const [busy, setBusy] = useState(false)
  const [out, setOut] = useState(null)
  const stream = useGenerateSetEvents()

  async function generate() {
    if (busy) return
    if (!topic.trim()) {
      setOut(<Banner kind="err">주제 또는 JD를 입력하세요.</Banner>)
      return
    }
    const streamId = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
    stream.open(streamId)
    setBusy(true)
    setOut(<Banner kind="info">Chacha가 문제세트를 생성 중입니다. 아래 진행바로 상태를 확인하세요.</Banner>)
    try {
      const r = await fetch('/api/ai/generate-set', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lang, count: Number(count) || 9, topic: topic.trim(), streamId }),
      })
      const data = await r.json()
      if (!r.ok) throw new Error(data.error || '문제세트 생성 실패')
      invalidateSetCache(data.set.id)
      await onManifestReload()
      onCreated(data.set.id)
    } catch (e) {
      setOut(
        <>
          <Banner kind="err">생성 실패</Banner>
          <pre className="errbox">{e.message || String(e)}</pre>
        </>,
      )
    } finally {
      setBusy(false)
      stream.close()
    }
  }

  return (
    <div className="problem-card new-set-card">
      <div className="problem-head">
        <span className="badge level-현업">Chacha</span>
        <span className="qid">새 문제 세트 생성</span>
      </div>
      <div className="new-set-grid">
        <label className="field">
          <span>언어</span>
          <select value={lang} onChange={(e) => setLang(e.target.value)}>
            <option value="python">Python</option>
            <option value="sql">SQL / SQLite</option>
            <option value="postgres">PostgreSQL</option>
            <option value="r">R</option>
          </select>
        </label>
        <label className="field">
          <span>문제 수</span>
          <input type="number" min={3} max={12} value={count} onChange={(e) => setCount(e.target.value)} />
        </label>
      </div>
      <label className="field">
        <span>주제 또는 JD</span>
        <textarea
          rows={8}
          placeholder="예: pandas 시계열 입문, Wiesbaden 오픈데이터 품질검증, 이커머스 코호트 분석 JD"
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          autoFocus
        />
      </label>
      <div className="toolbar">
        <button className="btn primary" disabled={busy} onClick={generate}>
          Chacha로 생성
        </button>
        <button className="btn ghost" disabled={busy} onClick={onCancel}>
          취소
        </button>
      </div>
      <div className="new-set-progress">
        <div className="new-set-progress-track" style={{ opacity: stream.percent > 0 ? 1 : 0 }}>
          <motion.div
            className="new-set-progress-fill"
            animate={{ width: `${stream.percent}%` }}
            transition={{ duration: 0.3, ease: 'easeOut' }}
          />
        </div>
      </div>
      <div className="output">{stream.message ? <Banner kind="info">{stream.message}</Banner> : out}</div>
    </div>
  )
}
