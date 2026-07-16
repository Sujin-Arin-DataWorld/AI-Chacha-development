import { useEffect, useRef, useState } from 'react'
import { streamNdjsonPost } from '../../../shared/ndjson.js'

// 🇩🇪 C1 튜터 채팅 — /api/ai/help mode:'german' 스트리밍. 라우터가 원격 NIM 우선으로 보내고,
// 원격 불가 시 로컬 3B 폴백 — provider 배지로 정직하게 표기한다 (품질 제한 고지).

const PROVIDER_LABEL = {
  nvidia: { text: '원격 NIM', warn: false },
  ollama: { text: '로컬 3B — 품질 제한', warn: true },
  local: { text: '로컬 템플릿', warn: true },
}

const SUGGESTIONS = [
  'Konjunktiv II der Vergangenheit를 예문으로 설명해줘',
  'Nominalisierung 규칙을 C1 수준으로 정리해줘',
  '"in Betracht ziehen"은 언제 쓰는 표현이야?',
  'obwohl과 trotzdem의 차이를 예문으로',
]

export function TutorChat({ seed = null }) {
  const [messages, setMessages] = useState([]) // { role: 'user'|'chacha', text, provider? }
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const listRef = useRef(null)
  // 주제 카드에서 넘어온 질문 자동 전송 — seed는 클릭마다 새 객체, 같은 객체는 1회만 (StrictMode 이중 실행 가드)
  const seedRef = useRef(null)

  async function send(question) {
    const q = String(question || input).trim()
    if (busy || !q) return
    setBusy(true)
    setError(null)
    setInput('')
    setMessages((m) => [...m, { role: 'user', text: q }, { role: 'chacha', text: '…', provider: null }])
    const patchLast = (patch) =>
      setMessages((m) => m.map((msg, i) => (i === m.length - 1 ? { ...msg, ...patch } : msg)))
    try {
      await streamNdjsonPost(
        '/api/ai/help',
        { mode: 'german', question: q },
        {
          onMeta: (meta) => patchLast({ provider: meta.provider || null }),
          onDelta: (acc) => {
            patchLast({ text: acc })
            listRef.current?.scrollTo({ top: listRef.current.scrollHeight })
          },
          fallbackText: (data) => data.answer || '',
        },
      )
    } catch (e) {
      setError(e.message || String(e))
      setMessages((m) => m.slice(0, -1))
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    if (seed && seed.question && seedRef.current !== seed) {
      seedRef.current = seed
      send(seed.question)
    }
    // send는 매 렌더 새 함수지만 seed 객체 동일성 가드로 1회만 실행된다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seed])

  return (
    <>
      <h2 style={{ marginTop: 0 }}>🧑‍🏫 C1 튜터</h2>
      <div className="muted" style={{ fontSize: 12, marginBottom: 8 }}>
        문법·어휘·표현을 독일어 몰입 + 한국어 메타 설명으로 가르칩니다. 텍스트 전용 — 음성·발음 교정과
        공인시험(Goethe·telc) 채점은 하지 못합니다.
      </div>
      {messages.length === 0 && (
        <div className="german-suggestions">
          {SUGGESTIONS.map((s) => (
            <button key={s} className="btn" disabled={busy} onClick={() => send(s)}>
              {s}
            </button>
          ))}
        </div>
      )}
      <div className="german-chat" ref={listRef}>
        {messages.map((m, i) => (
          <div key={i} className={`german-msg ${m.role}`}>
            {m.role === 'chacha' && m.provider && (
              <div className={`german-provider ${PROVIDER_LABEL[m.provider]?.warn ? 'warn' : ''}`}>
                {PROVIDER_LABEL[m.provider]?.text || m.provider}
              </div>
            )}
            <div className="german-msg-text">{m.text}</div>
          </div>
        ))}
      </div>
      {error && <div className="office-error">⚠ {error}</div>}
      <div className="german-input-row">
        <textarea
          value={input}
          rows={2}
          placeholder="독일어 질문을 한국어나 독일어로 물어보세요 (Enter 전송 · Shift+Enter 줄바꿈)"
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              send()
            }
          }}
        />
        <button className="btn primary" disabled={busy || !input.trim()} onClick={() => send()}>
          {busy ? '…' : '보내기'}
        </button>
      </div>
    </>
  )
}
