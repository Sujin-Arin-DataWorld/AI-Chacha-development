import { useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useProgress } from '../shared/useProgress.js'
import { TrainerProvider, useTrainerState, useTrainerDispatch } from './state/TrainerContext.jsx'
import { useManifest, useIndex, fetchSet } from './hooks/useApi.js'
import { useHashRoute } from './hooks/useHashRoute.js'
import { buildTodaySessionKeys } from '../shared/meisterweg.js'
import { ChachaWidget } from '../shared/ChachaWidget.jsx'
import { MeisterwegMini, ReviewBar, SetSearch, SetList, ProblemList } from './components/Sidebar.jsx'
import { SetInfo } from './components/SetInfo.jsx'
import { ProblemView } from './components/ProblemView.jsx'
import { Home } from './components/Home.jsx'
import { GenerateSetPanel } from './components/GenerateSetPanel.jsx'
import { QueueList } from './components/QueueList.jsx'
import '../shared/theme.css'
import './trainer.css'

const THEME_KEY = 'pst-theme'
function initialTheme() {
  try {
    const saved = localStorage.getItem(THEME_KEY)
    if (saved === 'day' || saved === 'night') return saved
  } catch {
    /* localStorage unavailable */
  }
  const prefersLight = window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches
  return prefersLight ? 'day' : 'night'
}

