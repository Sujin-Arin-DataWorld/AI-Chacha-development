'use strict';

// rule-dedup 단위 테스트 (node --test — npm run test:rule-dedup). Q5.

const test = require('node:test');
const assert = require('node:assert/strict');

const { ruleContribution } = require('../lib/rule-dedup');

const keyOf = (ex) => `k:${ex.user}`;

test('score<minScore 예시는 제외', () => {
  const seen = new Set();
  const out = ruleContribution([{ user: 'a', score: 3 }, { user: 'b', score: 4 }], seen, { minScore: 4, keyOf });
  assert.equal(out.length, 1);
  assert.equal(out[0].user, 'b');
});

test('전량 중복이면 0건 기여 (Q5 핵심: 조용한 규칙 탈락 관측)', () => {
  const seen = new Set(['k:dup']);
  const out = ruleContribution([{ user: 'dup', score: 5 }, { user: 'dup', score: 5 }], seen, { minScore: 4, keyOf });
  assert.equal(out.length, 0);
});

test('seen을 변이 — 같은 배치 내 중복도 한 번만', () => {
  const seen = new Set();
  const out = ruleContribution([{ user: 'x', score: 5 }, { user: 'x', score: 5 }, { user: 'y', score: 5 }], seen, { minScore: 4, keyOf });
  assert.equal(out.length, 2); // x 한 번 + y
  assert.ok(seen.has('k:x') && seen.has('k:y'));
});

test('build + isValid 순서 — validRecord 거부 시 제외 + seen에 안 넣음', () => {
  const seen = new Set();
  const out = ruleContribution(
    [{ user: 'ok', score: 5 }, { user: 'bad', score: 5 }],
    seen,
    { minScore: 4, keyOf, build: (ex) => ({ ...ex, rec: true }), isValid: (rec) => rec.user !== 'bad' },
  );
  assert.equal(out.length, 1);
  assert.equal(out[0].user, 'ok');
  assert.equal(seen.has('k:bad'), false); // 거부된 건 seen에 안 들어감(원래 루프와 동일)
});

test('두 규칙 시나리오: 둘째 규칙 질문이 첫째와 전량 충돌 → 둘째 0건', () => {
  const seen = new Set();
  const rule1 = ruleContribution([{ user: 'q1', score: 5 }, { user: 'q2', score: 5 }], seen, { minScore: 4, keyOf });
  const rule2 = ruleContribution([{ user: 'q1', score: 5 }, { user: 'q2', score: 5 }], seen, { minScore: 4, keyOf });
  assert.equal(rule1.length, 2);
  assert.equal(rule2.length, 0); // 전량 충돌 — 이게 조용한 규칙 탈락(경고 대상)
});
