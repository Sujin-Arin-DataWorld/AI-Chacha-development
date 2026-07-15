#!/usr/bin/env node
'use strict';

// 정답 노출 감사 — 문제 세트의 prompt/starter/hints에 정답이 새는지 기계적으로 검출한다.
// 배경: 힌트 3단 규약(prompts/generate-problemset.md)과 starter 프리필 제거(커밋 b4e8f40)
// 이후에도 감사 사각지대(wiesbaden-pg-stats·advanced-ops)가 남아 재발했다. 이 스크립트가
// 그 규약을 자동 게이트로 고정한다. 채점 데이터(solution_sql/grader/seed_sql)는 읽기만 한다.
//
// 3계층 검사(심각도순):
//   계층1  starter ≈ solution           → 완성 정답이 에디터에 프리필됨 (전 난이도 위반)
//   계층2p prompt에 정답 함수/연산자명    → 기초 레벨만 위반 (심화·현업은 함수명 허용)
//   계층2s starter 주석에 함수·문법토큰   → 전 난이도 위반 (starter 주석은 목표 한 줄만)
//   계층3  hints 이어붙여 정답 재료 등장   → 이 문제 고유 컬럼/변수/함수체인이 힌트에 등장 (전 난이도)
//
// 실행: npm run chacha:audit:leakage           (위반 있으면 exit 1)
//       npm run chacha:audit:leakage -- --dry-run   (리포트만, 항상 exit 0 — 회귀망 스모크)
//       node scripts/chacha-audit-leakage.js --json  (기계 판독용 JSON)

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const PROBLEMS = path.join(ROOT, 'problems');

const argv = process.argv.slice(2);
const DRY_RUN = argv.includes('--dry-run');
const AS_JSON = argv.includes('--json');
// --only <substr> : 경로에 substr이 든 파일만 검사(파일 단위 게이트 자가검증용).
const ONLY_IDX = argv.indexOf('--only');
const ONLY = ONLY_IDX >= 0 ? argv[ONLY_IDX + 1] || '' : '';
// 계층3(hints 조립)은 휴리스틱이라 오탐 여지가 있어 기본은 경고(리포트만)로 두고, 게이트는
// 계층1·2를 exit 1로 강제한다. --strict를 주면 계층3도 exit 1에 포함한다.
const STRICT = argv.includes('--strict');

// ── 정답 함수/연산자 사전 (언어별) ────────────────────────────────────────────
// 흔한 기초 내장(sum/len/round/min/max/abs/sorted/mean/paste 등)은 노출로 보지 않는다 —
// 정답을 특정하는 "핵심 도구"만 담는다.
const SQL_TOKENS = [
  'PERCENTILE_DISC', 'PERCENTILE_CONT', 'MODE', 'PERCENT_RANK', 'CUME_DIST',
  'WIDTH_BUCKET', 'ROLLUP', 'CUBE', 'GROUPING SETS', 'GROUPING',
  'EXCEPT', 'INTERSECT', 'UNION ALL', 'UNION',
  'STRING_AGG', 'ARRAY_AGG', 'JSONB_AGG', 'JSON_AGG', 'JSONB_BUILD_OBJECT',
  'JSONB_OBJECT_AGG', 'JSONB_ARRAY_ELEMENTS_TEXT', 'JSONB_ARRAY_ELEMENTS',
  'JSONB_ARRAY_LENGTH', 'JSON_ARRAY_ELEMENTS',
  'NTILE', 'DENSE_RANK', 'ROW_NUMBER', 'LAG', 'LEAD',
  'WITH RECURSIVE', 'LATERAL', 'DISTINCT ON', 'GENERATE_SERIES',
  'WITHIN GROUP', 'PARTITION BY', 'FILTER',
];
// 연산자류는 단어경계가 없어 별도 처리
const SQL_OPERATORS = ['->>', '#>>', '->', '#>', '@>', '<@', '?|', '?&'];

