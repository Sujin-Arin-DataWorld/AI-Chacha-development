import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import './chachaWidget.css'

const OPEN_KEY = 'chacha-widget-open'
const QUICK_PROMPTS = ['오늘 뭐부터 풀면 좋을까?', '지금 진도가 어느 정도야?', 'SQL 윈도우 함수 쉽게 설명해줘']

// 독일어 학습 질문 감지 (2026-07-15) — 이 위젯은 범용 채팅이라 C1 튜터 경로(GERMAN_C1_CONTEXT·
// 원격 NIM 라우팅·첨삭 형식)를 타지 않는다. 독일어 질문이 감지되면 품질 경로(허브 독일어 C1 탭)를
// 안내한다 — 요청 경로는 바꾸지 않는다(위젯 정체성 유지, 최소 침습).
const GERMAN_HINT_RE = /독일어|Konjunktiv|Passiv|Nominalisierung|Redemittel|Ausklammerung|Grammatik|telc|Goethe|TestDaF|첨삭|[äöüß]/i

async function askChacha(history) {
  // 하드코딩 system 프롬프트를 보내지 않는다 — Ollama에서 그 메시지는 Modelfile SYSTEM을
  // '덮어써' 증류된 Chacha 페르소나(chacha-qwen35-fable 등, .env AI_OLLAMA_MODEL)를 지워버린다.
  // system을 비우면 서버 프록시가 고른 페르소나 모델의 SYSTEM이 그대로 발화한다 → 실제 Chacha가 답한다.
  const r = await fetch('/ollama/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messages: history,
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
  const [germanHintDismissed, setGermanHintDismissed] = useState(false)
  const [showGermanHint, setShowGermanHint] = useState(false)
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
    if (!germanHintDismissed && GERMAN_HINT_RE.test(content)) setShowGermanHint(true)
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
              {showGermanHint && !germanHintDismissed && (
                <div className="chacha-msg ai chacha-german-hint">
                  🇩🇪 독일어 학습 질문은 <a href="/hub#tab=german">허브 → 독일어 C1 탭</a>이 더 좋아요 — C1
                  튜터 전용 경로(원격 모델 우선·첨삭 형식)로 답합니다. 이 채팅은 범용 모드예요.
                  <button className="chacha-hint-dismiss" onClick={() => setGermanHintDismissed(true)}>다시 안 보기</button>
                </div>
              )}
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
