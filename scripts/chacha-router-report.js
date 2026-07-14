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

// nearest-rank 백분위. cache_hit/local_answer의 latencyMs:0이 분포를 왜곡하므로
// 호출부에서 route_success 서브셋만 넘긴다 (avg는 연속성 위해 전체 기준 유지).
function percentile(values, p) {
  const nums = values.filter((value) => Number.isFinite(Number(value))).map(Number).sort((a, b) => a - b);
  if (!nums.length) return null;
  const rank = Math.max(1, Math.ceil((p / 100) * nums.length));
  return nums[rank - 1];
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

// 실제 모델 호출 성공 건만의 분포 — "느리다"를 백분위로 말하기 위한 지표 (2026-07-14).
const successes = records.filter((record) => record.event === 'route_success');
console.log(`- p50/p95 latency ms (route_success n=${successes.length}): ${percentile(successes.map((r) => r.latencyMs), 50) ?? '-'} / ${percentile(successes.map((r) => r.latencyMs), 95) ?? '-'}`);
const ttfts = successes.map((r) => r.ttftMs).filter((v) => Number.isFinite(Number(v)));
console.log(`- p50/p95 ttft ms (route_success n=${ttfts.length}): ${percentile(ttfts, 50) ?? '-'} / ${percentile(ttfts, 95) ?? '-'}`);

// D5 제로콜 응답률(2026-07-14, 감사 F16 후속): 가장 빠른 응답은 모델을 아예 안 부르는 응답 —
// 캐시 히트·로컬 힌트가 처리한 비율. 이 수치를 올리는 것(로컬 힌트 커버리지 확장 —
// chacha:promote 루프)이 하드웨어 업그레이드 없이 체감을 올리는 유일한 공짜 경로다.
const answered = records.filter((record) => ['cache_hit', 'local_answer', 'route_success'].includes(record.event));
const zeroCall = answered.filter((record) => record.event !== 'route_success');
const zeroRate = answered.length ? Math.round((zeroCall.length / answered.length) * 1000) / 10 : null;
console.log(`- zero-call answer rate: ${zeroRate == null ? '-' : `${zeroRate}%`} (cache_hit+local_answer ${zeroCall.length} / 답변 ${answered.length}) — 올리는 법: 로컬 힌트 승격(chacha:promote)`);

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
