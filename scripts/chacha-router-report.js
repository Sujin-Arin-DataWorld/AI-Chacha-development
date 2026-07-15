#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { percentile, pcts, groupBy, failReason, zeroCallRate } = require('./lib/router-metrics');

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

// percentile/pcts/groupBy/failReason/zeroCallRate는 ./lib/router-metrics로 이관(S5 벤치와 공유).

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
// route_success 중 latencyMs>0만: 계측 누락(null)·0을 섞지 않는다.
const successes = records.filter((record) => record.event === 'route_success');
const succOk = successes.filter((r) => Number(r.latencyMs) > 0);
const fmt = (label, s) => `- ${label}: n=${s.n} · p50 ${s.p50 ?? '-'} · p90 ${s.p90 ?? '-'} · p95 ${s.p95 ?? '-'}`;

console.log('\n## Latency percentiles (route_success only, latencyMs>0)');
console.log(fmt('latency ms · overall', pcts(succOk.map((r) => r.latencyMs))));
console.log(fmt('ttft ms · overall', pcts(succOk.map((r) => r.ttftMs))));

// S4 확장(2026-07-15): provider 분할 — 단일 p50/p95는 로컬 9B와 원격 nemotron을 섞어
// "누가 느린가"를 숨긴다. mode 분할은 표본이 얇아 n<5는 "표본부족"으로 억제한다(수치 조작 금지).
console.log('\n### latency by provider');
for (const [prov, rows] of [...groupBy(succOk, (r) => r.provider || '(none)')].sort((a, b) => b[1].length - a[1].length)) {
  console.log(fmt(prov, pcts(rows.map((r) => r.latencyMs))));
}
console.log('\n### latency by mode (n≥5, else 표본부족)');
for (const [mode, rows] of [...groupBy(succOk, (r) => r.mode || '(none)')].sort((a, b) => b[1].length - a[1].length)) {
  const s = pcts(rows.map((r) => r.latencyMs));
  console.log(s.n >= 5 ? fmt(mode, s) : `- ${mode}: n=${s.n} (표본부족 — 억제)`);
}

// route_failed 진단: 실패율 + 상위 사유. context_size_exceeded 건수는 S2(num_ctx) 튜닝의
// 직접 KPI다 — 4096 기본에서 긴 코치 프롬프트가 초과 거부되던 실측(logs/router.jsonl)을 잡는다.
const failed = records.filter((r) => r.event === 'route_failed');
const terminal = records.filter((r) => ['route_success', 'route_failed'].includes(r.event));
const failRate = terminal.length ? Math.round((failed.length / terminal.length) * 1000) / 10 : null;
console.log('\n## Route failures');
console.log(`- route_failed rate: ${failRate == null ? '-' : `${failRate}%`} (${failed.length}/${terminal.length} 종단 route 시도)`);
for (const [reason, count] of countBy(failed.map((r) => ({ reason: failReason(r.error) })), 'reason')) {
  console.log(`- ${reason}: ${count}${reason === 'context_size_exceeded' ? '  ← S2 num_ctx 튜닝 KPI' : ''}`);
}

// D5 제로콜 응답률(2026-07-14, 감사 F16 후속): 가장 빠른 응답은 모델을 아예 안 부르는 응답 —
// 캐시 히트·로컬 힌트가 처리한 비율. 이 수치를 올리는 것(로컬 힌트 커버리지 확장 —
// chacha:promote 루프)이 하드웨어 업그레이드 없이 체감을 올리는 유일한 공짜 경로다.
const zc = zeroCallRate(records);
console.log(`\n- zero-call answer rate: ${zc.rate == null ? '-' : `${zc.rate}%`} (cache_hit+local_answer ${zc.zero} / 답변 ${zc.answered}) — 올리는 법: 로컬 힌트 승격(chacha:promote)`);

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
