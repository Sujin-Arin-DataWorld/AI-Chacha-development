// NDJSON 스트림 소비 공용 루프 (2026-07-15 — TranslateTool·독일어 튜터가 공유, 중복 3벌 방지).
// 서버 계약: meta → delta* → done | error (help/code/translate 공통, 원격 one-shot은 delta 1회).
//
// streamNdjsonPost(url, body, { onMeta, onDelta(acc), onDone(evt) })
//  → 최종 텍스트를 resolve. 스트리밍 미지원 응답(JSON)은 fallbackText(data)로 흡수.
//  에러는 throw — 호출부가 캐치해 표시한다.
export async function streamNdjsonPost(url, body, { onMeta, onDelta, onDone, fallbackText } = {}) {
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...body, stream: true }),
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
        if (evt.event === 'meta') { if (onMeta) onMeta(evt) }
        else if (evt.event === 'delta' && evt.text) { acc += evt.text; if (onDelta) onDelta(acc) }
        else if (evt.event === 'done') {
          if (evt.answer) { acc = evt.answer; if (onDelta) onDelta(acc) }
          if (onDone) onDone(evt)
        } else if (evt.event === 'error') {
          throw new Error(evt.error || '요청 실패')
        }
      }
    }
    if (!acc.trim()) throw new Error('빈 응답')
    return acc
  }
  const data = await r.json()
  if (!r.ok) throw new Error(data.error || '요청 실패')
  const text = fallbackText ? fallbackText(data) : data.answer || ''
  if (onDelta && text) onDelta(text)
  return text
}
