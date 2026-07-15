#!/usr/bin/env node
'use strict';
// problems:verify — 문제 라이브러리 실행 검증 하네스.
// problems:audit(정적)과 짝: 여기서는 해답을 실제 엔진에서 실행해 검사한다.
//
// 엔진:
//   postgres → @electric-sql/pglite (devDependency, 진짜 Postgres — 브라우저 PGlite와 동일 계열)
//   sql      → python3 sqlite3 (브라우저 sql.js와 같은 SQLite 계열)
//   python   → python3 (grader.cases 실행 — public/python-runner.js GRADE_HARNESS 의미 미러)
//   r        → 실행기 없음(Rscript 부재 환경) → SKIP 기록 (가짜 통과 금지)
//
// 문제당 검사:
//   ① solution(solution_sql/solution_code)이 실제로 실행된다
//   ② 같은 seed에서 2회 실행 결과가 동일 (결정성 — order_matters 정규화 후 비교)
//   ③ 결과가 비어 있지 않다 (문제에 "allow_empty": true 가 있으면 예외)
//   ④ order_matters=true 인데 솔루션 최상위에 ORDER BY 가 없으면 경고
//   ⑤ starter를 그대로 실행해 채점을 통과하면 유출 FAIL (starter-gate 의 실행 결정판)
//
// 사용:
//   node scripts/problems-verify.js                 # manifest 전 세트
//   node scripts/problems-verify.js --set <id>      # 한 세트만
//   node scripts/problems-verify.js --file <path>   # manifest 미등록 파일 검증 (저작 중)
//   node scripts/problems-verify.js --self-test     # 하네스 자가검증 (내장 픽스처)
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const PROBLEMS = path.join(ROOT, 'problems');
const { venvPython } = require('./lib/python-bin');

function resolvePython() {
  const venv = venvPython(ROOT);
  if (fs.existsSync(venv)) return venv;
  return process.platform === 'win32' ? 'python' : 'python3';
}

// ---- 공통: 결과 정규화 (public/pg-runner.js normalize 미러) ----
function normalizeRows(values, orderMatters) {
  const rows = (values || []).map((r) => r.map((cell) => (cell === null ? ' NULL' : String(cell))));
  let keyed = rows.map((r) => JSON.stringify(r));
  if (!orderMatters) keyed = keyed.slice().sort();
  return JSON.stringify(keyed);
}

function hasTopLevelOrderBy(sql) {
  // 서브쿼리 안 ORDER BY 를 대충 배제: 마지막 닫는 괄호 이후 텍스트에서 찾는다 (근사 검사 — 경고용)
  const t = String(sql || '').replace(/\s+/g, ' ');
  const lastParen = t.lastIndexOf(')');
  const tail = lastParen >= 0 ? t.slice(lastParen) : t;
  return /order\s+by/i.test(tail) || /order\s+by/i.test(t);
}

// ---- postgres: PGlite ----
let pgliteDb = null;
async function pgInit() {
  if (!pgliteDb) {
    const { PGlite } = require('@electric-sql/pglite');
    pgliteDb = new PGlite();
  }
  return pgliteDb;
}
async function pgRun(seed, query) {
  const db = await pgInit();
  await db.exec('DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;');
  if (seed) await db.exec(seed);
  const r = await db.query(query, [], { rowMode: 'array' });
  return { columns: (r.fields || []).map((f) => f.name), values: r.rows || [] };
}