const PY_TOKENS = [
  'np.polyfit', 'np.corrcoef', 'np.average', 'np.percentile', 'np.median',
  'np.std', 'np.cov', 'polyfit', 'corrcoef',
  'groupby', 'pivot_table', 'pivot', 'melt', 'merge', 'sort_values',
  'value_counts', 'nlargest', 'nsmallest', 'drop_duplicates', 'fillna',
  'dropna', 'rolling', 'cumsum', 'resample',
  'defaultdict', 'Counter', 'itertools', 'zip_longest',
  're.findall', 're.sub', 're.match', 're.search',
];
const R_TOKENS = [
  'aggregate', 'tapply', 'sapply', 'lapply', 'vapply', 'mapply',
  'gsub', 'sub', 'grepl', 'regmatches',
  'cor', 'lm', 'coef', 'predict', 'residuals',
  'rank', 'scale', 'ave', 'cumsum', 'quantile', 'ecdf',
  'colSums', 'rowSums', 'colMeans', 'rowMeans', 'prop.table',
  'ties.method', 'na.rm', 'stringsAsFactors',
];

function langTokens(lang) {
  if (lang === 'postgres' || lang === 'sql') return { words: SQL_TOKENS, ops: SQL_OPERATORS };
  if (lang === 'python') return { words: PY_TOKENS, ops: [] };
  if (lang === 'r') return { words: R_TOKENS, ops: [] };
  return { words: [], ops: [] };
}

// ── 텍스트 유틸 ───────────────────────────────────────────────────────────────
// 일부 starter는 실제 개행 대신 리터럴 "\n"(백슬래시+n 2글자)이 들어가 에디터에 깨져
// 보인다(데이터 버그). 비교·주석추출 전에 실제 개행으로 정규화한다.
function unescapeLiteral(s) {
  return String(s || '').replace(/\\n/g, '\n').replace(/\\t/g, '\t').replace(/\\r/g, '\r');
}
function normWs(s) {
  return unescapeLiteral(s).replace(/\s+/g, ' ').trim();
}
function stripWs(s) {
  return unescapeLiteral(s).replace(/\s+/g, '');
}
// 문자열 안 토큰을 대소문자 무시로 찾되 단어(또는 연산자)만. words는 공백 포함 가능(WITH RECURSIVE).
function tokensPresent(text, tokenDef) {
  const hay = String(text || '');
  const found = [];
  for (const w of tokenDef.words) {
    // 단어형: 앞뒤 영숫자 경계. 공백 포함 토큰은 \s+로.
    const pat = w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+');
    const re = new RegExp(`(?<![A-Za-z0-9_])${pat}(?![A-Za-z0-9_])`, 'i');
    if (re.test(hay)) found.push(w);
  }
  for (const op of tokenDef.ops) {
    if (hay.includes(op)) found.push(op);
  }
  return found;
}

