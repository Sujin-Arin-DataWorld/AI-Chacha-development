import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import './chachaWidget.css'

const OPEN_KEY = 'chacha-widget-open'
const QUICK_PROMPTS = ['오늘 뭐부터 풀면 좋을까?', '지금 진도가 어느 정도야?', 'SQL 윈도우 함수 쉽게 설명해줘']

async function askChacha(history) {
  const r = await fetch('/ollama/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messages: [
        {
          role: 'system',
          content:
            'You are Chacha, a friendly Korean/German bilingual coding tutor embedded in a SQL/Python/R/PostgreSQL trainer. Answer concisely in Korean unless asked otherwise.',
        },
        ...history,
      ],
      stream: false,
    }),
  })
  const data = await r.json()
  if (!r.ok) throw new Error(data.error || 'Chacha 응답 실패')
  return data.message?.content || '(빈 응답)'
}

// Floating chat widget — heart-emoji FAB that expands into a collapsible chat panel,
// always docked to the right side. Shared between the hub and trainer apps (mounted once
// per document) so Chacha is reachable everywhere instead of living behind a separate
// /chacha/ app route.
export function ChachaWidget() {
  const [open, setOpen] = useState(() => localStorage.getItem(OPEN_KEY) === '1')
  const [messages, setMessages] = useState([{ role: 'assistant', content: '안녕하세요! 저는 Chacha예요. 학습에 대해 무엇이든 물어보세요 💜' }])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const listRef = useRef(null)

  useEffect(() => {
    localStorage.setItem(OPEN_KEY, open ? '1' : '0')
  }, [open])

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' })
  }, [messages, busy])

  async function send(text) {
    const content = (text ?? input).trim()
    if (!content || busy) return
    const nextHistory = [...messages, { role: 'user', content }]
    setMessages(nextHistory)
    setInput('')
    setBusy(true)
    setError(null)
    try {
      const reply = await askChacha(nextHistory.filter((m) => m.role !== 'error'))
      setMessages((m) => [...m, { role: 'assistant', content: reply }])
    } catch (e) {
      setError(e.message || String(e))
    } finally {
      setBusy(false)
    }
  }

  function handleKeyDown(e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      send()
    }
  }

  return (
    <>
      <AnimatePresence>
        {open && (
          <motion.div
            className="chacha-panel"
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.96 }}
            transition={{ duration: 0.18, ease: 'easeOut' }}
          >
            <div className="chacha-panel-head">
              <span className="status-dot" />
              <span className="title">💜 Chacha</span>
              <div className="spacer" />
              <button onClick={() => setOpen(false)} aria-label="닫기">
                ✕
              </button>
            </div>
            <div className="chacha-messages" ref={listRef}>
              {messages.map((m, i) => (
                <div className={`chacha-msg ${m.role === 'user' ? 'user' : 'ai'}`} key={i}>
                  {m.content}
                </div>
              ))}
              {busy && (
                <div className="chacha-typing">
                  <span />
                  <span />
                  <span />
                </div>
              )}
              {error && <div className="chacha-msg error">⚠ {error}</div>}
            </div>
            {messages.length <= 1 && (
              <div className="chacha-quick-chips">
                {QUICK_PROMPTS.map((q) => (
                  <button key={q} onClick={() => send(q)}>
                    {q}
                  </button>
                ))}
              </div>
            )}
            <div className="chacha-input-row">
              <textarea
                placeholder="Chacha에게 물어보세요…"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
              />
              <button onClick={() => send()} disabled={busy || !input.trim()} aria-label="전송">
                ➤
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <motion.button
        className="chacha-fab"
        onClick={() => setOpen((o) => !o)}
        whileHover={{ scale: 1.08 }}
        whileTap={{ scale: 0.94 }}
        aria-label={open ? 'Chacha 접기' : 'Chacha 열기'}
      >
        {open ? '✕' : '💜'}
      </motion.button>
    </>
  )
}
