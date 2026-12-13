import { useMemo, useState } from 'react'
import { StaggerGroup, fadeInUp } from '../../shared/motion.jsx'
import { motion } from 'framer-motion'
import { LEVEL_ORDER, progressByLevel } from '../../shared/meisterweg.js'

const LANG_LABEL = { sql: 'SQL', postgres: 'PG', python: 'PYTHON', r: 'R' }
const LANG_GROUP_ORDER = ['python', 'postgres', 'sql', 'r']
const STAGE_ICONS = ['⓪', '①', '②', '③', '④', '⑤', '⑥']

// Ported from app.js's renderMeisterwegMini() — level-aggregate mini dashboard, clicking it
// returns to the Meisterweg home view.
export function MeisterwegMini({ manifest, index, progress, onOpenHome }) {
  if (!index) {
    const totalCount = ((manifest && manifest.sets) || []).reduce((sum, s) => sum + (s.count || 0), 0)
    const solvedCount = progress.solvedKeys().length
    return (
      <div id="meisterweg-mini" onClick={onOpenHome}>
        <div className="mw-mini-head">
          <span>Meisterweg</span>
          <strong>
            {solvedCount} / {totalCount}
          </strong>
        </div>
      </div>
    )
  }
  const { solved, totals } = progressByLevel(index, progress)
  const pct = totals.all ? Math.round((Object.values(solved).reduce((a, b) => a + b, 0) / totals.all) * 100) : 0
  const rows = [
    { lvl: '기초', color: 'var(--l1)' },
    { lvl: '심화', color: 'var(--l2)' },
    { lvl: '현업', color: 'var(--l3)' },
  ]
  return (
    <div id="meisterweg-mini" onClick={onOpenHome}>
      <div className="mw-mini-head">
        <span>Meisterweg</span>
        <strong>{pct}%</strong>
      </div>
      <div className="mw-mini-bars">
        {rows.map(({ lvl, color }) => {
          const t = totals[lvl] || 0
          const sv = solved[lvl] || 0
          const w = t ? Math.round((sv / t) * 100) : 0
          return (
            <div className="mw-mini-row" key={lvl}>
              <span className="mw-mini-label">{lvl}</span>
              <span className="mw-mini-track">
                <span className="mw-mini-fill" style={{ width: `${w}%`, background: color }} />
              </span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

// Ported from app.js's renderReviewBar().
export function ReviewBar({ progress, reviewOnly, onToggleReviewOnly, onOpenReviewQueue }) {
  const st = progress.stats()
  const ftRate = st.attempted ? Math.round((st.firstTryPass / st.attempted) * 100) : 0
  return (
    <div id="review-bar">
      <button className={`review-badge ${st.due ? 'has-due' : ''}`} disabled={!st.due} onClick={onOpenReviewQueue}>
        📋 오늘 복습 <strong>{st.due}</strong>
      </button>
      <div className="review-stats">
        시도 {st.attempted} · 첫시도 {ftRate}% · 졸업 {st.archived}
      </div>
      <label className="review-filter">
        <input type="checkbox" checked={reviewOnly} onChange={(e) => onToggleReviewOnly(e.target.checked)} /> 이 세트에서
        복습만 보기
      </label>
    </div>
  )
}

export function SetSearch({ query, onChange }) {
  return <input id="set-search" placeholder="세트 검색…" value={query} onChange={(e) => onChange(e.target.value)} />
}

// Ported from app.js's renderSets() — grouped by language, sorted by (stage, order), with
// stagger-reveal on the buttons.
export function SetList({ manifest, activeSetId, searchQuery, onSelect }) {
  const orderedGroups = useMemo(() => {
    const sets = (manifest && manifest.sets) || []
    const byLang = {}
    sets.forEach((s, i) => {
      ;(byLang[s.lang] = byLang[s.lang] || []).push({ ...s, _i: i })
    })
    Object.values(byLang).forEach((items) => {
      items.sort((a, b) => {
        const sa = a.stage != null ? a.stage : 99
        const sb = b.stage != null ? b.stage : 99
        if (sa !== sb) return sa - sb
        const oa = a.order != null ? a.order : 999
        const ob = b.order != null ? b.order : 999
        if (oa !== ob) return oa - ob
        return a._i - b._i
      })
    })
    const knownLangs = LANG_GROUP_ORDER.filter((l) => byLang[l])
    const extraLangs = Object.keys(byLang).filter((l) => !LANG_GROUP_ORDER.includes(l))
    return [...knownLangs, ...extraLangs].map((lang) => ({ lang, items: byLang[lang] }))
  }, [manifest])

  const q = searchQuery.trim().toLowerCase()

  return (
    <div id="sets">
      {orderedGroups.map(({ lang, items }) => {
        const filtered = q ? items.filter((s) => s.title.toLowerCase().includes(q)) : items
        if (q && !filtered.length) return null
        return (
          <details className="set-group" open key={lang}>
            <summary>
              <span>{LANG_LABEL[lang] || lang}</span> <span className="grp-count">{q ? `${filtered.length}/${items.length}` : items.length}</span>
            </summary>
            <StaggerGroup once>
              {filtered.map((s) => (
                <motion.button
                  key={s.id}
                  variants={fadeInUp}
                  className={`set-btn ${s.id === activeSetId ? 'active' : ''}`}
                  onClick={() => onSelect(s.id)}
                >
                  <span className={`lang-tag ${s.lang}`}>{LANG_LABEL[s.lang] || s.lang}</span>
                  {s.stage != null && (
                    <span className="stage-tag" title={`Meisterweg 단계 ${s.stage}`}>
                      {STAGE_ICONS[s.stage] || s.stage}
                    </span>
                  )}
                  <span className="set-title">{s.title}</span>
                </motion.button>
              ))}
            </StaggerGroup>
          </details>
        )
      })}
    </div>
  )
}

// Ported from app.js's renderProblemList() — level-grouped list within the open set, with
// the review-only filter and due badges, plus stagger-reveal.
export function ProblemList({ set, setId, pIndex, reviewOnly, progress, onSelect }) {
  const problems = set.problems || []
  const base = problems.map((p, i) => ({ p, i })).filter((x) => !reviewOnly || progress.isDue(`${setId}::${x.p.id}`))
  const groups = LEVEL_ORDER.map((lvl) => ({ lvl, items: base.filter((x) => x.p.level === lvl) })).filter((g) => g.items.length)

  if (reviewOnly && !base.length) {
    return <div className="muted">이 세트에 오늘 복습할 문제가 없습니다.</div>
  }

  return (
    <div id="problem-list">
      {groups.map((g) => (
        <div className="level-group" key={g.lvl}>
          <span className={`level-label level-${g.lvl}`}>{g.lvl}</span>
          <StaggerGroup once>
            {g.items.map(({ p, i }) => {
              const k = `${setId}::${p.id}`
              const due = progress.isDue(k)
              const cls = [
                progress.isArchived(k) ? 'archived' : progress.isSolved(k) ? 'solved' : '',
                due ? 'due' : '',
                i === pIndex ? 'active' : '',
              ]
                .filter(Boolean)
                .join(' ')
              return (
                <motion.div variants={fadeInUp} className={`p-item ${cls}`} key={p.id} onClick={() => onSelect(i)}>
                  <span className="status-dot" />
                  <span className="p-title">
                    {p.prompt.slice(0, 42)}
                    {p.prompt.length > 42 ? '…' : ''}
                  </span>
                  {due && <span className="due-badge">복습</span>}
                </motion.div>
              )
            })}
          </StaggerGroup>
        </div>
      ))}
    </div>
  )
}
