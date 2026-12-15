// SQL 실행·채점 — sql.js(SQLite WASM)를 브라우저에서 직접 구동.
// 채점은 텍스트가 아니라 "결과 행 집합" 비교 → 정답 쿼리가 여러 개여도 출력이 같으면 통과.
const SqlRunner = (() => {
  let sqlPromise = null;

  function init() {
    if (!sqlPromise) {
      sqlPromise = initSqlJs({
        locateFile: (f) => `https://cdn.jsdelivr.net/npm/sql.js@1.17.0/dist/${f}`,
      });
    }
    return sqlPromise;
  }

  // seed로 인메모리 DB를 만들고 query를 실행. 첫 결과 세트만 반환.
  async function runQuery(seedSql, query) {
    const SQL = await init();
    const db = new SQL.Database();
    try {
      db.run(seedSql);
      const res = db.exec(query); // [{columns, values}]
      const first = res[0] || { columns: [], values: [] };
      return { ok: true, result: first };
    } catch (e) {
      return { ok: false, error: String((e && e.message) || e) };
    } finally {
      db.close();
    }
  }

  // 결과를 비교 가능한 형태로 정규화. 컬럼명은 무시(별칭 차이 허용), 값/열 순서는 유지.
  function normalize(result, orderMatters) {
    const rows = (result.values || []).map((r) =>
      r.map((cell) => (cell === null ? '\u0000NULL' : String(cell)))
    );
    let keyed = rows.map((r) => JSON.stringify(r));
    if (!orderMatters) keyed = keyed.slice().sort();
    return keyed;
  }

  async function grade(seedSql, userQuery, solutionSql, orderMatters) {
    const u = await runQuery(seedSql, userQuery);
    if (!u.ok) return { ok: false, reason: 'error', error: u.error };
    const s = await runQuery(seedSql, solutionSql);
    if (!s.ok) return { ok: false, reason: 'solution-error', error: s.error };

    const un = normalize(u.result, orderMatters);
    const sn = normalize(s.result, orderMatters);
    const pass = un.length === sn.length && un.every((v, i) => v === sn[i]);
    return { ok: pass, reason: pass ? 'pass' : 'mismatch', got: u.result, want: s.result };
  }

  return { runQuery, grade };
})();
