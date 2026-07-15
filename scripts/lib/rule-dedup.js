'use strict';

// 규칙별 합성 예시의 기여 계산 (2026-07-15, Q5). 전역 sha1(user) dedup은 한 규칙의 질문이 전량
// 이전 규칙과 충돌하면 조용히 0건 기여한다 — v5/v7 절단과 같은 부류(분포 붕괴)의 관측 사각지대.
// 순수 함수로 빼 build-dataset 루프가 쓰고 유닛 테스트가 검증한다(빌더는 실행 스크립트라 require 금지).
//
// 검사 순서는 원래 루프와 동일: score>=minScore → keyOf → seen.has → build → isValid → seen.add → push.
// seen(Set)을 변이한다(원래 루프와 동일 부수효과).
function ruleContribution(examples, seen, { minScore, keyOf, build, isValid } = {}) {
  const out = [];
  for (const ex of examples || []) {
    if (Number(ex.score) < minScore) continue;
    const key = keyOf(ex);
    if (seen.has(key)) continue;
    const rec = build ? build(ex) : ex;
    if (isValid && !isValid(rec)) continue;
    seen.add(key);
    out.push(rec);
  }
  return out;
}

module.exports = { ruleContribution };
