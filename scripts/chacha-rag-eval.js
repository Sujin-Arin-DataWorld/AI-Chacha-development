#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { evaluateAnswer, renderLocalHint } = require('./lib/chacha-knowledge');

const ROOT = path.join(__dirname, '..');
const evalFile = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.join(ROOT, 'eval', 'chacha_rag_eval.json');

if (!fs.existsSync(evalFile)) {
  console.error(`eval file not found: ${evalFile}`);
  process.exit(1);
}

const cases = JSON.parse(fs.readFileSync(evalFile, 'utf-8'));
if (!Array.isArray(cases)) {
  console.error('eval file must be a JSON array');
  process.exit(1);
}

const results = cases.map((rule) => {
  const answer = renderLocalHint(ROOT, { question: rule.question }, { deAssist: 'compact' }) || '';
  return {
    ...evaluateAnswer(answer, rule),
    question: rule.question,
    answer,
  };
});

for (const result of results) {
  const status = result.passed ? 'PASS' : 'FAIL';
  console.log(`${status} ${result.id}: ${result.score}/${result.maxScore} (${result.words} words)`);
  if (!result.passed) {
    console.log(`  question: ${result.question}`);
    console.log(`  leaks: ${result.leakHits.join(', ') || '-'}`);
    console.log(`  answer: ${result.answer}`);
  }
}

const passed = results.filter((r) => r.passed).length;
console.log(`\n${passed}/${results.length} local Chacha eval cases passed.`);
if (passed !== results.length) process.exit(1);
