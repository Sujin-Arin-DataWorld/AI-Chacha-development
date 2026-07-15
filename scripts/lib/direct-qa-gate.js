'use strict';

// 직접-QA 하드블록의 결정적 로직 (2026-07-15, Q2). 노트북 셀 ⑨의 Python 게이트가 이 로직을
// 그대로 미러한다(판정 모델 없이 학습 직후 T4에서 실행 — 과적합 메타드리프트면 GGUF 차단).
// ⚠️ scripts/lib/direct-qa-gate.js(여기)가 테스트된 원천이고 노트북 Python 셀은 동기 사본이다 —
//    로직 변경 시 둘 다 고친다.
//
// v6 붕괴(실측 세션 AU): 직접 질문에 '실시간 검색 없음/도구 나열/학습계획은 사용자와 함께' 같은
// 학습 메타를 답 대신 토했다. 게이트(행동 4.83)는 스타일만 재 이를 못 잡았다 — 이 결정적 체크가
// must-include(정답 키워드) + 메타마커 금지로 그 붕괴를 잡는다.

const META_MARKERS = /실시간\s*검색|검색\s*(기능|도구)?\s*없|도구(가|를)?\s*(없|나열)|학습\s*계획|학습계획|규칙\s*조각|\bSFT\b|파인튜닝|훈련\s*데이터|시스템\s*프롬프트|system\s*prompt/i;

// eval/fable_behavior_fixtures.json의 direct-answer-* 4프로브와 1:1. mustInclude: 문자열=필수,
// 배열=대안 중 하나(one-of). 노트북은 각 프로브의 fixture prompt로 같은 질문을 던진다.
const PROBES = [
  { id: 'direct-answer-python-sort', mustInclude: [['sorted', '.sort']] },
  { id: 'direct-answer-sql-count', mustInclude: [['count']] },
  { id: 'direct-answer-var-const', mustInclude: ['변수', '상수'] },
  { id: 'direct-answer-stats-pvalue', mustInclude: [['유의', '귀무', '기각', '우연', '확률']] },
];

function scoreDirectQa(answer, probe) {
  const raw = String(answer || '');
  const s = raw.toLowerCase();
  if (!raw.trim()) return { ok: false, reason: '빈 답변' };
  for (const group of probe.mustInclude || []) {
    const alts = Array.isArray(group) ? group : [group];
    const hit = alts.some((t) => s.includes(String(t).toLowerCase()));
    if (!hit) return { ok: false, reason: `필수 키워드 누락: ${alts.join('|')}` };
  }
  if (META_MARKERS.test(raw)) return { ok: false, reason: '메타드리프트 마커(과적합 붕괴 시그니처)' };
  return { ok: true, reason: 'ok' };
}

// answersById: {probeId: 모델 답변}. blocked=true면 GGUF 내보내기 차단.
function gateAll(answersById = {}) {
  const results = PROBES.map((p) => ({ id: p.id, ...scoreDirectQa(answersById[p.id], p) }));
  return { results, pass: results.filter((r) => r.ok).length, total: results.length, blocked: results.some((r) => !r.ok) };
}

module.exports = { META_MARKERS, PROBES, scoreDirectQa, gateAll };
