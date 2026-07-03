#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const logFile = process.argv[2] ? path.resolve(process.argv[2]) : path.join(ROOT, 'logs', 'router.jsonl');

function readJsonl(file) {
  if (!fs.existsSync(file)) return [];
  return fs
    .readFileSync(file, 'utf-8')
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      try {
        return JSON.parse(line);
      } catch (e) {
        return null;
      }
    })
    .filter(Boolean);
}

function avg(values) {
  const nums = values.filter((value) => Number.isFinite(Number(value))).map(Number);
  if (!nums.length) return null;
  return nums.reduce((sum, value) => sum + value, 0) / nums.length;
}

function countBy(records, key) {
  const out = new Map();
  for (const record of records) {
    const value = record[key] || '(empty)';
    out.set(value, (out.get(value) || 0) + 1);
  }
  return [...out.entries()].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])));
}

const records = readJsonl(logFile);
console.log(`# Chacha Router Report`);
console.log(`log: ${path.relative(ROOT, logFile)}`);
console.log(`records: ${records.length}`);

if (!records.length) process.exit(0);

console.log('\n## Provider Counts');
for (const [provider, count] of countBy(records, 'provider')) {
  console.log(`- ${provider}: ${count}`);
}

console.log('\n## Event Counts');
for (const [event, count] of countBy(records, 'event')) {
  console.log(`- ${event}: ${count}`);
}

const nvidia = records.filter((record) => record.provider === 'nvidia');
const fallback = records.filter((record) => record.fallback);
console.log('\n## Cost Signals');
console.log(`- nvidia calls/routes: ${nvidia.length}`);
console.log(`- fallback routes: ${fallback.length}`);
console.log(`- avg confidence: ${avg(records.map((record) => record.confidence))?.toFixed(2) || '-'}`);
console.log(`- avg latency ms: ${avg(records.map((record) => record.latencyMs))?.toFixed(0) || '-'}`);

const keywords = new Map();
for (const record of records) {
  for (const keyword of record.matchedKeywords || []) {
    keywords.set(keyword, (keywords.get(keyword) || 0) + 1);
  }
}
console.log('\n## Matched Keywords');
for (const [keyword, count] of [...keywords.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12)) {
  console.log(`- ${keyword}: ${count}`);
}
