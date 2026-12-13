// 레슨·해설용 아주 작은 Markdown 렌더러 — 의존성 없이 React 요소로만 만든다(innerHTML 미사용 → XSS 없음).
// 지원: ## 제목, **굵게**, `코드`, - 목록, 1. 번호 목록, | 표 |, ``` 코드 블록 ```.
// 기존 문제 세트의 서식 없는 글은 줄바꿈을 그대로 살린 문단으로 보이므로 하위 호환된다.

const INLINE_RE = /(\*\*[^*]+\*\*|`[^`]+`)/g

function inline(text, keyBase) {
  return String(text)
    .split(INLINE_RE)
    .filter((part) => part !== '')
    .map((part, i) => {
      const key = `${keyBase}-${i}`
      if (part.startsWith('**') && part.endsWith('**') && part.length > 4) return <strong key={key}>{part.slice(2, -2)}</strong>
      if (part.startsWith('`') && part.endsWith('`') && part.length > 2) return <code key={key}>{part.slice(1, -1)}</code>
      return part
    })
}

const cells = (line) => line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim())
const isTableSep = (line) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(line)

export function parseBlocks(src) {
  const lines = String(src || '').replace(/\r\n/g, '\n').split('\n')
  const blocks = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    if (!line.trim()) { i++; continue }
    if (line.trim().startsWith('```')) {
      const body = []
      i++
      while (i < lines.length && !lines[i].trim().startsWith('```')) body.push(lines[i++])
      i++ // 닫는 ``` (없으면 끝까지)
      blocks.push({ type: 'code', text: body.join('\n') })
      continue
    }
    const h = /^(#{1,4})\s+(.*)$/.exec(line)
    if (h) { blocks.push({ type: 'h', level: h[1].length, text: h[2] }); i++; continue }
    if (line.trim().startsWith('|') && i + 1 < lines.length && isTableSep(lines[i + 1])) {
      const head = cells(line)
      i += 2
      const rows = []
      while (i < lines.length && lines[i].trim().startsWith('|')) rows.push(cells(lines[i++]))
      blocks.push({ type: 'table', head, rows })
      continue
    }
    const listRe = /^\s*([-*]|\d+\.)\s+(.*)$/
    if (listRe.test(line)) {
      const ordered = /^\s*\d+\./.test(line)
      const items = []
      while (i < lines.length && listRe.test(lines[i]) && /^\s*\d+\./.test(lines[i]) === ordered) items.push(listRe.exec(lines[i++])[2])
      blocks.push({ type: ordered ? 'ol' : 'ul', items })
      continue
    }
    const para = []
    while (
      i < lines.length && lines[i].trim() && !lines[i].trim().startsWith('```') && !/^#{1,4}\s/.test(lines[i]) &&
      !listRe.test(lines[i]) && !(lines[i].trim().startsWith('|') && i + 1 < lines.length && isTableSep(lines[i + 1]))
    ) para.push(lines[i++])
    blocks.push({ type: 'p', lines: para })
  }
  return blocks
}

// 한 줄 안의 **굵게**·`코드`만 렌더링 (오류 풀이 목록 등)
export function InlineMd({ text }) {
  return <>{inline(text, 'i')}</>
}

export function MiniMarkdown({ text, className }) {
  const blocks = parseBlocks(text)
  return (
    <div className={`md ${className || ''}`.trim()}>
      {blocks.map((b, bi) => {
        const k = `b${bi}`
        if (b.type === 'code') return <pre key={k} className="concept-example">{b.text}</pre>
        if (b.type === 'h') return <div key={k} className={`md-h md-h${b.level}`}>{inline(b.text, k)}</div>
        if (b.type === 'ul') return <ul key={k}>{b.items.map((it, j) => <li key={j}>{inline(it, `${k}-${j}`)}</li>)}</ul>
        if (b.type === 'ol') return <ol key={k}>{b.items.map((it, j) => <li key={j}>{inline(it, `${k}-${j}`)}</li>)}</ol>
        if (b.type === 'table') {
          return (
            <div key={k} className="md-table-wrap">
              <table className="md-table">
                <thead><tr>{b.head.map((c, j) => <th key={j}>{inline(c, `${k}-h${j}`)}</th>)}</tr></thead>
                <tbody>{b.rows.map((r, ri) => <tr key={ri}>{r.map((c, j) => <td key={j}>{inline(c, `${k}-${ri}-${j}`)}</td>)}</tr>)}</tbody>
              </table>
            </div>
          )
        }
        return (
          <p key={k}>
            {b.lines.map((ln, j) => (
              <span key={j}>{j > 0 && <br />}{inline(ln, `${k}-${j}`)}</span>
            ))}
          </p>
        )
      })}
    </div>
  )
}
