'use strict';

// buildModelfile 단위 테스트 (node --test — npm run test:modelfile). S3.

const test = require('node:test');
const assert = require('node:assert/strict');

const { buildModelfile } = require('../lib/modelfile');

test('기본값: temperature 0.25 + num_ctx 6144 + num_predict 1024 베이킹', () => {
  const mf = buildModelfile('qwen3.5:9b', '너는 코치다');
  assert.match(mf, /^FROM qwen3\.5:9b$/m);
  assert.match(mf, /^PARAMETER temperature 0\.25$/m);
  assert.match(mf, /^PARAMETER num_ctx 6144$/m);
  assert.match(mf, /^PARAMETER num_predict 1024$/m);
  assert.match(mf, /# GPU 오프로드는 호스트별/);
});

test('SYSTEM 삼중따옴표 이스케이프', () => {
  const mf = buildModelfile('m', 'a """b""" c');
  assert.ok(mf.includes('SYSTEM """a \\"\\"\\"b\\"\\"\\" c"""'));
});

test('env 오버라이드 반영 + 하한 클램프', () => {
  assert.match(buildModelfile('m', 's', { numCtx: 8192, numPredict: 2048 }), /num_ctx 8192[\s\S]*num_predict 2048/);
  assert.match(buildModelfile('m', 's', { numCtx: 100 }), /num_ctx 2048/); // 하한 2048
  assert.match(buildModelfile('m', 's', { numPredict: 10 }), /num_predict 256/); // 하한 256
});

test('undefined 옵션은 기본값으로 낙하 (env 미설정 경로)', () => {
  const mf = buildModelfile('m', 's', { numCtx: undefined, numPredict: undefined });
  assert.match(mf, /num_ctx 6144/);
  assert.match(mf, /num_predict 1024/);
});
