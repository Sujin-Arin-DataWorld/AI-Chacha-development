'use strict';

// ft-verdict 단위 테스트 (node --test — npm run test:ft-verdict). Q3 트립와이어.

const test = require('node:test');
const assert = require('node:assert/strict');

const { parseExecTable, detectDeployVerdict, isRetracted, isLossRecovered, checkRows, validateRunRecord } = require('../lib/ft-verdict');

// v6의 실제 판정/loss 텍스트(주석 전 상태) — 트립와이어가 오늘 이 행을 잡아야 함.
const V6_VERDICT_RAW = 'qwen35(SYSTEM) 4.81 → qwen35ft(FT) 4.83 ✅ — 기준선 4.76 초과 (v5는 max=1200 cap으로 대체·삭제됨 → v6 다음은 v7)';
const V6_VERDICT_ANNOTATED = `${V6_VERDICT_RAW}. ⚠️ 배포 금지(세션 AU): 실사용 직접 Q&A 5/5 실패 = 과적합 붕괴. val loss 미회수.`;
const V6_VALLOSS = '미회수 (노트북 ⑥/⑨셀 출력 없음)';

test('detectDeployVerdict: ✅·점수화살표·명시배포 감지', () => {
  assert.equal(detectDeployVerdict(V6_VERDICT_RAW), true); // ✅ + "4.81 →"
  assert.equal(detectDeployVerdict('미회수 · Ollama 미등록'), false); // v3식
  assert.equal(detectDeployVerdict('GGUF 로컬 존재. 등록 완료. 전환 전 반드시 게이트'), false); // v4식 — "전환 전"은 배포 아님
  assert.equal(detectDeployVerdict('배포 완료'), true);
});

test('isLossRecovered: 미회수/공백은 false, 실수치는 true', () => {
  assert.equal(isLossRecovered(V6_VALLOSS), false);
  assert.equal(isLossRecovered('미회수'), false);
  assert.equal(isLossRecovered(''), false);
  assert.equal(isLossRecovered('train 0.42 / val 0.31'), true);
  assert.equal(isLossRecovered('val 0.059'), true);
});

test('isRetracted: 배포 금지/과적합/철회 감지', () => {
  assert.equal(isRetracted(V6_VERDICT_ANNOTATED), true);
  assert.equal(isRetracted(V6_VERDICT_RAW), false);
});

test('checkRows: 주석 전 v6 행 = 위반 (트립와이어 동작 증명)', () => {
  const rows = [{ raw: '', cols: ['2026-07-10', 'behavior', 'v6-2026-07-07', '미회수', 'chacha-qwen35-fable-ft', V6_VALLOSS, '게이트 14/14', V6_VERDICT_RAW] }];
  const v = checkRows(rows);
  assert.equal(v.length, 1);
  assert.match(v[0].reason, /트립와이어/);
});

test('checkRows: 배포 금지 주석된 v6 = 면제(위반 아님)', () => {
  const rows = [{ raw: '', cols: ['2026-07-10', 'behavior', 'v6', '미회수', 'ft', V6_VALLOSS, '게이트', V6_VERDICT_ANNOTATED] }];
  assert.equal(checkRows(rows).length, 0);
});

test('checkRows: 배포 판정 + loss 회수됨 = 통과 (미래 정상 행)', () => {
  const rows = [{ raw: '', cols: ['2026-08', 'behavior', 'v9', 'Qwen3-8B', 'ft', 'train 0.40 / val 0.33', '3축 GO', 'SYSTEM 4.7 → FT 4.85 ✅'] }];
  assert.equal(checkRows(rows).length, 0);
});

test('checkRows: 미회수 + 무판정(v3식) = 합법', () => {
  const rows = [{ raw: '', cols: ['2026-07-06', 'behavior', 'v3', '미회수', 'ft', '미회수', '미회수', '미회수 · Ollama 미등록'] }];
  assert.equal(checkRows(rows).length, 0);
});

test('parseExecTable: 실제 finetune.md에서 배포 판정 행이 모두 면제/loss회수 (주석 후 그린)', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const md = fs.readFileSync(path.join(__dirname, '..', '..', 'docs', 'chacha-finetune.md'), 'utf-8');
  const rows = parseExecTable(md);
  assert.ok(rows.length >= 3, '실행기록 행 파싱됨');
  assert.equal(checkRows(rows).length, 0, 'v6 주석 후 위반 0건이어야 함');
});

test('validateRunRecord: 필수 키 + loss 강제', () => {
  const ok = {
    schemaVersion: 1, snapshotVersion: 'v9-2026-07-14',
    datasetSha256: { train: 'a', val: 'b' }, baseLoadId: 'Qwen3-8B',
    hyperparams: { epochs: 2 },
    loss: { perEpoch: [{ epoch: 1, evalLoss: 0.3 }], bestEvalLoss: 0.3 },
    gate: { directQaPass: 3 },
  };
  assert.deepEqual(validateRunRecord(ok), []);
  const noLoss = { ...ok, loss: { perEpoch: [], history: [] } };
  assert.ok(validateRunRecord(noLoss).some((e) => /loss/.test(e)));
  assert.ok(validateRunRecord({}).length >= 5);
});
