import { StaggerGroup, fadeInUp } from '../../shared/motion.jsx'
import { motion } from 'framer-motion'
import { useProgress } from '../../shared/useProgress.js'

// Ported from public/chacha/index.html's ÜBERSICHT tab — stat-card grid (repeat(3,1fr) per
// the original inline CSS) summarizing overall trainer progress.
export function OverviewTab() {
  const progress = useProgress()
  const st = progress.stats()
  const ftRate = st.attempted ? Math.round((st.firstTryPass / st.attempted) * 100) : 0

  const stats = [
    { val: st.attempted, label: '시도한 문제' },
    { val: st.archived, label: '마스터(졸업)' },
    { val: st.due, label: '오늘 복습' },
    { val: `${ftRate}%`, label: '첫시도 통과율' },
    { val: `${progress.streak()}일`, label: '연속 학습' },
    { val: `${progress.longestStreak()}일`, label: '최장 연속' },
  ]

  return (
    <div className="chacha-card">
      <h2>📊 Übersicht — 학습 개요</h2>
      <StaggerGroup className="chacha-stat-grid" once>
        {stats.map((s) => (
          <motion.div className="chacha-stat" variants={fadeInUp} key={s.label}>
            <div className="val">{s.val}</div>
            <div className="label">{s.label}</div>
          </motion.div>
        ))}
      </StaggerGroup>
    </div>
  )
}
