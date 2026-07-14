import { useState } from 'react'

import { ErrorBanner, IMAGE_SIZES } from './shared.jsx'

// 🎨 이미지 생성 — NVIDIA NIM flux.1-schnell (OfficeSection.jsx에서 그대로 이동, 무변경).

export function ImageTool() {
  const [prompt, setPrompt] = useState('')
  const [size, setSize] = useState('1024x1024')
  const [busy, setBusy] = useState(false)
  const [image, setImage] = useState('')
  const [meta, setMeta] = useState(null)
  const [error, setError] = useState(null)

  async function submit() {
    if (busy || !prompt.trim()) return
    const [w, h] = size.split('x').map(Number)
    setBusy(true)
    setError(null)
    setImage('')
    setMeta(null)
    try {
      const r = await fetch('/api/ai/image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: prompt.trim(), width: w, height: h }),
      })
      const data = await r.json()
      if (!r.ok) throw new Error(data.error || '이미지 생성 실패')
      setImage(data.image || '')
      setMeta({ model: data.model, provider: data.provider })
    } catch (e) {
      setError(e.message || String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <h2 style={{ marginTop: 0 }}>🎨 이미지 생성</h2>
      <div className="muted" style={{ fontSize: 12, marginBottom: 8 }}>
        NVIDIA NIM · flux.1-schnell (무료 크레딧 소모)
      </div>
      <div className="chacha-office-form">
        <label>
          <div className="muted" style={{ marginBottom: 4 }}>이미지 설명 (영어 권장)</div>
          <textarea
            placeholder="예: a cozy coffee shop interior, warm cinematic lighting"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
          />
        </label>
        <label>
          <div className="muted" style={{ marginBottom: 4 }}>크기</div>
          <select value={size} onChange={(e) => setSize(e.target.value)}>
            {IMAGE_SIZES.map((s) => (
              <option value={s.value} key={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        <button className="btn primary" disabled={busy || !prompt.trim()} onClick={submit} style={{ alignSelf: 'flex-start' }}>
          {busy ? '생성 중… (십수 초)' : '이미지 생성'}
        </button>
      </div>
      <ErrorBanner error={error} />
      {image && (
        <div style={{ marginTop: 12 }}>
          <img src={image} alt="생성된 이미지" style={{ maxWidth: '100%', borderRadius: 8, display: 'block' }} />
          {meta && (
            <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
              {meta.provider || ''} · {meta.model || ''}
            </div>
          )}
          <a className="btn" href={image} download="chacha-image.png" style={{ marginTop: 8, display: 'inline-block' }}>
            다운로드
          </a>
        </div>
      )}
    </>
  )
}