// ---- sql(sqlite): python3 sqlite3 워커 ----
const SQLITE_WORKER = `
import json, sqlite3, sys
req = json.loads(sys.stdin.buffer.read().decode("utf-8"))
out = []
for q in req["queries"]:
    db = sqlite3.connect(":memory:")
    try:
        db.executescript(req.get("seed") or "")
        cur = db.execute(q)
        cols = [d[0] for d in (cur.description or [])]
        vals = [list(r) for r in cur.fetchall()]
        out.append({"ok": True, "columns": cols, "values": vals})
    except Exception as e:
        out.append({"ok": False, "error": str(e)})
    finally:
        db.close()
print(json.dumps(out))
`;
function sqliteRunBatch(seed, queries) {
  const res = spawnSync(resolvePython(), ['-c', SQLITE_WORKER], {
    input: JSON.stringify({ seed, queries }),
    encoding: 'utf-8',
    env: { ...process.env, PYTHONUTF8: '1' },
    maxBuffer: 32 * 1024 * 1024,
  });
  if (res.status !== 0) throw new Error(`sqlite 워커 실패: ${res.stderr || res.stdout}`);
  return JSON.parse(res.stdout);
}

// ---- python: grader.cases 실행 워커 (GRADE_HARNESS 의미 미러: 관대한 비교) ----
const PY_WORKER = `
import json, math, sys
req = json.loads(sys.stdin.buffer.read().decode("utf-8"))

def smart_eq(a, b):
    try:
        import pandas as pd
        if isinstance(a, (pd.DataFrame, pd.Series)) or isinstance(b, (pd.DataFrame, pd.Series)):
            if type(a) is not type(b):
                return False
            if isinstance(a, pd.DataFrame):
                return a.reset_index(drop=True).equals(b.reset_index(drop=True))
            return a.reset_index(drop=True).equals(b.reset_index(drop=True))
    except ImportError:
        pass
    try:
        import numpy as np
        if isinstance(a, np.ndarray) or isinstance(b, np.ndarray):
            return np.allclose(a, b)
        if isinstance(a, (np.floating, np.integer)):
            a = a.item()
        if isinstance(b, (np.floating, np.integer)):
            b = b.item()
    except ImportError:
        pass
    if isinstance(a, float) or isinstance(b, float):
        try:
            return math.isclose(float(a), float(b), rel_tol=1e-9, abs_tol=1e-9)
        except (TypeError, ValueError):
            return False
    if isinstance(a, (list, tuple)) and isinstance(b, (list, tuple)):
        return len(a) == len(b) and all(smart_eq(x, y) for x, y in zip(a, b))
    if isinstance(a, dict) and isinstance(b, dict):
        return a.keys() == b.keys() and all(smart_eq(a[k], b[k]) for k in a)
    return a == b

def run_code(code):
    ns = {}
    try:
        exec(req.get("setup") or "", ns)
        exec(code or "", ns)
    except Exception as e:
        return {"ok": False, "error": f"setup/def: {e}"}
    cases = []
    all_pass = True
    for c in req["cases"]:
        try:
            got = eval(c["call"], ns)
            want = eval(c["expected"], ns)
            ok = smart_eq(got, want)
        except Exception as e:
            cases.append({"ok": False, "error": str(e)[:200]})
            all_pass = False
            continue
        cases.append({"ok": bool(ok)})
        if not ok:
            all_pass = False
    return {"ok": True, "all_pass": all_pass, "cases": cases}

print(json.dumps({
    "solution": run_code(req.get("solution")) if req.get("solution") is not None else None,
    "starter": run_code(req.get("starter")) if req.get("starter") else None,
}))
`;
function pythonRunCases(setup, cases, solution, starter) {
  const res = spawnSync(resolvePython(), ['-c', PY_WORKER], {
    input: JSON.stringify({ setup, cases, solution, starter }),
    encoding: 'utf-8',
    env: { ...process.env, PYTHONUTF8: '1' },
    maxBuffer: 32 * 1024 * 1024,
    timeout: 60000,
  });
  if (res.status !== 0) throw new Error(`python 워커 실패: ${(res.stderr || res.stdout || '').slice(0, 300)}`);
  return JSON.parse(res.stdout);
}

// ---- r: Rscript 워커 (base R — 브라우저 webR과 동일 계열). Rscript 없으면 SKIP ----
function rscriptAvailable() {
  const r = spawnSync('Rscript', ['--version'], { encoding: 'utf-8' });
  return !r.error && (r.status === 0 || /Rscript/i.test(`${r.stdout}${r.stderr}`));
}

