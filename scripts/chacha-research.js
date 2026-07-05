#!/usr/bin/env node
'use strict';

// chacha-research — 리서치 모드 CLI.
// 사용: npm run chacha:research -- "질문"              (원격 합성 — .env AI_API_KEY 필요)
//       npm run chacha:research -- --dry "질문"        (로컬 수집만, 네트워크 없음)
//       npm run chacha:research -- --url=https://... "질문"   (화이트리스트 URL 추가)

const fs = require('node:fs');
const path = require('node:path');

const { runResearchPipeline, FETCH_WHITELIST } = require('./lib/research-pipeline');
const { ensureDir } = require('./lib/chacha-common');

const ROOT = path.resolve(__dirname, '..');

async function main() {
  const argv = process.argv.slice(2);
  const dry = argv.includes('--dry');
  const urls = argv.filter((a) => a.startsWith('--url=')).map((a) => a.slice(6));
  const question = argv.filter((a) => !a.startsWith('--')).join(' ').trim();

  if (!question) {
    console.error('사용법: npm run chacha:research -- "질문" [--dry] [--url=https://...]');
    console.error(`fetch 화이트리스트: ${FETCH_WHITELIST.join(', ')}`);
    process.exit(1);
  }

  const result = await runResearchPipeline({ root: ROOT, question, urls, dry, onLog: (m) => console.log(`  · ${m}`) });
  if (!result.ok) {
    console.error(`실패: ${result.error}`);
    process.exit(1);
  }
  if (result.dry) {
    console.log(`\n[드라이런] 로컬 소스 ${result.sources.length}건. ${result.noteKo}`);
    return;
  }

  console.log('\n===== 리서치 리포트 =====\n');
  console.log(result.reportKo);
  const outDir = path.join(ROOT, 'out', 'research');
  ensureDir(outDir);
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const outFile = path.join(outDir, `research-${stamp}.md`);
  fs.writeFileSync(outFile, `# ${result.question}\n\n${result.reportKo}\n\n---\n${result.honesty}\n`, 'utf-8');
  console.log(`\n저장: ${path.relative(ROOT, outFile)}`);
  if (result.rejectedUrls.length) console.log(`거부된 URL(화이트리스트 밖): ${result.rejectedUrls.join(', ')}`);
}

main().catch((e) => {
  console.error(`리서치 오류: ${e && e.message ? e.message : e}`);
  process.exit(1);
});
