import { useSyncExternalStore, useCallback, lazy, Suspense } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Reveal } from '../../shared/motion.jsx'
import { useProgress } from '../../shared/useProgress.js'
import { SetCard } from '../SetCard.jsx'
import { T } from '../data.js'

// 🇩🇪 독일어 C1 탭 (2026-07-15) — 3도구: 튜터 채팅(mode:german)·Schreiben 첨삭(mode:schreiben)·
// 커리큘럼(lang==='german' 세트 — 결정적 text_cases 채점, 트레이너 딥링크).
// 도구 상태는 URL 해시(german-tool=)에 저장 — office-tool과 같은 패턴(새로고침 유지).

const TutorChat = lazy(() => import('./german/TutorChat.jsx').then((m) => ({ default: m.TutorChat })))
const SchreibenTool = lazy(() => import('./german/SchreibenTool.jsx').then((m) => ({ default: m.SchreibenTool })))

const TOOLS = [
  { key: 'tutor', icon: '🧑‍🏫', label: '튜터' },
  { key: 'schreiben', icon: '✍️', label: '첨삭' },
  { key: 'kurs', icon: '📚', label: '커리큘럼' },
]

function getToolFromHash() {
  const m = location.hash.match(/german-tool=([^&]+)/)
  return m ? decodeURIComponent(m[1]) : 'tutor'
}

function setGermanToolInHash(next) {
  const params = new URLSearchParams(location.hash.slice(1))
  params.set('german-tool', next)
  location.hash = params.toString()
}

function Curriculum({ lang }) {
  const progress = useProgress()
  const { data: manifest } = useQuery({
    queryKey: ['manifest'],
    queryFn: async () => {
      const r = await fetch('/api/manifest')
      if (!r.ok) throw new Error(`manifest fetch failed: ${r.status}`)
      return r.json()
    },
  })
  const t = T[lang] || T.ko
  const sets = ((manifest && manifest.sets) || []).filter((s) => s.lang === 'german')
  const solved = progress.solvedKeys()
  const solvedFor = (id) => {
    const prefix = `${id}::`
    let n = 0
    for (const k of solved) if (k.indexOf(prefix) === 0) n += 1
    return n
  }
  return (
    <>
      <h2 style={{ marginTop: 0 }}>📚 C1 커리큘럼</h2>
      <div className="muted" style={{ fontSize: 12, marginBottom: 10 }}>
        결정적 채점(등재 대안 비교) 문법 세트입니다 — 간격 반복 진도가 다른 트랙과 동일하게 기록됩니다.
        자유 작문은 채점하지 않습니다: ✍️ 첨삭 도구를 쓰세요.
      </div>
      {sets.length === 0 && <div className="muted">등록된 독일어 세트가 없습니다.</div>}
      <div className="grid">
        {sets.map((s) => (
          <SetCard key={s.id} s={s} solved={solvedFor(s.id)} t={t} />
        ))}
      </div>
    </>
  )
}

export function GermanTab({ lang = 'ko' }) {
  const subscribe = useCallback((onChange) => {
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
  }, [])
  const tool = useSyncExternalStore(subscribe, getToolFromHash, () => 'tutor')

  return (
    <Reveal as="div" className="chacha-card">
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
        {TOOLS.map((tb) => (
          <button key={tb.key} className={`btn ${tool === tb.key ? 'primary' : ''}`} onClick={() => setGermanToolInHash(tb.key)}>
            {tb.icon} {tb.label}
          </button>
        ))}
      </div>
      <Suspense fallback={<div style={{ padding: 20, textAlign: 'center' }}>로딩 중…</div>}>
        {tool === 'tutor' && <TutorChat />}
        {tool === 'schreiben' && <SchreibenTool />}
        {tool === 'kurs' && <Curriculum lang={lang} />}
      </Suspense>
    </Reveal>
  )
}
