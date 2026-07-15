#!/usr/bin/env node
'use strict';
// problems:audit — 문제 라이브러리 전수 감사 (결정적, 네트워크·모델 호출 없음).
//
// 검사 항목:
//   - manifest.json: 중복 세트 id, 파일 존재, count 정합
//   - 세트 파일: UTF-8 no-BOM, JSON 파싱, id/lang 일치, 필수 필드
//   - 문제: 필수 필드(id/level/prompt/grader), level enum, grader 타입-언어 일치,
//     중복 문제 id, 힌트에 solution_sql 원문 유출,
//     starter 정답 유출(scripts/lib/starter-gate.js — b4e8f40 재발 방지)
//   - 고아 파일: problems/**.json 인데 manifest에 없는 파일
//
// 사용:
//   node scripts/problems-audit.js              # 전수 감사, 위반 있으면 exit 1
//   node scripts/problems-audit.js --self-test  # 게이트 픽스처 자가검증 (JS/Python 패리티)
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { checkStarterLeak, checkStubStarter } = require('./lib/starter-gate');

const ROOT = path.resolve(__dirname, '..');
const PROBLEMS = path.join(ROOT, 'problems');
const LEVELS = new Set(['기초', '심화', '현업']);
const SQL_LANGS = new Set(['sql', 'postgres']);

// --- 공유 픽스처: JS 게이트와 validate_problem.py 미러의 패리티 계약 ---
// leak=true 픽스처는 양쪽 다 유출로, false는 양쪽 다 정상으로 판정해야 한다.
const GATE_FIXTURES = [
  {
    name: 'prefilled-identical',
    leak: true,
    lang: 'postgres',
    starter: "SELECT f.unit_id, f.check_name AS failed FROM quality_checks f JOIN quality_checks s ON f.unit_id = s.unit_id AND s.passed = true WHERE f.passed = false ORDER BY f.unit_id;",
    solution_sql: "SELECT f.unit_id, f.check_name AS failed FROM quality_checks f JOIN quality_checks s ON f.unit_id = s.unit_id AND s.passed = true WHERE f.passed = false ORDER BY f.unit_id;",
  },
  {
    name: 'contained-with-placeholder-elsewhere',
    leak: true,
    lang: 'postgres',
    starter: "SELECT ob_id, jahr FROM fact_bevoelkerung WHERE jahr = 2024 ORDER BY ob_id\n-- TODO: 위 쿼리가 이미 답입니다",
    solution_sql: 'SELECT ob_id, jahr FROM fact_bevoelkerung WHERE jahr = 2024 ORDER BY ob_id;',
  },
  {
    name: 'healthy-scaffold-with-blanks',
    leak: false,
    lang: 'postgres',
    starter: "SELECT DISTINCT ON (/* ??? */) ob_id, jahr, einwohner\nFROM fact_bevoelkerung\n-- TODO: 선행 컬럼은 DISTINCT ON 키와 일치\nORDER BY ____;",
    solution_sql: 'SELECT DISTINCT ON (ob_id) ob_id, jahr, einwohner FROM fact_bevoelkerung ORDER BY ob_id, jahr DESC;',
  },
  {
    name: 'healthy-short-skeleton',
    leak: false,
    lang: 'sql',
    starter: 'SELECT COUNT(*) AS cnt\nFROM bevoelkerung\nWHERE jahr = 2024\n  AND ...;',
    solution_sql: 'SELECT COUNT(*) AS cnt FROM bevoelkerung WHERE jahr = 2024 AND anzahl IS NOT NULL AND anzahl >= 0;',
  },
  {
    name: 'python-stub-ok',
    leak: false,
    lang: 'python',
    starter: 'def solve(nums):\n    # 짝수만 남겨 합계를 반환\n    ...',
    grader: { type: 'io_cases', cases: [{ call: 'solve([1,2,3,4])', expected: '6' }] },
  },
  {
    name: 'python-expected-literal-leak',
    leak: true,
    lang: 'python',
    starter: "def solve(rows):\n    return [('Mitte', 25800)]",
    grader: { type: 'io_cases', cases: [{ call: 'solve(ROWS)', expected: "[('Mitte', 25800)]" }] },
  },
  {
    name: 'r-signature-only-ok',
    leak: false,
    lang: 'r',
    starter: 'solve <- function(x) {\n  # NA 제외 평균\n}',
    grader: { type: 'io_cases', cases: [{ call: 'solve(c(10, NA, 20))', expected: '15' }] },
  },
];