// starter에서 주석 부분만 추출 (SQL: -- 또는 /* */, Python/R: #)
function extractComments(starter, lang) {
  const s = unescapeLiteral(starter);
  const out = [];
  if (lang === 'postgres' || lang === 'sql') {
    for (const m of s.matchAll(/--[^\n]*/g)) out.push(m[0]);
    for (const m of s.matchAll(/\/\*[\s\S]*?\*\//g)) out.push(m[0]);
  } else {
    for (const m of s.matchAll(/#[^\n]*/g)) out.push(m[0]);
  }
  return out.join('\n');
}

// solution에서 이 문제 고유 식별자 후보 추출 (컬럼/변수명). 흔한 짧은 토큰·SQL 키워드는 제외.
const COMMON_IDENT = new Set([
  'select', 'from', 'where', 'group', 'order', 'by', 'as', 'and', 'or', 'not',
  'null', 'is', 'on', 'join', 'inner', 'left', 'right', 'full', 'case', 'when',
  'then', 'else', 'end', 'having', 'count', 'sum', 'avg', 'min', 'max', 'round',
  'asc', 'desc', 'int', 'text', 'numeric', 'over', 'with', 'union', 'all',
  'def', 'return', 'for', 'in', 'if', 'elif', 'while', 'lambda', 'len', 'sorted',
  'function', 'true', 'false', 'na', 'list', 'dict', 'set', 'str', 'float',
  'x', 'y', 'i', 'j', 'n', 'c', 's', 'df', 'a', 'b', 'p', 'm', 'v', 'd', 'o',
]);
function solutionIdentifiers(solution) {
  const ids = new Set();
  for (const m of String(solution || '').matchAll(/[A-Za-z_][A-Za-z0-9_]{2,}/g)) {
    const t = m[0].toLowerCase();
    if (!COMMON_IDENT.has(t)) ids.add(t);
  }
  return ids;
}

// german(text_cases) 세트 — 정답은 grader.answers 문자열들. starter/hints에 정답이 단어 경계로
// 등장하면 계층1 위반 (2026-07-15). 짧은 정답("an")의 부분 문자열 오탐을 경계로 차단한다.
function auditGermanProblem(p) {
  const findings = [];
  const answers = ((p.grader && p.grader.answers) || []).filter((a) => typeof a === 'string' && a.trim());
  const norm = (s) => String(s || '').normalize('NFC').replace(/[„“”«»‚‘’‹›]/g, '"').replace(/\s+/g, ' ').trim();
  const contains = (haystack, answer) => {
    const h = norm(haystack);
    const a = norm(answer).replace(/[.!?]+$/, '').trim();
    if (!h || !a) return false;
    const esc = a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(?<![A-Za-zÄÖÜäöüß])${esc}(?![A-Za-zÄÖÜäöüß])`).test(h);
  };
  const hints = Array.isArray(p.hints) ? p.hints.join(' ⎯ ') : '';
  for (const answer of answers) {
    if (contains(p.starter, answer)) {
      findings.push({ layer: 1, kind: 'starter-정답', detail: `starter에 정답 등장: ${answer.slice(0, 40)}` });
    }
    if (contains(hints, answer)) {
      findings.push({ layer: 1, kind: 'hints-정답', detail: `힌트에 정답 등장: ${answer.slice(0, 40)}` });
    }
  }
  return findings;
}

// ── 검사 ──────────────────────────────────────────────────────────────────────
function auditProblem(p, lang, seedIdents) {
  if (lang === 'german') return auditGermanProblem(p);
  const findings = [];
  const solution = p.solution_sql || p.solution || '';
  const starter = p.starter || '';
  const prompt = p.prompt || '';
  const hints = Array.isArray(p.hints) ? p.hints.join(' ⎯ ') : '';
  const tokenDef = langTokens(lang);

  // 계층1 — starter ≈ solution (완성 정답 프리필)
  if (solution && starter) {
    const a = stripWs(starter).toLowerCase();
    const b = stripWs(solution).toLowerCase();
    if (a && b && (a === b || (a.length > 20 && (a.includes(b) || b.includes(a))))) {
      findings.push({ layer: 1, kind: 'starter≈solution', detail: 'starter가 정답과 사실상 동일' });
    }
  }

  // 계층2p — prompt에 정답 함수/연산자명 (전 난이도 위반 — 2026-07-06 차등 철회)
  if (prompt) {
    const hit = tokensPresent(prompt, tokenDef);
    if (hit.length) {
      findings.push({ layer: '2p', kind: 'prompt-함수명', detail: hit.join(', ') });
    }
  }

  // 계층2s — starter 주석에 함수·문법 토큰 (전 난이도)
  const comments = extractComments(starter, lang);
  if (comments) {
    const hit = tokensPresent(comments, tokenDef);
    if (hit.length) {
      findings.push({ layer: '2s', kind: 'starter주석-함수명', detail: hit.join(', ') });
    }
  }

  // 계층3 — hints에 정답 재료 (함수토큰 또는 이 문제 고유 식별자)
  if (hints) {
    const fnHit = tokensPresent(hints, tokenDef);
    // 이 문제 고유 식별자(컬럼/변수)가 힌트에 등장 — 규약: 이 문제 변수 사용 금지
    const identHit = [];
    const problemIdents = new Set([...solutionIdentifiers(solution), ...seedIdents]);
    const hlow = hints.toLowerCase();
    for (const id of problemIdents) {
      const re = new RegExp(`(?<![A-Za-z0-9_])${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z0-9_])`, 'i');
      if (re.test(hlow)) identHit.push(id);
    }
    // 함수토큰 2개+ 또는 (함수토큰 1개+ AND 고유식별자 1개+) 또는 고유식별자 2개+ → 위반
    const strong = fnHit.length >= 2 || (fnHit.length >= 1 && identHit.length >= 1) || identHit.length >= 2;
    if (strong) {
      const parts = [];
      if (fnHit.length) parts.push(`함수:${fnHit.join('/')}`);
      if (identHit.length) parts.push(`이문제변수:${identHit.slice(0, 5).join('/')}`);
      findings.push({ layer: 3, kind: 'hints-정답재료', detail: parts.join(' · ') });
    }
  }

  return findings;
}

// seed_sql에서 컬럼명 추출 (SQL 세트) — 이 문제 고유 식별자 후보
function seedColumns(seedSql) {
  const cols = new Set();
  for (const m of String(seedSql || '').matchAll(/CREATE\s+TABLE\s+(\w+)\s*\(([^;]*?)\)\s*;/gis)) {
    cols.add(m[1].toLowerCase());
    for (const colDef of m[2].split(',')) {
      const name = colDef.trim().split(/\s+/)[0];
      if (name && /^[A-Za-z_]\w*$/.test(name)) cols.add(name.toLowerCase());
    }
  }
  for (const c of COMMON_IDENT) cols.delete(c);
  return cols;
}

function run() {
  let files = [];
  for (const sub of ['postgres', 'sql', 'python', 'r', 'german']) {
    const dir = path.join(PROBLEMS, sub);
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir)) {
      if (f.endsWith('.json')) files.push(path.join(dir, f));
    }
  }
  if (ONLY) files = files.filter((f) => f.includes(ONLY));

  const report = [];
  let totalFindings = 0;
  let gateFindings = 0; // 계층1·2 (STRICT면 3도 포함)

  for (const file of files.sort()) {
    let data;
    try {
      data = JSON.parse(fs.readFileSync(file, 'utf-8'));
    } catch (e) {
      report.push({ file: path.relative(ROOT, file), error: `JSON 파싱 실패: ${e.message}` });
      gateFindings += 1;
      continue;
    }
    const lang = (data.lang || data.dialect || '').toLowerCase();
    const seedIdents = seedColumns(data.seed_sql);
    for (const p of data.problems || []) {
      const findings = auditProblem(p, lang, seedIdents);
      for (const f of findings) {
        totalFindings += 1;
        const isGate = f.layer === 1 || f.layer === '2p' || f.layer === '2s' || (STRICT && f.layer === 3);
        if (isGate) gateFindings += 1;
        report.push({
          file: path.relative(ROOT, file),
          id: p.id,
          level: p.level,
          layer: f.layer,
          kind: f.kind,
          detail: f.detail,
          gate: isGate,
        });
      }
    }
  }

  if (AS_JSON) {
    process.stdout.write(JSON.stringify({ totalFindings, gateFindings, findings: report }, null, 2) + '\n');
  } else {
    const byFile = {};
    for (const r of report) (byFile[r.file] = byFile[r.file] || []).push(r);
    for (const [file, items] of Object.entries(byFile)) {
      process.stdout.write(`\n### ${file}\n`);
      for (const it of items) {
        if (it.error) { process.stdout.write(`  ✗ ${it.error}\n`); continue; }
        const mark = it.gate ? '⛔' : '⚠️ ';
        process.stdout.write(`  ${mark} [계층${it.layer}] ${it.id} (${it.level}) — ${it.kind}: ${it.detail}\n`);
      }
    }
    process.stdout.write(
      `\n── 요약: 총 ${totalFindings}건 (게이트 ${gateFindings}건 = 계층1·2${STRICT ? '·3' : ''}, ` +
      `경고 ${totalFindings - gateFindings}건) · 검사 파일 ${files.length}개\n`
    );
    if (DRY_RUN) process.stdout.write('   (--dry-run: exit 0)\n');
  }

  if (DRY_RUN) return 0;
  return gateFindings > 0 ? 1 : 0;
}

process.exit(run());
