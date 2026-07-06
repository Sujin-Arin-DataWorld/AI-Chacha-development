import { useEffect, useRef, useState } from 'react'

// Ported from app.js's openGenerateSetStream()/closeGenerateSetStream(): EventSource
// consumption for the AI set-generation progress bar. A plain effect is enough here — one
// subscriber, no cross-component sharing needed (unlike useProgress's localStorage store).
export function useGenerateSetEvents() {
  const [percent, setPercent] = useState(0)
  const [message, setMessage] = useState(null)
  const sourceRef = useRef(null)
  const startRef = useRef(null)

  function open(streamId) {
    close()
    const source = new EventSource(`/api/ai/generate-set-events?id=${encodeURIComponent(streamId)}`)
    sourceRef.current = source
    startRef.current = Date.now()
    setPercent(4)

    source.addEventListener('progress', (event) => {
      try {
        const payload = JSON.parse(event.data)
        if (payload && typeof payload.percent === 'number') {
          setPercent(Math.min(100, Math.max(0, payload.percent)))
        }
        const text = payload?.stage || payload?.message
        if (text) {
          const elapsed = startRef.current ? Math.floor((Date.now() - startRef.current) / 1000) : 0
          setMessage(elapsed >= 30 ? `${text} (시간이 조금 더 걸릴 수 있습니다, ${elapsed}s)` : text)
        }
      } catch {
        // ignore invalid JSON event payload
      }
    })
    source.addEventListener('error', () => {
      if (source.readyState === EventSource.CLOSED) close()
    })
  }

  function close() {
    if (sourceRef.current) {
      sourceRef.current.close()
      sourceRef.current = null
    }
  }

  function reset() {
    setPercent(0)
    setMessage(null)
  }

  useEffect(() => close, [])

  return { percent, message, open, close, reset }
}
