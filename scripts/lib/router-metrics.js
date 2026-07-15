'use strict';

// 라우터/속도 지표의 순수 함수 모음 (2026-07-15, S4). chacha-router-report.js와
// chacha-speed-bench.js가 공유한다 — 부수효과·네트워크·파일 의존 없음(전부 유닛 테스트 가능).

// 실수치만 골라낸다. null/''은 Number(null)=0·Number('')=0으로 "0"이 되어버려
// (계측 누락이 0ms 지연으로 오계상됨) 반드시 명시적으로 배제한다.
function numsOnly(values) {
  return values.filter((v) => v != null && v !== '' && Number.isFinite(Number(v))).map(Number);
}

// nearest-rank 백분위. cache_hit/local_answer의 latencyMs:0이 분포를 왜곡하므로
// 호출부에서 route_success 서브셋만 넘긴다. 빈 배열이면 null.
function percentile(values, p) {
  const nums = numsOnly(values).sort((a, b) => a - b);
  if (!nums.length) return null;
  const rank = Math.max(1, Math.ceil((p / 100) * nums.length));
  return nums[rank - 1];
}

// {n, p50, p90, p95} 요약 — 표본 n을 항상 함께 반환해 얇은 버킷을 정직하게 표기하게 한다.
function pcts(values) {
  const nums = numsOnly(values);
  return { n: nums.length, p50: percentile(nums, 50), p90: percentile(nums, 90), p95: percentile(nums, 95) };
}

// keyFn으로 레코드를 그룹핑 → Map<key, record[]>. 삽입 순서 보존.
function groupBy(records, keyFn) {
  const out = new Map();
  for (const record of records) {
    const key = keyFn(record);
    if (!out.has(key)) out.set(key, []);
    out.get(key).push(record);
  }
  return out;
}

// route_failed의 error 문자열을 안정적인 사유 버킷으로 정규화. context_size_exceeded는
// S2(num_ctx) 튜닝의 직접 KPI — Ollama가 "request (N tokens) exceeds the available context
// size" 로 뱉는 실측 실패를 잡는다.
function failReason(err) {
  const e = String(err || '').toLowerCase();
  if (!e) return '(none)';
  if (/exceed|context size|context length|num_ctx/.test(e)) return 'context_size_exceeded';
  if (/timeout|aborted|idle|총 시간|상한/.test(e)) return 'timeout';
  if (/429|rate.?limit|too many/.test(e)) return 'rate_limit';
  if (/econnrefused|fetch failed|network|enotfound|socket/.test(e)) return 'connection';
  if (/\b50\d\b|server error|internal error/.test(e)) return 'server_error';
  return 'other';
}

// 제로콜 응답률: 모델을 아예 안 부른 응답(cache_hit+local_answer) 비율.
// 분모는 답변을 낸 종단 이벤트(cache_hit+local_answer+route_success)만 — route_failed는
// 같은 요청이 곧이어 route_success로 성공했을 수 있어 이중계상 위험이라 제외한다(주의: 로그에
// 요청 상관키가 없어 완전 dedup은 불가 — 이 수치는 근사다).
function zeroCallRate(records) {
  const answered = records.filter((r) => ['cache_hit', 'local_answer', 'route_success'].includes(r.event));
  const zero = answered.filter((r) => r.event !== 'route_success');
  return {
    zero: zero.length,
    answered: answered.length,
    rate: answered.length ? Math.round((zero.length / answered.length) * 1000) / 10 : null,
  };
}

module.exports = { percentile, pcts, groupBy, failReason, zeroCallRate };
