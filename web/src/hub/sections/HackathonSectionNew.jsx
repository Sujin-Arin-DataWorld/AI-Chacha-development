import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useProgress } from '../../shared/useProgress.js'
import { useHackathonData } from '../hooks/useChachaData.js'
import './hackathon-section.css'

async function fetchManifest() {
  const r = await fetch('/api/manifest')
  if (!r.ok) throw new Error(`manifest fetch failed: ${r.status}`)
  return r.json()
}

export function HackathonSectionNew({ lang = 'ko' }) {
  const progress = useProgress()
  const solved = progress.solvedKeys()
  // 프로젝트 카드 클릭 → /api/project-readme로 로컬 README를 읽어 모달로 표시
  const [readme, setReadme] = useState(null) // { name, loading, error?, markdown? }

  async function openReadme(name) {
    setReadme({ name, loading: true })
    try {
      const r = await fetch('/api/project-readme?name=' + encodeURIComponent(name))
      const data = await r.json()
      if (!r.ok) throw new Error(data.error || `HTTP ${r.status}`)
      setReadme({ name, loading: false, markdown: data.markdown })
    } catch (e) {
      setReadme({ name, loading: false, error: e.message || String(e) })
    }
  }
  const { data: hackathon } = useHackathonData()
  const { data: manifest } = useQuery({
    queryKey: ['manifest'],
    queryFn: fetchManifest,
    staleTime: 5 * 60 * 1000,
  })

  const translations = {
    ko: {
      title: '🏆 Hackathon & Projects',
      subtitle: '실제 프로젝트로 배우기',
      desc: '팀 프로젝트와 해커톤에서 실무 기술을 연습하세요.',
      featured: '실전 프로젝트',
      scenarios: '실무 시나리오',
    },
    de: {
      title: '🏆 Hackathon & Projekte',
      subtitle: 'Lernen durch echte Projekte',
      desc: 'Üben Sie praktische Fähigkeiten in Teamprojekten und Hackathons.',
      featured: 'Projekte',
      scenarios: 'Szenarios',
    },
  }

  const t = translations[lang] || translations.ko

  const projects = [
    { icon: '🎯', title: 'hackathon-kit' },
    { icon: '♿', title: 'flagship-barrierefrei' },
    { icon: '🚗', title: 'flagship-erreichbarkeit' },
    { icon: '🔥', title: 'flagship-hitze-gerechtigkeit' },
    { icon: '🌱', title: 'flagship-hitze-potenzial' },
    { icon: '🚌', title: 'flagship-oepnv-schatten' },
    { icon: '📍', title: 'flagship-zustaendigkeitsfinder' },
    { icon: '🗄️', title: 'postgres-advanced' },
    { icon: '🗺️', title: 'postgis-ortsbezirke' },
    { icon: '📋', title: 'capstone-wiesbaden' },
    { icon: '✅', title: 'opendata-quality-gate' },
    { icon: '📊', title: 'powerbi-lagebild' },
  ]

  const scenarioSets = manifest?.sets?.filter(s => s.id.includes('szenario')) || []

  return (
    <div className="hackathon-section">
      <div className="section-hero hackathon-hero">
        <div className="hero-badge">Live Projects</div>
        <h1>{t.title}</h1>
        <p className="hero-subtitle">{t.subtitle}</p>
        <p className="hero-desc">{t.desc}</p>
      </div>

      <div className="featured-section">
        <h2>{t.featured}</h2>
        <div className="projects-grid">
          {projects.map((p, i) => (
            <div key={i} className="project-card" role="button" tabIndex={0}
              onClick={() => openReadme(p.title)}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openReadme(p.title) } }}>
              <div className="project-icon">{p.icon}</div>
              <h3>{p.title}</h3>
              <p style={{ fontSize: '0.85rem', color: '#6b7280' }}>projects/{p.title}/README.md</p>
            </div>
          ))}
        </div>
      </div>

      {scenarioSets.length > 0 && (
        <div className="scenarios-section" style={{ marginTop: '3rem' }}>
          <h2>{t.scenarios}</h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1.5rem' }}>
            {scenarioSets.map((s) => {
              const sc = solved.filter(k => k.startsWith(s.id + '::')).length
              const sp = s.count > 0 ? Math.round((sc / s.count) * 100) : 0
              return (
                <div key={s.id} className="project-card" onClick={() => { location.href = '/#set=' + encodeURIComponent(s.id) }} style={{ cursor: 'pointer' }}>
                  <h3>{s.title}</h3>
                  <div style={{ width: '100%', height: '6px', background: '#e9ecef', borderRadius: '3px', overflow: 'hidden', marginTop: '0.5rem' }}>
                    <div style={{ width: `${sp}%`, height: '100%', background: '#3b82f6' }}></div>
                  </div>
                  <div style={{ fontSize: '0.85rem', color: '#6b7280', marginTop: '0.5rem' }}>{sc}/{s.count}</div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {readme && <ReadmeModal readme={readme} onClose={() => setReadme(null)} />}
    </div>
  )
}

// README 마크다운을 원문 그대로 보여주는 오버레이 — 마크다운 렌더러 의존성 없이 pre-wrap 표시.
function ReadmeModal({ readme, onClose }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="readme-overlay" onClick={onClose}>
      <div className="readme-modal" onClick={(e) => e.stopPropagation()}>
        <div className="readme-head">
          <h3>📄 projects/{readme.name}/README.md</h3>
          <button className="readme-close" onClick={onClose} aria-label="닫기">✕</button>
        </div>
        <div className="readme-body">
          {readme.loading && '불러오는 중…'}
          {readme.error && `⚠ ${readme.error}`}
          {readme.markdown}
        </div>
      </div>
    </div>
  )
}
