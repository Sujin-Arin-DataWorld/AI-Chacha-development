#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const logFile = path.join(ROOT, 'logs', 'router.jsonl');
const feedbackFile = path.join(ROOT, 'logs', 'router_feedback.jsonl');
const outDir = path.join(ROOT, 'out', 'chacha');
const outFile = path.join(outDir, 'router-dashboard.html');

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

function esc(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function avg(values) {
  const nums = values.map(Number).filter(Number.isFinite);
  if (!nums.length) return null;
  return nums.reduce((sum, value) => sum + value, 0) / nums.length;
}

function pct(part, total) {
  if (!total) return '0.0%';
  return `${((part / total) * 100).toFixed(1)}%`;
}

// percentile/failReason은 ./lib/router-metrics 공유(report·bench와 동일 구현 — 드리프트 방지).
const { percentile, failReason } = require('./lib/router-metrics');

function groupBy(records, fn) {
  const map = new Map();
  for (const record of records) {
    const key = fn(record) || '(empty)';
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(record);
  }
  return [...map.entries()].sort((a, b) => b[1].length - a[1].length || String(a[0]).localeCompare(String(b[0])));
}

function keywordCounts(records) {
  const counts = new Map();
  for (const record of records) {
    for (const keyword of record.matchedKeywords || []) {
      counts.set(keyword, (counts.get(keyword) || 0) + 1);
    }
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

function providerRows(records) {
  const total = records.length;
  return groupBy(records, (r) => r.provider).map(([provider, rows]) => {
    const successes = rows.filter((r) => r.event === 'route_success');
    return {
      provider,
      count: rows.length,
      share: pct(rows.length, total),
      avgLatency: avg(rows.map((r) => r.latencyMs)),
      p50Latency: percentile(successes.map((r) => r.latencyMs), 50),
      p95Latency: percentile(successes.map((r) => r.latencyMs), 95),
      p50Ttft: percentile(successes.map((r) => r.ttftMs), 50),
      avgConfidence: avg(rows.map((r) => r.confidence)),
      fallback: rows.filter((r) => r.fallback).length,
      avgValue: avg(rows.map((r) => r.valueScore)),
    };
  });
}

function feedbackRows(feedback) {
  return groupBy(feedback, (r) => r.provider || r.model).map(([provider, rows]) => ({
    provider,
    count: rows.length,
    avgRating: avg(rows.map((r) => r.rating)),
    helpful: rows.filter((r) => r.helpful === true).length,
    unhelpful: rows.filter((r) => r.helpful === false).length,
  }));
}

const records = readJsonl(logFile);
const feedback = readJsonl(feedbackFile);
const providers = providerRows(records);
const feedbackSummary = feedbackRows(feedback);
const nvidiaCount = records.filter((r) => r.provider === 'nvidia').length;
const fallbackCount = records.filter((r) => r.fallback).length;
const avgLatency = avg(records.map((r) => r.latencyMs));
const routeSuccesses = records.filter((r) => r.event === 'route_success');
const p95Latency = percentile(routeSuccesses.map((r) => r.latencyMs), 95);
// S2 num_ctx 튜닝 KPI: 컨텍스트 초과로 로컬이 거부된 route_failed 건수.
const ctxExceeded = records.filter((r) => r.event === 'route_failed' && failReason(r.error) === 'context_size_exceeded').length;
const avgConfidence = avg(records.map((r) => r.confidence));
const topKeywords = keywordCounts(records).slice(0, 12);
const recent = records.slice(-20).reverse();

fs.mkdirSync(outDir, { recursive: true });
const html = `<!doctype html>
<html lang="ko">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Chacha Router Dashboard</title>
  <style>
    :root { color-scheme: light; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
    body { margin: 0; background: #f6f7f9; color: #1f2937; }
    header { background: #111827; color: white; padding: 24px max(24px, calc((100vw - 1120px) / 2)); }
    main { max-width: 1120px; margin: 0 auto; padding: 24px; }
    h1, h2 { margin: 0 0 12px; letter-spacing: 0; }
    .grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; margin-bottom: 24px; }
    .metric, section { background: white; border: 1px solid #e5e7eb; border-radius: 8px; padding: 16px; }
    .metric b { display: block; font-size: 26px; margin-top: 6px; }
    section { margin-bottom: 18px; overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; font-size: 14px; }
    th, td { padding: 10px 8px; border-bottom: 1px solid #edf0f3; text-align: left; vertical-align: top; }
    th { color: #4b5563; font-weight: 700; }
    .bar { height: 9px; background: #e5e7eb; border-radius: 999px; overflow: hidden; min-width: 80px; }
    .bar > span { display: block; height: 100%; background: #2563eb; }
    .muted { color: #6b7280; }
    @media (max-width: 820px) { .grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
    @media (max-width: 520px) { .grid { grid-template-columns: 1fr; } main { padding: 16px; } }
  </style>
</head>
<body>
  <header>
    <h1>Chacha Router Dashboard</h1>
    <div class="muted">Generated ${esc(new Date().toISOString())} · ${esc(path.relative(ROOT, logFile))}</div>
  </header>
  <main>
    <div class="grid">
      <div class="metric">Routes<b>${records.length}</b></div>
      <div class="metric">NVIDIA Share<b>${pct(nvidiaCount, records.length)}</b></div>
      <div class="metric">Fallbacks<b>${fallbackCount}</b></div>
      <div class="metric">Avg Latency<b>${avgLatency == null ? '-' : `${avgLatency.toFixed(0)}ms`}</b></div>
      <div class="metric">P95 Latency (success)<b>${p95Latency == null ? '-' : `${p95Latency.toFixed(0)}ms`}</b></div>
      <div class="metric">Ctx-exceeded (num_ctx KPI)<b>${ctxExceeded}</b></div>
    </div>
    <section>
      <h2>Provider Mix</h2>
      <table>
        <thead><tr><th>Provider</th><th>Share</th><th>Count</th><th>Avg Latency</th><th>P50/P95 (success)</th><th>P50 TTFT</th><th>Avg Confidence</th><th>Avg Value</th><th>Fallbacks</th></tr></thead>
        <tbody>
          ${providers.map((row) => `<tr>
            <td>${esc(row.provider)}</td>
            <td><div class="bar"><span style="width:${esc(row.share)}"></span></div> ${esc(row.share)}</td>
            <td>${row.count}</td>
            <td>${row.avgLatency == null ? '-' : `${row.avgLatency.toFixed(0)}ms`}</td>
            <td>${row.p50Latency == null ? '-' : `${row.p50Latency.toFixed(0)} / ${row.p95Latency.toFixed(0)}ms`}</td>
            <td>${row.p50Ttft == null ? '-' : `${row.p50Ttft.toFixed(0)}ms`}</td>
            <td>${row.avgConfidence == null ? '-' : row.avgConfidence.toFixed(2)}</td>
            <td>${row.avgValue == null ? '-' : row.avgValue.toFixed(1)}</td>
            <td>${row.fallback}</td>
          </tr>`).join('') || '<tr><td colspan="9" class="muted">No router logs yet.</td></tr>'}
        </tbody>
      </table>
    </section>
    <section>
      <h2>Matched Keywords</h2>
      <table>
        <thead><tr><th>Keyword</th><th>Count</th></tr></thead>
        <tbody>${topKeywords.map(([key, count]) => `<tr><td>${esc(key)}</td><td>${count}</td></tr>`).join('') || '<tr><td colspan="2" class="muted">No keyword data yet.</td></tr>'}</tbody>
      </table>
    </section>
    <section>
      <h2>Feedback</h2>
      <table>
        <thead><tr><th>Provider/Model</th><th>Count</th><th>Avg Rating</th><th>Helpful</th><th>Unhelpful</th></tr></thead>
        <tbody>${feedbackSummary.map((row) => `<tr><td>${esc(row.provider)}</td><td>${row.count}</td><td>${row.avgRating == null ? '-' : row.avgRating.toFixed(2)}</td><td>${row.helpful}</td><td>${row.unhelpful}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">No feedback yet.</td></tr>'}</tbody>
      </table>
    </section>
    <section>
      <h2>Recent Routes</h2>
      <table>
        <thead><tr><th>Time</th><th>Event</th><th>Provider</th><th>Model</th><th>Confidence</th><th>Question</th></tr></thead>
        <tbody>${recent.map((r) => `<tr><td>${esc(r.ts)}</td><td>${esc(r.event)}</td><td>${esc(r.provider)}</td><td>${esc(r.model)}</td><td>${r.confidence == null ? '-' : esc(Number(r.confidence).toFixed(2))}</td><td>${esc(r.question)}</td></tr>`).join('') || '<tr><td colspan="6" class="muted">No recent routes.</td></tr>'}</tbody>
      </table>
    </section>
  </main>
</body>
</html>`;

fs.writeFileSync(outFile, html, 'utf-8');

console.log(`# Chacha Router Dashboard`);
console.log(`routes: ${records.length}`);
console.log(`nvidia share: ${pct(nvidiaCount, records.length)}`);
console.log(`avg confidence: ${avgConfidence == null ? '-' : avgConfidence.toFixed(2)}`);
console.log(`html: ${path.relative(ROOT, outFile)}`);
