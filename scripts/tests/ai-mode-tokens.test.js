'use strict';

// ai-mode-tokens 단위 테스트 (node --test — npm run test:mode-tokens). 인라인 픽스처만.

const test = require('node:test');
const assert = require('node:assert/strict');

const { MODE_MAX_TOKENS_DEFAULTS, parseModeTokenMap, maxTokensForMode } = require('../lib/ai-mode-tokens');

test('maxTokensForMode: 짧은 모드 기본값', () => {
  assert.equal(maxTokensForMode('hint'), 220);
  assert.equal(maxTokensForMode('teach'), 700);
  assert.equal(maxTokensForMode('debug'), 512);
});

test('maxTokensForMode: 대소문자 무관', () => {
  assert.equal(maxTokensForMode('HINT'), 220);
});

test('maxTokensForMode: 미지 모드 → fallback', () => {
  assert.equal(maxTokensForMode('nonsense', { fallback: 900 }), 900);
  assert.equal(maxTokensForMode(undefined, { fallback: 700 }), 220); // undefined → 'hint'
  assert.equal(maxTokensForMode('', { fallback: 700 }), 220); // '' → 'hint'
});

test('maxTokensForMode: override가 default를 이긴다', () => {
  const overrides = parseModeTokenMap('hint=440,teach=1000', 6500);
  assert.equal(maxTokensForMode('hint', { overrides }), 440);
  assert.equal(maxTokensForMode('teach', { overrides }), 1000);
  assert.equal(maxTokensForMode('debug', { overrides }), 512); // override 없으면 default
});

test('parseModeTokenMap: 클램프 [64, clampMax]', () => {
  const m = parseModeTokenMap('hint=10,teach=99999,debug=512', 6500);
  assert.equal(m.hint, 64); // 10 → 하한 64
  assert.equal(m.teach, 6500); // 99999 → 상한 6500
  assert.equal(m.debug, 512);
});

test('parseModeTokenMap: 빈/불량 입력 무시', () => {
  assert.deepEqual(parseModeTokenMap('', 6500), {});
  assert.deepEqual(parseModeTokenMap(undefined, 6500), {});
  assert.deepEqual(parseModeTokenMap('hint=,=,foo,bar=x', 6500), {});
  assert.deepEqual(parseModeTokenMap('hint=220', 6500), { hint: 220 });
});

test('DEFAULTS: 원격-우선 긴 모드는 넉넉, 짧은 로컬 모드는 작다', () => {
  assert.ok(MODE_MAX_TOKENS_DEFAULTS.opendata >= MODE_MAX_TOKENS_DEFAULTS.hint);
  assert.ok(MODE_MAX_TOKENS_DEFAULTS.hint <= 300);
});
