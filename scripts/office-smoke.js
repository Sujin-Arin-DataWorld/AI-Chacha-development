#!/usr/bin/env node
// office-smoke — Ollama 없이 5개 예시 스펙을 전부 빌드하는 스모크 테스트.
// 실행: npm run office:smoke
'use strict';

const path = require('path');
const { spawnSync } = require('child_process');
const fs = require('fs');

const { venvPython } = require('./lib/python-bin');

const ROOT = path.resolve(__dirname, '..');
const PY = venvPython(ROOT);
const OFFICE = path.join(ROOT, 'scripts', 'office');

const CASES = [
  ['docx', 'build_docx.py'],
  ['xlsx', 'build_xlsx.py'],
  ['pptx', 'build_pptx.py'],
  ['pdf', 'build_pdf.py'],
  ['design', 'build_design_html.py'],
];

let failed = 0;
for (const [type, builder] of CASES) {
  const spec = path.join(OFFICE, 'examples', `${type}.spec.json`);
  const proc = spawnSync(PY, [path.join(OFFICE, builder), spec], { encoding: 'utf8' });
  let result = null;
  try { result = JSON.parse(proc.stdout); } catch {}
  if (proc.status === 0 && result && result.ok && fs.existsSync(result.path)) {
    const size = fs.statSync(result.path).size;
    console.log(`✓ ${type.padEnd(6)} → ${path.relative(ROOT, result.path)} (${size} bytes)`);
    if (result.warnings && result.warnings.length) {
      console.log(`  ⚠ ${result.warnings.join(' | ')}`);
    }
  } else {
    failed += 1;
    console.error(`✗ ${type} 실패 (exit ${proc.status})`);
    console.error(`  stdout: ${proc.stdout.trim()}`);
    console.error(`  stderr: ${proc.stderr.trim().slice(0, 400)}`);
  }
}

process.exit(failed ? 1 : 0);