function gateCheck(fixture) {
  if (SQL_LANGS.has(fixture.lang)) return checkStarterLeak(fixture.starter, fixture.solution_sql);
  return checkStubStarter(fixture.starter, fixture.grader);
}

function resolvePython() {
  const { venvPython } = require('./lib/python-bin');
  const venv = venvPython(ROOT);
  if (fs.existsSync(venv)) return venv;
  return process.platform === 'win32' ? 'python' : 'python3';
}

function pythonGateCheck(fixture) {
  const problem = SQL_LANGS.has(fixture.lang)
    ? {
        id: 'fx', level: '기초', prompt: 'fixture', starter: fixture.starter,
        solution_sql: fixture.solution_sql, grader: { type: 'result_set' },
      }
    : {
        id: 'fx', level: '기초', prompt: 'fixture', starter: fixture.starter,
        grader: fixture.grader,
      };
  const res = spawnSync(resolvePython(), [path.join(ROOT, 'scripts', 'problemset', 'validate_problem.py'), '-'], {
    input: JSON.stringify(problem),
    encoding: 'utf-8',
    env: { ...process.env, PYTHONUTF8: '1' },
  });
  const out = `${res.stdout || ''}${res.stderr || ''}`;
  return { leak: /starter 정답 유출/.test(out), output: out.trim() };
}

function runSelfTest() {
  let failed = 0;
  for (const fx of GATE_FIXTURES) {
    const js = gateCheck(fx);
    const jsLeak = !js.ok;
    const py = pythonGateCheck(fx);
    const jsOk = jsLeak === fx.leak;
    const pyOk = py.leak === fx.leak;
    if (!jsOk || !pyOk) failed += 1;
    console.log(
      `${jsOk && pyOk ? 'PASS' : 'FAIL'} ${fx.name} (expect leak=${fx.leak}, js=${jsLeak}, py=${py.leak})`,
    );
    if (!pyOk) console.log(`  py output: ${py.output}`);
  }
  console.log(`\nself-test: ${GATE_FIXTURES.length - failed}/${GATE_FIXTURES.length} ok (JS·Python 패리티)`);
  process.exit(failed ? 1 : 0);
}

function listProblemFiles() {
  const files = [];
  for (const dir of fs.readdirSync(PROBLEMS, { withFileTypes: true })) {
    if (!dir.isDirectory()) continue;
    for (const f of fs.readdirSync(path.join(PROBLEMS, dir.name))) {
      if (f.endsWith('.json')) files.push(`${dir.name}/${f}`);
    }
  }
  return files;
}

function auditProblem(setEntry, p, index, findings) {
  const pid = p && p.id ? p.id : `#${index + 1}`;
  const where = `${setEntry.id}/${pid}`;
  if (!p || typeof p !== 'object') {
    findings.push(`${where}: 문제 객체가 아님`);
    return;
  }
  for (const field of ['id', 'level', 'prompt', 'grader']) {
    if (!p[field]) findings.push(`${where}: 필수 필드 누락 — ${field}`);
  }
  if (p.level && !LEVELS.has(p.level)) findings.push(`${where}: level 값 오류 — ${p.level}`);
  const gtype = p.grader && p.grader.type;
  if (setEntry.lang === 'german') {
    // 어학 세트(2026-07-15): text_cases — 코드 실행 없는 결정적 텍스트 비교. 유출 규칙은
    // 동일 정신: 학습자가 채울 여백(starter)·힌트·concept.example에 정답이 있으면 안 된다.
    // 짧은 정답(전치사 "an" 등)의 부분 문자열 오탐을 막기 위해 단어 경계로 비교한다.
    if (gtype !== 'text_cases') findings.push(`${where}: grader.type은 text_cases여야 함 (실측 ${gtype})`);
    const answers = ((p.grader && p.grader.answers) || []).filter((a) => typeof a === 'string' && a.trim());
    if (!answers.length) findings.push(`${where}: text_cases인데 answers 비어 있음`);
    if (p.solution_text && answers.length && p.solution_text !== answers[0] && !answers.includes(p.solution_text)) {
      findings.push(`${where}: solution_text가 answers에 없음 — 정본 불일치`);
    }
    const norm = (s) => String(s || '').normalize('NFC').replace(/[„“”«»‚‘’‹›]/g, '"').replace(/\s+/g, ' ').trim();
    const containsAnswer = (haystack, answer) => {
      const h = norm(haystack);
      const a = norm(answer).replace(/[.!?]+$/, '').trim();
      if (!h || !a) return false;
      const esc = a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return new RegExp(`(?<![A-Za-zÄÖÜäöüß])${esc}(?![A-Za-zÄÖÜäöüß])`).test(h);
    };
    for (const answer of answers) {
      if (containsAnswer(p.starter, answer)) findings.push(`${where}: starter에 정답 유출 — ${answer.slice(0, 40)}`);
      (p.hints || []).forEach((hint, i) => {
        if (containsAnswer(hint, answer)) findings.push(`${where}: hints[${i}]에 정답 유출 — ${answer.slice(0, 40)}`);
      });
      if (p.concept && containsAnswer(p.concept.example, answer)) {
        findings.push(`${where}: concept.example에 정답 유출 — ${answer.slice(0, 40)}`);
      }
    }
    return;
  }
  if (SQL_LANGS.has(setEntry.lang)) {
    if (gtype !== 'result_set') findings.push(`${where}: grader.type은 result_set이어야 함 (실측 ${gtype})`);
    if (!p.solution_sql) findings.push(`${where}: solution_sql 없음`);
    const sol = String(p.solution_sql || '').trim();
    (p.hints || []).forEach((hint, i) => {
      if (sol && String(hint).includes(sol)) findings.push(`${where}: hints[${i}]에 solution_sql 원문 유출`);
    });
    const leak = checkStarterLeak(p.starter, p.solution_sql);
    if (!leak.ok) findings.push(`${where}: starter 정답 유출 — ${leak.reason}`);
  } else {
    if (gtype !== 'io_cases') findings.push(`${where}: grader.type은 io_cases여야 함 (실측 ${gtype})`);
    const cases = (p.grader && p.grader.cases) || [];
    if (!cases.length) findings.push(`${where}: io_cases인데 cases 비어 있음`);
    const stub = checkStubStarter(p.starter, p.grader);
    if (!stub.ok) findings.push(`${where}: starter 정답 유출 — ${stub.reason}`);
  }
}

