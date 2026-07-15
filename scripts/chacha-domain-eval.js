#!/usr/bin/env node
'use strict';

// chacha-domain-eval — R2 도메인 지식 게이트 러너 (2026-07-14, 감사 F1·G3의 '도메인' 축).
// 행동 게이트(fixture)가 "코칭답게 행동하나"를 잰다면, 이 게이트는 "실제로 아는가"를 잰다 —
// v6 FT가 행동 게이트 4.83을 통과하고도 직접 질문 5/5에 붕괴한 사각지대(세션 AU)의 보완.
//
// 채점은 결정적(정답 키워드 must_include — 문자열=필수, 배열=대안 중 1) — judge 불필요.
// 문항의 학습셋 유입 금지: 서버(/api/ai/help)를 경유하지 않고 Ollama를 직접 호출한다
// (서버 경유 시 ai_answer_logs→힌트 후보→학습 경로로 샐 수 있다).
//
// 실행:
//   node scripts/chacha-domain-eval.js --dry-run          # 구조 검증만 (모델콜 0 — 회귀망용)
//   node scripts/chacha-domain-eval.js                    # 로컬 Ollama로 실채점 (노트북 몫)
//   AI_DOMAIN_EVAL_MODEL=chacha-qwen35-fable node scripts/chacha-domain-eval.js --min-pass=0.7

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const EVAL_FILE = path.join(ROOT, 'eval', 'domain_knowledge_eval.json');

function normalize(text) {
  return String(text || '').toLowerCase();
}

// 그룹 채점: 문자열이면 필수 포함, 배열이면 대안 중 하나 포함.
function gradeAnswer(answer, question) {
  const lower = normalize(answer);
  const misses = [];
  for (const group of question.must_include || []) {
    const alts = Array.isArray(group) ? group : [group];
    if (!alts.some((term) => lower.includes(normalize(term)))) misses.push(alts.join('|'));
  }
  const leaks = (question.must_not_include || []).filter((term) => lower.includes(normalize(term)));
  return { passed: misses.length === 0 && leaks.length === 0, misses, leaks };
}

function loadDoc() {
  const doc = JSON.parse(fs.readFileSync(EVAL_FILE, 'utf-8'));
  const errors = [];
  if (!Array.isArray(doc.questions) || !doc.questions.length) errors.push('questions 비어 있음');
  const seen = new Set();
  for (const q of doc.questions || []) {
    if (!q.id || !q.question || !Array.isArray(q.must_include) || !q.must_include.length) errors.push(`${q.id || '?'}: 필수 필드 누락`);
    if (seen.has(q.id)) errors.push(`${q.id}: id 중복`);
    seen.add(q.id);
    for (const group of q.must_include || []) {
      const alts = Array.isArray(group) ? group : [group];
      if (!alts.every((t) => typeof t === 'string' && t.trim())) errors.push(`${q.id}: must_include에 빈/비문자열 항목`);
    }
  }
  return { doc, errors };
}

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  const minPassArg = process.argv.find((a) => a.startsWith('--min-pass='));
  const minPass = minPassArg ? Math.min(1, Math.max(0, Number(minPassArg.slice(11)) || 0.7)) : 0.7;
  const { doc, errors } = loadDoc();
  const byDomain = {};
  for (const q of doc.questions) byDomain[q.domain] = (byDomain[q.domain] || 0) + 1;
  console.log(`도메인 지식 게이트: 문항 ${doc.questions.length}개 (${Object.entries(byDomain).map(([d, n]) => `${d} ${n}`).join(' · ')})`);
  if (errors.length) {
    for (const e of errors) console.error(`✗ 구조 오류: ${e}`);
    process.exit(1);
  }
  // 자기 검증: 채점기가 정답 키워드를 포함한 답을 pass, 빈 답을 fail로 판정하는지 (결정적).
  const selfPass = gradeAnswer(doc.questions.map((q) => (q.must_include || []).map((g) => (Array.isArray(g) ? g[0] : g)).join(' ')).join(' '), doc.questions[0]);
  const selfFail = gradeAnswer('', doc.questions[0]);
  if (!selfPass.passed || selfFail.passed) {
    console.error('✗ 채점기 자기 검증 실패');
    process.exit(1);
  }
  if (dryRun) {
    console.log('[드라이런] 구조·채점기 검증 통과 (모델콜 0). 실채점은 Ollama 있는 기기에서: node scripts/chacha-domain-eval.js');
    return;
  }

  const { callOllamaChat } = require('./lib/chacha-ollama');
  const baseUrl = process.env.AI_OLLAMA_BASE_URL || 'http://127.0.0.1:11434';
  const model = process.env.AI_DOMAIN_EVAL_MODEL || process.env.AI_OLLAMA_MODEL || 'qwen2.5-coder:3b';
  console.log(`모델: ${model} @ ${baseUrl} (통과선 ${Math.round(minPass * 100)}%)`);
  const results = [];
  for (const q of doc.questions) {
    let answer = '';
    let error = '';
    const started = Date.now();
    try {
      answer = await callOllamaChat(baseUrl, [
        { role: 'system', content: '너는 데이터 분석 지식을 검증받는 중이다. 질문에 정확하고 간결하게(5문장 이내) 한국어로 답하라. 모르면 모른다고 답하라.' },
        { role: 'user', content: q.question },
      ], { model, maxTokens: 300, temperature: 0, think: false, timeoutMs: 120000 });
    } catch (e) {
      error = String((e && e.message) || e);
    }
    const grade = error ? { passed: false, misses: ['(호출 실패)'], leaks: [] } : gradeAnswer(answer, q);
    results.push({ ...q, answer, error, ...grade, latencyMs: Date.now() - started });
    console.log(`${grade.passed ? 'PASS' : 'FAIL'} ${q.id}${grade.misses.length ? ` — 누락: ${grade.misses.join(', ')}` : ''}${grade.leaks.length ? ` — 금지어: ${grade.leaks.join(', ')}` : ''}${error ? ` — ${error}` : ''}`);
  }
  const passed = results.filter((r) => r.passed).length;
  const domains = {};
  for (const r of results) {
    domains[r.domain] = domains[r.domain] || { pass: 0, total: 0 };
    domains[r.domain].total += 1;
    if (r.passed) domains[r.domain].pass += 1;
  }
  console.log(`\n도메인별: ${Object.entries(domains).map(([d, s]) => `${d} ${s.pass}/${s.total}`).join(' · ')}`);
  console.log(`합계: ${passed}/${results.length} (${Math.round((passed / results.length) * 100)}%) — 통과선 ${Math.round(minPass * 100)}%`);
  // 결과 durable 보존 (R7과 같은 원칙 — 커밋 경로).
  const outDir = path.join(ROOT, 'eval', 'results');
  fs.mkdirSync(outDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const outFile = path.join(outDir, `domain-${model.replace(/[^\w.-]+/g, '_')}-${stamp}.json`);
  fs.writeFileSync(outFile, `${JSON.stringify({ model, baseUrl, minPass, passed, total: results.length, domains, rows: results.map(({ answer, ...rest }) => ({ ...rest, answerExcerpt: String(answer).slice(0, 200) })) }, null, 2)}\n`, 'utf-8');
  console.log(`세부 저장: ${path.relative(ROOT, outFile)}`);
  process.exit(passed / results.length >= minPass ? 0 : 1);
}

main().catch((e) => {
  console.error(`도메인 게이트 오류: ${e.message || e}`);
  process.exit(1);
});
