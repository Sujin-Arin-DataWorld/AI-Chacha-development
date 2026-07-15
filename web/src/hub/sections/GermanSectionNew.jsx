import { lazy, Suspense, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import './german-section.css'

const TutorChat = lazy(() => import('./german/TutorChat.jsx').then((m) => ({ default: m.TutorChat })))
const SchreibenTool = lazy(() => import('./german/SchreibenTool.jsx').then((m) => ({ default: m.SchreibenTool })))

export function GermanSectionNew({ lang = 'ko' }) {
  const [tool, setTool] = useState('tutor')

  const { data: manifest } = useQuery({
    queryKey: ['manifest'],
    queryFn: async () => {
      const r = await fetch('/api/manifest')
      return r.ok ? r.json() : {}
    },
  })

  const translations = {
    ko: {
      title: '🇩🇪 독일어 C1',
      subtitle: 'Telc C1 시험 준비 완벽 가이드',
      desc: 'Ausklammerung, Redemittel, 문법을 마스터하세요.',
      tutor: '📚 튜터',
      schreiben: '✍️ 첨삭',
      curriculum: '🎯 커리큘럼',
      topics: '학습 주제',
      ausklammerung: 'Ausklammerung (외계사)',
      redemittel: 'Redemittel (표현)',
      grammar: '문법 심화',
      konj: 'Konjunktiv II',
      passiv: 'Passiv 형태',
    },
    de: {
      title: '🇩🇪 Deutsch C1',
      subtitle: 'Telc C1 Prüfungsvorbereitung',
      desc: 'Beherrschen Sie Ausklammerung, Redemittel und Grammatik.',
      tutor: '📚 Tutor',
      schreiben: '✍️ Korrektur',
      curriculum: '🎯 Lehrplan',
      topics: 'Lernthemen',
      ausklammerung: 'Ausklammerung',
      redemittel: 'Redemittel',
      grammar: 'Erweiterte Grammatik',
      konj: 'Konjunktiv II',
      passiv: 'Passivformen',
    },
  }

  const t = translations[lang] || translations.ko
  const sets = (manifest && manifest.sets) || []
  const germanSets = sets.filter((s) => s.lang === 'german')

  return (
    <div className="german-section">
      {/* Hero */}
      <div className="section-hero german-hero">
        <div className="hero-badge">C1 Level</div>
        <h1>{t.title}</h1>
        <p className="hero-subtitle">{t.subtitle}</p>
        <p className="hero-desc">{t.desc}</p>
      </div>

      {/* Tool Tabs */}
      <div className="tool-tabs">
        {[
          { key: 'tutor', label: t.tutor },
          { key: 'schreiben', label: t.schreiben },
          { key: 'curriculum', label: t.curriculum },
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

      {/* Content */}
      <div className="tool-content">
        <Suspense fallback={<div className="loading">로딩 중…</div>}>
          {tool === 'tutor' && <TutorChat />}
          {tool === 'schreiben' && <SchreibenTool />}
          {tool === 'curriculum' && <Curriculum sets={germanSets} lang={lang} t={t} />}
        </Suspense>
      </div>

      {/* Topics Grid */}
      <div className="topics-section">
        <h2>{t.topics}</h2>
        <div className="topics-grid">
          <TopicCard icon="🏷️" title={t.ausklammerung} desc="상대절을 문장 끝으로 이동" />
          <TopicCard icon="💬" title={t.redemittel} desc="실용적인 표현과 숙어" />
          <TopicCard icon="📖" title={t.grammar} desc="고급 문법 구조" />
          <TopicCard icon="⚡" title={t.konj} desc="조건법 과거와 비실재" />
          <TopicCard icon="🎭" title={t.passiv} desc="수동태의 모든 형태" />
          <TopicCard icon="🗣️" title="회화 연습" desc="실제 상황별 대화" />
        </div>
      </div>
    </div>
  )
}

function Curriculum({ sets, lang, t }) {
  return (
    <div className="curriculum">
      <h3>{t.curriculum}</h3>
      {sets.length === 0 ? (
        <p className="empty-state">등록된 세트가 없습니다.</p>
      ) : (
        <div className="curriculum-grid">
          {sets.map((s) => (
            <CurriculumCard key={s.id} set={s} />
          ))}
        </div>
      )}
    </div>
  )
}

function CurriculumCard({ set }) {
  return (
    <div className="curriculum-card">
      <div className="card-header">
        <h4>{set.name}</h4>
        <span className="problem-count">{set.problems?.length || 0} 문제</span>
      </div>
      <p className="card-desc">{set.description}</p>
      <div className="card-footer">
        <button className="btn btn-primary">시작하기</button>
      </div>
    </div>
  )
}

function TopicCard({ icon, title, desc }) {
  return (
    <div className="topic-card">
      <div className="topic-icon">{icon}</div>
      <h3>{title}</h3>
      <p>{desc}</p>
    </div>
  )
}
