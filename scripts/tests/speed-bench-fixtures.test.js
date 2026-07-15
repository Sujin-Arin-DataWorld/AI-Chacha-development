'use strict';

// 속도벤치 픽스처 계약 테스트 (node --test — npm run test:speed-bench). S5.
// 벤치 실행 스크립트는 require 금지(규율 4)라, 벤치가 의존하는 픽스처 파일의 계약만 검증한다.
// 나머지 구조 검증은 `chacha:speed-bench:dry`(회귀망)가 담당하고, 수치 집계는 router-metrics 유닛이 담당한다.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const doc = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'eval', 'speed_bench_fixtures.json'), 'utf-8'));

test('공용 system + fixtures 배열 존재', () => {
  assert.equal(typeof doc.system, 'string');
  assert.ok(doc.system.length > 0);
  assert.ok(Array.isArray(doc.fixtures) && doc.fixtures.length > 0);
});

test('모든 픽스처는 mode·user 문자열을 갖는다', () => {
  for (const f of doc.fixtures) {
    assert.equal(typeof f.mode, 'string', `mode 누락: ${JSON.stringify(f).slice(0, 60)}`);
    assert.ok(f.mode.trim(), 'mode 비어있음');
    assert.equal(typeof f.user, 'string');
    assert.ok(f.user.trim().length > 10, `user 프롬프트가 너무 짧음: ${f.mode}`);
  }
});

test('mode 중복 없음', () => {
  const modes = doc.fixtures.map((f) => f.mode);
  assert.equal(new Set(modes).size, modes.length);
});

test('기본 벤치 모드(hint,debug,teach,translate)가 모두 존재', () => {
  const have = new Set(doc.fixtures.map((f) => f.mode));
  for (const m of ['hint', 'debug', 'teach', 'translate']) assert.ok(have.has(m), `기본 모드 픽스처 누락: ${m}`);
});

test('debug 픽스처는 num_ctx 헤드룸 검증용으로 코드블록을 포함(길다)', () => {
  const debug = doc.fixtures.find((f) => f.mode === 'debug');
  assert.ok(debug.user.includes('```'), 'debug는 코드블록 포함해야 프롬프트 토큰이 프로덕션 규모');
  assert.ok(debug.user.length > 300);
});
