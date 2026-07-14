#!/usr/bin/env node
'use strict';

// 자가 개선 루프의 "주간 1명령" — 오프라인으로 되는 준비 단계를 순서 실행하고,
// 원격 키/Colab이 필요한 월간 단계는 실행하지 않고 명령만 안내한다 (하는 척 금지).
// 전체 루프 설계: docs/chacha-self-learning.md
// 사용: npm run chacha:self-update [-- --snapshot]

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const FEEDBACK_FILE = path.join(ROOT, 'logs', 'router_feedback.jsonl');
const TRIGGER_USER_FEEDBACK = 30; // 재학습 트리거: 실사용 rating>=4 피드백 건수 (self-learning.md)

function run(label, cmd, cmdArgs) {
  console.log(`\n▶ ${label}`);
  const result = spawnSync(cmd, cmdArgs, { cwd: ROOT, stdio: 'inherit', shell: process.platform === 'win32' });
  if (result.status !== 0) {
    console.error(`  ✖ 실패 (exit ${result.status}) — 아래 단계는 계속 진행`);
    return false;
  }
  return true;
}

function feedbackStats() {
  const stats = { user: 0, userPositive: 0, pipeline: 0 };
  if (!fs.existsSync(FEEDBACK_FILE)) return stats;
  for (const line of fs.readFileSync(FEEDBACK_FILE, 'utf-8').split(/\r?\n/)) {
    if (!line.trim()) continue;
    try {
      const row = JSON.parse(line);
      if (row.source === 'fable-learning') stats.pipeline += 1;
      else {
        stats.user += 1;
        if ((row.rating || 0) >= 4) stats.userPositive += 1;
      }
    } catch (e) { /* skip */ }
  }
  return stats;
}

// D5 힌트 후보 초안(2026-07-14, 감사 F16 후속): 모델이 답한 빈발 질문을 로컬 힌트 후보
// 스켈레톤으로 뽑는다 — 제로콜 응답률(모델을 안 부르고 답하는 비율)을 올리는 재료.
// 자동 반영 금지: 초안은 out/에만 쓰고, 사람이 ko/example을 채워 score>=9로 만들어
// eval/local_hint_candidates.json에 옮긴 뒤 chacha:promote로 승격한다.
function draftHintCandidates() {
  const logFile = path.join(ROOT, 'eval', 'ai_answer_logs.jsonl');
  if (!fs.existsSync(logFile)) {
    console.log('  ai_answer_logs 없음 — 힌트 후보 초안 생략 (이 기기에서 모델 응답 이력 없음)');
    return;
  }
  const counts = new Map();
  for (const line of fs.readFileSync(logFile, 'utf-8').split(/\r?\n/)) {
    if (!line.trim()) continue;
    try {
      const row = JSON.parse(line);
      if (!row.question || row.provider === 'local') continue; // 이미 로컬이 답한 건 후보가 아니다
      const key = String(row.question).toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 120);
      if (key.length < 6) continue;
      const entry = counts.get(key) || { count: 0, sample: row.question, mode: row.mode };
      entry.count += 1;
      counts.set(key, entry);
    } catch (e) { /* skip */ }
  }
  const frequent = [...counts.values()].filter((e) => e.count >= 3).sort((a, b) => b.count - a.count).slice(0, 20);
  if (!frequent.length) {
    console.log('  빈발 질문(3회+) 없음 — 힌트 후보 초안 생략');
    return;
  }
  const draft = frequent.map((e) => ({
    _draft: `모델이 ${e.count}회 답한 빈발 질문 — ko/example을 채우고 score를 매겨 eval/local_hint_candidates.json으로 옮긴 뒤 chacha:promote`,
    keyword: '',
    aliases: [],
    concept: '',
    question_sample: e.sample,
    mode: e.mode || 'hint',
    count: e.count,
    ko: '',
    example: '',
    next_question: '',
    de: '',
    score: 0,
  }));
  const outDir = path.join(ROOT, 'out', 'chacha');
  fs.mkdirSync(outDir, { recursive: true });
  const outFile = path.join(outDir, 'local-hint-candidates-draft.json');
  fs.writeFileSync(outFile, `${JSON.stringify(draft, null, 2)}\n`, 'utf-8');
  console.log(`  힌트 후보 초안 ${draft.length}건 → ${path.relative(ROOT, outFile)} (사람 검토 후 승격 — 자동 반영 금지)`);
}

