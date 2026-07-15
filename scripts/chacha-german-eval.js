#!/usr/bin/env node
'use strict';

// chacha-german-eval — 독일어 C1 게이트 러너 (2026-07-15, G5 — german/schreiben 축의 "실제로 하나").
// 결정적 검사만(judge 불필요): 정답 키워드 그룹(must_include — 배열=대안 중 1) + 언어 표지
// (de=독일어다움 필수 / mixed=독일어+한국어 병행 — 몰입+메타 규칙의 기계 검사).
// 문항의 학습셋 유입 금지: 서버(/api/ai/help)를 경유하지 않고 Ollama를 직접 호출한다
// (도메인·번역 게이트와 같은 원칙). 시스템 프롬프트는 서버 GERMAN_C1_CONTEXT와 같은 규칙 재기술.
// 주의: 로컬 소형 모델 채점은 **바닥선 게이트**다 — C1 정품질은 원격 NIM 몫(라우터 +8이 보내는 곳).
//
// 실행:
//   node scripts/chacha-german-eval.js --dry-run     # 구조·채점기 검증만 (모델콜 0 — 회귀망용)
//   node scripts/chacha-german-eval.js               # 로컬 Ollama 실채점 (노트북 몫)
//   AI_GERMAN_EVAL_MODEL=chacha-llama8-fable node scripts/chacha-german-eval.js --min-pass=0.7

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const EVAL_FILE = path.join(ROOT, 'eval', 'german_eval.json');

const HANGUL_RE = /[가-힣]/;
const GERMAN_MARKER_RE = /[äöüß]|(?<![A-Za-z])(der|die|das|und|ist|für|mit|von|wird|werden|nicht|sich)(?![A-Za-z])/i;

function normalize(text) {
  return String(text || '').toLowerCase();
}

function checkLanguage(text, expect) {
  const issues = [];
  const hasGerman = GERMAN_MARKER_RE.test(text);
  const hasHangul = HANGUL_RE.test(text);
  if (expect === 'de') {
    if (!hasGerman) issues.push('독일어 표지(관사·움라우트) 없음');
  } else if (expect === 'mixed') {
    // 몰입+한국어 메타 규칙의 기계 검사: 독일어 예문과 한국어 설명이 둘 다 있어야 한다.
    if (!hasGerman) issues.push('독일어 표지 없음 (몰입 위반)');
    if (!hasHangul) issues.push('한국어 메타 설명 없음');
  }
  return issues;
}

// 그룹 채점: 문자열이면 필수 포함, 배열이면 대안 중 하나 포함 (domain-eval과 동일 규약).
function gradeAnswer(answer, question) {
  const lower = normalize(answer);
  const misses = [];
  if (!lower.trim()) return { passed: false, misses: ['(빈 답)'], leaks: [], languageIssues: [] };
  for (const group of question.must_include || []) {
    const alts = Array.isArray(group) ? group : [group];
    if (!alts.some((term) => lower.includes(normalize(term)))) misses.push(alts.join('|'));
  }
  const leaks = (question.must_not_include || []).filter((term) => lower.includes(normalize(term)));
  const languageIssues = checkLanguage(String(answer || ''), question.expect_language);
  return { passed: misses.length === 0 && leaks.length === 0 && languageIssues.length === 0, misses, leaks, languageIssues };
}

// 서버 GERMAN_C1_CONTEXT(server.js)와 같은 규칙의 재기술 — 서버 미경유 원칙 때문에 문자열을
// 직접 들지 않고 여기서 다시 쓴다 (translate-eval 전례).
const SYSTEM_PROMPT = [
  '너는 C1 수준 독일어 튜터다 (한국어 화자 학습자 대상).',
  '독일어 몰입을 허용·권장한다 — 예문·표현·수정본은 독일어로, 까다로운 설명은 한국어로 병행한다.',
  '첨삭 요청(독일어 문장이 들어오면): ① 오류표(원문|유형|수정|근거) ② 수정본 전문 ③ C1 대안. 수정본이 곧 정답이므로 완전한 형태로 제공한다.',
  '지어낸 문법 규칙·예외는 금지. 불확실하면 불확실하다고 말한다.',
].join('\n');