function rRunCases(setup, cases, code) {
  // public/r-runner.js .smart_eq 근사: all.equal(속성 무시, 수치 허용오차)
  const lines = [
    '.smart_eq <- function(a, b) isTRUE(all.equal(a, b, tolerance = 1e-9, check.attributes = FALSE))',
    setup || '',
    code || '',
  ];
  for (const c of cases) {
    lines.push(
      `cat("CASE:", tryCatch({ isTRUE(.smart_eq({${c.call}}, {${c.expected}})) }, error = function(e) { cat("ERR:", conditionMessage(e), "\\n"); FALSE }), "\\n")`
    );
  }
  const tmp = path.join(require('node:os').tmpdir(), `verify-r-${process.pid}-${Math.floor(Math.random() * 1e9)}.R`);
  fs.writeFileSync(tmp, lines.join('\n'), 'utf-8');
  try {
    const res = spawnSync('Rscript', ['--vanilla', tmp], { encoding: 'utf-8', timeout: 60000 });
    if (res.error) return { ok: false, error: String(res.error) };
    const out = `${res.stdout || ''}`;
    const results = [...out.matchAll(/CASE:\s*(TRUE|FALSE)/g)].map((m) => m[1] === 'TRUE');
    if (res.status !== 0 && !results.length) return { ok: false, error: (res.stderr || out).slice(0, 200) };
    return { ok: true, results, allPass: results.length === cases.length && results.every(Boolean) };
  } finally {
    fs.unlinkSync(tmp);
  }
}

function verifyR(set, findings, warnings, counters) {
  for (const p of set.problems) {
    const where = `${set.id}/${p.id}`;
    const grader = p.grader || {};
    const cases = grader.cases || [];
    if (!cases.length) {
      findings.push(`${where}: cases 없음`);
      continue;
    }
    counters.executed += 1;
    if (p.solution_code != null) {
      const sol = rRunCases(grader.setup || '', cases, p.solution_code);
      if (!sol.ok) findings.push(`${where}: solution_code 실행 실패 — ${sol.error}`);
      else if (!sol.allPass) findings.push(`${where}: solution_code가 케이스를 통과하지 못함`);
    } else {
      warnings.push(`${where}: solution_code 없음 — expected 평가 가능성만 검사`);
      const evalOnly = rRunCases(grader.setup || '', cases.map((c) => ({ call: 'TRUE', expected: c.expected })), '');
      if (!evalOnly.ok) findings.push(`${where}: expected 평가 실패 — ${evalOnly.error}`);
    }
    if (p.starter && p.starter.trim()) {
      const st = rRunCases(grader.setup || '', cases, p.starter);
      if (st.ok && st.allPass) findings.push(`${where}: starter가 그대로 채점 통과 — 정답 유출 (실행 결정판)`);
    }
  }
}

