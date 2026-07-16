import { lazy, Suspense, useState, useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useProgress } from '../../shared/useProgress.js'
import { GERMAN_TOPICS } from './german/germanTopics.js'
import { TopicContent } from './german/TopicContent.jsx'
import './german-section.css'
import './chacha-tools.css'

const TutorChat = lazy(async () => {
  const m = await import('./german/TutorChat.jsx')
  return { default: m.TutorChat }
})
const SchreibenTool = lazy(async () => {
  const m = await import('./german/SchreibenTool.jsx')
  return { default: m.SchreibenTool }
})

export function GermanSectionNew({ lang = 'ko' }) {
  const [tool, setTool] = useState('tutor')
  // 학습주제 카드 클릭 → 전용 패널(TopicContent)이 튜터 영역을 교체. null이면 도구(튜터/첨삭/커리큘럼) 표시.
  const [selectedTopic, setSelectedTopic] = useState(null)
  // 튜터 자동전송 seed — TopicContent의 "튜터에게 질문" 브리지에서만 사용 (클릭마다 새 객체)
  const [tutorSeed, setTutorSeed] = useState(null)
  const progress = useProgress()
  const solved = progress.solvedKeys()

  const { data: manifest } = useQuery({
    queryKey: ['manifest'],
    queryFn: async () => {
      const r = await fetch('/api/manifest')
      return r.ok ? r.json() : {}
    },
  })

  const germanSets = useMemo(() => {
    return manifest?.sets?.filter(s => s.lang === 'german') || []
  }, [manifest])

  const setSolvedCount = useMemo(() => {
    const map = {}
    germanSets.forEach(s => {
      map[s.id] = solved.filter(k => k.startsWith(s.id + '::')).length
    })
    return map
  }, [germanSets, solved])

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

  function scrollToPanel() {
    // 주제 그리드가 패널 위에 있어 클릭 결과가 화면 밖일 수 있다 — 패널을 뷰포트 상단으로.
    requestAnimationFrame(() => {
      document.querySelector('.german-tool-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    })
  }

  // 학습주제 카드 클릭 → 전용 패널에 그 주제 콘텐츠 표시.
  function openTopic(topic) {
    setSelectedTopic(topic)
    scrollToPanel()
  }

  // TopicContent 하단 브리지 → 튜터 탭으로 전환 + 질문 자동 전송.
  function askTutor(question) {
    setSelectedTopic(null)
    setTool('tutor')
    setTutorSeed({ question })
    scrollToPanel()
  }

  return (
    <div className="german-section">
      {/* Hero */}
      <div className="section-hero german-hero">
        <div className="hero-badge">C1 Level</div>
        <h1>{t.title}</h1>
        <p className="hero-subtitle">{t.subtitle}</p>
        <p className="hero-desc">{t.desc}</p>
      </div>

      {/* Topics Grid — 학습 주제 (위로 이동) */}
      <div className="topics-section">
        <h2>{t.topics}</h2>
        <div className="topics-grid">
          {GERMAN_TOPICS.map((topic) => (
            <TopicCard
              key={topic.id}
              icon={topic.icon}
              title={topic.title}
              desc={topic.subtitle}
              active={selectedTopic?.id === topic.id}
              onClick={() => openTopic(topic)}
            />
          ))}
        </div>
      </div>

      {/* Tool Tabs */}
      <div className="german-tool-tabs">
        {[
          { key: 'tutor', label: t.tutor },
          { key: 'schreiben', label: t.schreiben },
          { key: 'curriculum', label: t.curriculum },
        ].map((tab) => (
          <button
            key={tab.key}
            className={`german-tool-tab ${!selectedTopic && tool === tab.key ? 'active' : ''}`}
            onClick={() => { setTool(tab.key); setTutorSeed(null); setSelectedTopic(null) }}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Content */}
      <div className="german-tool-panel chacha-tools">
        <Suspense fallback={<div className="loading">로딩 중…</div>}>
          {selectedTopic ? (
            <TopicContent topic={selectedTopic} onClose={() => setSelectedTopic(null)} onAskTutor={askTutor} />
          ) : (
            <>
              {tool === 'tutor' && <TutorChat seed={tutorSeed} />}
              {tool === 'schreiben' && <SchreibenTool />}
              {tool === 'curriculum' && <Curriculum sets={germanSets} lang={lang} t={t} solvedCounts={setSolvedCount} />}
            </>
          )}
        </Suspense>
      </div>
    </div>
  )
}

function Curriculum({ sets, lang, t, solvedCounts }) {
  return (
    <div className="curriculum">
      <h3>{t.curriculum}</h3>
      {sets.length === 0 ? (
        <p className="empty-state">등록된 세트가 없습니다.</p>
      ) : (
        <div className="curriculum-grid">
          {sets.map((s) => (
            <CurriculumCard key={s.id} set={s} solvedCount={solvedCounts[s.id] || 0} />
          ))}
        </div>
      )}
    </div>
  )
}

function CurriculumCard({ set, solvedCount }) {
  const total = set.count || 0
  const pct = total > 0 ? Math.round((solvedCount / total) * 100) : 0

  return (
    <div className="curriculum-card">
      <div className="card-header">
        <h4>{set.title}</h4>
        <span className="problem-count">{total} 문제</span>
      </div>
      <div className="card-progress">
        <div className="progress-bar">
          <div className="progress-fill" style={{ width: `${pct}%` }}></div>
        </div>
        <span className="progress-pct">{pct}%</span>
      </div>
      <div className="card-footer">
        <button className="btn btn-primary" onClick={() => { location.href = '/#set=' + encodeURIComponent(set.id) }}>시작하기</button>
      </div>
    </div>
  )
}

function TopicCard({ icon, title, desc, onClick, active }) {
  return (
    <div className={`topic-card ${active ? 'active' : ''}`} onClick={onClick} role="button" tabIndex={0}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick?.() } }}>
      <div className="topic-icon">{icon}</div>
      <h3>{title}</h3>
      <p>{desc}</p>
    </div>
  )
}
