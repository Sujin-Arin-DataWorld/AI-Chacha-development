// Ported from public/sql-runner.js — same interface (runQuery/grade), same lazy-init
// module-level promise caching. sql.js (SQLite WASM) is loaded from the same CDN URL the
// legacy <head> script tag used, just injected on first use instead of statically.
import { loadScript } from './loadScript.js'

let sqlPromise = null

function init() {
  if (!sqlPromise) {
    sqlPromise = loadScript('https://cdn.jsdelivr.net/npm/sql.js@1.17.0/dist/sql-wasm.js').then(() =>
      window.initSqlJs({
        locateFile: (f) => `https://cdn.jsdelivr.net/npm/sql.js@1.17.0/dist/${f}`,
      }),
    )
  }
  return sqlPromise
}

export async function runQuery(seedSql, query) {
  const SQL = await init()
  const db = new SQL.Database()
  try {
    db.run(seedSql)
    const res = db.exec(query)
    const first = res[0] || { columns: [], values: [] }
    return { ok: true, result: first }
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e) }
  } finally {
    db.close()
  }
}

function normalize(result, orderMatters) {
  const rows = (result.values || []).map((r) => r.map((cell) => (cell === null ? ' NULL' : String(cell))))
  let keyed = rows.map((r) => JSON.stringify(r))
  if (!orderMatters) keyed = keyed.slice().sort()
  return keyed
}

export async function grade(seedSql, userQuery, solutionSql, orderMatters) {
  const u = await runQuery(seedSql, userQuery)
  if (!u.ok) return { ok: false, reason: 'error', error: u.error }
  const s = await runQuery(seedSql, solutionSql)
  if (!s.ok) return { ok: false, reason: 'solution-error', error: s.error }

  const un = normalize(u.result, orderMatters)
  const sn = normalize(s.result, orderMatters)
  const pass = un.length === sn.length && un.every((v, i) => v === sn[i])
  return { ok: pass, reason: pass ? 'pass' : 'mismatch', got: u.result, want: s.result }
}

export const SqlRunner = { init, runQuery, grade }
