import { motion } from 'framer-motion'
import { hoverLiftProps, fadeInUp } from '../shared/motion.jsx'
import { LANG_LABEL, LANG_COLOR, STAGE_ICONS, levelOf } from './data.js'

export function SetCard({ s, solved, t }) {
  const cnt = s.count || 0
  const sv = Math.min(solved, cnt)
  const pct = cnt ? Math.round((sv / cnt) * 100) : 0
  const lv = levelOf(s)
  const done = pct === 100

  return (
    <motion.a
      variants={fadeInUp}
      {...hoverLiftProps}
      className={`card${done ? ' done' : ''}`}
      style={{ borderLeftColor: LANG_COLOR[s.lang] || 'var(--border)' }}
      href={`/#set=${encodeURIComponent(s.id)}`}
    >
      <div className="row">
        <span className="tag" style={{ background: LANG_COLOR[s.lang] || 'var(--soft)' }}>
          {LANG_LABEL[s.lang] || s.lang}
        </span>
        {s.stage != null && (
          <span className="tag" style={{ background: 'var(--soft)' }} title="Meisterweg">
            {STAGE_ICONS[s.stage] || s.stage}
          </span>
        )}
        <span className="lvl">
          {t.lv[lv]} · {cnt} {t.problems}
        </span>
      </div>
      <div className="ttl">{s.title}</div>
      <div className="mini">
        <div className="bar">
          <span style={{ width: `${pct}%` }} />
        </div>
        <div className="pct">
          {sv}/{cnt} · {pct}%
        </div>
      </div>
    </motion.a>
  )
}
