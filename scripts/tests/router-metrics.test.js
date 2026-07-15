'use strict';

// router-metrics 단위 테스트 (node --test — npm run test:router-metrics).
// 인라인 픽스처만 — 네트워크·파일·모델 의존 없음.

const test = require('node:test');
const assert = require('node:assert/strict');

const { percentile, pcts, groupBy, failReason, zeroCallRate } = require('../lib/router-metrics');

test('percentile: nearest-rank, 손수 계산과 일치', () => {
  const v = [10, 20, 30, 40, 50]; // n=5
  assert.equal(percentile(v, 50), 30); // ceil(0.5*5)=3 → 3번째=30
  assert.equal(percentile(v, 90), 50); // ceil(0.9*5)=5 → 50
  assert.equal(percentile(v, 95), 50);
  assert.equal(percentile([], 50), null);
  assert.equal(percentile([42], 95), 42);
});

test('percentile: 비수치·정렬 무관하게 결정적', () => {
  assert.equal(percentile([50, 10, 'x', 30, null, 20, 40], 50), 30);
});

test('pcts: n과 p50/p90/p95를 함께 반환', () => {
  const s = pcts([100, 200, 300, 400]);
  assert.equal(s.n, 4);
  assert.equal(s.p50, 200); // ceil(0.5*4)=2 → 200
  assert.equal(s.p95, 400);
  assert.deepEqual(pcts([]), { n: 0, p50: null, p90: null, p95: null });
});

test('groupBy: 키별 그룹핑', () => {
  const g = groupBy([{ p: 'a' }, { p: 'b' }, { p: 'a' }], (r) => r.p);
  assert.equal(g.get('a').length, 2);
  assert.equal(g.get('b').length, 1);
});

test('failReason: context_size_exceeded를 정확히 분류 (S2 KPI)', () => {
  assert.equal(failReason('request (4468 tokens) exceeds the available context size (4096 tokens)'), 'context_size_exceeded');
  assert.equal(failReason('Ollama 총 시간 상한 초과 (300000ms)'), 'timeout');
  assert.equal(failReason('HTTP 429 Too Many Requests'), 'rate_limit');
  assert.equal(failReason('fetch failed ECONNREFUSED'), 'connection');
  assert.equal(failReason('HTTP 502 server error'), 'server_error');
  assert.equal(failReason(''), '(none)');
  assert.equal(failReason('뭔가 이상함'), 'other');
});

test('zeroCallRate: 분모는 답변 종단만, route_failed 제외', () => {
  const recs = [
    { event: 'cache_hit' },
    { event: 'local_answer' },
    { event: 'route_success' },
    { event: 'route_success' },
    { event: 'route_failed' }, // 분모 제외
    { event: 'preview' }, // 분모 제외
  ];
  const z = zeroCallRate(recs);
  assert.equal(z.zero, 2); // cache_hit + local_answer
  assert.equal(z.answered, 4); // 2 zero + 2 route_success
  assert.equal(z.rate, 50);
  assert.equal(zeroCallRate([]).rate, null);
});
