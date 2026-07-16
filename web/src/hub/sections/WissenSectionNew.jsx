import { useProgress } from '../../shared/useProgress.js'
import { useAiStatus, useAiSkills } from '../hooks/useChachaData.js'
import './wissen-section.css'

export function WissenSectionNew({ lang = 'ko' }) {
  const progress = useProgress()
  const { data: status } = useAiStatus()
  const { data: skills } = useAiSkills()

  const stats = progress.stats ? progress.stats() : {}
  const firstTryRate = stats.attempted && stats.attempted > 0 ? Math.round((stats.firstTryPass / stats.attempted) * 100) : 0

  const translations = {
    ko: {
      title: '🧠 Chacha 상태',
      subtitle: 'AI 코치 상태',
      desc: 'Chacha 코치의 연결 상태와 능력을 확인하세요.',
      status: '상태',
      skills: '스킬',
      model: '모델',
      stats: '사용자 진도',
    },
    de: {
      title: '🧠 Chacha Status',
      subtitle: 'AI-Trainer-Status',
      desc: 'Überprüfen Sie den Status und die Fähigkeiten von Chacha.',
      status: 'Status',
      skills: 'Fähigkeiten',
      model: 'Modell',
      stats: 'Benutzerfortschritt',
    },
  }

  const t = translations[lang] || translations.ko

  return (
    <div className="wissen-section">
      <div className="section-hero wissen-hero">
        <div className="hero-badge">AI Status</div>
        <h1>{t.title}</h1>
        <p className="hero-subtitle">{t.subtitle}</p>
        <p className="hero-desc">{t.desc}</p>
      </div>

      <div className="stats-grid">
        <StatCard label={t.status} value={status?.enabled ? '✓ 활성' : '✗ 비활성'} />
        <StatCard label={t.model} value={status?.model || '-'} />
        <StatCard label="제1시도통과" value={`${firstTryRate}%`} />
        <StatCard label={t.stats} value={`${stats.attempted || 0}회`} />
      </div>

      {skills?.skills && skills.skills.length > 0 && (
        <div className="skills-section" style={{ marginTop: '3rem' }}>
          <h2>{t.skills}</h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '1.5rem' }}>
            {skills.skills.map((s, i) => (
              <div key={i} style={{ padding: '1.5rem', background: 'white', border: '1px solid #e9ecef', borderRadius: '1rem' }}>
                <h3 style={{ marginBottom: '0.5rem' }}>{s.name || 'Skill'}</h3>
                <p style={{ fontSize: '0.9rem', color: '#6b7280' }}>{s.description || '-'}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {status && (
        <div className="status-detail" style={{ marginTop: '3rem', padding: '2rem', background: 'white', border: '1px solid #e9ecef', borderRadius: '1rem' }}>
          <h2>Ollama 연결</h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem', marginTop: '1rem' }}>
            {status.model && <InfoRow label="모델" value={status.model} />}
            {status.baseModel && <InfoRow label="기본모델" value={status.baseModel} />}
            <InfoRow label="연결" value={status.enabled ? '활성' : '비활성'} />
          </div>
        </div>
      )}
    </div>
  )
}

function StatCard({ label, value }) {
  return (
    <div style={{ padding: '1.5rem', background: 'white', border: '1px solid #e9ecef', borderRadius: '1rem', textAlign: 'center' }}>
      <div style={{ fontSize: '0.85rem', color: '#6b7280', marginBottom: '0.5rem' }}>{label}</div>
      <div style={{ fontSize: '1.75rem', fontWeight: '700', color: '#1a202c' }}>{value}</div>
    </div>
  )
}

function InfoRow({ label, value }) {
  return (
    <div>
      <div style={{ fontSize: '0.85rem', color: '#6b7280' }}>{label}</div>
      <div style={{ fontSize: '1rem', fontWeight: '600', color: '#1a202c' }}>{value}</div>
    </div>
  )
}
