import { Reveal, StaggerGroup, fadeInUp } from '../../shared/motion.jsx'
import { motion } from 'framer-motion'
import { useAiStatus, useAiSkills } from '../hooks/useChachaData.js'

// Ported from public/chacha/index.html's WISSEN (knowledge) tab — surfaces the AI
// router/skills status from the existing /api/ai/status and /api/ai/skills endpoints.
export function WissenTab() {
  const { data: status } = useAiStatus()
  const { data: skills } = useAiSkills()
  const skillList = Array.isArray(skills) ? skills : skills?.skills || []

  return (
    <div>
      <Reveal as="div" className="chacha-card">
        <h2>🧠 Wissen — Chacha AI 상태</h2>
        {status ? (
          <div style={{ fontSize: 13, lineHeight: 1.8 }}>
            <div>
              활성화: <strong>{status.enabled ? '예' : '아니오'}</strong>
            </div>
            {status.model && <div>기본 모델: {status.model}</div>}
            {status.router?.ollama && (
              <div>
                Ollama: {status.router.ollama.available ? '연결됨' : '연결 안 됨'}
                {status.router.ollama.model ? ` · ${status.router.ollama.model}` : ''}
              </div>
            )}
          </div>
        ) : (
          <div className="muted">불러오는 중…</div>
        )}
      </Reveal>

      <Reveal as="div" className="chacha-card">
        <h3>🛠️ 스킬 라우팅</h3>
        <StaggerGroup>
          {skillList.length ? (
            skillList.map((s, i) => (
              <motion.div variants={fadeInUp} key={s.name || s.id || i} style={{ fontSize: 13, padding: '5px 0', borderTop: i ? '1px dashed var(--border)' : 'none' }}>
                <strong>{s.name || s.id}</strong>
                {s.description ? ` — ${s.description}` : ''}
              </motion.div>
            ))
          ) : (
            <div className="muted">스킬 정보 없음</div>
          )}
        </StaggerGroup>
      </Reveal>
    </div>
  )
}
