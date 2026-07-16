import { useQuery } from '@tanstack/react-query'
import { useProgress } from '../shared/useProgress.js'
import { useIndex } from '../trainer/hooks/useApi.js'
import { stageProgress, ROADMAP_STAGES, buildTodaySessionKeys } from '../shared/meisterweg.js'
import { Heatmap } from '../shared/Roadmap.jsx'
import '../shared/roadmap-light.css'
import './study-plan.css'

async function fetchManifest() {
  const r = await fetch('/api/manifest')
  if (!r.ok) throw new Error(`manifest fetch failed: ${r.status}`)
  return r.json()
}

export function StudyPlanNew({ lang = 'ko' }) {
  const progress = useProgress()
  const { data: index } = useIndex()
  const { data: manifest } = useQuery({
    queryKey: ['manifest'],
    queryFn: fetchManifest,
    staleTime: 5 * 60 * 1000,
  })

  const translations = {
    ko: {
      title: '📅 학습 계획',
      todayTasks: '오늘의 할 일',
      thisWeek: '이번 주 통계',
      attempted: '시도한 문제',
      firstTry: '첫시도 통과율',
      archived: '보관된 문제',
      due: '예정된 문제',
      progress: '진도',
      noTasks: '오늘 할 일이 없습니다',
      startSession: '🎯 오늘의 세션 시작',
    },
    de: {
      title: '📅 Lernplan',
      todayTasks: 'Heutige Aufgaben',
      thisWeek: 'Diese Woche',
      attempted: 'Versucht',
      firstTry: 'Beim 1. Versuch gelöst',
      archived: 'Archiviert',
      due: 'Geplant',
      progress: 'Fortschritt',
      noTasks: 'Heute keine Aufgaben',
      startSession: '🎯 Sitzung starten',
    },
  }

  const t = translations[lang] || translations.ko

  const todayKeys = index && progress ? buildTodaySessionKeys(index, progress).slice(0, 10) : []
  const stats = progress.stats ? progress.stats() : {}
  const streak = progress.streak ? progress.streak() : 0
  const firstTryRate = stats.attempted && stats.attempted > 0 ? Math.round((stats.firstTryPass / stats.attempted) * 100) : 0

  return (
    <div className="study-plan-container">
      <div className="study-plan-header">
        <div>
          <h1>{t.title}</h1>
          <p style={{ color: '#6b7280', marginTop: '0.5rem' }}>너의 학습 진도와 오늘의 목표를 한눈에 관리하세요.</p>
        </div>
        <a href="/#mode=today" className="study-plan-cta">{t.startSession}</a>
      </div>

      <div className="study-plan-grid">
        <div className="study-plan-col-left">
          <div className="stats-compact">
            <StatCard label={t.attempted} value={stats.attempted || 0} size="sm" />
            <StatCard label={t.firstTry} value={`${firstTryRate}%`} size="sm" />
            <StatCard label={t.archived} value={stats.archived || 0} size="sm" />
            <StatCard label={t.due} value={stats.due || 0} size="sm" />
          </div>

          <div className="heatmap-section">
            <h3>{t.progress}</h3>
            <Heatmap progress={progress} />
          </div>
        </div>

        <div className="study-plan-col-right">
          <div className="today-tasks-card">
            <h3>{t.todayTasks}</h3>
            {todayKeys.length === 0 ? (
              <p style={{ color: '#6b7280', textAlign: 'center', padding: '2rem' }}>{t.noTasks}</p>
            ) : (
              <div className="today-tasks-list">
                {todayKeys.map((key, i) => {
                  const [setId] = key.split('::')
                  const set = manifest?.sets?.find(s => s.id === setId)
                  return (
                    <div key={i} className="today-task-item" onClick={() => { location.href = '/#set=' + encodeURIComponent(setId) }}>
                      <div className="task-icon">🎯</div>
                      <div className="task-content">
                        <div className="task-title">{set?.title || setId}</div>
                      </div>
                      <div className="task-arrow">→</div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          <div className="milestone-section">
            <h3>🏆 마일스톤</h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '1rem' }}>
              {ROADMAP_STAGES.map((st) => {
                if (!manifest || !index) return null
                const sp = stageProgress(manifest, index, progress, st.stage)
                return (
                  <div key={st.stage} className="milestone-card">
                    <div className="milestone-label">{st.icon} {st.title}</div>
                    <div className="milestone-stat">{sp.pct}%</div>
                    <div className="milestone-bar">
                      <div style={{ width: `${sp.pct}%`, height: '100%', background: '#3b82f6', transition: 'width 0.3s ease' }}></div>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

function StatCard({ label, value, size = 'md' }) {
  if (size === 'sm') {
    return (
      <div style={{ padding: '1rem', background: '#f8f9fa', border: '1px solid #e9ecef', borderRadius: '0.75rem', textAlign: 'center' }}>
        <div style={{ fontSize: '0.75rem', color: '#6b7280', marginBottom: '0.25rem' }}>{label}</div>
        <div style={{ fontSize: '1.5rem', fontWeight: '700', color: '#1a202c' }}>{value}</div>
      </div>
    )
  }
  return (
    <div style={{ padding: '1.5rem', background: 'white', border: '1px solid #e9ecef', borderRadius: '1rem', textAlign: 'center' }}>
      <div style={{ fontSize: '0.85rem', color: '#6b7280', marginBottom: '0.5rem' }}>{label}</div>
      <div style={{ fontSize: '1.75rem', fontWeight: '700', color: '#1a202c' }}>{value}</div>
    </div>
  )
}
