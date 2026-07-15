#!/usr/bin/env node
'use strict';

// chacha-exemplars — 트레이너의 검증된 문제(prompt·solution·explanation)를
// "성공 패턴" few-shot 재료로 추출한다 (Dense RAG: 지식이 아니라 해결 방식을 주입).
// 출력: knowledge/exemplars.json → chacha-corpus-index가 kind:'exemplar'로 인덱싱.
//
// 정답 유출 가드: retrieveContext는 학습자가 현재 풀고 있는 문제의 exemplar를 제외한다
// (chacha-knowledge.js) — 여기서는 exemplar id에 세트/문제 id를 보존해 그 필터가 동작하게 한다.
//
// 실행: npm run chacha:exemplars

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const PROBLEMS_DIR = path.join(ROOT, 'problems');
const OUT_FILE = path.join(ROOT, 'knowledge', 'exemplars.json');
const MAX_TEXT = 1500;

function clip(text, max) {
  const s = String(text || '');
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

function extractSolution(problem) {
  // solution_text: german(어학) 세트의 정본 정답 (2026-07-15 — 미인식이면 힌트 폴백으로 격하됐다)
  for (const key of ['solution_sql', 'solution_py', 'solution_r', 'solution_code', 'solution', 'solution_text']) {
    if (problem[key]) return { code: String(problem[key]), key };
  }
  return null;
}

function main() {
  const items = [];
  let setsScanned = 0;
  for (const engine of fs.readdirSync(PROBLEMS_DIR)) {
    const dir = path.join(PROBLEMS_DIR, engine);
    if (!fs.statSync(dir).isDirectory()) continue;
    for (const name of fs.readdirSync(dir).sort()) {
      if (!name.endsWith('.json')) continue;
      let set;
      try {
        set = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf-8'));
      } catch {
        continue;
      }
      const problems = Array.isArray(set.problems) ? set.problems : [];
      if (!problems.length) continue;
      setsScanned += 1;
      for (const problem of problems) {
        if (!problem.prompt || !problem.explanation) continue;
        const solution = extractSolution(problem);
        const parts = [
          `[과제] ${clip(problem.prompt, 400)}`,
          solution ? `[검증된 풀이 (${set.dialect || set.lang || engine})]\n${clip(solution.code, 500)}` : (problem.hints && problem.hints.length ? `[접근 힌트] ${clip(problem.hints[0], 200)}` : ''),
          `[핵심 원리] ${clip(problem.explanation, 400)}`,
        ].filter(Boolean);
        items.push({
          id: `${set.id}:${problem.id}`,
          title: `${set.title || set.id} · ${problem.id} (${problem.level || ''})`.trim(),
          engine,
          hasSolution: Boolean(solution),
          text: clip(parts.join('\n'), MAX_TEXT),
        });
      }
    }
  }

  const payload = {
    version: 1,
    generatedAt: new Date().toISOString(),
    note: '트레이너 검증 문제에서 추출한 성공 패턴 few-shot. 학습자의 현재 문제와 같은 id는 주입에서 제외된다.',
    count: items.length,
    items,
  };
  fs.writeFileSync(OUT_FILE, `${JSON.stringify(payload, null, 1)}\n`, 'utf-8');
  const withSolution = items.filter((i) => i.hasSolution).length;
  console.log(`exemplar ${items.length}개 추출 (풀이 포함 ${withSolution}, 세트 ${setsScanned}개) → ${path.relative(ROOT, OUT_FILE)}`);
  console.log('인덱스 반영: npm run chacha:corpus:index');
}

main();
