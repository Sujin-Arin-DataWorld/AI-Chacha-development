#!/usr/bin/env node
// office-smoke — Ollama 없이 5개 예시 스펙 빌드 + 빌드된 PDF 재추출(왕복)까지 6케이스 스모크.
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
let builtPdfPath = null;
for (const [type, builder] of CASES) {
  const spec = path.join(OFFICE, 'examples', `${type}.spec.json`);
  const proc = spawnSync(PY, [path.join(OFFICE, builder), spec], { encoding: 'utf8' });
  let result = null;
  try { result = JSON.parse(proc.stdout); } catch {}
  if (proc.status === 0 && result && result.ok && fs.existsSync(result.path)) {
    const size = fs.statSync(result.path).size;
    console.log(`✓ ${type.padEnd(6)} → ${path.relative(ROOT, result.path)} (${size} bytes)`);
    if (type === 'pdf') builtPdfPath = result.path;
    if (result.warnings && result.warnings.length) {
      console.log(`  ⚠ ${result.warnings.join(' | ')}`);
    }
  } else {
    failed += 1;
    console.error(`✗ ${type} 실패 (exit ${proc.status})`);
    // spawn 자체가 실패하면(ENOENT 등) stdout/stderr가 null — String() 가드 없이는 여기서 크래시해
    // 진짜 원인(python .venv 부재)이 가려진다.
    console.error(`  stdout: ${String(proc.stdout || '').trim().slice(0, 400)}`);
    console.error(`  stderr: ${String(proc.stderr || '').trim().slice(0, 400)}`);
    if (proc.error) {
      console.error(`  spawn error: ${proc.error.message}`);
      if (!fs.existsSync(PY)) {
        console.error(`  → python .venv 없음(${path.relative(ROOT, PY)}) — 다음을 먼저 실행하세요:`);
        console.error('    python3 -m venv --system-site-packages .venv && .venv/bin/pip install -r requirements-office.txt');
      }
    }
  }
}

// 6번째 케이스: 방금 빌드한 PDF를 extract_pdf_data.py로 재추출 — 생성→추출 왕복 검증
if (builtPdfPath) {
  const proc = spawnSync(PY, [path.join(OFFICE, 'extract_pdf_data.py'), builtPdfPath, '--auto', '--format', 'json'],
    { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
  let qa = null;
  try { qa = JSON.parse(proc.stdout); } catch {}
  if (proc.status === 0 && qa && qa.ok && qa.text && qa.text.chars > 0) {
    console.log(`✓ pdf-extract → ${qa.pages_extracted}쪽 · 텍스트 ${qa.text.chars}자 · 표 ${qa.tables.count}개 (${qa.triage.classification})`);
    if (qa.warnings && qa.warnings.length) console.log(`  ⚠ ${qa.warnings.join(' | ')}`);
  } else {
    failed += 1;
    console.error(`✗ pdf-extract 실패 (exit ${proc.status})`);
    console.error(`  stdout: ${String(proc.stdout || '').trim().slice(0, 400)}`);
    console.error(`  stderr: ${String(proc.stderr || '').trim().slice(0, 400)}`);
  }
} else {
  failed += 1;
  console.error('✗ pdf-extract 건너뜀 — 선행 pdf 빌드 실패');
}

process.exit(failed ? 1 : 0);
