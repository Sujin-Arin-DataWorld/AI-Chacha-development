'use strict';

// prompt-profile — 코치(/api/ai/help) 프롬프트의 **모드별 주입표** (P4 프롬프트 다이어트,
// 2026-07-14, 감사 F13). 원칙: 모드가 실제로 쓰는 컨텍스트만 싣는다.
//   - hint/concept/teach: referenceSolution·graderSummary 미주입 — prefill 절감이면서
//     정답 은닉 규범(모델이 정답을 아예 못 보면 유출도 못 한다)에도 부합.
//   - currentCode는 debug/data/explain만 — aiCacheKey가 그 모드들만 코드를 키에 넣는 것과
//     정합(이전엔 hint 프롬프트에 코드가 실리는데 키에는 없어 잘못된 캐시 히트 여지가 있었다).
//   - 표에 없는 모드는 legacy(전부 주입) — 검증 없이 전 모드를 한꺼번에 바꾸지 않는다.

const FULL = Object.freeze({
  starter: true,
  hints: true,
  schemaNote: true,
  explanation: true,
  referenceSolution: true,
  graderSummary: true,
  currentCode: true,
  recentOutput: true,
  deTerms: true,
  dePhrase: true,
});

const PROFILES = Object.freeze({
  // 힌트: 방향 제시가 목적 — 정답·채점 기준·해설은 불필요(유출 위험만 있다). 코드도 미주입
  // (막힌 코드를 봐야 하면 debug 모드가 정도) — 캐시 키와 정합.
  hint: Object.freeze({ ...FULL, explanation: false, referenceSolution: false, graderSummary: false, currentCode: false }),
  // 개념/수업: 문제 맥락(스키마·독일어 보조)만 있으면 된다.
  concept: Object.freeze({
    ...FULL, starter: false, hints: false, explanation: false, referenceSolution: false, graderSummary: false, currentCode: false, recentOutput: false,
  }),
  teach: Object.freeze({
    ...FULL, starter: false, explanation: false, referenceSolution: false, graderSummary: false, currentCode: false, recentOutput: false,
  }),
  // 실행계획 해설: 학생 쿼리(currentCode)+실행 출력+스키마가 재료의 전부.
  explain: Object.freeze({ ...FULL, hints: false, explanation: false, referenceSolution: false, graderSummary: false }),
  // 디버그/데이터: 전부 필요 (legacy 그대로 — 코드 전문 포함).
  debug: FULL,
  data: FULL,
  // C1 독일어 튜터 (2026-07-15): 재료는 body.question(질문/작문)이 전부 — 코드·정답·채점 컨텍스트는
  // 전부 무관하고 유출 위험만 있다. 독일어 보조 용어(deTerms/dePhrase)만 유지.
  german: Object.freeze({
    ...FULL, starter: false, hints: false, schemaNote: false, explanation: false, referenceSolution: false, graderSummary: false, currentCode: false, recentOutput: false,
  }),
  schreiben: Object.freeze({
    ...FULL, starter: false, hints: false, schemaNote: false, explanation: false, referenceSolution: false, graderSummary: false, currentCode: false, recentOutput: false,
  }),
});

// currentCode를 프롬프트에 싣는 모드 (aiCacheKey의 코드 포함 모드와 반드시 일치시킬 것).
const CODE_MODES = Object.freeze(['debug', 'data', 'explain']);

function promptProfileFor(mode) {
  return PROFILES[mode] || FULL;
}

module.exports = { promptProfileFor, CODE_MODES, FULL, PROFILES };
