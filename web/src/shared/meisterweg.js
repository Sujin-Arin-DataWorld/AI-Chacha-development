// Ported from public/app.js's Meisterweg/roadmap helpers (levelOfKey, progressByLevel,
// setsOfStage, stageProgress, recommendNext, buildTodaySessionKeys). Pure functions over
// {manifest, index} + the Progress module — no DOM, so they port unchanged in spirit.
export const LEVEL_ORDER = ['기초', '심화', '현업']
export const STAGE_ICONS = ['⓪', '①', '②', '③', '④']
export const ROADMAP_STAGES = [
  { stage: 0, icon: '⓪', name: '배우기 — PostgreSQL 기초', desc: 'SELECT·WHERE·정렬·집계·JOIN·NULL·서브쿼리 (개념 카드와 함께)' },
  { stage: 1, icon: '①', name: '다지기 — 중급 다리', desc: '다중 JOIN·CTE(WITH)·뷰·윈도우 입문·문자열/날짜 — 기초와 고급 사이' },
  { stage: 2, icon: '②', name: '풀기 — 고급 문법', desc: '윈도우 함수·재귀 CTE·JSONB·집합연산·차원모델 (PGlite 실전)' },
  { stage: 3, icon: '③', name: '적용 — 실무 시나리오', desc: 'KPI·시나리오 세트 + AI 코치 실데이터(mode:data) 미션' },
  { stage: 4, icon: '④', name: '엔지니어링 — 실 PostgreSQL 16', desc: 'EXPLAIN·인덱스·트리거·RLS·파티셔닝·동시성', external: true },
]
export const SOFT_LOCK_PCT = 70
export const TODAY_SESSION_TARGET = 10

export function levelOfKey(index, key) {
  if (!index || !index.sets) return null
  const i = key.indexOf('::')
  if (i < 0) return null
  const sid = key.slice(0, i)
  const pid = key.slice(i + 2)
  const set = index.sets.find((s) => s.id === sid)
  if (!set) return null
  const p = (set.problems || []).find((x) => x.id === pid)
  return p ? p.level : null
}

// Per-category variant of progressByLevel — same {solved, totals} shape, but scoped to
// only the sets whose id is in `setIds` (a category's member sets). Used by the redesigned
// Hub to show a 기초/심화/현업 breakdown per subject category, feeding into the same overall
// Meisterweg roadmap (Roadmap.jsx) rather than a second, disconnected progress system.
export function categoryLevelProgress(index, progress, setIds) {
  const idSet = new Set(setIds)
  const solved = { 기초: 0, 심화: 0, 현업: 0 }
  const totals = { 기초: 0, 심화: 0, 현업: 0, all: 0 }
  if (!index || !index.sets) return { solved, totals }
  for (const s of index.sets) {
    if (!idSet.has(s.id)) continue
    for (const p of s.problems || []) {
      if (!Object.prototype.hasOwnProperty.call(totals, p.level)) continue
      totals[p.level] += 1
      totals.all += 1
      if (progress.isSolved(`${s.id}::${p.id}`)) solved[p.level] += 1
    }
  }
  return { solved, totals }
}

export function progressByLevel(index, progress) {
  const solved = { 기초: 0, 심화: 0, 현업: 0 }
  progress.solvedKeys().forEach((k) => {
    const lvl = levelOfKey(index, k)
    if (lvl && Object.prototype.hasOwnProperty.call(solved, lvl)) solved[lvl] += 1
  })
  const totals = (index && index.totals) || { 기초: 0, 심화: 0, 현업: 0, all: 0 }
  return { solved, totals }
}

export function setsOfStage(manifest, stage) {
  return ((manifest && manifest.sets) || []).filter((s) => s.stage === stage)
}

export function stageProgress(manifest, index, progress, stage) {
  const ids = new Set(setsOfStage(manifest, stage).map((s) => s.id))
  if (!ids.size || !index || !index.sets) return { solved: 0, total: 0, pct: 0 }
  let total = 0
  let solved = 0
  for (const s of index.sets) {
    if (!ids.has(s.id)) continue
    for (const p of s.problems || []) {
      total += 1
      if (progress.isSolved(`${s.id}::${p.id}`)) solved += 1
    }
  }
  return { solved, total, pct: total ? Math.round((solved / total) * 100) : 0 }
}

export function recommendNext(manifest, index, progress) {
  if (!index || !index.sets) return null
  for (const st of ROADMAP_STAGES) {
    if (st.external) continue
    const sets = setsOfStage(manifest, st.stage)
      .slice()
      .sort((a, b) => (a.order || 99) - (b.order || 99))
    for (const s of sets) {
      const idx = index.sets.find((x) => x.id === s.id)
      if (!idx) continue
      for (const p of idx.problems || []) {
        if (!progress.isSolved(`${s.id}::${p.id}`)) {
          return { setId: s.id, setTitle: s.title, pid: p.id, level: p.level, stage: st }
        }
      }
    }
  }
  return null
}

export function shortSetTitle(title) {
  return String(title)
    .replace(/^PostgreSQL (중급|고급) [①②③④⑤⑥]*-?\d*\s*/, '')
    .replace(/^PostgreSQL /, '')
    .replace(/^Wiesbaden 통계청 — /, '')
    .slice(0, 32)
}

export function buildTodaySessionKeys(index, progress) {
  const dueKeys = progress.dueKeys()
  const picked = new Set(dueKeys)
  const ordered = [...dueKeys]

  if (ordered.length < TODAY_SESSION_TARGET && index && index.sets) {
    for (const lvl of LEVEL_ORDER) {
      if (ordered.length >= TODAY_SESSION_TARGET) break
      for (const set of index.sets) {
        if (ordered.length >= TODAY_SESSION_TARGET) break
        for (const p of set.problems || []) {
          if (ordered.length >= TODAY_SESSION_TARGET) break
          if (p.level !== lvl) continue
          const key = `${set.id}::${p.id}`
          if (picked.has(key)) continue
          if (progress.isSolved(key)) continue
          picked.add(key)
          ordered.push(key)
        }
      }
    }
  }
  return ordered
}

export function heatmapLevel(count) {
  if (!count) return 0
  if (count <= 2) return 1
  if (count <= 5) return 2
  return 3
}

function localDateStr(d) {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function buildHeatmapCols(activity) {
  const DAY_MS = 86400000
  const WEEKS = 16
  const DAYS = WEEKS * 7
  const today = new Date()
  const todayKey = localDateStr(today)
  const todayDow = (today.getDay() + 6) % 7
  const gridEnd = new Date(today.getTime() + (6 - todayDow) * DAY_MS)
  const gridStart = new Date(gridEnd.getTime() - (DAYS - 1) * DAY_MS)

  const cells = []
  for (let i = 0; i < DAYS; i++) {
    const d = new Date(gridStart.getTime() + i * DAY_MS)
    const key = localDateStr(d)
    const count = activity[key] || 0
    cells.push({ key, count, lvl: heatmapLevel(count), future: key > todayKey })
  }
  const cols = []
  for (let w = 0; w < WEEKS; w++) cols.push(cells.slice(w * 7, w * 7 + 7))
  return cols
}
