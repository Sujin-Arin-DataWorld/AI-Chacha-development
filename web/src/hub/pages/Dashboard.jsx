import { useProgress } from '../../shared/useProgress.js'
import './dashboard.css'

export function Dashboard({ lang = 'ko' }) {
  const progress = useProgress()
  const solved = progress.solvedKeys()

  const stats = {
    totalProblems: 150,
    completed: solved.length,
    completionRate: Math.round((solved.length / 150) * 100),
    studyStreak: 5,
    totalHours: 42.5,
  }

  const translations = {
    ko: {
      welcome: '환영합니다! 오늘 무엇을 배울까요?',
      stats: '통계',
      completed: '완료된 문제',
      completionRate: '완료율',
      streak: '연속 학습일',
      totalHours: '총 학습시간',
      recentActivity: '최근 활동',
      learningPaths: '학습 경로',
    },
    de: {
      welcome: 'Willkommen! Was möchten Sie heute lernen?',
      stats: 'Statistiken',
      completed: 'Abgeschlossene Aufgaben',
      completionRate: 'Abschlussquote',
      streak: 'Lerntage in Folge',
      totalHours: 'Gesamtlernzeit',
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
            <div className="stat-number">{stats.studyStreak}</div>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon hours">⏱️</div>
          <div className="stat-info">
            <div className="stat-label">{t.totalHours}</div>
            <div className="stat-number">{stats.totalHours}h</div>
          </div>
        </div>
      </div>

      {/* Learning Paths */}
      <div className="learning-section">
        <h2>{t.learningPaths}</h2>
        <div className="paths-grid">
          <PathCard title="🐍 Python" description="기초부터 고급까지" progress={65} />
          <PathCard title="🗄️ SQL" description="데이터베이스 쿼리" progress={45} />
          <PathCard title="🇩🇪 독일어 C1" description="Telc C1 시험 준비" progress={80} />
          <PathCard title="🏆 Hackathon" description="프로젝트 기반 학습" progress={30} />
          <PathCard title="📊 MapLibre" description="지도 시각화" progress={20} />
          <PathCard title="📄 Office" description="문서 작성 및 분석" progress={55} />
        </div>
      </div>

      {/* Progress Chart */}
      <div className="chart-section">
        <h2>학습 진도</h2>
        <div className="progress-chart">
          <div className="chart-bar">
            <div className="bar-fill" style={{ width: '65%' }}>65%</div>
          </div>
        </div>
      </div>
    </div>
  )
}

function PathCard({ title, description, progress }) {
  return (
    <div className="path-card">
      <h3>{title}</h3>
      <p>{description}</p>
      <div className="progress-bar">
        <div className="progress-fill" style={{ width: `${progress}%` }}></div>
      </div>
      <span className="progress-text">{progress}% 완료</span>
    </div>
  )
}
