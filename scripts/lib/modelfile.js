'use strict';

// Ollama Modelfile 문자열 빌더 (2026-07-15, S3). learn-fable.js가 배선하고 유닛 테스트가 검증한다
// (learn-fable.js는 실행 스크립트라 require 금지 — 규율 4).
//
// 런타임 요청 options가 Modelfile PARAMETER를 이기므로(Ollama 우선순위), 여기 값들은 옵션을
// 안 넘기는 경로(`ollama run`·eval) 전용 기본이다 — 서빙 경로의 per-mode num_predict(S1)·
// AI_OLLAMA_NUM_CTX(S2)와 충돌하지 않는다. num_predict는 폭주 가드(넉넉한 상한)일 뿐 per-mode
// 짧은 값이 아니다(짧은 값은 런타임 maxTokensFor가 단일 원천). num_gpu는 호스트별이라 주석만.
function buildModelfile(baseModel, systemPrompt, opts = {}) {
  const numCtx = Math.max(2048, Number(opts.numCtx) || 6144);
  const numPredict = Math.max(256, Number(opts.numPredict) || 1024);
  const temperature = Number.isFinite(Number(opts.temperature)) ? Number(opts.temperature) : 0.25;
  return [
    `FROM ${baseModel}`,
    `SYSTEM """${String(systemPrompt).replace(/"""/g, '\\"\\"\\"')}"""`,
    `PARAMETER temperature ${temperature}`,
    `PARAMETER num_ctx ${numCtx}`,
    `PARAMETER num_predict ${numPredict}`,
    '# GPU 오프로드는 호스트별 — GPU 기기에서만: PARAMETER num_gpu <layers>',
    '',
  ].join('\n');
}

module.exports = { buildModelfile };
