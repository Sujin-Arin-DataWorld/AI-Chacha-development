import { lazy, Suspense, useState } from 'react'
import './office-section.css'

const CodeTool = lazy(() => import('./office/CodeTool.jsx').then((m) => ({ default: m.CodeTool })))
const DataTool = lazy(() => import('./office/DataTool.jsx').then((m) => ({ default: m.DataTool })))

export function OfficeSectionNew({ lang = 'ko' }) {
  const [tool, setTool] = useState('code')

  const translations = {
    ko: {
      title: '🖥️ 프로그래밍 & Office',
      subtitle: '실무 기술 마스터',
      desc: '파이썬, SQL, 데이터 분석을 직접 배우세요.',
      tools: {
        code: '💻 코드 에디터',
        data: '📊 데이터 분석',
        python: '🐍 Python',
        sql: '🗄️ SQL',
      },
      tracks: '학습 트랙',
    },
    de: {
      title: '🖥️ Programmierung & Office',
      subtitle: 'Praktische Fähigkeiten beherrschen',
      desc: 'Lernen Sie Python, SQL und Datenanalyse.',
      tools: {
        code: '💻 Code-Editor',
        data: '📊 Datenanalyse',
        python: '🐍 Python',
        sql: '🗄️ SQL',
      },
      tracks: 'Lernpfade',
    },
  }

  const t = translations[lang] || translations.ko

  return (
    <div className="office-section">
      {/* Hero */}
      <div className="section-hero office-hero">
        <div className="hero-badge">Hands-on</div>
        <h1>{t.title}</h1>
        <p className="hero-subtitle">{t.subtitle}</p>
        <p className="hero-desc">{t.desc}</p>
      </div>

      {/* Tool Tabs */}
      <div className="tool-tabs">
        {[
          { key: 'code', label: t.tools.code },
          { key: 'data', label: t.tools.data },
        ].map((tab) => (
          <button
            key={tab.key}
            className={`tool-tab ${tool === tab.key ? 'active' : ''}`}
            onClick={() => setTool(tab.key)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tool Content */}
      <div className="tool-content">
        <Suspense fallback={<div className="loading">로딩 중…</div>}>
          {tool === 'code' && <CodeTool />}
          {tool === 'data' && <DataTool />}
        </Suspense>
      </div>

      {/* Learning Tracks */}
      <div className="tracks-section">
        <h2>{t.tracks}</h2>
        <div className="tracks-grid">
          <TrackCard icon="🐍" title="Python" desc="기초부터 고급까지" level="모든 레벨" />
          <TrackCard icon="🗄️" title="SQL" desc="데이터베이스 쿼리" level="중급" />
          <TrackCard icon="📊" title="데이터 분석" desc="Pandas, NumPy" level="중급+" />
          <TrackCard icon="📈" title="시각화" desc="Matplotlib, Plotly" level="중급" />
          <TrackCard icon="🔧" title="자동화" desc="스크립트 작성" level="고급" />
          <TrackCard icon="🧠" title="ML 기초" desc="머신러닝 개요" level="고급" />
        </div>
      </div>
    </div>
  )
}

function TrackCard({ icon, title, desc, level }) {
  return (
    <div className="track-card">
      <div className="track-icon">{icon}</div>
      <h3>{title}</h3>
      <p className="track-desc">{desc}</p>
      <div className="track-level">{level}</div>
      <button className="track-btn">시작하기 →</button>
    </div>
  )
}
