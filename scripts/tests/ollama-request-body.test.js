'use strict';

// ollamaChatRequestBody 단위 테스트 (node --test — npm run test:ollama-body).
// S2 num_ctx 배선 검증 — 서빙 경로가 KV 창을 실제로 넘기는지, null/0을 안전하게 무시하는지.

const test = require('node:test');
const assert = require('node:assert/strict');

const { ollamaChatRequestBody } = require('../lib/chacha-ollama');

test('numCtx 유한값은 options.num_ctx로 전달 (S2)', () => {
  const body = ollamaChatRequestBody({ model: 'm', messages: [], numCtx: 6144 });
  assert.equal(body.options.num_ctx, 6144);
});

test('numCtx 미지정이면 num_ctx 미설정 (Ollama 기본 유지)', () => {
  const body = ollamaChatRequestBody({ model: 'm', messages: [] });
  assert.equal('num_ctx' in body.options, false);
});

test('numCtx null/0은 무시 (Number(null)=0 오설정 방지)', () => {
  assert.equal('num_ctx' in ollamaChatRequestBody({ numCtx: null }).options, false);
  assert.equal('num_ctx' in ollamaChatRequestBody({ numCtx: 0 }).options, false);
});

test('maxTokens→num_predict·think:false 계약 불변', () => {
  const body = ollamaChatRequestBody({ model: 'm', messages: [], maxTokens: 220, think: false });
  assert.equal(body.options.num_predict, 220);
  assert.equal(body.think, false);
});