function main() {
  if (process.argv.includes('--self-test')) return runSelfTest();

  const findings = [];
  const manifestPath = path.join(PROBLEMS, 'manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));
  const sets = manifest.sets || [];

  const seenIds = new Set();
  const referencedFiles = new Set();
  let problemTotal = 0;

  for (const entry of sets) {
    if (seenIds.has(entry.id)) findings.push(`manifest: 중복 세트 id — ${entry.id}`);
    seenIds.add(entry.id);
    referencedFiles.add(entry.file);

    const abs = path.join(PROBLEMS, entry.file);
    if (!fs.existsSync(abs)) {
      findings.push(`${entry.id}: 파일 없음 — ${entry.file}`);
      continue;
    }
    const buf = fs.readFileSync(abs);
    if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) {
      findings.push(`${entry.id}: UTF-8 BOM 발견 — ${entry.file}`);
    }
    let set;
    try {
      set = JSON.parse(buf.toString('utf-8'));
    } catch (e) {
      findings.push(`${entry.id}: JSON 파싱 실패 — ${e.message}`);
      continue;
    }
    if (set.id !== entry.id) findings.push(`${entry.id}: 세트 id 불일치 — 파일에는 ${set.id}`);
    if (set.lang !== entry.lang) findings.push(`${entry.id}: lang 불일치 — manifest ${entry.lang}, 파일 ${set.lang}`);
    if (!set.title) findings.push(`${entry.id}: title 없음`);
    if (!set.schema_note) findings.push(`${entry.id}: schema_note 없음`);
    const problems = Array.isArray(set.problems) ? set.problems : [];
    if (problems.length !== entry.count) {
      findings.push(`${entry.id}: count 불일치 — manifest ${entry.count}, 실측 ${problems.length}`);
    }
    problemTotal += problems.length;
    const pids = new Set();
    problems.forEach((p, i) => {
      if (p && p.id) {
        if (pids.has(p.id)) findings.push(`${entry.id}/${p.id}: 중복 문제 id`);
        pids.add(p.id);
      }
      auditProblem(entry, p, i, findings);
    });
  }

  for (const rel of listProblemFiles()) {
    if (!referencedFiles.has(rel)) findings.push(`고아 파일 (manifest 미참조): problems/${rel}`);
  }

  for (const f of findings) console.log(`FINDING: ${f}`);
  console.log(
    `\nproblems:audit — 세트 ${sets.length} · 문제 ${problemTotal} · 위반 ${findings.length}${findings.length ? '' : ' ✓'}`,
  );
  process.exit(findings.length ? 1 : 0);
}

main();