function AppInner() {
  const state = useTrainerState()
  const dispatch = useTrainerDispatch()
  const progress = useProgress()
  const queryClient = useQueryClient()
  const { setId: hashSetId } = useHashRoute()
  const [theme, setTheme] = useState(initialTheme)
  const [searchQuery, setSearchQuery] = useState('')
  const [queue, setQueue] = useState(null) // { title, items } while view is reviewQueue/todaySession
  const openedFromHashRef = useRef(false)
  const listGenRef = useRef(0) // invalidation token for async queue builds — a ref (not
  // reducer state) on purpose: staleness checks need a mutable "current" value read after
  // an await, which a value captured from useReducer's immutable per-render state cannot do.

  const { data: manifest } = useManifest()
  const { data: index } = useIndex()

  useEffect(() => {
    if (manifest?.sets) progress.setKnownSets(manifest.sets.map((s) => s.id))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [manifest])

  useEffect(() => {
    document.documentElement.dataset.theme = theme === 'day' ? 'day' : ''
    try {
      localStorage.setItem(THEME_KEY, theme)
    } catch {
      /* localStorage unavailable */
    }
  }, [theme])

  // Deep-link support from hub.html-style links: #set=<id> on first load only.
  useEffect(() => {
    if (openedFromHashRef.current) return
    if (!hashSetId || !manifest?.sets) return
    if (!manifest.sets.some((s) => s.id === hashSetId)) return
    openedFromHashRef.current = true
    selectSet(hashSetId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hashSetId, manifest])

  // Deep-link from the redesigned Hub's "오늘의 세션 시작" button: #mode=today jumps
  // straight into the today's-session flow instead of the plain Meisterweg home.
  const openedTodaySessionRef = useRef(false)
  useEffect(() => {
    if (openedTodaySessionRef.current) return
    if (!location.hash.includes('mode=today')) return
    if (!manifest?.sets || !index) return
    openedTodaySessionRef.current = true
    history.replaceState(null, '', location.pathname)
    openTodaySession()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [manifest, index])

  async function selectSet(id) {
    if (state.setId === id && state.set && state.view === 'set') return
    listGenRef.current += 1 // invalidate any in-flight review-queue/today-session build
    setQueue(null)
    try {
      const data = await fetchSet(id)
      dispatch({ type: 'OPEN_SET', set: data, setId: id })
      if (data.problems && data.problems.length) dispatch({ type: 'SELECT_PROBLEM', pIndex: 0 })
    } catch (e) {
      dispatch({ type: 'OPEN_SET', set: null, setId: id })
    }
  }

  async function reloadManifest() {
    await queryClient.invalidateQueries({ queryKey: ['manifest'] })
  }

  async function buildQueueFromKeys(keys, title) {
    const myGen = ++listGenRef.current
    const bySet = {}
    keys.forEach((k) => {
      const i = k.indexOf('::')
      if (i < 0) return
      const sid = k.slice(0, i)
      const pid = k.slice(i + 2)
      ;(bySet[sid] = bySet[sid] || []).push(pid)
    })
    const items = []
    for (const sid of Object.keys(bySet)) {
      let data
      try {
        data = await fetchSet(sid)
      } catch {
        continue
      }
      bySet[sid].forEach((pid) => {
        const idx = (data.problems || []).findIndex((p) => p.id === pid)
        if (idx >= 0) {
          const p = data.problems[idx]
          items.push({ sid, idx, lang: data.lang, level: p.level, prompt: p.prompt })
        }
      })
    }
    if (myGen !== listGenRef.current) return
    setQueue({ title, items })
    dispatch({ type: 'SET_VIEW', view: title === '복습 큐' ? 'reviewQueue' : 'todaySession' })
    return items
  }

  function openReviewQueue() {
    buildQueueFromKeys(progress.dueKeys(), '복습 큐')
  }

  async function openTodaySession() {
    const items = await buildQueueFromKeys(buildTodaySessionKeys(index, progress), '오늘의 세션')
    if (items && items.length) openQueueItem(items[0])
  }

  async function openQueueItem(item) {
    if (!(state.setId === item.sid && state.set && state.view !== 'home')) {
      await selectSet(item.sid)
    }
    dispatch({ type: 'SELECT_PROBLEM', pIndex: Number(item.idx) })
  }

  const activeProblem = state.set && state.pIndex >= 0 ? state.set.problems[state.pIndex] : null
  const progressKey = activeProblem ? `${state.setId}::${activeProblem.id}` : null

  return (
    <>
    <div id="topbar">
      <button id="brand-home" onClick={() => dispatch({ type: 'SET_VIEW', view: 'home' })}>
        🧪 Übung macht Meister
      </button>
      <span className="tagline">SQL · Python · R · PostgreSQL 트레이너</span>
      <div className="spacer" />
      <a href="/hub">허브</a>
      <button id="theme-toggle" onClick={() => setTheme((t) => (t === 'day' ? 'night' : 'day'))}>
        {theme === 'day' ? '☾ 야간' : '☀ 주간'}
      </button>
      <button id="new-set-open" onClick={() => dispatch({ type: 'SET_VIEW', view: 'newSetForm' })}>
        + 새 세트
      </button>
    </div>
    <div id="layout">
      <div id="sidebar">
        <MeisterwegMini manifest={manifest} index={index} progress={progress} onOpenHome={() => dispatch({ type: 'SET_VIEW', view: 'home' })} />
        <ReviewBar
          progress={progress}
          reviewOnly={state.reviewOnly}
          onToggleReviewOnly={(v) => dispatch({ type: 'SET_REVIEW_ONLY', value: v })}
          onOpenReviewQueue={openReviewQueue}
        />
        <SetSearch query={searchQuery} onChange={setSearchQuery} />
        <SetList manifest={manifest} activeSetId={state.setId} searchQuery={searchQuery} onSelect={selectSet} />
        {state.view === 'reviewQueue' || state.view === 'todaySession' ? (
          <QueueList
            title={queue?.title || ''}
            items={queue?.items || []}
            onBack={() => dispatch({ type: 'SET_VIEW', view: state.set ? 'set' : 'home' })}
            onOpen={openQueueItem}
          />
        ) : state.view === 'set' && state.set ? (
          <ProblemList
            set={state.set}
            setId={state.setId}
            pIndex={state.pIndex}
            reviewOnly={state.reviewOnly}
            progress={progress}
            onSelect={(i) => dispatch({ type: 'SELECT_PROBLEM', pIndex: i })}
          />
        ) : null}
      </div>

      <div id="workspace">
        <div id="set-info">{state.view === 'set' && state.set && <SetInfo s={state.set} />}</div>
        <div id="problem-view">
          {state.view === 'home' && (
            <Home manifest={manifest} index={index} progress={progress} onSelectSet={selectSet} onOpenTodaySession={openTodaySession} />
          )}
          {state.view === 'newSetForm' && (
            <GenerateSetPanel
              onCancel={() => dispatch({ type: 'SET_VIEW', view: 'home' })}
              onManifestReload={reloadManifest}
              onCreated={selectSet}
            />
          )}
          {state.view === 'set' && activeProblem && (
            <ProblemView
              s={state.set}
              p={activeProblem}
              progressKey={progressKey}
              initialCode={state.code[progressKey] ?? activeProblem.starter ?? ''}
              dayTheme={theme === 'day'}
              onCodeChange={(key, code) => dispatch({ type: 'SET_CODE', key, code })}
              hintsRevealed={state.hintsRevealed[progressKey] || 0}
              onRevealNext={() => dispatch({ type: 'REVEAL_NEXT_HINT', key: progressKey })}
              progress={progress}
            />
          )}
        </div>
      </div>
    </div>
    <ChachaWidget />
    </>
  )
}

export function App() {
  return (
    <TrainerProvider>
      <AppInner />
    </TrainerProvider>
  )
}
