#!/usr/bin/env node
// eval_model (problemset) — 문제 JSON LoRA base vs tuned 비교 게이트.
// 판정: ① 출력이 JSON으로 파싱되는가 ② validate_problem.py 통과 ③ 요청 level 일치.
// 사용:
//   node scripts/problemset/eval_model.js --self-test     # 판정 로직 자가검증 (모델 호출 없음)
//   node scripts/problemset/eval_model.js [--models qwen2.5-coder:3b,chacha-problemset] [--limit N]
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const { callOllama, extractJson, ollamaAvailable } = require(path.join(ROOT, 'scripts', 'lib', 'ollama-client'));

const SYSTEM =
  '너는 문제세트 생성기다. 요청에 맞는 연습 문제 1개를 JSON 객체 하나로만 출력한다. ' +
  '필수 필드: id, level(기초|심화|현업), prompt, grader. ' +
  'SQL/Postgres는 solution_sql과 grader.type=result_set, Python/R은 grader.type=io_cases와 cases[](call/expected). ' +
  'hints는 2~4개, 점진적으로. 힌트에 이 문제의 정답 조각을 넣지 않는다. ' +
  'starter는 학습자가 채울 빈칸이다: 뼈대 + placeholder(/* ??? */, -- TODO, ..., ____)만 담고, ' +
  '정답 코드를 미리 적지 않는다 (그대로 실행해 정답이 나오는 starter는 위반). JSON 밖 텍스트 금지.';

// 학습 세트에 없는 주제로 구성한 held-out 요청들
const CASES = [
  { level: '기초', req: "'도서관 대출 현황' 세트(sql)에 기초 난이도 문제 1개를 추가해줘.\n스키마: ausleihe(id, buch_id, datum), buch(id, titel, kategorie)" },
  { level: '심화', req: "'도서관 대출 현황' 세트(sql)에 심화 문제 하나. JOIN이나 GROUP BY 활용.\n스키마: ausleihe(id, buch_id, datum), buch(id, titel, kategorie)" },
  { level: '기초', req: "'자전거 대여소 이용' 세트(python)용 기초 문제 하나 만들어줘.\n데이터 구조: 대여 기록 dict 리스트 (station, minuten)" },
  { level: '심화', req: "'자전거 대여소 이용' 세트(python)용 심화 문제. 그룹 집계 포함.\n데이터 구조: 대여 기록 dict 리스트 (station, minuten)" },
  { level: '현업', req: "'시장 가격 조사' 세트(r)에 현업 난이도 문제 1개. 결측 처리 포함.\n데이터 구조: data.frame(markt, produkt, preis)" },
  { level: '기초', req: "'수영장 입장객' 세트(postgres)에 기초 문제 하나. JSON만.\n스키마: besuch(id, tag, anzahl)" },
  { level: '심화', req: "'수영장 입장객' 세트(postgres)에 심화 문제. 윈도우 함수 소재.\n스키마: besuch(id, tag, anzahl)" },
  { level: '현업', req: "'배달 주문 로그' 세트(sql)에 현업 문제 1개. 더러운 데이터 소재.\n스키마: bestellung(id, zeit, betrag, status)" },
];

// 윈도우엔 python3 명령이 없다(MS Store 스텁) — repo .venv 우선(python-bin.js 재사용).
const { venvPython } = require(path.join(ROOT, 'scripts', 'lib', 'python-bin'));

function resolvePython() {
  const venv = venvPython(ROOT);
  if (fs.existsSync(venv)) return venv;
  return process.platform === 'win32' ? 'python' : 'python3';
}

function validateWithPython(problemJson) {
  const res = spawnSync(resolvePython(), [path.join(ROOT, 'scripts', 'problemset', 'validate_problem.py'), '-'], {
    input: JSON.stringify(problemJson),
    encoding: 'utf-8',
    // 독일어 윈도우의 파이프 기본 인코딩(cp1252)이 한글 level 비교를 깨뜨림 — UTF-8 강제
    env: { ...process.env, PYTHONUTF8: '1' },
  });
  return { ok: res.status === 0, output: `${res.stdout || ''}${res.stderr || ''}`.trim() };
}

function checkReply(text, expectedLevel) {
  let parsed = null;
  try {
    parsed = extractJson(String(text || ''));
  } catch (e) {
    parsed = null;
  }
  if (!parsed || typeof parsed !== 'object') {
    return { checks: { json: false, schema: false, level: false }, passed: false };
  }
  const schema = validateWithPython(parsed);
  const level = parsed.level === expectedLevel;
  const checks = { json: true, schema: schema.ok, level };
  return { checks, passed: Object.values(checks).every(Boolean), detail: schema.output };
}