// ---- 세트 검증 ----
async function verifySqlLike(set, findings, warnings, counters) {
  const isPg = set.lang === 'postgres';
  const run = isPg
    ? async (q) => {
        try {
          return { ok: true, ...(await pgRun(set.seed_sql, q)) };
        } catch (e) {
          return { ok: false, error: String((e && e.message) || e) };
        }
      }
    : null;

  // sqlite 는 배치로 한 번에 (프로세스 소환 비용 절약): 문제당 [sol, sol, starter]
  let sqliteResults = null;
  if (!isPg) {
    const queries = [];
    for (const p of set.problems) {
      queries.push(p.solution_sql || 'SELECT 1', p.solution_sql || 'SELECT 1', p.starter || '');
    }
    sqliteResults = sqliteRunBatch(set.seed_sql, queries);
  }

  for (let i = 0; i < set.problems.length; i += 1) {
    const p = set.problems[i];
    const where = `${set.id}/${p.id}`;
    const orderMatters = !!(p.grader && p.grader.order_matters);
    let sol1;
    let sol2;
    let starterRes;
    if (isPg) {
      sol1 = await run(p.solution_sql);
      sol2 = await run(p.solution_sql);
      starterRes = p.starter && p.starter.trim() ? await run(p.starter) : { ok: false, error: 'empty' };
    } else {
      sol1 = sqliteResults[i * 3];
      sol2 = sqliteResults[i * 3 + 1];
      starterRes = p.starter && p.starter.trim() ? sqliteResults[i * 3 + 2] : { ok: false, error: 'empty' };
    }
    counters.executed += 1;
    if (!sol1.ok) {
      findings.push(`${where}: solution 실행 실패 — ${sol1.error}`);
      continue;
    }
    const n1 = normalizeRows(sol1.values, orderMatters);
    const n2 = normalizeRows(sol2.values, orderMatters);
    if (n1 !== n2) findings.push(`${where}: 비결정적 결과 — 2회 실행이 다름 (ORDER BY 확인)`);
    if (!(sol1.values || []).length && !p.allow_empty) {
      findings.push(`${where}: solution 결과 0행 — 의도라면 "allow_empty": true 를 명시`);
    }
    if (orderMatters && !hasTopLevelOrderBy(p.solution_sql)) {
      warnings.push(`${where}: order_matters=true 인데 solution에 ORDER BY 미검출 (근사 검사)`);
    }
    if (starterRes.ok && normalizeRows(starterRes.values, orderMatters) === n1) {
      findings.push(`${where}: starter가 그대로 채점 통과 — 정답 유출 (실행 결정판)`);
    }
  }
}

function verifyPython(set, findings, warnings, counters) {
  for (const p of set.problems) {
    const where = `${set.id}/${p.id}`;
    const grader = p.grader || {};
    const cases = grader.cases || [];
    if (!cases.length) {
      findings.push(`${where}: cases 없음`);
      continue;
    }
    let out;
    try {
      out = pythonRunCases(grader.setup || '', cases, p.solution_code != null ? p.solution_code : null, p.starter || '');
    } catch (e) {
      findings.push(`${where}: 워커 실행 실패 — ${String(e.message || e).slice(0, 200)}`);
      continue;
    }
    counters.executed += 1;
    if (out.solution) {
      if (!out.solution.ok) findings.push(`${where}: solution_code 실행 실패 — ${out.solution.error}`);
      else if (!out.solution.all_pass) findings.push(`${where}: solution_code가 케이스를 통과하지 못함`);
    } else {
      // 기존 세트에는 solution_code 가 없다 — expected 자체가 정답. 검증 가능한 건
      // expected 표현식이 setup 네임스페이스에서 평가되는지다.
      warnings.push(`${where}: solution_code 없음 — expected 평가 가능성만 검사`);
      try {
        const evalOut = pythonRunCases(grader.setup || '', cases, 'pass', '');
        const bad = (evalOut.solution.cases || []).filter((c) => c.error && !/solve|not defined/i.test(c.error));
        if (evalOut.solution.error) findings.push(`${where}: setup 실행 실패 — ${evalOut.solution.error}`);
        else if (bad.length) findings.push(`${where}: expected 평가 실패 — ${bad[0].error}`);
      } catch (e) {
        findings.push(`${where}: expected 평가 워커 실패 — ${String(e.message || e).slice(0, 120)}`);
      }
    }
    if (out.starter && out.starter.ok && out.starter.all_pass) {
      findings.push(`${where}: starter가 그대로 채점 통과 — 정답 유출 (실행 결정판)`);
    }
  }
}

// german(text_cases) — 코드 실행 없음: 브라우저 채점기와 **같은 파일**(web/src/shared/textCases.js,
// ESM)을 동적 import해 채점 의미의 이중 구현을 막는다 (2026-07-15, german 트랙과 짝).
// 검사: ① answers 각각이 매처를 self-pass(자기일관성) ② starter가 채점 통과하면 유출 FAIL
// ③ 정규화 후 중복 대안 경고.
let TEXT_CASES_MOD = null;
async function loadTextCases() {
  if (!TEXT_CASES_MOD) {
    const { pathToFileURL } = require('node:url');
    // .mjs — 리포 package.json에 "type":"module"이 없어 .js는 Node에서 CJS로 해석된다.
    TEXT_CASES_MOD = await import(pathToFileURL(path.join(ROOT, 'web', 'src', 'shared', 'textCases.mjs')).href);
  }
  return TEXT_CASES_MOD;
}

