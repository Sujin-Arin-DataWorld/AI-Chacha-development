#!/usr/bin/env node
'use strict';

// P4 프롬프트 다이어트 실측 검증 — 캡처 스텁(가짜 Ollama)이 서버가 실제로 보낸 user 프롬프트를
// 받아, 모드별 주입표(prompt-profile.js)가 런타임에 지켜지는지 센티널 문자열로 단언한다.
// 실행: node scripts/tests/prompt-diet-check.js  (모델·네트워크 불필요, 전부 로컬)

const http = require('node:http');
const path = require('node:path');
const { spawn } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const STUB_PORT = 42000 + Math.floor(Math.random() * 2000);
const SERVER_PORT = 3000 + Math.floor(Math.random() * 3000);

const SENTINELS = {
  referenceSolution: 'REFSOL_센티널_9x1',
  graderSummary: 'GRADER_센티널_9x2',
  explanation: 'EXPLAIN_센티널_9x3',
  currentCode: 'CODE_센티널_9x4',
  starter: 'STARTER_센티널_9x5',
  hints: 'HINTS_센티널_9x6',
};

let capturedPrompt = '';
const stub = http.createServer((req, res) => {
  if (req.url === '/api/tags') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ models: [{ name: 'qwen2.5-coder:3b' }] }));
  }
  let raw = '';
  req.on('data', (chunk) => { raw += chunk; });
  req.on('end', () => {
    try {
      const body = JSON.parse(raw);
      const user = (body.messages || []).find((m) => m.role === 'user');
      capturedPrompt = user ? String(user.content) : '';
    } catch { capturedPrompt = ''; }
    res.writeHead(200, { 'Content-Type': 'application/x-ndjson' });
    res.write(`${JSON.stringify({ message: { role: 'assistant', content: '스텁 답 — 캡처 완료 확인용 응답입니다.' } })}\n`);
    res.write(`${JSON.stringify({ done: true })}\n`);
    res.end();
  });
});

async function ask(mode, question) {
  capturedPrompt = '';
  const r = await fetch(`http://127.0.0.1:${SERVER_PORT}/api/ai/help`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      mode,
      question,
      attemptCount: 1,
      problem: {
        setTitle: '테스트 세트',
        lang: 'postgres',
        problemId: `q-${mode}`,
        prompt: '평균을 구하세요',
        starter: `-- ${SENTINELS.starter}`,
        hints: SENTINELS.hints,
        explanation: SENTINELS.explanation,
        referenceSolution: `SELECT '${SENTINELS.referenceSolution}'`,
        graderSummary: SENTINELS.graderSummary,
        currentCode: `SELECT '${SENTINELS.currentCode}'`,
        recentOutput: 'ERROR: column x does not exist',
      },
    }),
  });
  const data = await r.json();
  if (!r.ok || data.local) throw new Error(`help 실패/로컬힌트 가로챔 (mode=${mode}): ${JSON.stringify(data).slice(0, 120)}`);
  if (!capturedPrompt) throw new Error(`프롬프트 캡처 실패 (mode=${mode})`);
  return capturedPrompt;
}

async function waitFor(url, tries = 40) {
  for (let i = 0; i < tries; i += 1) {
    try { const r = await fetch(url); if (r.ok) return true; } catch { /* 아직 */ }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  return false;
}

async function main() {
  await new Promise((resolve) => stub.listen(STUB_PORT, '127.0.0.1', resolve));
  const server = spawn(process.execPath, ['server.js'], {
    cwd: ROOT,
    env: {
      ...process.env,
      PORT: String(SERVER_PORT),
      AI_OLLAMA_BASE_URL: `http://127.0.0.1:${STUB_PORT}`,
      AI_CACHE: 'off', // 모드별 신선 요청 보장
      AI_HEDGE_AFTER_MS: '0',
      AI_API_KEY: '', // 원격 없음 — 스텁 로컬만
    },
    stdio: 'ignore',
  });
  const cleanup = () => { try { server.kill(); } catch { /* */ } stub.close(); };
  process.on('exit', cleanup);
  if (!(await waitFor(`http://127.0.0.1:${SERVER_PORT}/api/ai/status`))) {
    console.error('서버 기동 실패');
    process.exit(1);
  }

  const failures = [];
  const expect = (mode, prompt, field, present) => {
    const has = prompt.includes(SENTINELS[field]);
    const pass = has === present;
    console.log(`${pass ? '✓' : '✗'} ${mode}: ${field} ${present ? '주입' : '미주입'}${pass ? '' : ` — 실제 ${has ? '있음' : '없음'}`}`);
    if (!pass) failures.push(`${mode}.${field}`);
  };

  const hint = await ask('hint', '어디부터 봐야 할까요? 방향만 알려줘');
  expect('hint', hint, 'referenceSolution', false);
  expect('hint', hint, 'graderSummary', false);
  expect('hint', hint, 'explanation', false);
  expect('hint', hint, 'currentCode', false);
  expect('hint', hint, 'starter', true);
  expect('hint', hint, 'hints', true);
  console.log(`  hint 프롬프트 길이: ${hint.length}자`);

  const debug = await ask('debug', '이 코드가 왜 틀렸지?');
  expect('debug', debug, 'referenceSolution', true);
  expect('debug', debug, 'graderSummary', true);
  expect('debug', debug, 'currentCode', true);
  console.log(`  debug 프롬프트 길이: ${debug.length}자 (hint 대비 +${debug.length - hint.length})`);

  const concept = await ask('concept', 'GROUP BY 개념 설명해줘');
  expect('concept', concept, 'referenceSolution', false);
  expect('concept', concept, 'starter', false);
  expect('concept', concept, 'hints', false);
  expect('concept', concept, 'currentCode', false);

  const explain = await ask('explain', '실행계획 읽어줘');
  expect('explain', explain, 'currentCode', true);
  expect('explain', explain, 'referenceSolution', false);

  cleanup();
  if (failures.length) {
    console.error(`\n실패 ${failures.length}건: ${failures.join(', ')}`);
    process.exit(1);
  }
  console.log('\n전부 통과 — P4 모드별 주입표가 런타임에 지켜진다.');
  process.exit(0);
}

main().catch((e) => { console.error(e); process.exit(1); });