function loadDoc() {
  const doc = JSON.parse(fs.readFileSync(EVAL_FILE, 'utf-8'));
  const errors = [];
  if (!Array.isArray(doc.questions) || !doc.questions.length) errors.push('questions 비어 있음');
  const seen = new Set();
  for (const q of doc.questions || []) {
    if (!q.id || !q.prompt || !Array.isArray(q.must_include) || !q.must_include.length) errors.push(`${q.id || '?'}: 필수 필드 누락`);
    if (!['german', 'schreiben'].includes(q.mode)) errors.push(`${q.id}: mode는 german|schreiben (실측 ${q.mode})`);
    if (!['de', 'mixed'].includes(q.expect_language)) errors.push(`${q.id}: expect_language는 de|mixed (실측 ${q.expect_language})`);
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
  const byMode = {};
  for (const q of doc.questions) byMode[q.mode] = (byMode[q.mode] || 0) + 1;
  console.log(`독일어 C1 게이트: 문항 ${doc.questions.length}개 (${Object.entries(byMode).map(([m, n]) => `${m} ${n}`).join(' · ')})`);
  if (errors.length) {
    for (const e of errors) console.error(`✗ 구조 오류: ${e}`);
    process.exit(1);
  }
  // 채점기 자기 검증 (결정적): 정답 키워드+독일어 표지+한글이 든 답은 pass, 빈 답은 fail.
  const q0 = doc.questions[0];
  const goodAnswer = `${(q0.must_include || []).map((g) => (Array.isArray(g) ? g[0] : g)).join(' ')} — die Umformung ist korrekt. 설명입니다.`;
  const selfPass = gradeAnswer(goodAnswer, { ...q0, expect_language: 'mixed' });
  const selfFail = gradeAnswer('', q0);
  const langCheck = checkLanguage('완전히 한국어뿐인 답', 'de');
  if (!selfPass.passed || selfFail.passed || !langCheck.length) {
    console.error(`✗ 채점기 자기 검증 실패 (pass=${selfPass.passed}, fail=${selfFail.passed}, lang=${langCheck.length})`);
    process.exit(1);
  }
  if (dryRun) {
    console.log('[드라이런] 구조·채점기 검증 통과 (모델콜 0). 실채점은 Ollama 있는 기기에서: node scripts/chacha-german-eval.js');
    return;
  }

  const { callOllamaChat } = require('./lib/chacha-ollama');
  const baseUrl = process.env.AI_OLLAMA_BASE_URL || 'http://127.0.0.1:11434';
  const model = process.env.AI_GERMAN_EVAL_MODEL || process.env.AI_OLLAMA_MODEL || 'llama3.2:3b';
  console.log(`모델: ${model} @ ${baseUrl} (통과선 ${Math.round(minPass * 100)}% — 로컬 바닥선 게이트, C1 정품질은 원격 NIM 몫)`);
  const results = [];
  for (const q of doc.questions) {
    let answer = '';
    let error = '';
    const started = Date.now();
    const userContent = q.mode === 'schreiben' ? `다음 독일어 작문을 첨삭해줘:\n\n${q.prompt}` : q.prompt;
    try {
      answer = await callOllamaChat(baseUrl, [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: userContent },
      ], { model, maxTokens: 500, temperature: 0, think: false, timeoutMs: 120000 });
    } catch (e) {
      error = String((e && e.message) || e);
    }
    const grade = error ? { passed: false, misses: ['(호출 실패)'], leaks: [], languageIssues: [] } : gradeAnswer(answer, q);
    results.push({ ...q, answer, error, ...grade, latencyMs: Date.now() - started });
    const issueText = [
      grade.misses.length ? `누락: ${grade.misses.join(', ')}` : '',
      grade.leaks.length ? `금지어: ${grade.leaks.join(', ')}` : '',
      (grade.languageIssues || []).length ? `언어: ${grade.languageIssues.join(', ')}` : '',
      error || '',
    ].filter(Boolean).join(' — ');
    console.log(`${grade.passed ? 'PASS' : 'FAIL'} ${q.id}${issueText ? ` — ${issueText}` : ''}`);
  }
  const passed = results.filter((r) => r.passed).length;
  const modes = {};
  for (const r of results) {
    modes[r.mode] = modes[r.mode] || { pass: 0, total: 0 };
    modes[r.mode].total += 1;
    if (r.passed) modes[r.mode].pass += 1;
  }
  console.log(`\n모드별: ${Object.entries(modes).map(([m, s]) => `${m} ${s.pass}/${s.total}`).join(' · ')}`);
  console.log(`합계: ${passed}/${results.length} (${Math.round((passed / results.length) * 100)}%) — 통과선 ${Math.round(minPass * 100)}%`);
  // 결과 durable 보존 (R7과 같은 원칙 — 커밋 경로).
  const outDir = path.join(ROOT, 'eval', 'results');
  fs.mkdirSync(outDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const outFile = path.join(outDir, `german-${model.replace(/[^\w.-]+/g, '_')}-${stamp}.json`);
  fs.writeFileSync(outFile, `${JSON.stringify({ model, baseUrl, minPass, passed, total: results.length, modes, rows: results.map(({ answer, ...rest }) => ({ ...rest, answerExcerpt: String(answer).slice(0, 200) })) }, null, 2)}\n`, 'utf-8');
  console.log(`세부 저장: ${path.relative(ROOT, outFile)}`);
  process.exit(passed / results.length >= minPass ? 0 : 1);
}

main().catch((e) => {
  console.error(`독일어 게이트 오류: ${e.message || e}`);
  process.exit(1);
});