async function verifyGerman(set, findings, warnings, counters) {
  const { gradeTextCases, normalizeText } = await loadTextCases();
  for (const p of set.problems || []) {
    const where = `${set.id}/${p.id}`;
    const grader = p.grader || {};
    if (grader.type !== 'text_cases') {
      findings.push(`${where}: grader.type이 text_cases가 아님 (${grader.type})`);
      continue;
    }
    const answers = (grader.answers || []).filter((a) => typeof a === 'string' && a.trim());
    if (!answers.length) {
      findings.push(`${where}: answers 비어 있음`);
      continue;
    }
    counters.executed += 1;
    for (const answer of answers) {
      const r = gradeTextCases(answer, grader);
      if (!r.ok) findings.push(`${where}: 정답 "${answer.slice(0, 40)}"이 자기 채점을 통과하지 못함`);
    }
    const seen = new Set();
    for (const answer of answers) {
      const key = normalizeText(answer, grader.normalize || {});
      if (seen.has(key)) warnings.push(`${where}: 정규화 후 중복 대안 — ${answer.slice(0, 40)}`);
      seen.add(key);
    }
    if (String(p.starter || '').trim()) {
      const starterResult = gradeTextCases(p.starter, grader);
      if (starterResult.ok) findings.push(`${where}: starter가 그대로 채점 통과 — 정답 유출 (실행 결정판)`);
    }
  }
}

async function verifySet(set, findings, warnings, skips, counters) {
  if (set.lang === 'postgres') return verifySqlLike(set, findings, warnings, counters);
  if (set.lang === 'sql') return verifySqlLike(set, findings, warnings, counters);
  if (set.lang === 'python') return verifyPython(set, findings, warnings, counters);
  if (set.lang === 'german') return verifyGerman(set, findings, warnings, counters);
  if (set.lang === 'r') {
    if (rscriptAvailable()) return verifyR(set, findings, warnings, counters);
    skips.push(`${set.id}: r 실행기 없음(Rscript 부재) — 정적 게이트(problems:audit)만 적용됨`);
    return undefined;
  }
  skips.push(`${set.id}: 알 수 없는 lang ${set.lang}`);
  return undefined;
}

// ---- self-test 픽스처 ----
const SELF_TEST_SETS = [
  {
    id: 'fx-pg',
    lang: 'postgres',
    seed_sql: 'CREATE TABLE obst (id int, name text, preis int); INSERT INTO obst VALUES (1,\'Apfel\',3),(2,\'Birne\',2);',
    problems: [
      {
        id: 'ok1',
        level: '기초',
        prompt: 'fixture',
        starter: 'SELECT name FROM obst WHERE /* ??? */ ORDER BY name;',
        solution_sql: 'SELECT name FROM obst WHERE preis > 2 ORDER BY name;',
        grader: { type: 'result_set', order_matters: true },
        expectFinding: false,
      },
      {
        id: 'leak1',
        level: '기초',
        prompt: 'fixture',
        starter: 'SELECT name FROM obst ORDER BY name;',
        solution_sql: 'SELECT name FROM obst ORDER BY name;',
        grader: { type: 'result_set', order_matters: true },
        expectFinding: true,
      },
    ],
  },
  {
    id: 'fx-de',
    lang: 'german',
    problems: [
      {
        id: 'ok1',
        level: '심화',
        prompt: 'fixture',
        starter: '',
        grader: { type: 'text_cases', answers: ['Trotz des Regens kam sie.'], normalize: { stripFinalPunct: true } },
        expectFinding: false,
      },
      {
        id: 'leak1',
        level: '심화',
        prompt: 'fixture',
        starter: 'Trotz des Regens kam sie.',
        grader: { type: 'text_cases', answers: ['Trotz des Regens kam sie.'], normalize: { stripFinalPunct: true } },
        expectFinding: true,
      },
    ],
  },
  {
    id: 'fx-py',
    lang: 'python',
    problems: [
      {
        id: 'ok1',
        level: '기초',
        prompt: 'fixture',
        starter: 'def solve(xs):\n    # 합계\n    ...',
        solution_code: 'def solve(xs):\n    return sum(xs)',
        grader: { type: 'io_cases', setup: '', cases: [{ call: 'solve([1,2,3])', expected: '6' }] },
        expectFinding: false,
      },
      {
        id: 'leak1',
        level: '기초',
        prompt: 'fixture',
        starter: 'def solve(xs):\n    return sum(xs)',
        solution_code: 'def solve(xs):\n    return sum(xs)',
        grader: { type: 'io_cases', setup: '', cases: [{ call: 'solve([1,2,3])', expected: '6' }] },
        expectFinding: true,
      },
    ],
  },
];

