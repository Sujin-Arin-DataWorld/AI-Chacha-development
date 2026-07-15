#!/usr/bin/env node
'use strict';

// chacha-code-eval — R3-c 코딩·크리틱 게이트 러너 (2026-07-14, 감사 F9: 코딩 도구 게이트 0건).
// 두 축:
//   kind:code   — 모델이 생성한 코드를 **실제 실행**으로 채점 (.venv python, 케이스의 assert).
//                 모델 필요 — 노트북 몫. 코드펜스 추출 실패·실행 실패 = FAIL.
//   kind:critic — 심어 둔 결함 코드를 critic-loop의 실검사(py_compile·node --check, 키 불필요)가
//                 잡는지. **결정적 — 컨테이너 dry-run에서도 실행**된다.
// 문항 학습 유입 금지: 서버(/api/ai/code)를 경유하지 않고 Ollama 직접 호출.
//
// 실행: --dry-run(구조 + critic 축 실검사 — 모델콜 0, 회귀망용) / 전체는 Ollama 있는 기기.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const EVAL_FILE = path.join(ROOT, 'eval', 'code_eval.json');
const { venvPython } = require('./lib/python-bin');

function extractCodeFence(answer, lang) {
  const text = String(answer || '');
  const fences = [...text.matchAll(/```([a-zA-Z0-9]*)\n([\s\S]*?)```/g)];
  const match = fences.find((m) => !m[1] || m[1].toLowerCase().startsWith((lang || '').slice(0, 2)))
    || fences[0];
  return match ? match[2] : null;
}

function runPython(code) {
  const py = venvPython(ROOT);
  const pyBin = fs.existsSync(py) ? py : 'python3';
  const tmp = path.join(os.tmpdir(), `chacha-code-eval-${process.pid}-${Math.random().toString(36).slice(2)}.py`);
  fs.writeFileSync(tmp, code, 'utf-8');
  try {
    const proc = spawnSync(pyBin, [tmp], { encoding: 'utf-8', timeout: 20000 });
    return { ok: proc.status === 0, output: String(proc.stderr || proc.stdout || '').slice(0, 400) };
  } finally {
    try { fs.unlinkSync(tmp); } catch { /* */ }
  }
}

function runCriticCase(testCase) {
  // critic-loop의 실검사(①)만 — 키 없이 결정적. LLM 라운드는 이 게이트의 대상이 아니다
  // (그건 원격 teacher 품질이지 우리 배선 품질이 아님).
  const { runCriticLoop } = require('./lib/critic-loop');
  return runCriticLoop({ root: ROOT, code: testCase.code, lang: testCase.lang, maxRounds: 1 }).then((result) => {
    const findings = result.rounds && result.rounds[0] && result.rounds[0].check ? result.rounds[0].check.findings || [] : [];
    if (testCase.expectClean) {
      return { passed: findings.length === 0, detail: findings.length ? `오탐 ${findings.length}건` : '정상 코드 통과' };
    }
    const hit = findings.some((f) => String(f.tool || '').includes(testCase.expectFinding));
    return { passed: hit, detail: hit ? `${testCase.expectFinding} 적발` : `기대 도구(${testCase.expectFinding}) 미적발 — findings: ${findings.map((f) => f.tool).join(',') || '없음'}` };
  });
}

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  const doc = JSON.parse(fs.readFileSync(EVAL_FILE, 'utf-8'));
  const codeCases = doc.cases.filter((c) => c.kind === 'code');
  const criticCases = doc.cases.filter((c) => c.kind === 'critic');
  console.log(`코딩·크리틱 게이트: code ${codeCases.length} · critic ${criticCases.length}`);
  const structural = doc.cases.filter((c) => !c.id || (c.kind === 'code' && (!c.request || !c.test)) || (c.kind === 'critic' && !c.code));
  if (structural.length) {
    console.error(`✗ 구조 오류 ${structural.length}건: ${structural.map((c) => c.id || '?').join(', ')}`);
    process.exit(1);
  }

  const results = [];
  // critic 축 — 결정적이라 dry-run에서도 실행 (게이트 자산이 살아있음을 회귀망이 보증).
  for (const testCase of criticCases) {
    const grade = await runCriticCase(testCase);
    results.push({ id: testCase.id, kind: 'critic', ...grade });
    console.log(`${grade.passed ? 'PASS' : 'FAIL'} ${testCase.id} — ${grade.detail}`);
  }

  if (dryRun) {
    const criticFailed = results.filter((r) => !r.passed).length;
    console.log(`[드라이런] critic 축 ${results.length - criticFailed}/${results.length} · code 축 ${codeCases.length}건은 모델 필요(스킵). 전체: node scripts/chacha-code-eval.js`);
    process.exit(criticFailed ? 1 : 0);
  }

  const { callOllamaChat } = require('./lib/chacha-ollama');
  const baseUrl = process.env.AI_OLLAMA_BASE_URL || 'http://127.0.0.1:11434';
  const model = process.env.AI_CODE_EVAL_MODEL || process.env.AI_OLLAMA_MODEL || 'qwen2.5-coder:3b';
  console.log(`모델: ${model} @ ${baseUrl}`);
  for (const testCase of codeCases) {
    let grade = { passed: false, detail: '' };
    try {
      const answer = await callOllamaChat(baseUrl, [
        { role: 'system', content: '당신은 코딩 도우미입니다. 요청한 함수를 파이썬 코드펜스(```python)로만 작성하세요. 표준 라이브러리만 사용, 설명은 1줄 이내.' },
        { role: 'user', content: testCase.request },
      ], { model, maxTokens: 500, temperature: 0, think: false, timeoutMs: 180000 });
      const code = extractCodeFence(answer, testCase.lang);
      if (!code) grade = { passed: false, detail: '코드펜스 없음' };
      else {
        const run = runPython(`${code}\n\n${testCase.test}\n`);
        grade = { passed: run.ok, detail: run.ok ? '실행 채점 통과' : `실행 실패: ${run.output}` };
      }
    } catch (e) {
      grade = { passed: false, detail: String((e && e.message) || e) };
    }
    results.push({ id: testCase.id, kind: 'code', ...grade });
    console.log(`${grade.passed ? 'PASS' : 'FAIL'} ${testCase.id} — ${grade.detail}`);
  }
  const passed = results.filter((r) => r.passed).length;
  console.log(`\n합계: ${passed}/${results.length}`);
  const outDir = path.join(ROOT, 'eval', 'results');
  fs.mkdirSync(outDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const outFile = path.join(outDir, `code-${model.replace(/[^\w.-]+/g, '_')}-${stamp}.json`);
  fs.writeFileSync(outFile, `${JSON.stringify({ model, passed, total: results.length, rows: results }, null, 2)}\n`, 'utf-8');
  console.log(`세부 저장: ${path.relative(ROOT, outFile)}`);
  process.exit(passed === results.length ? 0 : 1);
}

main().catch((e) => {
  console.error(`코딩 게이트 오류: ${e.message || e}`);
  process.exit(1);
});
