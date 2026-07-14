#!/usr/bin/env node
'use strict';

// chacha-translate-eval — R3-t 번역 게이트 러너 (2026-07-14, 감사 F8: 번역 품질 게이트 0건).
// 결정적 검사만: 원문 보존 리터럴(preserve — 코드·고유명사·자리표시자·수치 포맷) ·
// 기대어(include, 배열=대안) · 언어 판별(to 언어다움 + 잔류 원문 문자). judge 불필요.
// 시스템 프롬프트는 서버(serveAiTranslate)와 같은 규칙을 재기술한다 — 문항의 학습 유입 방지를
// 위해 서버를 경유하지 않고 Ollama 직접 호출 (도메인 게이트와 같은 원칙).
//
// 실행: --dry-run(구조·검사기 검증, 모델콜 0 — 회귀망용) / 실채점은 Ollama 있는 기기.

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const EVAL_FILE = path.join(ROOT, 'eval', 'translate_eval.json');

const HANGUL_RE = /[가-힣]/;

function checkLanguage(text, to) {
  const issues = [];
  if (to === 'ko') {
    if (!HANGUL_RE.test(text)) issues.push('한국어 목표인데 한글 없음');
  } else {
    if (HANGUL_RE.test(text)) issues.push(`${to} 목표인데 한글 잔류`);
    if (to === 'de' && !/\b(der|die|das|und|ist|für|mit|von|wird|bitte|am)\b/i.test(text) && !/[äöüß]/i.test(text)) {
      issues.push('독일어다운 표지(관사·움라우트) 없음');
    }
    if (to === 'en' && !/\b(the|is|are|to|of|will|was|has|at)\b/i.test(text)) issues.push('영어다운 표지 없음');
  }
  return issues;
}

function gradeTranslation(translated, testCase) {
  const text = String(translated || '');
  const issues = [];
  if (!text.trim()) return { passed: false, issues: ['빈 번역'] };
  for (const literal of testCase.preserve || []) {
    if (!text.includes(literal)) issues.push(`보존 실패: ${literal}`);
  }
  const lower = text.toLowerCase();
  for (const group of testCase.include || []) {
    const alts = Array.isArray(group) ? group : [group];
    if (!alts.some((term) => lower.includes(String(term).toLowerCase()))) issues.push(`기대어 누락: ${alts.join('|')}`);
  }
  issues.push(...checkLanguage(text, testCase.to));
  return { passed: issues.length === 0, issues };
}

function loadDoc() {
  const doc = JSON.parse(fs.readFileSync(EVAL_FILE, 'utf-8'));
  const errors = [];
  const seen = new Set();
  for (const c of doc.cases || []) {
    if (!c.id || !c.text || !c.to) errors.push(`${c.id || '?'}: 필수 필드 누락`);
    if (seen.has(c.id)) errors.push(`${c.id}: id 중복`);
    seen.add(c.id);
  }
  if (!(doc.cases || []).length) errors.push('cases 비어 있음');
  return { doc, errors };
}

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  const { doc, errors } = loadDoc();
  console.log(`번역 게이트: ${doc.cases.length}문장 (${doc.cases.map((c) => `${c.from}→${c.to}`).join(', ')})`);
  if (errors.length) {
    for (const e of errors) console.error(`✗ 구조 오류: ${e}`);
    process.exit(1);
  }
  // 검사기 자기 검증 — 올바른 독일어 번역은 pass, 원문 그대로(한글 잔류)는 fail.
  const good = gradeTranslation('Bitte senden Sie den Bericht **wichtig** bis Freitag im März.', doc.cases[0]);
  const bad = gradeTranslation(doc.cases[0].text, doc.cases[0]);
  if (!good.passed || bad.passed) {
    console.error(`✗ 검사기 자기 검증 실패: good=${JSON.stringify(good.issues)} bad=${bad.passed}`);
    process.exit(1);
  }
  if (dryRun) {
    console.log('[드라이런] 구조·검사기 검증 통과 (모델콜 0). 실채점: node scripts/chacha-translate-eval.js (Ollama 필요)');
    return;
  }

  const { callOllamaChat } = require('./lib/chacha-ollama');
  const baseUrl = process.env.AI_OLLAMA_BASE_URL || 'http://127.0.0.1:11434';
  const model = process.env.AI_TRANSLATE_EVAL_MODEL || process.env.AI_OLLAMA_MODEL || 'qwen2.5-coder:3b';
  const LANG_LABEL = { ko: '한국어', de: '독일어(Deutsch)', en: '영어(English)' };
  console.log(`모델: ${model} @ ${baseUrl}`);
  const results = [];
  for (const testCase of doc.cases) {
    let translated = '';
    let error = '';
    try {
      // serveAiTranslate와 같은 규칙 (번역문만·서식 보존·코드/고유명사 유지).
      translated = await callOllamaChat(baseUrl, [
        {
          role: 'system',
          content: [
            `당신은 정확한 번역기입니다. 사용자가 준 텍스트를 ${LANG_LABEL[testCase.to] || testCase.to}로 번역합니다.`,
            '- 번역문만 출력합니다. 설명·주석·감싸는 따옴표 없이.',
            '- 원문의 서식/줄바꿈/마크다운을 최대한 보존합니다.',
            '- 고유명사·코드·식별자·숫자 표기는 번역하지 않고 그대로 둡니다.',
          ].join('\n'),
        },
        { role: 'user', content: `${LANG_LABEL[testCase.to] || testCase.to}로 번역:\n\n${testCase.text}` },
      ], { model, maxTokens: 400, temperature: 0, think: false, timeoutMs: 120000 });
    } catch (e) {
      error = String((e && e.message) || e);
    }
    const grade = error ? { passed: false, issues: [error] } : gradeTranslation(translated, testCase);
    results.push({ id: testCase.id, from: testCase.from, to: testCase.to, ...grade, translated: String(translated).slice(0, 200) });
    console.log(`${grade.passed ? 'PASS' : 'FAIL'} ${testCase.id}${grade.issues.length ? ` — ${grade.issues.join(' | ')}` : ''}`);
  }
  const passed = results.filter((r) => r.passed).length;
  console.log(`\n합계: ${passed}/${results.length}`);
  const outDir = path.join(ROOT, 'eval', 'results');
  fs.mkdirSync(outDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const outFile = path.join(outDir, `translate-${model.replace(/[^\w.-]+/g, '_')}-${stamp}.json`);
  fs.writeFileSync(outFile, `${JSON.stringify({ model, passed, total: results.length, rows: results }, null, 2)}\n`, 'utf-8');
  console.log(`세부 저장: ${path.relative(ROOT, outFile)}`);
  process.exit(passed === results.length ? 0 : 1);
}

main().catch((e) => {
  console.error(`번역 게이트 오류: ${e.message || e}`);
  process.exit(1);
});