async function runSelfTest() {
  let failed = 0;
  let total = 0;
  for (const set of SELF_TEST_SETS) {
    const findings = [];
    const warnings = [];
    const skips = [];
    await verifySet(set, findings, warnings, skips, { executed: 0 });
    for (const p of set.problems) {
      total += 1;
      const hit = findings.some((f) => f.includes(`${set.id}/${p.id}`));
      const ok = hit === !!p.expectFinding;
      if (!ok) failed += 1;
      console.log(`${ok ? 'PASS' : 'FAIL'} ${set.id}/${p.id} (expect finding=${!!p.expectFinding}, got=${hit})`);
    }
  }
  console.log(`\nself-test: ${total - failed}/${total} ok`);
  process.exit(failed ? 1 : 0);
}

function parseArgs(argv) {
  const opts = { set: null, file: null, selfTest: false };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--set') opts.set = argv[++i];
    else if (argv[i] === '--file') opts.file = argv[++i];
    else if (argv[i] === '--self-test') opts.selfTest = true;
  }
  return opts;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.selfTest) return runSelfTest();

  let sets = [];
  if (opts.file) {
    sets = [JSON.parse(fs.readFileSync(path.resolve(opts.file), 'utf-8'))];
  } else {
    const manifest = JSON.parse(fs.readFileSync(path.join(PROBLEMS, 'manifest.json'), 'utf-8'));
    for (const entry of manifest.sets || []) {
      if (opts.set && entry.id !== opts.set) continue;
      sets.push(JSON.parse(fs.readFileSync(path.join(PROBLEMS, entry.file), 'utf-8')));
    }
  }
  if (!sets.length) {
    console.error(opts.set ? `세트 없음: ${opts.set}` : '검증할 세트가 없습니다.');
    process.exit(1);
  }

  const findings = [];
  const warnings = [];
  const skips = [];
  const counters = { executed: 0 };
  for (const set of sets) {
    const before = findings.length;
    await verifySet(set, findings, warnings, skips, counters);
    const n = (set.problems || []).length;
    console.log(`${set.id} (${set.lang}, ${n}문제): ${findings.length - before ? `위반 ${findings.length - before}` : 'OK'}`);
  }
  for (const f of findings) console.log(`FINDING: ${f}`);
  for (const w of warnings) console.log(`WARN: ${w}`);
  for (const s of skips) console.log(`SKIP: ${s}`);
  console.log(
    `\nproblems:verify — 세트 ${sets.length} · 실행 검증 ${counters.executed}문제 · 위반 ${findings.length} · 경고 ${warnings.length} · 스킵 ${skips.length}`
  );
  process.exit(findings.length ? 1 : 0);
}

main().catch((e) => {
  console.error('verify 크래시:', e);
  process.exit(1);
});