function snapshotDataset() {
  const outDir = path.join(ROOT, 'out', 'finetune');
  const files = ['chacha_sft.train.jsonl', 'chacha_sft.val.jsonl'].filter((f) => fs.existsSync(path.join(outDir, f)));
  if (!files.length) {
    console.log('  스냅샷 대상 없음 — out/finetune/chacha_sft.*.jsonl 미생성 (먼저 chacha:dataset 실행)');
    return;
  }
  const datasetsDir = path.join(ROOT, 'finetune', 'datasets');
  fs.mkdirSync(datasetsDir, { recursive: true });
  const existing = fs.readdirSync(datasetsDir).filter((d) => /^v\d+/.test(d));
  // 다음 버전 = 기존 최대 버전 + 1. 개수(existing.length)+1은 중간 버전이 빠지면(예: v5 부재)
  // 이미 있는 번호와 충돌한다 — v1~v4,v6 상태에서 6을 다시 만들어 v6 중복이 나던 버그를 수정.
  const maxVersion = existing.reduce((m, d) => {
    const n = parseInt((d.match(/^v(\d+)/) || [])[1], 10);
    return Number.isFinite(n) ? Math.max(m, n) : m;
  }, 0);
  const nextVersion = maxVersion + 1;
  const stamp = new Date().toISOString().slice(0, 10);
  const destDir = path.join(datasetsDir, `v${nextVersion}-${stamp}`);
  fs.mkdirSync(destDir, { recursive: true });
  const manifest = { version: nextVersion, createdAt: new Date().toISOString(), files: {}, originCounts: {}, targetCounts: {} };
  // origin별 집계 + 시드 단언 — 망각 방지 규칙 2(시드 영구 포함)·4(추가 데이터 역추적)의 기계화.
  let seedCount = 0;
  const bodies = new Map();
  for (const f of files) {
    const body = fs.readFileSync(path.join(outDir, f));
    bodies.set(f, body);
    for (const line of body.toString('utf-8').split('\n')) {
      if (!line.trim()) continue;
      let origin = 'unparsed';
      let target = null;
      try {
        const meta = JSON.parse(line).meta || {};
        origin = meta.origin || 'no-origin';
        if (origin === 'nemotron-rule') target = meta.target || '?';
      } catch (e) { /* unparsed로 집계 */ }
      manifest.originCounts[origin] = (manifest.originCounts[origin] || 0) + 1;
      if (target) manifest.targetCounts[target] = (manifest.targetCounts[target] || 0) + 1;
      if (String(origin).startsWith('seed-')) seedCount += 1;
    }
  }
  const seedFile = path.join(ROOT, 'finetune', 'seed_dataset.jsonl');
  const seedLines = fs.existsSync(seedFile)
    ? fs.readFileSync(seedFile, 'utf-8').split('\n').filter((l) => l.trim()).length
    : 0;
  if (seedLines && seedCount < seedLines) {
    console.error(`  ✖ 스냅샷 중단: 시드 ${seedLines}건 중 ${seedCount}건만 데이터셋에 존재 — 망각 방지 규칙 2 위반.`);
    console.error('    시드는 리플레이 데이터라 항상 전량 포함이어야 한다. chacha:dataset을 다시 빌드한 뒤 재시도.');
    return;
  }
  // 페르소나 커버리지 단언 — v5·v7이 빌더 기본 --max=1200 절단으로 coach·coding만 담긴 채 스냅샷된 사고의 기계화 방지.
  // 기대 target = knowledge/*_persona_fable.json 파일명 접두(coach·coding·design·office·research).
  const expectedTargets = fs.readdirSync(path.join(ROOT, 'knowledge'))
    .filter((f) => f.endsWith('_persona_fable.json'))
    .map((f) => f.replace('_persona_fable.json', ''));
  const ruleTotal = manifest.originCounts['nemotron-rule'] || 0;
  const missingTargets = ruleTotal ? expectedTargets.filter((t) => !manifest.targetCounts[t]) : [];
  if (missingTargets.length) {
    console.error(`  ✖ 스냅샷 중단: nemotron-rule ${ruleTotal}건에 페르소나 ${missingTargets.join(', ')} 가 0건 — 빌더 --max 절단 의심.`);
    console.error('    chacha:dataset 을 --max 상향(예: --max=3000)으로 재빌드한 뒤 재시도. (v7이 이렇게 잘린 채 스냅샷됐던 사고의 재발 방지)');
    return;
  }
  for (const f of files) {
    fs.writeFileSync(path.join(destDir, f), bodies.get(f));
    const body = bodies.get(f);
    manifest.files[f] = { lines: body.toString('utf-8').split('\n').filter((l) => l.trim()).length, sha256: crypto.createHash('sha256').update(body).digest('hex') };
  }
  fs.writeFileSync(path.join(destDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf-8');
  console.log(`  origin별: ${Object.entries(manifest.originCounts).map(([o, n]) => `${o} ${n}`).join(' · ')} (시드 ${seedCount}/${seedLines} 포함 확인)`);
  if (Object.keys(manifest.targetCounts).length) console.log(`  nemotron-rule 페르소나별: ${Object.entries(manifest.targetCounts).map(([t, n]) => `${t} ${n}`).join(' · ')}`);
  console.log(`  스냅샷 저장: finetune/datasets/v${nextVersion}-${stamp}/ (${files.map((f) => `${f} ${manifest.files[f].lines}행`).join(', ')})`);
  console.log('  → 커밋하고, Colab 학습 후 docs/chacha-finetune.md 실행 기록 표에 이 버전을 적는다 (데이터셋↔모델 1:1 추적).');
}

function main() {
  const snapshot = process.argv.includes('--snapshot');
  console.log('=== Chacha 자가 개선 — 주간 준비 (오프라인) ===');
  console.log('원격 키·Colab이 필요한 단계는 실행하지 않고 안내만 한다 (docs/chacha-self-learning.md).');

  // 1) 지식 자가 확장 — 새로 푼 문제를 exemplar로, 코퍼스 인덱스 재생성
  run('exemplar 재추출 (problems/ → knowledge/exemplars.json)', 'node', ['scripts/chacha-exemplars.js']);
  run('코퍼스 청크 인덱스 재생성 (knowledge/corpus_index.json — 파생물)', 'node', ['scripts/chacha-corpus.js', 'index']);
  // 1.5) 세션 수확 초안 — session/<타임스탬프>/ 기록을 traces.md 후보 초안으로 (자동 append 아님,
  //      사람이 검토 후 append — CLAUDE.md 규율 3). session/ 없는 기기에서는 안내만 하고 통과.
  run('세션 수확 초안 (session/*/ → out/chacha/session-harvest/draft-traces.md)', 'node', ['scripts/chacha-session-harvest.js']);

  // 2) 피드백 현황 + 라우터 학습 프리뷰 (dry-run — 가중치 파일은 건드리지 않음)
  const stats = feedbackStats();
  console.log(`\n▶ 피드백 현황: 실사용 ${stats.user}건 (rating≥4: ${stats.userPositive}건) · 파이프라인산 ${stats.pipeline}건`);
  run('라우터 학습 프리뷰 (dry-run — 반영은 --write로 별도)', 'node', ['scripts/chacha-router-learn.js']);

  // 2.5) 제로콜 확장 재료 — 모델이 답한 빈발 질문을 로컬 힌트 후보 초안으로 (D5, 사람 검토 후 승격)
  console.log('\n▶ 로컬 힌트 후보 초안 (제로콜 응답률 확장 재료)');
  draftHintCandidates();

  // 3) 스냅샷 (옵션)
  if (snapshot) {
    console.log('\n▶ 데이터셋 스냅샷');
    snapshotDataset();
  }

  // 4) 상태 파일 갱신
  run('STATUS.md 재생성', 'node', ['scripts/chacha-status.js']);

  // 5) 월간 단계 안내 — 트리거 판정 포함
  console.log('\n=== 월간 재학습 트리거 판정 ===');
  const triggered = stats.userPositive >= TRIGGER_USER_FEEDBACK;
  console.log(`실사용 긍정 피드백 ${stats.userPositive}/${TRIGGER_USER_FEEDBACK}건 → ${triggered ? '✅ 재학습 권장' : '⏳ 아직 (또는 월 1회 정기 실행)'}`);
  console.log('\n재학습 절차 (키/Colab 필요 — docs/chacha-self-learning.md 3절):');
  console.log('  1. npm run chacha:dataset -- --synthesize      # teacher 합성 (캐시로 이어달리기 가능)');
  console.log('  2. npm run chacha:self-update -- --snapshot     # 데이터셋 스냅샷 커밋');
  console.log('  3. Colab: finetune/chacha_qlora_colab.ipynb (T4) → GGUF → ollama create');
  console.log('  4. 게이트: node scripts/chacha-learn-fable.js --models=qwen35,qwen35ft --skip-stage=distill,feedback,learn');
  console.log('     + node scripts/coach/eval_model.js / scripts/problemset/eval_model.js');
  console.log('  5. 게이트 통과 시에만 .env 교체 (이전 모델명을 finetune.md 표에 기록 — 롤백 대비)');
}

main();
