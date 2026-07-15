'use strict';

// per-mode num_predict 상한의 순수 로직 (2026-07-15, S1). server.js는 실행 스크립트라
// require 금지(규율 4)이므로 순수부를 여기로 빼 유닛 테스트한다.
//
// CPU 4~8 tok/s에서 출력 길이가 곧 지연이다(900토큰≈112~225s로 예산 초과·완결 불가, 300≈50s).
// 짧은 모드는 힌트 지침(AI_MODE_INSTRUCTIONS)이 이미 짧은 출력을 요구하므로 상한과 의도가 일치하고,
// 긴 모드는 remote-first(AI_REMOTE_HELP_MODES)라 원격에서 큰 예산이 싸다. teach만 로컬인데 길이가
// 필요 — 700으로 두되 간헐 절단 감수.
// ⚠️ 이 상한은 serving 경로가 think:false라 안전하다. thinking이 켜진 경로(eval·`ollama run`)에
//    복사하면 사고 토큰이 예산을 삼켜 빈 답이 난다 — 그런 경로에 재사용 금지.
const MODE_MAX_TOKENS_DEFAULTS = {
  hint: 220, concept: 280, syntax: 300, dialect: 300, function: 320,
  geo: 280, viz: 280, maplibre: 300, cleaning: 320, // 짧음·로컬
  debug: 512, explain: 512, data: 512, interview: 480, // 중간
  teach: 700, // 길음·로컬 (worst case)
  opendata: 768, pipeline: 768, api: 768, pdf: 768, wiesbaden: 768, genesis: 768, // 길지만 remote-first
};

// 'hint=220,debug=512' → {hint:220,debug:512}. 각 값은 [64, clampMax]로 클램프(round).
function parseModeTokenMap(raw, clampMax) {
  const cap = Number.isFinite(Number(clampMax)) ? Number(clampMax) : 6500;
  const out = {};
  for (const pair of String(raw || '').split(',')) {
    const [k, v] = pair.split('=').map((s) => (s || '').trim());
    const n = Number(v);
    if (k && v !== undefined && v !== '' && Number.isFinite(n)) {
      out[k.toLowerCase()] = Math.max(64, Math.min(cap, Math.round(n)));
    }
  }
  return out;
}

// override > default > fallback(AI_MAX_TOKENS). 미지 모드는 fallback으로 안전 낙하.
function maxTokensForMode(mode, { overrides = {}, fallback = 700 } = {}) {
  const key = String(mode || 'hint').toLowerCase();
  if (Number.isFinite(overrides[key])) return overrides[key];
  if (Number.isFinite(MODE_MAX_TOKENS_DEFAULTS[key])) return MODE_MAX_TOKENS_DEFAULTS[key];
  return fallback;
}

module.exports = { MODE_MAX_TOKENS_DEFAULTS, parseModeTokenMap, maxTokensForMode };
