import { StaggerGroup, fadeInUp, hoverLiftProps } from '../../shared/motion.jsx'
import { motion } from 'framer-motion'
import { useChachaManifest, useChachaConfig } from '../hooks/useChachaData.js'

// Ported (condensed, per user's scope decision) from public/chacha/index.html's HUB tab —
// chacha's own landing view over its own 7-set library (public/chacha/problems/*), distinct
// from web/src/hub which fronts the top-level ~40-set library.
export function HubTab({ onOpenTrainerSet }) {
  const { data: manifest } = useChachaManifest()
  const { data: config } = useChachaConfig()
  const sets = manifest?.sets || []
  const categories = manifest?.categories || []
  const catById = Object.fromEntries(categories.map((c) => [c.id, c]))

  return (
    <div>
      <div className="chacha-card">
        <h2>🧭 Chacha Hub</h2>
        <p className="muted">
          {config?.ziel?.label_ko} · {config?.ziel?.datum} · {config?.hackathon?.label_ko} {config?.hackathon?.datum}
        </p>
      </div>

      <StaggerGroup className="chacha-hub-grid" once>
        {sets.map((s) => (
          <motion.div
            key={s.id}
            variants={fadeInUp}
            {...(s.planned ? {} : hoverLiftProps)}
            className={`chacha-set-card ${s.planned ? 'planned' : ''}`}
            onClick={() => !s.planned && onOpenTrainerSet(s.id)}
          >
            <span className="cat-badge" style={{ background: catById[s.category]?.color || 'var(--accent)' }}>
              {catById[s.category]?.label_ko || s.category}
            </span>
            <div className="title">
              {s.title_ko || s.id}
              {s.planned && ' (준비 중)'}
            </div>
          </motion.div>
        ))}
      </StaggerGroup>
    </div>
  )
}
