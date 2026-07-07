import { Reveal, StaggerGroup, fadeInUp } from '../../shared/motion.jsx'
import { motion } from 'framer-motion'
import { progressByLevel } from '../../shared/meisterweg.js'
import { Roadmap, Heatmap } from '../../shared/Roadmap.jsx'

// Ported from app.js's renderHome() — the Meisterweg landing dashboard: overall progress,
// today's metrics, per-level bars, a nudge message, roadmap, and the activity heatmap.
export function Home({ manifest, index, progress, onSelectSet, onOpenTodaySession }) {
  const st = progress.stats()
  const { solved, totals } = progressByLevel(index, progress)
  const solvedTotal = Object.values(solved).reduce((a, b) => a + b, 0)
  const allTotal = totals.all || 0
  const overallPct = allTotal ? Math.round((solvedTotal / allTotal) * 100) : 0
  const ftRate = st.attempted ? Math.round((st.firstTryPass / st.attempted) * 100) : 0

  const levelDefs = [
    { lvl: '기초', de: 'Lehrling', sub: '견습 · 기초', color: 'var(--l1)' },
    { lvl: '심화', de: 'Geselle', sub: '직인 · 심화', color: 'var(--l2)' },
    { lvl: '현업', de: 'Meister', sub: '장인 · 현업', color: 'var(--l3)' },
  ]
  const nextLevel = levelDefs.find(({ lvl }) => (solved[lvl] || 0) < (totals[lvl] || 0))
  const remain = nextLevel ? (totals[nextLevel.lvl] || 0) - (solved[nextLevel.lvl] || 0) : 0
  const nudgeMsg = nextLevel
    ? st.due
      ? `오늘 복습 ${st.due}건을 먼저 처리하고, ${nextLevel.de}(${nextLevel.lvl}) 단계까지 ${remain}문제 남았습니다.`
      : `오늘 복습 없음. ${nextLevel.de}(${nextLevel.lvl}) 단계까지 ${remain}문제 남았습니다.`
    : `오늘 복습 ${st.due}건. 모든 레벨을 완료했습니다 — 복습으로 실력을 유지하세요.`

  return (
    <div className="mw-home">
      <Reveal className="mw-header">
        <div>
          <h1>Meisterweg · 통계청 분석가 마스터리</h1>
          <div className="mw-sub">
            {allTotal}문제 중 {solvedTotal} 완료
          </div>
        </div>
        <div className="mw-header-right">
          <span className="mw-pct">{overallPct}%</span>
        </div>
      </Reveal>
      <div className="mw-progress-track">
        <span className="mw-progress-fill" style={{ width: `${overallPct}%` }} />
      </div>

      <StaggerGroup className="mw-metrics" once>
        {[
          { val: st.due, label: '오늘 복습' },
          { val: `${progress.streak()}일`, label: '연속' },
          { val: `${progress.longestStreak()}일`, label: '최장 연속' },
          { val: `${ftRate}%`, label: '첫시도 통과율' },
          { val: st.archived, label: '마스터(졸업)' },
        ].map((m) => (
          <motion.div className="mw-metric" variants={fadeInUp} key={m.label}>
            <div className="mw-metric-val">{m.val}</div>
            <div className="mw-metric-label">{m.label}</div>
          </motion.div>
        ))}
      </StaggerGroup>

      <div className="mw-levels">
        {levelDefs.map(({ lvl, de, sub, color }) => {
          const t = totals[lvl] || 0
          const sv = solved[lvl] || 0
          const w = t ? Math.round((sv / t) * 100) : 0
          return (
            <div className="mw-level-row" key={lvl}>
              <div className="mw-level-top">
                <div className="mw-level-name">
                  <span className="mw-level-dot" style={{ background: color }} />
                  <span>
                    <div className="mw-level-title">{de}</div>
                    <div className="mw-level-sub">{sub}</div>
                  </span>
                </div>
                <div className="mw-level-count">
                  {sv} / {t}
                </div>
              </div>
              <div className="mw-level-track">
                <span className="mw-level-fill" style={{ width: `${w}%`, background: color }} />
              </div>
            </div>
          )
        })}
      </div>

      <div className="mw-nudge">🧭 오늘의 한 걸음 — {nudgeMsg}</div>

      <button className="mw-session-btn" onClick={onOpenTodaySession}>
        🎯 오늘의 세션 시작
      </button>

      <Roadmap manifest={manifest} index={index} progress={progress} onSelectSet={onSelectSet} />

      <Heatmap progress={progress} />
    </div>
  )
}
