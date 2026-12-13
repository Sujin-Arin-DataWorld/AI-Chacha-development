#!/usr/bin/env node
// 서버(localhost) 없이 열리는 정적 트레이너를 dist-static/ 에 만든다.
//   npm run web:static                  → dist-static/ (GitHub Pages 워크플로가 이 폴더를 배포)
//   node scripts/build-static.js --no-build → JSON만 다시 쓰기(디버그용)
// server.js의 읽기 전용 API 3종(/api/manifest · /api/index · /api/set/:id)을 같은 내용의
// JSON 파일로 미리 써 두고, web/src/shared/staticApi.js가 런타임에 그 파일로 돌린다.
// index는 server.js serveIndex와 같은 규칙(정답류 필드 없이 id·level만)으로 만든다.
// 개인 데이터(예: 로컬 CSV)는 manifest에 등록된 문제 세트가 아니므로 포함되지 않는다.
'use strict';

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const PROBLEMS = path.join(ROOT, 'problems');
const OUT = path.join(ROOT, 'dist-static');
const noBuild = process.argv.includes('--no-build');

if (!noBuild) {
  execSync('npx vite build', {
    cwd: ROOT,
    stdio: 'inherit',
    env: { ...process.env, VITE_STATIC_SITE: '1' },
  });
}

const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf-8'));
const manifest = readJson(path.join(PROBLEMS, 'manifest.json'));
const apiDir = path.join(OUT, 'static-api');
const setDir = path.join(apiDir, 'set');
fs.mkdirSync(setDir, { recursive: true });

const totals = { 기초: 0, 심화: 0, 현업: 0, all: 0 };
const indexSets = [];
let written = 0;
const skipped = [];

for (const s of manifest.sets || []) {
  const file = path.resolve(PROBLEMS, s.file);
  if (!file.startsWith(path.resolve(PROBLEMS) + path.sep) || !/^[A-Za-z0-9._-]+$/.test(s.id)) {
    skipped.push(s.id + ' (invalid path/id)');
    continue;
  }
  let data;
  try {
    data = readJson(file);
  } catch (e) {
    skipped.push(s.id + ' (' + e.message + ')');
    indexSets.push({ id: s.id, lang: s.lang, title: s.title, count: 0, problems: [] });
    continue;
  }
  fs.writeFileSync(path.join(setDir, s.id + '.json'), JSON.stringify(data));
  written += 1;
  const problems = (data.problems || []).map((p) => ({ id: p.id, level: p.level }));
  for (const p of problems) {
    if (Object.prototype.hasOwnProperty.call(totals, p.level)) totals[p.level] += 1;
    totals.all += 1;
  }
  indexSets.push({ id: s.id, lang: s.lang, title: s.title, count: problems.length, problems });
}

fs.writeFileSync(path.join(apiDir, 'manifest.json'), JSON.stringify(manifest));
fs.writeFileSync(path.join(apiDir, 'index.json'), JSON.stringify({ totals, sets: indexSets }));
// GitHub Pages의 Jekyll 처리를 끈다(밑줄로 시작하는 파일 무시 방지).
fs.writeFileSync(path.join(OUT, '.nojekyll'), '');

console.log(`static-api: 세트 ${written}/${(manifest.sets || []).length}개, 문제 ${totals.all}개 → ${path.relative(ROOT, apiDir)}`);
if (skipped.length) {
  console.error('건너뜀: ' + skipped.join(', '));
  process.exitCode = 1;
}
