#!/usr/bin/env node
'use strict';

// chacha-critic — Actor-Critic 자가검증 루프 CLI.
// 사용: npm run chacha:critic -- <파일> [--request="검토 관점"] [--rounds=2] [--write]
//   --write 없이는 원본을 절대 덮어쓰지 않는다 — 수정본은 out/critic/에 저장.

const fs = require('node:fs');
const path = require('node:path');

const { runCriticLoop } = require('./lib/critic-loop');

const ROOT = path.resolve(__dirname, '..');

async function main() {
  const argv = process.argv.slice(2);
  const file = argv.find((a) => !a.startsWith('--'));
  const request = (argv.find((a) => a.startsWith('--request=')) || '').slice(10);
  const rounds = Number((argv.find((a) => a.startsWith('--rounds=')) || '').slice(9)) || 2;
  const write = argv.includes('--write');

  if (!file || !fs.existsSync(file)) {
    console.error('사용법: npm run chacha:critic -- <파일> [--request="..."] [--rounds=2] [--write]');
    process.exit(1);
  }

  const result = await runCriticLoop({
    root: ROOT,
    filePath: path.resolve(file),
    request,
    maxRounds: rounds,
    onLog: (m) => console.log(`  · ${m}`),
  });

  console.log('');
  for (const round of result.rounds || []) {
    if (round.check && !round.check.ok) {
      for (const finding of round.check.findings) console.log(`[검사:${finding.tool}]\n${finding.output}\n`);
    }
    if (round.critic && round.critic.analysisKo) {
      console.log(`[critic 분석 R${round.round}] ${round.critic.analysisKo}`);
      if (round.critic.remainingRisksKo) console.log(`[남은 위험] ${round.critic.remainingRisksKo}`);
    }
    if (round.criticError) console.log(`[critic 오류] ${round.criticError}`);
  }
  console.log(`\n결과: ${result.ok ? '검사 통과' : '문제 잔존'} — ${result.honesty || ''}`);

  const changed = result.finalCode && result.finalCode.trim() !== fs.readFileSync(file, 'utf-8').trim();
  if (changed) {
    if (write) {
      fs.writeFileSync(file, result.finalCode, 'utf-8');
      console.log(`수정본을 원본에 반영: ${file}`);
    } else {
      const outFile = path.join(ROOT, 'out', 'critic', `revised-${path.basename(file)}`);
      fs.mkdirSync(path.dirname(outFile), { recursive: true });
      fs.writeFileSync(outFile, result.finalCode, 'utf-8');
      console.log(`수정본 저장(원본 무변경): ${path.relative(ROOT, outFile)} — 반영하려면 --write`);
    }
  }
  process.exit(result.ok ? 0 : 1);
}

main().catch((e) => {
  console.error(`critic 오류: ${e && e.message ? e.message : e}`);
  process.exit(1);
});
