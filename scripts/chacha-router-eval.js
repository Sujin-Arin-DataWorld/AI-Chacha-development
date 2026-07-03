#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { redactSecrets, routeAiRequest } = require('./lib/chacha-router');

const ROOT = path.resolve(__dirname, '..');
const evalFile = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.join(ROOT, 'eval', 'chacha_router_eval.json');

function fail(message, detail) {
  console.error(`FAIL ${message}`);
  if (detail) console.error(detail);
  process.exitCode = 1;
}

function assertField(id, route, expected, field) {
  if (!Object.prototype.hasOwnProperty.call(expected, field)) return;
  if (route[field] !== expected[field]) {
    fail(`${id}: expected ${field}=${expected[field]}, got ${route[field]}`, JSON.stringify(route, null, 2));
  }
}

function assertScoreFields(id, route) {
  for (const field of ['costScore', 'latencyScore', 'qualityScore', 'valueScore']) {
    if (!Number.isFinite(Number(route[field]))) {
      fail(`${id}: expected numeric ${field}`, JSON.stringify(route, null, 2));
    }
  }
  if (!route.scores || typeof route.scores !== 'object') {
    fail(`${id}: expected scores object`, JSON.stringify(route, null, 2));
  }
  if (!Array.isArray(route.matchedKeywords)) {
    fail(`${id}: expected matchedKeywords array`, JSON.stringify(route, null, 2));
  }
}

function assertNumericBound(id, route, expected, field, bound, direction) {
  if (!Object.prototype.hasOwnProperty.call(expected, bound)) return;
  const actual = Number(route[field]);
  const limit = Number(expected[bound]);
  if (!Number.isFinite(actual) || !Number.isFinite(limit)) {
    fail(`${id}: expected numeric ${field}/${bound}`, JSON.stringify(route, null, 2));
    return;
  }
  if (direction === 'max' && actual > limit) {
    fail(`${id}: expected ${field} <= ${limit}, got ${actual}`, JSON.stringify(route, null, 2));
  }
  if (direction === 'min' && actual < limit) {
    fail(`${id}: expected ${field} >= ${limit}, got ${actual}`, JSON.stringify(route, null, 2));
  }
}

if (!fs.existsSync(evalFile)) {
  console.error(`eval file not found: ${evalFile}`);
  process.exit(1);
}

const cases = JSON.parse(fs.readFileSync(evalFile, 'utf-8'));
if (!Array.isArray(cases)) {
  console.error('eval file must be a JSON array');
  process.exit(1);
}

let passed = 0;
for (const testCase of cases) {
  const failuresBefore = process.exitCode || 0;
  const env = { ...process.env, ...(testCase.env || {}) };
  const input = { ...(testCase.input || {}), env };
  const expected = testCase.expected || {};

  if (expected.redacts) {
    const redacted = redactSecrets(input.text, env);
    if (redacted.includes(expected.redacts)) {
      fail(`${testCase.id}: secret was not redacted`, redacted);
    } else if (!redacted.includes('[REDACTED_SECRET]')) {
      fail(`${testCase.id}: redaction marker missing`, redacted);
    } else {
      console.log(`PASS ${testCase.id}: secret redacted`);
      passed += 1;
    }
    continue;
  }

  const route = routeAiRequest(input);
  assertField(testCase.id, route, expected, 'provider');
  assertField(testCase.id, route, expected, 'model');
  assertField(testCase.id, route, expected, 'allowRemote');
  assertField(testCase.id, route, expected, 'retrievalNeeded');
  assertField(testCase.id, route, expected, 'fallback');
  assertNumericBound(testCase.id, route, expected, 'costScore', 'maxCost', 'max');
  assertNumericBound(testCase.id, route, expected, 'latencyScore', 'maxLatency', 'max');
  assertNumericBound(testCase.id, route, expected, 'qualityScore', 'minQuality', 'min');
  assertNumericBound(testCase.id, route, expected, 'valueScore', 'minValueScore', 'min');
  if (expected.hasScoreFields) assertScoreFields(testCase.id, route);
  if (Array.isArray(expected.matchedIncludes)) {
    for (const keyword of expected.matchedIncludes) {
      if (!route.matchedKeywords.includes(keyword)) {
        fail(`${testCase.id}: expected matched keyword ${keyword}`, JSON.stringify(route, null, 2));
      }
    }
  }
  if (route.confidence < 0 || route.confidence > 1) {
    fail(`${testCase.id}: confidence out of range`, JSON.stringify(route, null, 2));
  }
  if (!route.reason) {
    fail(`${testCase.id}: route reason missing`, JSON.stringify(route, null, 2));
  }
  if ((process.exitCode || 0) === failuresBefore) {
    console.log(`PASS ${testCase.id}: ${route.provider}/${route.model} (${route.confidence})`);
    passed += 1;
  }
}

console.log(`\n${passed}/${cases.length} Chacha router eval cases passed.`);
if (process.exitCode) process.exit(process.exitCode);
