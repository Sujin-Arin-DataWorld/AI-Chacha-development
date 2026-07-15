'use strict';

// 배포 결정의 순수 로직 (2026-07-15, Q4 + AY-3 시너지). chacha-ft-gate.js가 배선·유닛 테스트가 검증.
//
// v6 붕괴 교훈: 단일 행동 평균은 스타일 과적합 모델을 통과시킨다(4.83). 축을 AND로 묶어야
// 한다 — 행동(코칭 순종)·직접QA(질문에 답하는가)·도메인(아는가). 어느 필수 축이든 미측정(null)이면
// NO-GO — 재보다 배포하지 않는다(정직 기본).
// AY-3: 독일어(german) 축 추가 — 단, german 결과가 있을 때만 필수(없으면 건너뜀). 독일어 특화
// 모델이 아닌 일반 배포에서 german 게이트가 강제되지 않도록 opt-in(결과 존재 = 잰다 = 필수).

function decideDeploy(axes = {}, floors) {
  const f = Object.assign({ behavior: 4.0, directQa: 4.0, domain: 0.8, german: 0.7 }, floors || {});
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
  // german 축은 결과가 있을 때만 필수 축으로 편입 (독일어 튜터/언어 특화 배포에서만 강제).
  if (axes.germanPassRate != null) checks.push(chk('german', axes.germanPassRate, f.german));
  return { go: checks.every((c) => c.ok), checks, floors: f };
}

// durable 출력에서 축 수치 추출:
//   behaviorResult = learn-fable(eval/results/fable-<runId>.json) — .axes[model].{behavior,directQa}
//   domainResult   = domain-eval(domain-*.json) — {passed,total}
//   germanResult   = german-eval(german-*.json) — {passed,total} (AY-3, opt-in 4축)
function extractAxes({ behaviorResult, domainResult, germanResult, model } = {}) {
  const axes = { behavior: null, directQa: null, domainPassRate: null, germanPassRate: null };
  const a = behaviorResult && behaviorResult.axes ? behaviorResult.axes[model] : null;
  if (a) { axes.behavior = a.behavior; axes.directQa = a.directQa; }
  const passRate = (r) => (r && Number.isFinite(Number(r.passed)) && Number(r.total) > 0
    ? Number((r.passed / r.total).toFixed(3)) : null);
  axes.domainPassRate = passRate(domainResult);
  axes.germanPassRate = passRate(germanResult);
  return axes;
}

module.exports = { decideDeploy, extractAxes };