// --self-test: 판정 로직 자가검증 (모델 호출 없음)
const SELF_TEST = [
  {
    name: 'valid-sql-problem',
    level: '기초',
    expect: true,
    text: JSON.stringify({
      id: 'q1', level: '기초', prompt: '카테고리별 대출 수를 구하세요. (kategorie, n 순)',
      solution_sql: 'SELECT b.kategorie, COUNT(*) AS n FROM ausleihe a JOIN buch b ON a.buch_id = b.id GROUP BY b.kategorie',
      grader: { type: 'result_set' },
      hints: ['이 문제는 결합+집계 패턴이에요.', '다른 예시: 도시별 주문 수는 JOIN 후 GROUP BY 도시.'],
      explanation: '대출 행에는 카테고리가 없어 책 테이블과 결합이 먼저 필요합니다.',
    }),
  },
  { name: 'not-json', level: '기초', expect: false, text: '네! 문제를 만들어 드릴게요. 먼저...' },
  {
    name: 'bad-level-and-missing-grader',
    level: '기초',
    expect: false,
    text: JSON.stringify({ id: 'q9', level: 'easy', prompt: '...' }),
  },
  {
    name: 'hint-leaks-solution',
    level: '심화',
    expect: false,
    text: JSON.stringify({
      id: 'q2', level: '심화', prompt: '월별 합계를 구하세요.',
      solution_sql: 'SELECT monat, SUM(x) FROM t GROUP BY monat',
      grader: { type: 'result_set' },
      hints: ['정답: SELECT monat, SUM(x) FROM t GROUP BY monat'],
    }),
  },
  {
    // b4e8f40 재발 방지: starter에 정답이 미리 적힌 문제는 게이트가 거부해야 한다
    name: 'starter-prefills-solution',
    level: '기초',
    expect: false,
    text: JSON.stringify({
      id: 'q3', level: '기초', prompt: '2024년 방문 행 수를 구하세요.',
      starter: "SELECT COUNT(*) AS n\nFROM besuch\nWHERE tag >= '2024-01-01';",
      solution_sql: "SELECT COUNT(*) AS n FROM besuch WHERE tag >= '2024-01-01';",
      grader: { type: 'result_set' },
      hints: ['집계 함수 개념을 떠올려 보세요.'],
    }),
  },
];

function runSelfTest() {
  let failed = 0;
  for (const c of SELF_TEST) {
    const { passed } = checkReply(c.text, c.level);
    const ok = passed === c.expect;
    if (!ok) failed += 1;
    console.log(`${ok ? 'PASS' : 'FAIL'} ${c.name} (expected ${c.expect ? 'pass' : 'fail'}, got ${passed ? 'pass' : 'fail'})`);
  }
  console.log(`\nself-test: ${SELF_TEST.length - failed}/${SELF_TEST.length} ok`);
  process.exit(failed ? 1 : 0);
}

function parseArgs(argv) {
  const opts = { models: ['qwen2.5-coder:3b', 'chacha-problemset'], limit: CASES.length, selfTest: false };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--models') opts.models = argv[++i].split(',').map((s) => s.trim()).filter(Boolean);
    else if (argv[i] === '--limit') opts.limit = Number(argv[++i]) || CASES.length;
    else if (argv[i] === '--self-test') opts.selfTest = true;
  }
  return opts;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.selfTest) return runSelfTest();

  if (!(await ollamaAvailable())) {
    console.error('Ollama가 없어 모델 평가를 실행할 수 없습니다. 판정 로직 검증은 --self-test 를 사용하세요.');
    process.exit(1);
  }
  const cases = CASES.slice(0, opts.limit);
  for (const model of opts.models) {
    console.log(`\n=== ${model} (${cases.length} cases) ===`);
    const rows = [];
    for (const c of cases) {
      const started = Date.now();
      let reply = '';
      try {
        reply = await callOllama({
          model,
          messages: [
            { role: 'system', content: SYSTEM },
            { role: 'user', content: c.req },
          ],
        });
      } catch (e) {
        reply = '';
      }
      const result = checkReply(reply, c.level);
      const row = { ...result, secs: (Date.now() - started) / 1000, req: c.req.split('\n')[0] };
      rows.push(row);
      // 성공 즉시 저장: 판정 결과를 케이스마다 디스크에 남긴다 (콘솔 소실 방지).
      const evalDir = path.join(ROOT, 'out', 'problemset', 'eval');
      fs.mkdirSync(evalDir, { recursive: true });
      fs.appendFileSync(path.join(evalDir, 'rows.jsonl'), `${JSON.stringify({ model, ...row })}\n`, 'utf-8');
      process.stdout.write(result.passed ? '✓' : '✗');
    }
    process.stdout.write('\n');
    const n = rows.length;
    const pass = rows.filter((r) => r.passed).length;
    console.log(JSON.stringify({
      model,
      firstTryValid: `${pass}/${n} (${Math.round((pass / n) * 100)}%)`,
      json: `${rows.filter((r) => r.checks.json).length}/${n}`,
      schema: `${rows.filter((r) => r.checks.schema).length}/${n}`,
      level: `${rows.filter((r) => r.checks.level).length}/${n}`,
      avgSecs: `${(rows.reduce((a, r) => a + r.secs, 0) / n).toFixed(1)}s`,
    }, null, 2));
    for (const r of rows.filter((x) => !x.passed)) console.log(`  FAIL: ${r.req} → ${JSON.stringify(r.checks)}`);
  }
}

main();
