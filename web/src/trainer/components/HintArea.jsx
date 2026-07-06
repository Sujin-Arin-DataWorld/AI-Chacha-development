// Ported from app.js's renderHintArea(): progressive hint reveal, one at a time.
export function HintArea({ p, revealedCount, onRevealNext }) {
  const hints = p.hints || []
  if (!hints.length) return null
  const shown = Math.min(revealedCount || 0, hints.length)
  return (
    <details className="help-box" open={shown > 0}>
      <summary>
        💡 힌트 ({shown}/{hints.length} 공개)
      </summary>
      <div className="help-body">
        {!shown && <div className="spoiler-note">스스로 먼저 시도해 보세요. 막히면 힌트를 하나씩 여세요.</div>}
        {hints.slice(0, shown).map((h, i) => (
          <div className="hint-item" key={i}>
            <strong>힌트 {i + 1}.</strong> {h}
          </div>
        ))}
        {shown < hints.length && (
          <button type="button" className="btn tiny" onClick={onRevealNext}>
            💡 {shown ? '다음 힌트' : '첫 힌트'} 보기 ({shown + 1}/{hints.length})
          </button>
        )}
      </div>
    </details>
  )
}
