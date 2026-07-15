#!/usr/bin/env node
'use strict';

// Q3/R1 트립와이어 (2026-07-15): 실행기록 표에 "배포 판정"이 있는데 val loss가 미회수이거나
// 매칭 finetune/runs/*.json이 없으면 실패. v6 붕괴(게이트 4.83 ✅ 통과 후 실사용 붕괴, loss 미회수라
// 사전 진단 불가)의 재발을 막는다 — "신규 행은 loss 없이는 판정 기입 불가"(CLAUDE.md 규율 8).
// 배포 금지/철회/과적합 표기 행은 살아있는 배포 주장이 아니라 면제.
//
// 사용: node scripts/chacha-ft-verdict-guard.js         # 위반 있으면 exit 1
//       node scripts/chacha-ft-verdict-guard.js --warn  # 보고만(exit 0)

const fs = require('node:fs');
const path = require('node:path');
const { parseExecTable, checkRows, validateRunRecord } = require('./lib/ft-verdict');

const ROOT = path.resolve(__dirname, '..');
const warnOnly = process.argv.includes('--warn');

function loadRuns() {
  const dir = path.join(ROOT, 'finetune', 'runs');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => {
    try { return { file: f, obj: JSON.parse(fs.readFileSync(path.join(dir, f), 'utf-8')) }; }
    catch (e) { return { file: f, obj: null, parseError: String(e.message || e) }; }
  });
}

function main() {
  const mdPath = path.join(ROOT, 'docs', 'chacha-finetune.md');
  if (!fs.existsSync(mdPath)) { console.error('docs/chacha-finetune.md 없음'); process.exit(1); }
  const rows = parseExecTable(fs.readFileSync(mdPath, 'utf-8'));
  const tableViolations = checkRows(rows);

  const runs = loadRuns();
  const runErrors = [];
  for (const r of runs) {
    if (!r.obj) { runErrors.push(`${r.file}: JSON 파싱 실패 (${r.parseError})`); continue; }
    const errs = validateRunRecord(r.obj);
    if (errs.length) runErrors.push(`${r.file}: ${errs.join(' · ')}`);
  }

  console.log(`# FT 판정 트립와이어`);
  console.log(`실행기록 행: ${rows.length} · finetune/runs/*.json: ${runs.length}`);
  if (!tableViolations.length && !runErrors.length) {
    console.log('OK — 배포 판정 행 모두 loss 회수됨(또는 배포 금지 표기), runs 스키마 유효.');
    process.exit(0);
  }
  for (const v of tableViolations) console.log(`✗ [표] ${v.date} · ${v.dataset}: ${v.reason} (val loss="${v.valLoss}")`);
  for (const e of runErrors) console.log(`✗ [runs] ${e}`);
  console.log(`위반 ${tableViolations.length + runErrors.length}건. 해소: val loss 회수(노트북 회수 셀→finetune/runs/) 또는 배포 금지/철회 표기.`);
  process.exit(warnOnly ? 0 : 1);
}

main();
