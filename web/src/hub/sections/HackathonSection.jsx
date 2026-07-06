import { useEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { Reveal, StaggerGroup, fadeInUp } from '../../shared/motion.jsx'
import { useHackathonData } from '../hooks/useChachaData.js'

const SEG_COLORS = ['#8ab4ff', '#6ee7a0', '#f5a942', '#c792ea', '#ff8a80', '#7dd3fc']
const CHECK_KEY = 'chacha-hackathon-checklist-v1'

function loadChecked() {
  try {
    return JSON.parse(localStorage.getItem(CHECK_KEY)) || {}
  } catch {
    return {}
  }
}

// Ported from public/chacha/index.html's HACKATHON tab — pitch-timer segment bar (driven by
// hackathon.json's `pitch_segmente`, summing to 300s) + a live countdown, plus the prep
// checklist/antipattern/git-workflow lists.
export function HackathonTab() {
  const { data } = useHackathonData()
  const segments = data?.pitch_segmente || []
  const total = segments.reduce((a, s) => a + s.sek, 0) || 300
  const [checked, setChecked] = useState(loadChecked)
  const [remaining, setRemaining] = useState(total)
  const [running, setRunning] = useState(false)
  const intervalRef = useRef(null)

  useEffect(() => {
    setRemaining(total)
  }, [total])

  useEffect(() => {
    localStorage.setItem(CHECK_KEY, JSON.stringify(checked))
  }, [checked])

  useEffect(() => {
    if (!running) return
    intervalRef.current = setInterval(() => {
      setRemaining((r) => {
        if (r <= 1) {
          setRunning(false)
          return 0
        }
        return r - 1
      })
    }, 1000)
    return () => clearInterval(intervalRef.current)
  }, [running])

  function toggle(id) {
    setChecked((c) => ({ ...c, [id]: !c[id] }))
  }

  return (
    <div>
      <Reveal as="div" className="chacha-card">
        <h2>🏆 Hackathon 피치 타이머</h2>
        <div className="chacha-pitch-bar">
          {segments.map((s, i) => (
            <div
              key={s.name_ko}
              className="chacha-pitch-seg"
              style={{ width: `${(s.sek / total) * 100}%`, background: SEG_COLORS[i % SEG_COLORS.length] }}
              title={`${s.name_ko} · ${s.sek}s`}
            >
              {s.name_ko}
            </div>
          ))}
        </div>
        <div style={{ marginTop: 12, display: 'flex', alignItems: 'center', gap: 12 }}>
          <span style={{ fontSize: 28, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
            {Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, '0')}
          </span>
          <button className="btn" onClick={() => setRunning((r) => !r)}>
            {running ? '일시정지' : '시작'}
          </button>
          <button
            className="btn ghost"
            onClick={() => {
              setRunning(false)
              setRemaining(total)
            }}
          >
            초기화
          </button>
        </div>
      </Reveal>

      <Reveal as="div" className="chacha-card">
        <h2>✅ 준비 체크리스트</h2>
        <div className="chacha-checklist">
          {(data?.checkliste || []).map((c) => (
            <label className="chacha-checkitem" key={c.id}>
              <input type="checkbox" checked={!!checked[c.id]} onChange={() => toggle(c.id)} />
              {c.ko}
            </label>
          ))}
        </div>
      </Reveal>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
        <Reveal as="div" className="chacha-card">
          <h3>🚫 안티패턴</h3>
          <StaggerGroup>
            {(data?.antipatterns || []).map((a) => (
              <motion.div variants={fadeInUp} key={a.ko} style={{ fontSize: 13, padding: '4px 0', color: 'var(--muted)' }}>
                {a.ko}
              </motion.div>
            ))}
          </StaggerGroup>
        </Reveal>
        <Reveal as="div" className="chacha-card">
          <h3>🌱 Git 워크플로우</h3>
          <StaggerGroup>
            {(data?.gitworkflow || []).map((g) => (
              <motion.div variants={fadeInUp} key={g.ko} style={{ fontSize: 13, padding: '4px 0', color: 'var(--muted)' }}>
                {g.ko}
              </motion.div>
            ))}
          </StaggerGroup>
        </Reveal>
      </div>
    </div>
  )
}
