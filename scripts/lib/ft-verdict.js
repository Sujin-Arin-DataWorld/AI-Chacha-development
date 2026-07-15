'use strict';

// FT 실행기록 트립와이어의 순수 로직 (2026-07-15, Q3/R1). chacha-ft-verdict-guard.js가 배선.
//
// 규칙: docs/chacha-finetune.md 실행기록 표에서 "배포 판정"(게이트 통과 ✅ / SYSTEM→FT 점수 화살표
// / 명시적 배포)이 있는 행은 val loss가 회수돼 있어야 하고 매칭되는 finetune/runs/*.json이 있어야
// 한다. 아니면 위반 — v6 붕괴("게이트 4.83 ✅ 통과했으나 실사용 붕괴, loss 미회수라 사전 진단 불가")의
// 재발을 막는 트립와이어다. 단 "배포 금지/철회/과적합" 표기된 행은 살아있는 배포 주장이 아니므로 면제.

// 실행기록 표 파싱 — chacha-status.js:116과 같은 줄머리 앵커로 섹션을 잡는다.
function parseExecTable(md) {
  const hm = String(md || '').match(/\n## 실행 기록[^\n]*\n([\s\S]*)$/);
  const sec = hm ? hm[1] : '';
  const rows = [];
  for (const line of sec.split('\n')) {
    const t = line.trim();
    if (!t.startsWith('|')) continue;
    if (/^\|[\s|:-]+\|?$/.test(t)) continue; // 구분선
    if (t.includes('날짜') && t.includes('트랙')) continue; // 헤더
    if (t.includes('아직 없음')) continue; // placeholder
    const cols = t.replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
    rows.push({ raw: t, cols });
  }
  return rows;
}

// "SYSTEM판 → FT판" 점수 화살표 / 게이트 통과 ✅ / 명시적 배포 → 살아있는 배포 판정.
function detectDeployVerdict(cell) {
  const s = String(cell || '');
  if (/✅/.test(s)) return true;
  if (/\d\.\d+\s*(→|->)/.test(s)) return true; // 4.81 → ... 4.83
  if (/배포\s*(완료|승인|가능|함|전환)|deployed\b/i.test(s)) return true;
  return false;
}

// 철회/배포 금지/과적합 붕괴 표기 → 역사적 판정, loss 요구 면제.
function isRetracted(cell) {
  return /배포\s*금지|배포금지|deploy-?ban|철회|과적합|재발\s*위험|보류/i.test(String(cell || ''));
}

// val loss 셀이 실제 숫자를 담고 있는가 (미회수/미실행/공백이면 false).
function isLossRecovered(cell) {
  const s = String(cell || '').trim();
  if (!s) return false;
  if (/미회수|미실행/.test(s)) return false;
  return /\d\.\d/.test(s);
}

// 표 행 배열 → 위반 목록. cols[5]=val loss, cols[7]=판정 (8열 표준).
function checkRows(rows) {
  const violations = [];
  for (const row of rows) {
    if (row.cols.length < 8) continue; // 파싱 불가 행은 건너뜀(크래시 금지)
    const valLoss = row.cols[5];
    const verdict = row.cols[7];
    if (detectDeployVerdict(verdict) && !isRetracted(verdict) && !isLossRecovered(valLoss)) {
      violations.push({ date: row.cols[0], dataset: row.cols[2], reason: 'deploy 판정인데 val loss 미회수 (트립와이어)', valLoss, verdict });
    }
  }
  return violations;
}

// finetune/runs/<snapshot>.json 스키마 검증 — loss 숫자가 없으면 "판정" 기입 불가 원칙의 데이터측.
function validateRunRecord(obj) {
  const errors = [];
  const req = (cond, msg) => { if (!cond) errors.push(msg); };
  req(obj && typeof obj === 'object', 'run 레코드가 객체가 아님');
  if (!obj || typeof obj !== 'object') return errors;
  req(Number.isFinite(Number(obj.schemaVersion)), 'schemaVersion 누락/비수치');
  req(typeof obj.snapshotVersion === 'string' && obj.snapshotVersion.trim(), 'snapshotVersion 누락');
  req(obj.datasetSha256 && typeof obj.datasetSha256.train === 'string' && typeof obj.datasetSha256.val === 'string', 'datasetSha256.{train,val} 누락');
  req(typeof obj.baseLoadId === 'string' && obj.baseLoadId.trim(), 'baseLoadId 누락(⑥-1셀 로드 ID)');
  req(obj.hyperparams && typeof obj.hyperparams === 'object', 'hyperparams 누락');
  const loss = obj.loss || {};
  const hasEpoch = Array.isArray(loss.perEpoch) && loss.perEpoch.length > 0;
  const hasHistory = Array.isArray(loss.history) && loss.history.length > 0;
  req(hasEpoch || hasHistory, 'loss.perEpoch/history 둘 다 비어있음 — loss 없이는 판정 불가');
  req(Number.isFinite(Number(loss.bestEvalLoss)), 'loss.bestEvalLoss 누락/비수치');
  req(obj.gate && typeof obj.gate === 'object', 'gate 결과 누락');
  return errors;
}

module.exports = { parseExecTable, detectDeployVerdict, isRetracted, isLossRecovered, checkRows, validateRunRecord };
