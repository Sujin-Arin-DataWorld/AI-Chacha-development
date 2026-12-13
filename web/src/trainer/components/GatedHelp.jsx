import { useState } from 'react'
import { MiniMarkdown } from '../../shared/MiniMarkdown.jsx'

const REVEAL_AFTER_FAILS = 2
const solutionOf = (p) => p.solution_sql || p.solution_code || p.solution_text || ''

// Ported from app.js's renderGatedHelp(): solution/explanation/FAQ unlock after solving or
// after REVEAL_AFTER_FAILS failed grade attempts (revealing marks the key so review queues
// resurface it later — handled by progress.markRevealed).
export function GatedHelp({ p, progress, progressKey, solvedLocally, onReveal }) {
  const [forceOpenSolution, setForceOpenSolution] = useState(false)
  const solved = progress.isSolved(progressKey) || solvedLocally
  const revealed = progress.isRevealed(progressKey)
  const entry = progress.get(progressKey)
  const fails = (entry && entry.fails) || 0
  const sol = solutionOf(p)
  const canSee = solved || revealed

  function reveal() {
    progress.markRevealed(progressKey)
    setForceOpenSolution(true)
    onReveal?.()
  }

  return (
    <>
      {sol &&
        (solved || revealed ? (
          <details className="help-box" open={forceOpenSolution || undefined}>
            <summary>🔓 정답 코드</summary>
            <div className="help-body">
              <pre className="solution-code">{sol}</pre>
            </div>
          </details>
        ) : fails >= REVEAL_AFTER_FAILS ? (
          <div className="reveal-row">
            <button type="button" className="btn" onClick={reveal}>
              🔓 정답 보기
            </button>
            <span className="muted">정답을 보면 '정답 봄'으로 기록됩니다 — 내일 복습에서 다시 풀어보세요.</span>
          </div>
        ) : (
          <div className="help-locked">
            🔒 정답 보기는 채점 {REVEAL_AFTER_FAILS}회 실패 후 열립니다 (지금 {fails}회). 먼저 힌트로 시도해 보세요.
          </div>
        ))}

      {canSee ? (
        <>
          {p.explanation && (
            <details className="help-box" open>
              <summary>📖 해설</summary>
              <div className="help-body"><MiniMarkdown text={p.explanation} /></div>
            </details>
          )}
          {(p.faq || []).length > 0 && (
            <details className="help-box">
              <summary>❓ 예상 Q&A ({p.faq.length})</summary>
              <div className="help-body">
                {p.faq.map((f, i) => (
                  <div key={i}>
                    <div className="faq-q">Q. {f.q}</div>
                    <div className="faq-a">A. {f.a}</div>
                  </div>
                ))}
              </div>
            </details>
          )}
        </>
      ) : (
        (p.explanation || (p.faq || []).length > 0) && (
          <div className="help-locked">📖 해설·예상 Q&A는 풀이 성공 또는 정답 공개 후 열립니다.</div>
        )
      )}
    </>
  )
}
