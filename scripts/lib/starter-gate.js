'use strict';
// starter-gate — starter(학습자가 채울 칸)에 정답이 미리 적혔는지 기계 판정.
//
// 배경: b4e8f40에서 14세트 76문제의 정답 프리필을 손으로 걷어냈지만, 게이트가 없어
// 이후 세트(wiesbaden-pg-advanced-ops 6/6, wiesbaden-pg-recursive 5/6 등)에서 재발했다.
// 규칙은 검증기와 함께 있어야 재발하지 않는다 — 이 파일이 그 검증기의 단일 원천이다.
// 정책 원문: prompts/generate-problemset.md "스타터 유출 금지" 절.
// 파이썬 미러: scripts/problemset/validate_problem.py (check_starter_leak / check_stub_starter).
// 두 구현은 scripts/problems-audit.js --self-test 의 공유 픽스처로 패리티를 유지한다.
//
// 판정 규칙 (sql/postgres, grader=result_set):
//   ① 빈 starter → 통과
//   ② 정규화(주석·공백·리터럴 \n 제거) 후 solution 전체가 starter에 포함 → 유출
//   ③ placeholder 토큰이 하나도 없고 정규화 유사도 >= 0.88 → 유출
//   (정상 스캐폴드는 유사도 중위 0.81이지만 항상 placeholder를 갖고 있어 ③에 걸리지 않는다)
// 판정 규칙 (python/r, grader=io_cases):
//   ① stub 토큰(..., pass, TODO) 없이 본문이 시그니처+2줄 초과 → 유출 의심
//   ② grader.cases[].expected 리터럴(3자+, 자명값 제외)이 비주석 코드에 그대로 → 유출
//   (결정판은 scripts/problems-verify.js: starter가 채점을 통과하면 무조건 유출)

const PLACEHOLDERS = ['/* ??? */', '???', 'TODO', '____', '...'];
const STUB_TOKENS = ['...', 'pass', 'TODO'];
const TRIVIAL_EXPECTED = new Set([
  '0', '1', '[]', '{}', '()', 'none', 'null', 'true', 'false', "''", '""', 'na', 'c()',
]);
const SIMILARITY_THRESHOLD = 0.88;
const MIN_SOLUTION_NORM_LEN = 20;

function stripSqlComments(text) {
  return String(text || '')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/--[^\n]*/g, ' ');
}

// 리터럴 백슬래시-n(과거 데이터 입력 버그) → 공백, 주석 제거, 소문자, 공백 압축, 끝 세미콜론 제거
function normSql(text) {
  let t = String(text || '');
  t = t.replace(/\\n/g, ' ');
  t = stripSqlComments(t);
  t = t.toLowerCase();
  t = t.replace(/\s+/g, ' ').trim();
  t = t.replace(/;+\s*$/, '').trim();
  return t;
}

// 문자 바이그램 Dice 계수 — difflib.SequenceMatcher.ratio의 JS 대응.
// 두 구현의 절대값은 다를 수 있으나 픽스처 분류 결과(유출/정상)는 동일해야 한다.
function bigramCounts(s) {
  const grams = new Map();
  for (let i = 0; i < s.length - 1; i += 1) {
    const g = s.slice(i, i + 2);
    grams.set(g, (grams.get(g) || 0) + 1);
  }
  return grams;
}

function similarity(a, b) {
  if (!a && !b) return 1;
  if (!a || !b) return 0;
  if (a === b) return 1;
  const ga = bigramCounts(a);
  const gb = bigramCounts(b);
  let overlap = 0;
  let na = 0;
  let nb = 0;
  for (const [g, ca] of ga) {
    overlap += Math.min(ca, gb.get(g) || 0);
    na += ca;
  }
  for (const cb of gb.values()) nb += cb;
  return (2 * overlap) / (na + nb || 1);
}

function hasPlaceholder(rawStarter) {
  const raw = String(rawStarter || '');
  return PLACEHOLDERS.some((t) => raw.includes(t));
}

// sql/postgres: starter에 정답이 미리 적혔는가
function checkStarterLeak(starter, solutionSql) {
  const raw = String(starter || '');
  if (!raw.trim()) return { ok: true };
  const sol = normSql(solutionSql);
  if (!sol) return { ok: true };
  const st = normSql(raw);
  if (sol.length > MIN_SOLUTION_NORM_LEN && st.includes(sol)) {
    return { ok: false, rule: 'containment', reason: 'starter가 solution 전체를 포함 (주석·공백 정규화 후)' };
  }
  if (!hasPlaceholder(raw)) {
    const sim = similarity(st, sol);
    if (sim >= SIMILARITY_THRESHOLD) {
      return {
        ok: false,
        rule: 'prefilled',
        reason: `placeholder 없이 solution과 유사도 ${sim.toFixed(2)} >= ${SIMILARITY_THRESHOLD}`,
      };
    }
  }
  return { ok: true };
}

function nonCommentCode(text) {
  return String(text || '')
    .split(/\r?\n/)
    .map((line) => line.replace(/#.*$/, ''))
    .join('\n');
}

// python/r: starter는 시그니처+목표 주석+stub만 — 본문 코드/expected 리터럴 금지
function checkStubStarter(starter, grader) {
  const raw = String(starter || '');
  if (!raw.trim()) return { ok: true };
  const code = nonCommentCode(raw);
  if (!STUB_TOKENS.some((t) => raw.includes(t))) {
    const lines = code
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && l !== '{' && l !== '}');
    if (lines.length > 3) {
      return { ok: false, rule: 'no-stub', reason: 'stub 토큰(..., pass, TODO) 없이 본문 코드가 김' };
    }
  }
  const cases = grader && Array.isArray(grader.cases) ? grader.cases : [];
  for (const c of cases) {
    const exp = String(c && c.expected != null ? c.expected : '').trim();
    if (exp.length >= 3 && !TRIVIAL_EXPECTED.has(exp.toLowerCase()) && code.includes(exp)) {
      return {
        ok: false,
        rule: 'expected-literal',
        reason: `grader expected 값이 starter 코드에 그대로 있음: ${exp.slice(0, 40)}`,
      };
    }
  }
  return { ok: true };
}

module.exports = {
  PLACEHOLDERS,
  STUB_TOKENS,
  SIMILARITY_THRESHOLD,
  normSql,
  similarity,
  hasPlaceholder,
  checkStarterLeak,
  checkStubStarter,
};
