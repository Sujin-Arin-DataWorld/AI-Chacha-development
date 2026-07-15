'use strict';

// ft-gate 단위 테스트 (node --test — npm run test:ft-gate). Q4 3축 결정.

const test = require('node:test');
const assert = require('node:assert/strict');

const { decideDeploy, extractAxes } = require('../lib/ft-gate');

test('세 축 모두 바닥 이상 → GO', () => {
  const d = decideDeploy({ behavior: 4.6, directQa: 4.4, domainPassRate: 0.9 });
  assert.equal(d.go, true);
});

test('직접QA 바닥 미달 → NO-GO (행동 평균 높아도 — v6 시나리오)', () => {
  const d = decideDeploy({ behavior: 4.8, directQa: 3.2, domainPassRate: 0.95 });
  assert.equal(d.go, false);
  assert.equal(d.checks.find((c) => c.axis === 'directQa').ok, false);
});

test('도메인 통과율 미달 → NO-GO', () => {
  assert.equal(decideDeploy({ behavior: 4.5, directQa: 4.5, domainPassRate: 0.6 }).go, false);
});

test('미측정 축(null) → NO-GO (재보다 배포 금지)', () => {
  assert.equal(decideDeploy({ behavior: 4.5, directQa: null, domainPassRate: 0.9 }).go, false);
  assert.equal(decideDeploy({}).go, false);
});

test('floors 오버라이드 반영', () => {
  const strict = decideDeploy({ behavior: 4.2, directQa: 4.2, domainPassRate: 0.85 }, { behavior: 4.5 });
  assert.equal(strict.go, false); // behavior 4.2 < 4.5
});

test('extractAxes: learn-fable + domain 결과에서 축 추출', () => {
  const behaviorResult = { axes: { 'chacha-qwen35-fable-ft': { behavior: 4.7, directQa: 4.3 } } };
  const domainResult = { passed: 20, total: 24 };
  const axes = extractAxes({ behaviorResult, domainResult, model: 'chacha-qwen35-fable-ft' });
  assert.equal(axes.behavior, 4.7);
  assert.equal(axes.directQa, 4.3);
  assert.equal(axes.domainPassRate, 0.833);
});

test('extractAxes: 결과 없으면 null (→ NO-GO)', () => {
  const axes = extractAxes({ behaviorResult: null, domainResult: null, model: 'x' });
  assert.deepEqual(axes, { behavior: null, directQa: null, domainPassRate: null, germanPassRate: null });
  assert.equal(decideDeploy(axes).go, false);
});

// AY-3 시너지: german 축 opt-in 편입 + picker 버그 회귀 방지
test('german 결과 없으면 3축만 (german 축 미강제) → GO', () => {
  const d = decideDeploy({ behavior: 4.6, directQa: 4.4, domainPassRate: 0.9 }); // germanPassRate 없음
  assert.equal(d.go, true);
  assert.equal(d.checks.some((c) => c.axis === 'german'), false); // 4번째 축 미출현
});

test('german 결과 있고 바닥 미달 → NO-GO (독일어 특화 배포)', () => {
  const d = decideDeploy({ behavior: 4.6, directQa: 4.4, domainPassRate: 0.9, germanPassRate: 0.4 });
  assert.equal(d.go, false);
  assert.equal(d.checks.find((c) => c.axis === 'german').ok, false);
});

test('german 결과 있고 바닥 이상 → GO (4축 전부 통과)', () => {
  const d = decideDeploy({ behavior: 4.6, directQa: 4.4, domainPassRate: 0.9, germanPassRate: 0.83 });
  assert.equal(d.go, true);
  assert.equal(d.checks.find((c) => c.axis === 'german').ok, true);
});

test('extractAxes: germanResult에서 통과율 추출', () => {
  const axes = extractAxes({
    behaviorResult: { axes: { m: { behavior: 4.5, directQa: 4.5 } } },
    domainResult: { passed: 20, total: 24 },
    germanResult: { passed: 10, total: 12 },
    model: 'm',
  });
  assert.equal(axes.germanPassRate, 0.833);
});
