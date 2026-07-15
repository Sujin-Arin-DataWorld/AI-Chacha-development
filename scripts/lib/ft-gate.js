'use strict';

// 3축 배포 결정의 순수 로직 (2026-07-15, Q4). chacha-ft-gate.js가 배선·유닛 테스트가 검증.
//
// v6 붕괴 교훈: 단일 행동 평균은 스타일 과적합 모델을 통과시킨다(4.83). 세 축을 AND로 묶어야
// 한다 — 행동(코칭 순종)·직접QA(질문에 답하는가)·도메인(아는가). 어느 축이든 미측정(null)이면
// NO-GO — 재보다 배포하지 않는다(정직 기본).

function decideDeploy(axes = {}, floors) {
  const f = Object.assign({ behavior: 4.0, directQa: 4.0, domain: 0.8 }, floors || {});
  const chk = (axis, value, floor) => ({
    axis,
    value: value == null ? null : Number(value),
    floor,
    ok: value != null && Number.isFinite(Number(value)) && Number(value) >= floor,
  });
  const checks = [
    chk('behavior', axes.behavior, f.behavior),
    chk('directQa', axes.directQa, f.directQa),
    chk('domain', axes.domainPassRate, f.domain),
  ];
  return { go: checks.every((c) => c.ok), checks, floors: f };
}

// learn-fable(eval/results/<runId>.json)·domain-eval(domain-*.json)의 durable 출력에서 축 수치 추출.
function extractAxes({ behaviorResult, domainResult, model } = {}) {
  const axes = { behavior: null, directQa: null, domainPassRate: null };
  const a = behaviorResult && behaviorResult.axes ? behaviorResult.axes[model] : null;
  if (a) { axes.behavior = a.behavior; axes.directQa = a.directQa; }
  if (domainResult && Number.isFinite(Number(domainResult.passed)) && Number(domainResult.total) > 0) {
    axes.domainPassRate = Number((domainResult.passed / domainResult.total).toFixed(3));
  }
  return axes;
}

module.exports = { decideDeploy, extractAxes };
