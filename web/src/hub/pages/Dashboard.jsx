import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useProgress } from '../../shared/useProgress.js'
import { categoryOf, CATS } from '../data.js'
import './dashboard.css'

async function fetchManifest() {
  const r = await fetch('/api/manifest')
  if (!r.ok) throw new Error(`manifest fetch failed: ${r.status}`)
  return r.json()
}

export function Dashboard({ lang = 'ko', setTab }) {
  const progress = useProgress()
  const solved = progress.solvedKeys()
  const { data: manifest } = useQuery({
    queryKey: ['manifest'],
    queryFn: fetchManifest,
    staleTime: 5 * 60 * 1000,
    retry: 1,
  })

  const stats = useMemo(() => {
    if (!manifest?.sets) {
      return { totalProblems: 0, completed: 0, completionRate: 0, streak: 0 }
    }
    const totalProblems = manifest.sets.reduce((a, s) => a + (s.count || 0), 0)
    const solvedFor = manifest.sets.map(s => {
      const count = solved.filter(k => k.startsWith(s.id + '::')).length
      return count
    }).reduce((a, b) => a + b, 0)
    return {
      totalProblems,
      completed: solvedFor,
      completionRate: totalProblems > 0 ? Math.round((solvedFor / totalProblems) * 100) : 0,
      streak: progress.streak(),
    }
  }, [manifest, solved, progress])

  const translations = {
    ko: {
      welcome: '환영합니다! 오늘 무엇을 배울까요?',
      stats: '통계',
      completed: '완료된 문제',
      completionRate: '완료율',
      streak: '연속 학습일',
      longestStreak: '최장 연속 학습일',
      recentActivity: '최근 활동',
      learningPaths: '학습 경로',
    },
    de: {
      welcome: 'Willkommen! Was möchten Sie heute lernen?',
      stats: 'Statistiken',
      completed: 'Abgeschlossene Aufgaben',
      completionRate: 'Abschlussquote',
      streak: 'Lerntage in Folge',
      longestStreak: 'Längste Lernserie',
      recentActivity: 'Neueste Aktivität',
      learningPaths: 'Lernpfade',
    },
  }

  const t = translations[lang] || translations.ko

  return (
    <div className="dashboard">
      {/* Hero Section */}
      <div className="dashboard-hero">
        <div className="hero-content">
          <h1>{t.welcome}</h1>
          <p>Chacha와 함께 프로그래밍, 독일어, 그리고 더 많은 것을 배우세요.</p>
        </div>
      </div>

      {/* Stats Grid */}
      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-icon completed">✓</div>
          <div className="stat-info">
            <div className="stat-label">{t.completed}</div>
            <div className="stat-number">{stats.completed}</div>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon rate">%</div>
          <div className="stat-info">
            <div className="stat-label">{t.completionRate}</div>
            <div className="stat-number">{stats.completionRate}%</div>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon streak">🔥</div>
          <div className="stat-info">
            <div className="stat-label">{t.streak}</div>
            <div className="stat-number">{stats.streak}</div>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon total">📚</div>
          <div className="stat-info">
            <div className="stat-label">{lang === 'ko' ? '전체' : 'Total'}</div>
            <div className="stat-number">{stats.totalProblems}</div>
          </div>
        </div>
      </div>

      {/* Learning Paths */}
      <div className="learning-section">
        <h2>{t.learningPaths}</h2>
        <div className="paths-grid">
          {CATS.map((cat) => {
            const catSets = manifest?.sets?.filter(s => categoryOf(s) === cat.key) || []
            const catSolved = catSets.reduce((a, s) => a + solved.filter(k => k.startsWith(s.id + '::')).length, 0)
            const catTotal = catSets.reduce((a, s) => a + (s.count || 0), 0)
            const progress = catTotal > 0 ? Math.round((catSolved / catTotal) * 100) : 0
            const label = cat.name[lang] || cat.name.ko

            return (
              <PathCard
                key={cat.key}
                title={`${cat.icon} ${label}`}
                description={cat.sub[lang] || cat.sub.ko}
                progress={progress}
                onClick={() => {
                  const tabMap = { deutsch: 'german', sql: 'office', python: 'office', stats: 'office', geo: 'office', amt: 'hackathon' }
                  setTab && setTab(tabMap[cat.key] || 'office')
                }}
              />
            )
          })}
        </div>
      </div>

      {/* Progress Chart */}
      <div className="chart-section">
        <h2>{lang === 'ko' ? '학습 진도' : 'Lernfortschritt'}</h2>
        <div className="progress-chart">
          <div className="chart-bar">
            <div className="bar-fill" style={{ width: `${stats.completionRate}%` }}>{stats.completionRate}%</div>
          </div>
        </div>
      </div>
    </div>
  )
}

function PathCard({ title, description, progress, onClick }) {
  return (
    <div className="path-card" onClick={onClick} style={{ cursor: 'pointer' }}>
      <h3>{title}</h3>
      <p>{description}</p>
      <div className="progress-bar">
        <div className="progress-fill" style={{ width: `${progress}%` }}></div>
      </div>
      <span className="progress-text">{progress}% 완료</span>
    </div>
  )
}
