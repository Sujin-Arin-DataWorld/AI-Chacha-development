// Ported from public/progress.js — same localStorage keys/schema, same spaced-repetition
// logic (+1/+3/+7 day review intervals, archive after 3 review passes). Must stay byte-
// compatible with public/hub.html's own reader and any not-yet-migrated legacy page during
// the overlap window — do not rename keys or change the entry shape.
import { STATIC_SITE } from './staticApi.js'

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

// ── 서버 동기화(기기 간 진도 공유) 상태 ──
// 여러 랩탑이 같은 호스트(server.js, /api/progress)에 접속해 같은 진도를 공유하게 한다.
const SYNC_URL = '/api/progress'
let applyingRemote = false // 서버에서 받은 데이터를 반영 중 — 이때의 save는 push를 재트리거하지 않음
let pushTimer = null
// 정적 사이트(서버 없음) 빌드면 처음부터 끈다 — 진도는 이 브라우저 localStorage에 저장되고,
// 기기 이동은 백업 파일(exportData/importData)로 한다.
let syncDisabled = STATIC_SITE // fetch 없음(SSR·정적) — 조용히 localStorage-only로 폴백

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
  if (!applyingRemote) schedulePush()
}
function saveActivity() {
  try {
    localStorage.setItem(ACTIVITY_KEY, JSON.stringify(activity))
  } catch (e) {
    /* localStorage unavailable — memory-only */
  }
  notify()
  if (!applyingRemote) schedulePush()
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

// ── 서버 동기화 ─────────────────────────────────────────────────────────────
// 앱 로드 시 서버(호스트)에서 진도를 pull해 로컬과 병합하고, 이후 저장마다 debounce로 push한다.
// 서버가 없거나 fetch가 없으면(정적 열람·오프라인) 조용히 localStorage-only로 동작한다(기존 동작).
// 병합 규칙은 server.js와 동일(monotonic): attempts 많은 항목 채택, 활동일수는 날짜별 max.
function mergeEntries(local, remote) {
  const out = { ...local }
  for (const key of Object.keys(remote || {})) {
    const re = remote[key]
    const le = out[key]
    if (!le) {
      out[key] = re
      continue
    }
    const lAtt = Number(le.attempts || 0)
    const rAtt = Number(re.attempts || 0)
    let winner
    if (rAtt > lAtt) winner = re
    else if (lAtt > rAtt) winner = le
    else winner = String(re.lastAttempt || '') > String(le.lastAttempt || '') ? re : le
    out[key] = le.revealed || re.revealed ? { ...winner, revealed: true } : winner
  }
  return out
}
function mergeActivityMaps(local, remote) {
  const out = { ...(local || {}) }
  for (const day of Object.keys(remote || {})) {
    out[day] = Math.max(Number(out[day] || 0), Number(remote[day] || 0))
  }
  return out
}

// 서버가 준 상태를 로컬에 반영. applyingRemote로 감싸 push 재트리거를 막고, 실제로 바뀐 경우에만 저장.
function applyRemote(remote) {
  if (!remote) return
  applyingRemote = true
  try {
    const beforeDb = JSON.stringify(db)
    const beforeAct = JSON.stringify(activity)
    db = mergeEntries(db, remote.progress || {})
    activity = mergeActivityMaps(activity, remote.activity || {})
    if (JSON.stringify(db) !== beforeDb) save()
    if (JSON.stringify(activity) !== beforeAct) saveActivity()
  } finally {
    applyingRemote = false
  }
}

function pushToServer() {
  if (syncDisabled || typeof fetch === 'undefined') return
  try {
    fetch(SYNC_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ progress: db, activity }),
    })
      .then((res) => (res && res.ok ? res.json() : null))
      .then((data) => applyRemote(data))
      .catch(() => {
        /* 서버 없음/오프라인 — 로컬이 진실. 다음 저장 때 다시 시도 */
      })
  } catch (e) {
    /* ignore */
  }
}

function schedulePush() {
  if (syncDisabled || typeof fetch === 'undefined') return
  if (pushTimer) return
  pushTimer = setTimeout(() => {
    pushTimer = null
    pushToServer()
  }, 800)
}

function pullFromServer() {
  if (typeof fetch === 'undefined') {
    syncDisabled = true
    return
  }
  try {
    fetch(SYNC_URL)
      .then((res) => (res && res.ok ? res.json() : null))
      .then((data) => {
        if (!data) return
        applyRemote(data)
        // pull 후 로컬에만 있던 항목을 서버로 올려 양쪽을 수렴시킨다.
        schedulePush()
      })
      .catch(() => {
        /* 서버 없이 정적으로 열렸을 수 있음 — localStorage-only로 계속 */
      })
  } catch (e) {
    /* ignore */
  }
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

// ── 진행 백업(파일 내보내기/가져오기) ──────────────────────────────────────────
// public/chacha 의 export/importProgress 를 새 스키마(pst-progress-v1 + activity)로 이식.
// 브라우저 캐시를 지우거나 다른 노트북으로 옮겨도 파일만 있으면 되돌아온다 (로그인 불필요).
export function exportData() {
  return { app: 'chacha-hub', exportedAt: new Date().toISOString(), progress: db, activity }
}

// 백업을 단조(monotonic) 병합으로 복원한다 — 서버 동기화와 같은 규칙(attempts max / 활동일 max)
// 이라 기존·서버 진도를 절대 뒤로 돌리지 않고, 백업에 더 앞선 항목만 채워 넣는다. 병합 후 push.
export function importData(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { ok: false, error: '객체가 아닙니다.' }
  }
  const inProgress = payload.progress && typeof payload.progress === 'object' ? payload.progress : null
  const inActivity = payload.activity && typeof payload.activity === 'object' ? payload.activity : null
  if (!inProgress && !inActivity) {
    return { ok: false, error: 'progress/activity 필드가 없습니다 (이 앱의 백업 파일이 아님).' }
  }
  if (inProgress) db = mergeEntries(db, inProgress)
  if (inActivity) activity = mergeActivityMaps(activity, inActivity)
  save()
  saveActivity()
  return { ok: true, keys: Object.keys(db).length }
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

// 앱 로드 시 서버(호스트)에서 진도를 가져와 로컬과 병합한다. 브라우저 + fetch 있을 때만.
if (typeof window !== 'undefined' && typeof fetch !== 'undefined' && !syncDisabled) {
  pullFromServer()
}

// 브라우저가 저장공간 부족 시 localStorage를 임의로 지우지 않도록 영구 저장을 요청한다(지원 브라우저만).
export function requestPersistentStorage() {
  try {
    if (typeof navigator !== 'undefined' && navigator.storage && navigator.storage.persist) {
      return navigator.storage.persisted().then((already) => already || navigator.storage.persist())
    }
  } catch (e) {
    /* ignore */
  }
  return Promise.resolve(false)
}
