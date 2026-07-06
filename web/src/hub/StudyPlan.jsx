import { Reveal, StaggerGroup, fadeInUp } from '../shared/motion.jsx'
import { motion } from 'framer-motion'

// Motivation + study-plan section — the piece that was missing from hub.html: a daily nudge
// (due count / streak / first-try rate) plus a one-click way to jump into the trainer's
// "today's session" flow, instead of just a static progress bar.
export function StudyPlan({ progress, t }) {
  const st = progress.stats()
  const ftRate = st.attempted ? Math.round((st.firstTryPass / st.attempted) * 100) : 0
  const nudge = st.due
    ? `오늘 복습 ${st.due}건이 기다리고 있어요 — 먼저 처리하면 기억이 오래 갑니다.`
    : '오늘 복습은 없어요 — 새 문제로 다음 단계를 이어가 볼까요?'

  return (
    <Reveal as="div" className="plan-card">
      <h2>🎯 오늘의 학습 플랜</h2>
      <StaggerGroup className="mw-metrics" once>
        {[
          { val: st.due, label: '오늘 복습' },
          { val: `${progress.streak()}일`, label: '연속 학습' },
          { val: `${ftRate}%`, label: '첫시도 통과율' },
          { val: st.archived, label: '마스터(졸업)' },
        ].map((m) => (
          <motion.div className="mw-metric" variants={fadeInUp} key={m.label}>
            <div className="mw-metric-val">{m.val}</div>
            <div className="mw-metric-label">{m.label}</div>
          </motion.div>
        ))}
      </StaggerGroup>
      <div className="mw-nudge">🧭 {nudge}</div>
      <a className="mw-session-btn" href="/#mode=today">
        🎯 오늘의 세션 시작 (트레이너에서 이어서)
      </a>
    </Reveal>
  )
}
