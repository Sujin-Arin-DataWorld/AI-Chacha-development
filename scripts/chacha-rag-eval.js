#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { evaluateAnswer, renderLocalHint, retrieveContext } = require('./lib/chacha-knowledge');

const ROOT = path.join(__dirname, '..');
const evalFile = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.join(ROOT, 'eval', 'chacha_rag_eval.json');

if (!fs.existsSync(evalFile)) {
  console.error(`eval file not found: ${evalFile}`);
  process.exit(1);
}

const cases = JSON.parse(fs.readFileSync(evalFile, 'utf-8'));
if (!Array.isArray(cases)) {
  console.error('eval file must be a JSON array');
  process.exit(1);
}

// corpus_index.json은 .gitignore 대상 — 신규 체크아웃엔 없다. 없으면 retrieval 케이스가
// 조용히 빈 결과로 떨어져 6/11 착시가 난다(2026-07-14 실측). 오프라인·결정적 빌드이므로
// 여기서 1회 자동 생성하고, 그래도 실패하면 원인을 명시하고 exit 1 한다.
if (cases.some((rule) => rule.type === 'retrieval')) {
  const { buildIndex, loadIndex, INDEX_REL } = require('./lib/chacha-corpus-index');
  if (!loadIndex(ROOT)) {
    console.log(`corpus 인덱스 없음(${INDEX_REL}) — 자동 생성 시도 (오프라인·결정적)`);
    try {
      buildIndex(ROOT);
    } catch (e) {
      console.error(`corpus 인덱스 자동 생성 실패: ${e.message}`);
    }
    if (!loadIndex(ROOT)) {
      console.error(`FAIL — retrieval 케이스는 인덱스 없이는 전부 무의미(SKIP 불가). 수동 생성: npm run chacha:corpus:index`);
      process.exit(1);
    }
  }
}

// 두 종류의 케이스를 지원한다:
// (기존) 로컬 힌트 품질 — renderLocalHint 답변을 evaluateAnswer로 채점
// (신규) type:"retrieval" — retrieveContext 검색 결과가 기대 소스/종류를 포함하는지 검증
function runRetrievalCase(rule) {
  const input = rule.input || { question: rule.question };
  const hits = retrieveContext(ROOT, input, { limit: rule.limit || 6 });
  const failures = [];
  for (const expected of rule.expectSourceIncludes || []) {
    if (!hits.some((hit) => hit.source.includes(expected))) failures.push(`소스 미포함: ${expected}`);
  }
  for (const expectedKind of rule.expectKinds || []) {
    if (!hits.some((hit) => hit.kind === expectedKind)) failures.push(`kind 미포함: ${expectedKind}`);
  }
  for (const banned of rule.forbidSourceIncludes || []) {
    if (hits.some((hit) => hit.source.includes(banned))) failures.push(`금지 소스 포함: ${banned}`);
  }
  return {
    id: rule.id,
    passed: failures.length === 0,
    score: failures.length === 0 ? 1 : 0,
    maxScore: 1,
    words: hits.length,
    leakHits: [],
    question: rule.question || JSON.stringify(input).slice(0, 80),
    answer: hits.map((hit) => `[${hit.kind}] ${hit.source} (${hit.score})`).join('\n'),
  };
}

const results = cases.map((rule) => {
  if (rule.type === 'retrieval') return runRetrievalCase(rule);
  const answer = renderLocalHint(ROOT, { question: rule.question }, { deAssist: 'compact' }) || '';
  return {
    ...evaluateAnswer(answer, rule),
    question: rule.question,
    answer,
  };
});

for (const result of results) {
  const status = result.passed ? 'PASS' : 'FAIL';
  console.log(`${status} ${result.id}: ${result.score}/${result.maxScore} (${result.words} words)`);
  if (!result.passed) {
    console.log(`  question: ${result.question}`);
    console.log(`  leaks: ${result.leakHits.join(', ') || '-'}`);
    console.log(`  answer: ${result.answer}`);
  }
}

const passed = results.filter((r) => r.passed).length;
console.log(`\n${passed}/${results.length} local Chacha eval cases passed.`);
if (passed !== results.length) process.exit(1);
