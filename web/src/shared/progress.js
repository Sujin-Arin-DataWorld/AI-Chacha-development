// Ported from public/progress.js — same localStorage keys/schema, same spaced-repetition
// logic (+1/+3/+7 day review intervals, archive after 3 review passes). Must stay byte-
// compatible with public/hub.html's own reader and any not-yet-migrated legacy page during
// the overlap window — do not rename keys or change the entry shape.
export const KEY = 'pst-progress-v1'
export const ACTIVITY_KEY = 'pst-activity-v1'
const DAY_MS = 86400000
const INTERVALS = [1, 3, 7]

function load() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) || {}
  } catch (e) {
    return {}
  }
}
function loadActivity() {
  try {
    return JSON.parse(localStorage.getItem(ACTIVITY_KEY)) || {}
  } catch (e) {
    return {}
  }
}

let db = load()
let activity = loadActivity()
let knownSets = null

const listeners = new Set()
let version = 0
function notify() {
  version += 1
  for (const fn of listeners) fn()
}
export function subscribe(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}
export function getVersion() {
  return version
}

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(db))
  } catch (e) {
    /* localStorage unavailable (private mode etc) — memory-only */
  }
  notify()
}
function saveActivity() {
  try {
    localStorage.setItem(ACTIVITY_KEY, JSON.stringify(activity))
  } catch (e) {
    /* localStorage unavailable — memory-only */
  }
  notify()
}

// Cross-tab/cross-app sync: another document (legacy hub.html, or the chacha app) writing
// to the same key should update this module's in-memory cache too.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === KEY) {
      db = load()
      notify()
    } else if (e.key === ACTIVITY_KEY) {
      activity = loadActivity()
      notify()
    }
  })
}

export function setKnownSets(ids) {
  knownSets = ids ? new Set(ids) : null
}
const setIdOf = (key) => {
  const i = key.indexOf('::')
  return i < 0 ? key : key.slice(0, i)
}

function localDateStr(d) {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}
const todayStr = () => localDateStr(new Date())
const addDays = (n) => localDateStr(new Date(Date.now() + n * DAY_MS))

export function get(key) {
  return db[key] || null
}

export function record(key, passed) {
  const day = todayStr()
  activity[day] = (activity[day] || 0) + 1
  saveActivity()
  const e =
    db[key] ||
    { attempts: 0, passes: 0, fails: 0, streak: 0, firstTry: null, lastAttempt: null, due: null, status: 'new' }
  e.attempts += 1
  e.lastAttempt = new Date().toISOString()
  if (e.firstTry === null) e.firstTry = !!passed
  if (passed) {
    e.passes += 1
    e.streak += 1
    if (e.streak > INTERVALS.length) {
      e.status = 'archived'
      e.due = null
    } else {
      e.status = 'review'
      e.due = addDays(INTERVALS[e.streak - 1])
    }
  } else {
    e.fails += 1
    e.streak = 0
    e.status = 'review'
    e.due = addDays(INTERVALS[0])
  }
  db[key] = e
  save()
  return e
}

export function markRevealed(key) {
  const e =
    db[key] ||
    { attempts: 0, passes: 0, fails: 0, streak: 0, firstTry: null, lastAttempt: null, due: null, status: 'new' }
  e.revealed = true
  db[key] = e
  save()
  return e
}
export const isRevealed = (key) => !!db[key] && !!db[key].revealed

export const isSolved = (key) => !!db[key] && db[key].passes > 0
export const isArchived = (key) => !!db[key] && db[key].status === 'archived'
export function isDue(key) {
  const e = db[key]
  if (!e || !e.due || e.status === 'archived') return false
  if (knownSets && !knownSets.has(setIdOf(key))) return false
  return e.due <= todayStr()
}

export const dueKeys = () => Object.keys(db).filter(isDue)
export const dueCount = () => dueKeys().length
export const solvedKeys = () => Object.keys(db).filter((k) => db[k].passes > 0)

export function stats() {
  const ks = Object.keys(db)
  return {
    attempted: ks.length,
    firstTryPass: ks.filter((k) => db[k].firstTry === true).length,
    archived: ks.filter((k) => db[k].status === 'archived').length,
    due: dueCount(),
  }
}

export function reset() {
  db = {}
  save()
}

export function getActivity() {
  return activity
}

export function streak() {
  let cursor = new Date()
  const todayKey = todayStr()
  if (!activity[todayKey]) {
    cursor = new Date(Date.now() - DAY_MS)
  }
  let count = 0
  while (true) {
    const key = localDateStr(cursor)
    if (!activity[key]) break
    count += 1
    cursor = new Date(cursor.getTime() - DAY_MS)
  }
  return count
}

export function longestStreak() {
  const days = Object.keys(activity)
    .filter((k) => activity[k] > 0)
    .sort()
  if (!days.length) return 0
  let longest = 1
  let run = 1
  for (let i = 1; i < days.length; i++) {
    const prev = new Date(days[i - 1] + 'T00:00:00Z').getTime()
    const cur = new Date(days[i] + 'T00:00:00Z').getTime()
    if (cur - prev === DAY_MS) {
      run += 1
    } else {
      run = 1
    }
    if (run > longest) longest = run
  }
  return longest
}
