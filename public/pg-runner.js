// PostgreSQL 실행·채점 — PGlite(PostgreSQL을 WASM으로 컴파일)를 브라우저에서 구동.
// SQLite(sql.js)와 달리 진짜 Postgres라 LATERAL·DISTINCT ON·ordered-set·ROLLUP·MATERIALIZED VIEW 등이 그대로 실행됨.
// 인터페이스는 SqlRunner 와 동일(runQuery, grade) → app.js 가 엔진만 바꿔 끼움.
const PgRunner = (() => {
  let pgPromise = null;

  function init(onStatus) {
    if (!pgPromise) {
      pgPromise = (async () => {
        if (onStatus) onStatus('PGlite(PostgreSQL 런타임) 다운로드 중… (최초 1회, 수 초 소요)');
        const { PGlite } = await import('https://cdn.jsdelivr.net/npm/@electric-sql/pglite@0.6.3/dist/index.js');
        return new PGlite();
      })();
    }
    return pgPromise;
  }

  // 매 실행마다 public 스키마를 비우고 seed 를 다시 깔아 상태를 초기화(인스턴스는 재사용).
  async function runOnFresh(db, seed, query) {
    await db.exec('DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;');
    if (seed) await db.exec(seed);
    // rowMode 'array' → 동일 컬럼명 충돌 없이 값 배열로 받음(sql.js 결과 형태와 일치)
    const r = await db.query(query, [], { rowMode: 'array' });
    return { columns: (r.fields || []).map((f) => f.name), values: r.rows || [] };
  }

  async function runQuery(seed, query, onStatus) {
    const db = await init(onStatus);
    if (onStatus) onStatus('실행 중…');
    try {
      return { ok: true, result: await runOnFresh(db, seed, query) };
    } catch (e) {
      return { ok: false, error: String((e && e.message) || e) };
    }
  }

  // 컬럼명은 무시, 값/열 순서 유지(SqlRunner 와 동일 규칙).
  function normalize(result, orderMatters) {
    const rows = (result.values || []).map((r) =>
      r.map((cell) => (cell === null ? ' NULL' : String(cell)))
    );
    let keyed = rows.map((r) => JSON.stringify(r));
    if (!orderMatters) keyed = keyed.slice().sort();
    return keyed;
  }

  async function grade(seed, userQuery, solutionQuery, orderMatters, onStatus) {
    const db = await init(onStatus);
    if (onStatus) onStatus('채점 중…');
    let u, s;
    try {
      u = await runOnFresh(db, seed, userQuery);
    } catch (e) {
      return { ok: false, reason: 'error', error: String((e && e.message) || e) };
    }
    try {
      s = await runOnFresh(db, seed, solutionQuery);
    } catch (e) {
      return { ok: false, reason: 'solution-error', error: String((e && e.message) || e) };
    }
    const un = normalize(u, orderMatters);
    const sn = normalize(s, orderMatters);
    const pass = un.length === sn.length && un.every((v, i) => v === sn[i]);
    return { ok: pass, reason: pass ? 'pass' : 'mismatch', got: u, want: s };
  }

  return { runQuery, grade };
})();
