#!/usr/bin/env node
// chacha-office — 로컬 AI 문서 생성 CLI.
// 사용: npm run chacha:office -- "3월 매출 요약 엑셀 만들어줘"
// 플래그: --type docx|xlsx|pptx|design, --model <ollama모델>, --out <경로>, --dry-run
'use strict';

const path = require('node:path');
const fs = require('node:fs');

const ROOT = path.resolve(__dirname, '..');

// server.js와 동일하게 .env를 읽는다 (AI_OFFICE_MODEL 등). 기존 환경변수가 우선.
(function loadEnvFile(file) {
  if (!fs.existsSync(file)) return;
  for (const raw of fs.readFileSync(file, 'utf-8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const clean = line.startsWith('export ') ? line.slice(7).trim() : line;
    const eq = clean.indexOf('=');
    if (eq <= 0) continue;
    const key = clean.slice(0, eq).trim();
    let value = clean.slice(eq + 1).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (process.env[key] == null) process.env[key] = value;
  }
})(path.join(ROOT, '.env'));

const { ollamaAvailable } = require('./lib/ollama-client');
const { runOfficePipeline, detectDocType, detectLang, buildOfficeMessages, DEFAULT_MODEL } = require('./lib/office-pipeline');

function parseArgs(argv) {
  const opts = { request: '', type: null, lang: null, model: DEFAULT_MODEL, out: null, dryRun: false };
  const rest = [];
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--type') opts.type = argv[++i];
    else if (arg === '--lang') opts.lang = argv[++i];
    else if (arg === '--model') opts.model = argv[++i];
    else if (arg === '--out') opts.out = argv[++i];
    else if (arg === '--dry-run') opts.dryRun = true;
    else rest.push(arg);
  }
  if (opts.lang && !['ko', 'de', 'en'].includes(opts.lang)) {
    console.error(`--lang은 ko|de|en 중 하나여야 합니다 (받은 값: ${opts.lang})`);
    process.exit(1);
  }
  opts.request = rest.join(' ').trim();
  return opts;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (!opts.request) {
    console.error('사용법: npm run chacha:office -- "요청 문장" [--type docx|xlsx|pptx|design] [--lang ko|de|en] [--model m] [--dry-run]');
    process.exit(1);
  }

  const docType = opts.type || detectDocType(opts.request);
  if (opts.dryRun) {
    if (!docType) {
      console.error('문서 타입 감지 실패. --type 으로 지정하세요.');
      process.exit(2);
    }
    const messages = buildOfficeMessages(ROOT, docType, opts.request, opts.lang);
    console.log(`# docType: ${docType}, lang: ${opts.lang || detectLang(opts.request)} (auto), model: ${opts.model}`);
    for (const m of messages) console.log(`\n--- ${m.role} ---\n${m.content}`);
    return;
  }

  const status = await ollamaAvailable();
  if (!status.available) {
    console.error(`Ollama에 연결할 수 없습니다 (${status.error || 'unknown'}). 'ollama serve' 실행 여부를 확인하세요.`);
    process.exit(1);
  }

  const started = Date.now();
  const result = await runOfficePipeline({
    root: ROOT,
    request: opts.request,
    type: opts.type,
    lang: opts.lang,
    model: opts.model,
    outDir: opts.out ? path.resolve(opts.out) : null,
    onProgress: ({ stage, docType: t, attempt }) => {
      const label = { model: 'AI 스펙 생성', repair: 'JSON 수리 재시도', build: '파일 빌드' }[stage] || stage;
      console.log(`· [${t}] ${label} (시도 ${attempt})`);
    },
  });

  const secs = ((Date.now() - started) / 1000).toFixed(1);
  if (result.ok) {
    console.log(`✓ 완료 (${secs}s, 시도 ${result.attempts}회)`);
    console.log(`  파일: ${result.outputPath}`);
    console.log(`  스펙: ${result.specPath}`);
    if (result.warnings.length) console.log(`  ⚠ ${result.warnings.join(' | ')}`);
  } else {
    console.error(`✗ 실패 (${secs}s)`);
    for (const err of result.errors || []) console.error(`  - ${err}`);
    if (result.specPath) console.error(`  불량 스펙 보존: ${result.specPath}`);
    process.exit(2);
  }
}

main().catch((e) => {
  console.error(`오류: ${e.message || e}`);
  process.exit(1);
});
