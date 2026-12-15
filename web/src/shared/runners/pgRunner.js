// Ported from public/pg-runner.js — same interface (runQuery/grade), same lazy-init
// module-level promise caching. Real PostgreSQL via PGlite (WASM), dynamic-imported from
// the same CDN URL the legacy runner used.
let pgPromise = null

function init(onStatus) {
  if (!pgPromise) {
    pgPromise = (async () => {
      if (onStatus) onStatus('PGlite(PostgreSQL 런타임) 다운로드 중… (최초 1회, 수 초 소요)')
      const { PGlite } = await import(
        /* @vite-ignore */ 'https://cdn.jsdelivr.net/npm/@electric-sql/pglite@0.6.3/dist/index.js'
      )
      return new PGlite()
    })()
  }
  return pgPromise
}

async function runOnFresh(db, seed, query) {
  await db.exec('DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;')
  if (seed) await db.exec(seed)
  const r = await db.query(query, [], { rowMode: 'array' })
  return { columns: (r.fields || []).map((f) => f.name), values: r.rows || [] }
}

export async function runQuery(seed, query, onStatus) {
  const db = await init(onStatus)
  if (onStatus) onStatus('실행 중…')
  try {
    return { ok: true, result: await runOnFresh(db, seed, query) }
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e) }
  }
}

function normalize(result, orderMatters) {
  const rows = (result.values || []).map((r) => r.map((cell) => (cell === null ? ' NULL' : String(cell))))
  let keyed = rows.map((r) => JSON.stringify(r))
  if (!orderMatters) keyed = keyed.slice().sort()
  return keyed
}

export async function grade(seed, userQuery, solutionQuery, orderMatters, onStatus) {
  const db = await init(onStatus)
  if (onStatus) onStatus('채점 중…')
  let u, s
  try {
    u = await runOnFresh(db, seed, userQuery)
  } catch (e) {
    return { ok: false, reason: 'error', error: String((e && e.message) || e) }
  }
  try {
    s = await runOnFresh(db, seed, solutionQuery)
  } catch (e) {
    return { ok: false, reason: 'solution-error', error: String((e && e.message) || e) }
  }
  const un = normalize(u, orderMatters)
  const sn = normalize(s, orderMatters)
  const pass = un.length === sn.length && un.every((v, i) => v === sn[i])
  return { ok: pass, reason: pass ? 'pass' : 'mismatch', got: u, want: s }
}

export const PgRunner = { init, runQuery, grade }
