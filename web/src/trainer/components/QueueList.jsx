const LANG_LABEL = { sql: 'SQL', postgres: 'PG', python: 'PYTHON', r: 'R' }

// Ported from app.js's openReviewQueue()/openTodaySession() list rendering — shared shape
// for both (items pulled across multiple sets, click jumps to that set+problem).
export function QueueList({ title, items, onBack, onOpen }) {
  if (!items.length) {
    return <div className="muted">{title === '복습 큐' ? '오늘 복습할 문제가 없습니다. 🎉' : '오늘 세션 없음 — 모두 완료. 🎉'}</div>
  }
  return (
    <div id="problem-list">
      <div className="review-head">
        <span>
          {title} ({items.length})
        </span>
        <button className="link-btn" onClick={onBack}>
          ← 세트 보기
        </button>
      </div>
      {items.map((it) => (
        <div className="p-item review-q" key={`${it.sid}::${it.idx}`} onClick={() => onOpen(it)}>
          <span className={`lang-tag ${it.lang}`}>{LANG_LABEL[it.lang] || it.lang}</span>
          <span className={`level-label level-${it.level}`}>{it.level}</span>
          <span className="p-title">
            {it.prompt.slice(0, 36)}
            {it.prompt.length > 36 ? '…' : ''}
          </span>
        </div>
      ))}
    </div>
  )
}
