import { Reveal, StaggerGroup, fadeInUp } from '../../shared/motion.jsx'
import { motion } from 'framer-motion'
import { progressByLevel } from '../../shared/meisterweg.js'
import { Roadmap, Heatmap } from '../../shared/Roadmap.jsx'
import { useEffect, useRef, useState } from 'react'
import { requestPersistentStorage } from '../../shared/progress.js'
import { STATIC_SITE } from '../../shared/staticApi.js'

// 학습 진도 저장 안내 + 백업 파일 내보내기/가져오기. 진도는 풀 때마다 이 브라우저(localStorage)에
// 자동 저장되고, 서버가 있으면 서버에도 동기화된다. 다른 기기·브라우저로 옮길 땐 백업 파일을 쓴다.
function SaveBox({ progress }) {
  const [note, setNote] = useState(null)
  const [persisted, setPersisted] = useState(null)
  const fileRef = useRef(null)

  useEffect(() => {
    requestPersistentStorage().then((ok) => setPersisted(!!ok))
  }, [])

  function exportFile() {
    const blob = new Blob([JSON.stringify(progress.exportData(), null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `chacha-progress-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 2000)
    setNote({ kind: 'pass', text: '백업 파일을 내려받았어요.' })
  }

  function onPickFile(e) {
    const f = e.target.files && e.target.files[0]
    if (!f) return
    const reader = new FileReader()
    reader.onload = () => {
      let data
      try {
        data = JSON.parse(String(reader.result || ''))
      } catch {
        setNote({ kind: 'err', text: '이 파일을 읽을 수 없어요 (JSON 아님).' })
        return
      }
      const res = progress.importData(data)
      setNote(res.ok ? { kind: 'pass', text: `불러오기 완료 — 기록 ${res.keys}개` } : { kind: 'err', text: '불러오기 실패 — ' + (res.error || '') })
    }
    reader.readAsText(f)
    if (fileRef.current) fileRef.current.value = ''
  }

  return (
    <div className="mw-savebox">
      <div className="mw-savebox-text">
        <strong>💾 공부한 내용은 자동 저장돼요</strong>
        <span className="muted">
          {STATIC_SITE
            ? '문제를 채점할 때마다 이 브라우저에 저장됩니다. 다른 기기·브라우저로 옮기거나 브라우저 데이터를 지우기 전에는 백업 파일을 받아 두세요.'
            : '이 브라우저와 서버에 함께 저장됩니다. 백업 파일로 다른 기기에 옮길 수도 있어요.'}
          {persisted === true ? ' (영구 저장 허용됨)' : ''}
        </span>
      </div>
      <div className="mw-savebox-actions">
        <button className="btn" onClick={exportFile}>⇩ 백업 받기</button>
        <button className="btn" onClick={() => fileRef.current && fileRef.current.click()}>⇧ 백업 불러오기</button>
        <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={onPickFile} />
      </div>
      {note && <div className={note.kind === 'err' ? 'mw-savebox-note err' : 'mw-savebox-note'}>{note.text}</div>}
    </div>
  )
}

// Ported from app.js's renderHome() — the Meisterweg landing dashboard: overall progress,
// today's metrics, per-level bars, a nudge message, roadmap, and the activity heatmap.
export function Home({ manifest, index, progress, onSelectSet, onOpenTodaySession }) {
  const st = progress.stats()
  const { solved, totals } = progressByLevel(index, progress)
  const solvedTotal = Object.values(solved).reduce((a, b) => a + b, 0)
  const allTotal = totals.all || 0
  const overallPct = allTotal ? Math.round((solvedTotal / allTotal) * 100) : 0
  const ftRate = st.attempted ? Math.round((st.firstTryPass / st.attempted) * 100) : 0

  const levelDefs = [
    { lvl: '기초', de: 'Lehrling', sub: '견습 · 기초', color: 'var(--l1)' },
    { lvl: '심화', de: 'Geselle', sub: '직인 · 심화', color: 'var(--l2)' },
    { lvl: '현업', de: 'Meister', sub: '장인 · 현업', color: 'var(--l3)' },
  ]
  const nextLevel = levelDefs.find(({ lvl }) => (solved[lvl] || 0) < (totals[lvl] || 0))
  const remain = nextLevel ? (totals[nextLevel.lvl] || 0) - (solved[nextLevel.lvl] || 0) : 0
  const nudgeMsg = nextLevel
    ? st.due
      ? `오늘 복습 ${st.due}건을 먼저 처리하고, ${nextLevel.de}(${nextLevel.lvl}) 단계까지 ${remain}문제 남았습니다.`
      : `오늘 복습 없음. ${nextLevel.de}(${nextLevel.lvl}) 단계까지 ${remain}문제 남았습니다.`
    : `오늘 복습 ${st.due}건. 모든 레벨을 완료했습니다 — 복습으로 실력을 유지하세요.`

  return (
    <div className="mw-home">
      <Reveal className="mw-header">
        <div>
          <h1>Meisterweg · 세일즈·SCM 데이터 분석가 마스터리</h1>
          <div className="mw-sub">
            {allTotal}문제 중 {solvedTotal} 완료
          </div>
        </div>
        <div className="mw-header-right">
          <span className="mw-pct">{overallPct}%</span>
        </div>
      </Reveal>
      <div className="mw-progress-track">
        <span className="mw-progress-fill" style={{ width: `${overallPct}%` }} />
      </div>

      <StaggerGroup className="mw-metrics" once>
        {[
          { val: st.due, label: '오늘 복습' },
          { val: `${progress.streak()}일`, label: '연속' },
          { val: `${progress.longestStreak()}일`, label: '최장 연속' },
          { val: `${ftRate}%`, label: '첫시도 통과율' },
          { val: st.archived, label: '마스터(졸업)' },
        ].map((m) => (
          <motion.div className="mw-metric" variants={fadeInUp} key={m.label}>
            <div className="mw-metric-val">{m.val}</div>
            <div className="mw-metric-label">{m.label}</div>
          </motion.div>
        ))}
      </StaggerGroup>

      <div className="mw-levels">
        {levelDefs.map(({ lvl, de, sub, color }) => {
          const t = totals[lvl] || 0
          const sv = solved[lvl] || 0
          const w = t ? Math.round((sv / t) * 100) : 0
          return (
            <div className="mw-level-row" key={lvl}>
              <div className="mw-level-top">
                <div className="mw-level-name">
                  <span className="mw-level-dot" style={{ background: color }} />
                  <span>
                    <div className="mw-level-title">{de}</div>
                    <div className="mw-level-sub">{sub}</div>
                  </span>
                </div>
                <div className="mw-level-count">
                  {sv} / {t}
                </div>
              </div>
              <div className="mw-level-track">
                <span className="mw-level-fill" style={{ width: `${w}%`, background: color }} />
              </div>
            </div>
          )
        })}
      </div>

      <div className="mw-nudge">🧭 오늘의 한 걸음 — {nudgeMsg}</div>

      <button className="mw-session-btn" onClick={onOpenTodaySession}>
        🎯 오늘의 세션 시작
      </button>

      <Roadmap manifest={manifest} index={index} progress={progress} onSelectSet={onSelectSet} />

      <Heatmap progress={progress} />

      <SaveBox progress={progress} />
    </div>
  )
}
