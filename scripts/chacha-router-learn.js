#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const args = process.argv.slice(2);
const write = args.includes('--write');
const minSamplesArg = args.find((arg) => arg.startsWith('--min-samples='));
const minSamples = Math.max(1, Number(minSamplesArg ? minSamplesArg.split('=')[1] : 3) || 3);
// --source=user|fable-learning|all : 피드백 출처 필터. 기본 all(기존 동작 그대로).
// user = 실사용 👍👎만(source 필드 없음/기타), fable-learning = 파이프라인 judge 판정산만.
const sourceArg = args.find((arg) => arg.startsWith('--source='));
const sourceFilter = sourceArg ? sourceArg.split('=')[1] : 'all';
const feedbackFile = path.join(ROOT, 'logs', 'router_feedback.jsonl');
const outFile = path.join(ROOT, 'knowledge', 'router_learning.json');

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
  const nums = values.map(Number).filter(Number.isFinite);
  if (!nums.length) return null;
  return nums.reduce((sum, value) => sum + value, 0) / nums.length;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function providerKey(record) {
  const provider = String(record.provider || '').toLowerCase();
  const model = String(record.model || '').toLowerCase();
  if (provider === 'nvidia' || model.includes('nemotron')) return 'nvidia';
  if (model.includes('llama')) return 'llama';
  if (model.includes('qwen')) return 'qwen';
  if (provider === 'local') return 'local';
  return provider || model || 'unknown';
}

const allFeedback = readJsonl(feedbackFile);
// 출처 분리 집계: 실사용 피드백과 파이프라인산(fable-learning)이 몇 건씩인지 항상 보여준다
// — 재학습 트리거(실사용 30건+) 판단과 "합성이 실사용을 덮어쓰는" 왜곡 감지용.
const bySource = { user: 0, 'fable-learning': 0 };
for (const row of allFeedback) {
  if (row.source === 'fable-learning') bySource['fable-learning'] += 1;
  else bySource.user += 1;
}
console.log(`피드백 출처: 실사용 ${bySource.user}건 · 파이프라인(fable-learning) ${bySource['fable-learning']}건 · 필터=${sourceFilter}`);
const feedback = allFeedback.filter((row) => {
  if (sourceFilter === 'all') return true;
  if (sourceFilter === 'fable-learning') return row.source === 'fable-learning';
  return row.source !== 'fable-learning'; // user
});
const groups = new Map();
for (const row of feedback) {
  const key = providerKey(row);
  if (!groups.has(key)) groups.set(key, []);
  groups.get(key).push(row);
}

const providerStats = [...groups.entries()]
  .map(([provider, rows]) => {
    const ratings = rows.map((row) => row.rating).filter((value) => Number.isFinite(Number(value))).map(Number);
    const helpful = rows.filter((row) => row.helpful === true).length;
    const unhelpful = rows.filter((row) => row.helpful === false).length;
    const avgRating = avg(ratings);
    const helpfulRate = rows.length ? helpful / rows.length : 0;
    const enough = rows.length >= minSamples;
    const ratingAdjustment = avgRating == null ? 0 : (avgRating - 3) * 1.25;
    const helpfulAdjustment = (helpfulRate - 0.5) * 2;
    const adjustment = enough ? Number(clamp(ratingAdjustment + helpfulAdjustment, -4, 4).toFixed(2)) : 0;
    return {
      provider,
      samples: rows.length,
      avgRating,
      helpful,
      unhelpful,
      helpfulRate,
      adjustment,
      enoughSamples: enough,
    };
  })
  .sort((a, b) => b.samples - a.samples || a.provider.localeCompare(b.provider));

const adjustments = {};
for (const stat of providerStats) {
  if (stat.enoughSamples && stat.adjustment !== 0) adjustments[stat.provider] = stat.adjustment;
}

const learning = {
  generatedAt: new Date().toISOString(),
  source: 'logs/router_feedback.jsonl',
  minSamples,
  sampleCount: feedback.length,
  adjustments,
  providerStats,
  note: 'Generated from explicit router feedback. Apply at runtime only when AI_ROUTER_LEARNING=1.',
};

console.log(`# Chacha Router Learning`);
console.log(`feedback samples: ${feedback.length}`);
console.log(`min samples/provider: ${minSamples}`);
for (const stat of providerStats) {
  console.log(
    `- ${stat.provider}: samples=${stat.samples}, avgRating=${
      stat.avgRating == null ? '-' : stat.avgRating.toFixed(2)
    }, helpful=${stat.helpful}, unhelpful=${stat.unhelpful}, adjustment=${stat.adjustment}`
  );
}

if (write) {
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, `${JSON.stringify(learning, null, 2)}\n`, 'utf-8');
  console.log(`written: ${path.relative(ROOT, outFile)}`);
} else {
  console.log('dry-run: pass --write to update knowledge/router_learning.json');
}
