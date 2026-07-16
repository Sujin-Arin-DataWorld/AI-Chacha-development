#!/usr/bin/env node
'use strict';

// Q4 3축 배포 게이트 (2026-07-15): 행동 + 직접QA + 도메인 축을 하나의 DEPLOY: GO/NO-GO로 묶는다.
// 게이트를 직접 돌리지 않는다(모델콜은 learn-fable·domain-eval 몫) — 그들의 durable 출력
// (eval/results/*.json)을 읽어 결정만 한다. 그래서 컨테이너에서 --dry-run·합성 입력으로 검증 가능.
//
// 실행 순서(사용자 기기): npm run chacha:learn:fable  →  npm run chacha:domain:eval  →  이 스크립트.
// 사용: node scripts/chacha-ft-gate.js --ft-model=chacha-qwen35-fable-ft [--dry-run]

const fs = require('node:fs');
const path = require('node:path');
const { decideDeploy, extractAxes } = require('./lib/ft-gate');

const ROOT = path.resolve(__dirname, '..');
const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
function argValue(name, fallback = '') {
  const p = args.find((a) => a.startsWith(`${name}=`));
  return p ? p.slice(name.length + 1) : fallback;
}
function num(name, fallback) {
  const raw = argValue(name, '');
  if (raw === '') return fallback; // 미지정 → 기본값 (Number('')=0 오설정 방지)
  const v = Number(raw);
  return Number.isFinite(v) ? v : fallback;
}

function latest(dir, filter) {
  if (!fs.existsSync(dir)) return null;
  const files = fs.readdirSync(dir).filter(filter).map((f) => ({ f, m: fs.statSync(path.join(dir, f)).mtimeMs })).sort((a, b) => b.m - a.m);
  if (!files.length) return null;
  try { return JSON.parse(fs.readFileSync(path.join(dir, files[0].f), 'utf-8')); } catch (e) { return null; }
}

function report(axes, floors, model) {
  const d = decideDeploy(axes, floors);
  console.log(`\n# 3축 배포 게이트 — ${model}`);
  for (const c of d.checks) {
    console.log(`  ${c.ok ? '✅' : '✗'} ${c.axis}: ${c.value == null ? '미측정' : c.value} (바닥 ${c.floor})`);
  }
  console.log(`\nDEPLOY: ${d.go ? 'GO' : 'NO-GO'}${d.go ? '' : ' — 미달 축을 해소하기 전 배포 금지(스타일 과적합 재발 방지)'}`);
  return d;
}

function main() {
  const model = argValue('--ft-model', 'chacha-qwen35-fable-ft');
  const floors = { behavior: num('--behavior-floor', 4.0), directQa: num('--directqa-floor', 4.0), domain: num('--domain-floor', 0.8), german: num('--german-floor', 0.7) };

  if (dryRun) {
    console.log('[드라이런] 배포 결정 로직 검증 (모델콜 0):');
    report({ behavior: 4.6, directQa: 4.4, domainPassRate: 0.9 }, floors, `${model} (합성 GO 예시 — 3축)`);
    report({ behavior: 4.6, directQa: 4.4, domainPassRate: 0.9, germanPassRate: 0.85 }, floors, `${model} (합성 GO — german 4축 편입)`);
    const d = report({ behavior: 4.8, directQa: 4.4, domainPassRate: 0.9, germanPassRate: 0.4 }, floors, `${model} (합성 NO-GO — german 바닥 미달)`);
    console.log(`\n[드라이런] 통과 — 실채점은 eval/results/에 learn-fable·domain-eval(·german-eval) 결과가 있을 때.`);
    process.exit(d ? 0 : 0);
  }

  const dir = path.join(ROOT, 'eval', 'results');
  const slug = model.replace(/[^\w.-]+/g, '_');
  // behavior는 learn-fable의 fable-<runId>.json — positive match. (버그 수정 AY-3: 이전엔 `!domain-`
  // 배제뿐이라 german-/translate-/code- eval 출력을 행동 결과로 오인했다. eval 러너 4종이 같은
  // 디렉터리에 쓰므로 fable- 접두로 정확히 짚는다.)
  // 버그 수정 2026-07-16: "최신 1개"만 읽으면 FT 평가 뒤 다른 모델 평가가 돌 때마다 FT축이
  // "미측정"으로 오판된다(v9 게이트에서 실측 — SYSTEM 단독 재평가가 최신 파일이 되자 NO-GO 오판).
  // 대상 모델의 axes가 든 "그 모델의 최신" 파일을 신선한 순으로 찾는다.
  const behaviorResult = (() => {
    const files = fs.readdirSync(dir)
      .filter((f) => f.startsWith('fable-') && f.endsWith('.json'))
      .map((f) => ({ f, m: fs.statSync(path.join(dir, f)).mtimeMs }))
      .sort((a, b) => b.m - a.m);
    for (const { f } of files) {
      try {
        const data = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf-8'));
        if (data && data.axes && data.axes[model]) return data;
      } catch { /* skip corrupt */ }
    }
    return latest(dir, (f) => f.startsWith('fable-') && f.endsWith('.json'));
  })();
  const byPrefix = (prefix) => latest(dir, (f) => f.startsWith(prefix) && f.includes(slug) && f.endsWith('.json'))
    || latest(dir, (f) => f.startsWith(prefix) && f.endsWith('.json'));
  const domainResult = byPrefix('domain-');
  const germanResult = byPrefix('german-');
  if (!behaviorResult) console.warn('⚠️ eval/results/에 learn-fable(fable-*.json) 결과 없음 — 먼저 npm run chacha:learn:fable');
  if (!domainResult) console.warn('⚠️ eval/results/에 domain-eval 결과 없음 — 먼저 npm run chacha:domain:eval');
  if (!germanResult) console.log('ℹ️ german-eval 결과 없음 — 독일어 축은 건너뜀(언어 특화 배포면 npm run chacha:german:eval).');

  const axes = extractAxes({ behaviorResult, domainResult, germanResult, model });
  const decision = report(axes, floors, model);

  // 결과를 finetune/runs/에 기록 (트립와이어·감사 추적).
  const runsDir = path.join(ROOT, 'finetune', 'runs');
  fs.mkdirSync(runsDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  fs.writeFileSync(path.join(runsDir, `gate-${model.replace(/[^\w.-]+/g, '_')}-${stamp}.json`),
    `${JSON.stringify({ model, decidedAt: new Date().toISOString(), axes, floors, go: decision.go, checks: decision.checks }, null, 2)}\n`, 'utf-8');
  process.exit(decision.go ? 0 : 1);
}

main();
