#!/usr/bin/env node
'use strict';

// Chacha Office 브라우저 E2E (모델-프리 경로만) — npm run office:e2e
// 실서버(node server.js)를 임시 포트로 띄우고 Playwright Chromium으로 /hub Office 탭을
// 실클릭한다: 예시 빌드→미리보기 iframe · 보관함 목록 · 컴포저 [예시→빌드] 완주.
// 컨테이너 전용 도구(사전 설치 Chromium) — playwright가 없으면 SKIP(exit 2)로 정직 종료.
// 기본 회귀망(규율 4)에는 넣지 않는다: 기기마다 브라우저 유무가 달라 red 소음이 된다.

const path = require('node:path');
const { spawn } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const PORT = 3000 + Math.floor(Math.random() * 3000);
const BASE = `http://127.0.0.1:${PORT}`;

function resolvePlaywright() {
  const candidates = ['playwright', '/opt/node22/lib/node_modules/playwright'];
  for (const cand of candidates) {
    try { return require(cand); } catch { /* 다음 후보 */ }
  }
  return null;
}

async function waitForServer(url, tries = 40) {
  for (let i = 0; i < tries; i += 1) {
    try {
      const r = await fetch(url);
      if (r.ok) return true;
    } catch { /* 아직 */ }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return false;
}

async function main() {
  const pw = resolvePlaywright();
  if (!pw || !pw.chromium) {
    console.log('SKIP — playwright 모듈 없음 (컨테이너 전용 E2E). 로직 검증은 office:compose:test·office:smoke로.');
    process.exit(2);
  }
  const server = spawn(process.execPath, ['server.js'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(PORT) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let serverLog = '';
  server.stdout.on('data', (d) => { serverLog += d; });
  server.stderr.on('data', (d) => { serverLog += d; });
  const cleanup = () => { try { server.kill(); } catch { /* 이미 종료 */ } };
  process.on('exit', cleanup);

  const failures = [];
  const check = (name, cond, detail = '') => {
    console.log(`${cond ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`);
    if (!cond) failures.push(name);
  };

  try {
    if (!(await waitForServer(`${BASE}/api/ai/status`))) {
      console.error(`서버 기동 실패:\n${serverLog.slice(-800)}`);
      process.exit(1);
    }
    const browser = await pw.chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    page.setDefaultTimeout(20000);

    // 1) 허브 로드 → Office 탭
    await page.goto(`${BASE}/hub`, { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: /📄 Office/ }).click();
    const toolButtons = page.locator('.chacha-card > div > button');
    await toolButtons.first().waitFor();
    check('Office 도구 8종 렌더', (await toolButtons.count()) >= 8, `${await toolButtons.count()}개`);

    // 2) 문서 탭 — 예시 빌드(pdf: 이번에 고친 경로) → 미리보기 iframe
    await page.getByRole('button', { name: '📄 문서' }).click();
    await page.locator('select').first().selectOption('pdf');
    await page.getByRole('button', { name: /Beispiel bauen/ }).click();
    await page.locator('.office-preview').first().waitFor();
    const srcdoc = await page.locator('iframe.office-preview').first().getAttribute('srcdoc');
    check('예시(pdf) 빌드 → 미리보기 iframe', Boolean(srcdoc && srcdoc.length > 200), `srcdoc ${srcdoc ? srcdoc.length : 0}자`);
    check('생성 완료 배너', await page.locator('.result-banner.pass').first().isVisible());

    // 3) 보관함 — 방금 빌드한 파일이 목록에
    await page.getByRole('button', { name: '📁 보관함' }).click();
    await page.locator('.office-data-table tbody tr').first().waitFor();
    const rows = await page.locator('.office-data-table tbody tr').count();
    check('보관함 목록', rows >= 1, `${rows}행`);

    // 4) 컴포저 — [예시 → 빌드] 체인 완주 (모델콜 0)
    await page.getByRole('button', { name: '🧩 자동완성' }).click();
    await page.locator('.office-compose-grid select').first().selectOption('example');
    await page.locator('.office-compose-grid select').nth(1).selectOption('docx');
    await page.getByRole('button', { name: /자동완성 실행/ }).click();
    await page.locator('.office-step-ok').first().waitFor();
    await page.getByText('✓ 완성').waitFor();
    check('컴포저 [예시→빌드] 완주', true);
    check('컴포저 다운로드 버튼', await page.getByRole('link', { name: /다운로드/ }).first().isVisible());

    const shot = path.join(ROOT, 'out', 'office-e2e.png');
    await page.screenshot({ path: shot, fullPage: true });
    console.log(`스크린샷: ${path.relative(ROOT, shot)}`);
    await browser.close();
  } catch (e) {
    console.error(`✗ E2E 실패: ${e.message}`);
    console.error(serverLog.slice(-500));
    failures.push('exception');
  } finally {
    cleanup();
  }
  if (failures.length) {
    console.error(`\n실패 ${failures.length}건: ${failures.join(', ')}`);
    process.exit(1);
  }
  console.log('\n전부 통과 — Chacha Office E2E (모델-프리 경로)');
}

main();
