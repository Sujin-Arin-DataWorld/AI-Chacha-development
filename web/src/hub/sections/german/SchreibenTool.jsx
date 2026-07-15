import { useState } from 'react'
import { streamNdjsonPost } from '../../../shared/ndjson.js'

// ✍️ Schreiben 첨삭 — /api/ai/help mode:'schreiben' 스트리밍. 원문/첨삭 2열
// (office-translate-grid CSS 재사용). 첨삭 형식은 서버 지시문이 강제: 오류표 → 수정본 → C1 대안.

export function SchreibenTool() {
  const [text, setText] = useState('')
  const [out, setOut] = useState('')
  const [provider, setProvider] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  async function submit() {
    if (busy || !text.trim()) return
    setBusy(true)
    setError(null)
    setOut('')
    setProvider(null)
    try {
      await streamNdjsonPost(
        '/api/ai/help',
        { mode: 'schreiben', question: text.trim() },
        {
          onMeta: (meta) => setProvider(meta.provider || null),
          onDelta: (acc) => setOut(acc),
          fallbackText: (data) => data.answer || '',
        },
      )
    } catch (e) {
      setError(e.message || String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <h2 style={{ marginTop: 0 }}>✍️ Schreiben 첨삭</h2>
      <div className="muted" style={{ fontSize: 12, marginBottom: 8 }}>
        독일어 작문(이메일·Aufsatz·지원서 등)을 붙여넣으면 C1 기준으로 첨삭합니다: ① 오류표
        ② 수정본 전문 ③ C1 대안 표현. 점수는 매기지 않습니다 — 공인시험 채점 기준의 대체물이 아닙니다.
      </div>
      <div className="chacha-office-form">
        <textarea
          value={text}
          rows={8}
          placeholder={'Sehr geehrte Damen und Herren,\n\nhiermit bewerbe ich mich um …'}
          onChange={(e) => setText(e.target.value)}
        />
        <button className="btn primary" disabled={busy || !text.trim()} onClick={submit} style={{ alignSelf: 'flex-start' }}>
          {busy ? '첨삭 중…' : '첨삭 받기'}
        </button>
      </div>
      {error && <div className="office-error">⚠ {error}</div>}
      {out && (
        <div className="office-translate-grid" style={{ marginTop: 12 }}>
          <div>
            <div className="muted" style={{ fontSize: 10, letterSpacing: '.1em', marginBottom: 4 }}>내 원문</div>
            <div className="office-translate-pane">{text}</div>
          </div>
          <div>
            <div className="muted" style={{ fontSize: 10, letterSpacing: '.1em', marginBottom: 4 }}>
              첨삭 {provider === 'ollama' ? '· 로컬 3B — 품질 제한' : provider === 'nvidia' ? '· 원격 NIM' : ''}
            </div>
            <div className="office-translate-pane german-correction">{out}</div>
          </div>
        </div>
      )}
    </>
  )
}
