import { lazy, Suspense, useState, useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useProgress } from '../../shared/useProgress.js'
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
  // 주제 카드 클릭 → 튜터 탭 전환 + 해당 주제 질문 자동 전송 (클릭마다 새 객체라 재클릭도 동작)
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

  function askTutor(question) {
    setTool('tutor')
    setTutorSeed({ question })
    // 탭 전환 직후 튜터 패널로 스크롤 — 주제 그리드가 패널 위에 있어 클릭 결과가 안 보인다
    requestAnimationFrame(() => {
      document.querySelector('.german-tool-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    })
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
          <TopicCard icon="🏷️" title={t.ausklammerung} desc="상대절을 문장 끝으로 이동"
            onClick={() => askTutor('Ausklammerung을 C1 수준으로 예문과 함께 설명해줘')} />
          <TopicCard icon="💬" title={t.redemittel} desc="실용적인 표현과 숙어"
            onClick={() => askTutor('Telc C1 시험에 유용한 Redemittel을 주제별로 정리해줘')} />
          <TopicCard icon="📖" title={t.grammar} desc="고급 문법 구조"
            onClick={() => askTutor('C1 심화 문법(Nominalisierung, Partizipialattribut)을 예문으로 설명해줘')} />
          <TopicCard icon="⚡" title={t.konj} desc="조건법 과거와 비실재"
            onClick={() => askTutor('Konjunktiv II der Vergangenheit를 예문으로 설명해줘')} />
          <TopicCard icon="🎭" title={t.passiv} desc="수동태의 모든 형태"
            onClick={() => askTutor('Passiv와 Passiversatzformen을 C1 수준으로 정리해줘')} />
          <TopicCard icon="🗣️" title="회화 연습" desc="실제 상황별 대화"
            onClick={() => askTutor('실제 상황별 C1 회화 표현(Diskussion, Beschwerde)을 예문 대화로 연습시켜줘')} />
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
            className={`german-tool-tab ${tool === tab.key ? 'active' : ''}`}
            onClick={() => { setTool(tab.key); setTutorSeed(null) }}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Content */}
      <div className="german-tool-panel chacha-tools">
        <Suspense fallback={<div className="loading">로딩 중…</div>}>
          {tool === 'tutor' && <TutorChat seed={tutorSeed} />}
          {tool === 'schreiben' && <SchreibenTool />}
          {tool === 'curriculum' && <Curriculum sets={germanSets} lang={lang} t={t} solvedCounts={setSolvedCount} />}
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

function TopicCard({ icon, title, desc, onClick }) {
  return (
    <div className="topic-card" onClick={onClick} role="button" tabIndex={0}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick?.() } }}>
      <div className="topic-icon">{icon}</div>
      <h3>{title}</h3>
      <p>{desc}</p>
    </div>
  )
}
