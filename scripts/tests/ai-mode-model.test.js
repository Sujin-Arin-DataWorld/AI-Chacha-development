'use strict';

// ai-mode-model 단위 테스트 (node --test — npm run test:mode-model). S6.

const test = require('node:test');
const assert = require('node:assert/strict');

const { parseModeModelMap, resolveInstalled, modeModelFor } = require('../lib/ai-mode-model');

const INSTALLED = ['chacha-qwen35-fable', 'qwen2.5-coder:3b', 'qwen2.5:7b'];

test('parseModeModelMap: key=value 파싱, 태그 콜론 보존', () => {
  assert.deepEqual(parseModeModelMap('hint=qwen2.5-coder:3b,concept=qwen2.5:7b'), {
    hint: 'qwen2.5-coder:3b',
    concept: 'qwen2.5:7b',
  });
});

test('parseModeModelMap: 빈/불량 입력 → 빈 맵 (inert 기본)', () => {
  assert.deepEqual(parseModeModelMap(''), {});
  assert.deepEqual(parseModeModelMap(undefined), {});
  assert.deepEqual(parseModeModelMap('foo,bar'), {}); // '=' 없음
});

test('inert: 빈 맵이면 항상 폴스루 신호(빈 문자열) — 행동 무변화', () => {
  assert.equal(modeModelFor('hint', {}, INSTALLED), '');
  assert.equal(modeModelFor('debug', {}, INSTALLED), '');
});

test('설정+설치 → 오버라이드', () => {
  const map = parseModeModelMap('hint=qwen2.5-coder:3b');
  assert.equal(modeModelFor('hint', map, INSTALLED), 'qwen2.5-coder:3b');
});

test('설정+미설치 → 폴스루(빈 문자열), 절대 미설치 태그 반환 안 함', () => {
  const map = parseModeModelMap('hint=nonexistent-model:99b');
  assert.equal(modeModelFor('hint', map, INSTALLED), '');
});

test('resolveInstalled: 정확 일치 또는 want:tag 접두', () => {
  assert.equal(resolveInstalled('qwen2.5:7b', INSTALLED), 'qwen2.5:7b'); // 정확
  assert.equal(resolveInstalled('qwen2.5-coder', INSTALLED), 'qwen2.5-coder:3b'); // 접두 해소
  assert.equal(resolveInstalled('chacha-qwen35-fable', INSTALLED), 'chacha-qwen35-fable');
  assert.equal(resolveInstalled('', INSTALLED), '');
  assert.equal(resolveInstalled('x', []), '');
});

test('매핑 없는 모드는 폴스루', () => {
  const map = parseModeModelMap('hint=qwen2.5-coder:3b');
  assert.equal(modeModelFor('teach', map, INSTALLED), '');
});
