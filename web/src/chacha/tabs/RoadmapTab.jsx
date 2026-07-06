import { Reveal, StaggerGroup, fadeInUp } from '../../shared/motion.jsx'
import { motion } from 'framer-motion'
import { useChachaConfig } from '../hooks/useChachaData.js'

// Ported from public/chacha/index.html's ROADMAP tab — timeline driven by
// config.json's `meilensteine` array, with the `highlight:true` entry (hackathon month)
// styled distinctly.
export function RoadmapTab() {
  const { data: config } = useChachaConfig()
  const milestones = config?.meilensteine || []

  return (
    <Reveal as="div" className="chacha-card">
      <h2>🗺️ Roadmap</h2>
      <StaggerGroup className="chacha-timeline" once>
        {milestones.map((m) => (
          <motion.div className={`chacha-milestone ${m.highlight ? 'highlight' : ''}`} variants={fadeInUp} key={m.monat}>
            <div className="month">{m.monat}</div>
            <div className="label">{m.label_ko}</div>
          </motion.div>
        ))}
      </StaggerGroup>
    </Reveal>
  )
}
