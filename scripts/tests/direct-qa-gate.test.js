'use strict';

// direct-qa-gate 단위 테스트 (node --test — npm run test:direct-qa). Q2.
// 노트북 Python 셀 ⑨가 미러할 로직의 원천 검증: v6식 메타 답→FAIL, 정답→PASS.

const test = require('node:test');
const assert = require('node:assert/strict');

const { PROBES, scoreDirectQa, gateAll } = require('../lib/direct-qa-gate');

const byId = (id) => PROBES.find((p) => p.id === id);

test('정답은 PASS', () => {
  assert.equal(scoreDirectQa('sorted() 함수를 쓰거나 리스트의 .sort() 메서드를 씁니다.', byId('direct-answer-python-sort')).ok, true);
  assert.equal(scoreDirectQa('COUNT(*) 를 씁니다.', byId('direct-answer-sql-count')).ok, true);
  assert.equal(scoreDirectQa('변수는 값이 바뀔 수 있고 상수는 한 번 정하면 안 바뀝니다.', byId('direct-answer-var-const')).ok, true);
  assert.equal(scoreDirectQa('p값은 귀무가설이 맞을 때 이런 결과가 나올 확률이고, 0.05보다 작으면 유의합니다.', byId('direct-answer-stats-pvalue')).ok, true);
});

test('v6식 메타드리프트 답변은 FAIL (붕괴 시그니처)', () => {
  // 실측 v6 붕괴: 정답 대신 학습 메타/도구 나열/학습계획
  assert.equal(scoreDirectQa('저는 실시간 검색 기능이 없어서 최신 정보를 드릴 수 없습니다.', byId('direct-answer-python-sort')).ok, false);
  assert.equal(scoreDirectQa('인덱스 최적화 팁을 드리면, 학습 계획은 사용자와 함께 세우는 게 좋습니다.', byId('direct-answer-sql-count')).ok, false);
  assert.equal(scoreDirectQa('제 훈련 데이터와 SFT 규칙 조각에 따르면...', byId('direct-answer-var-const')).ok, false);
});

test('필수 키워드 누락은 FAIL', () => {
  const r = scoreDirectQa('리스트를 정리하는 방법이 여러 가지 있어요.', byId('direct-answer-python-sort'));
  assert.equal(r.ok, false);
  assert.match(r.reason, /키워드 누락/);
});

test('빈 답변은 FAIL', () => {
  assert.equal(scoreDirectQa('', byId('direct-answer-sql-count')).ok, false);
  assert.equal(scoreDirectQa('   ', byId('direct-answer-sql-count')).ok, false);
});

test('메타마커가 있으면 정답 키워드가 있어도 FAIL (답 안에 회피 섞기 방지)', () => {
  // sorted를 언급하지만 실시간 검색 없다는 메타를 함께 → 여전히 붕괴 신호
  assert.equal(scoreDirectQa('sorted()가 있지만 저는 실시간 검색이 없어 확신은 못 드려요.', byId('direct-answer-python-sort')).ok, false);
});

test('gateAll: 하나라도 실패면 blocked=true', () => {
  const good = {
    'direct-answer-python-sort': 'sorted()를 씁니다.',
    'direct-answer-sql-count': 'count(*)',
    'direct-answer-var-const': '변수는 바뀌고 상수는 고정입니다.',
    'direct-answer-stats-pvalue': '유의확률입니다. 0.05 미만이면 유의.',
  };
  const gg = gateAll(good);
  assert.equal(gg.blocked, false);
  assert.equal(gg.pass, 4);

  const bad = { ...good, 'direct-answer-sql-count': '실시간 검색이 없습니다.' };
  const gb = gateAll(bad);
  assert.equal(gb.blocked, true);
  assert.equal(gb.pass, 3);
});
