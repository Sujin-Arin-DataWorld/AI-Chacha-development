#!/usr/bin/env node
// run-python — npm 스크립트용 파이썬 런처 (python3 하드코딩 제거).
// repo .venv 우선(python-bin.js), 없으면 PATH의 python3(유닉스)/python(윈도우).
// PYTHONUTF8=1 강제: 윈도우 ANSI 코드페이지(cp1252 등)로 한글이 깨지는 것과
// BOM 섞인 산출물을 막는다 — 파이썬은 utf-8 모드에서 BOM 없는 UTF-8로 쓴다.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { venvPython } = require('./python-bin');

const ROOT = path.resolve(__dirname, '..', '..');
const args = process.argv.slice(2);
if (!args.length) {
  console.error('사용법: node scripts/lib/run-python.js <script.py> [인자...]');
  process.exit(2);
}

const venv = venvPython(ROOT);
const bin = fs.existsSync(venv) ? venv : process.platform === 'win32' ? 'python' : 'python3';
const res = spawnSync(bin, args, {
  stdio: 'inherit',
  cwd: ROOT,
  env: { ...process.env, PYTHONUTF8: '1' },
});
if (res.error) {
  console.error(`파이썬 실행 실패(${bin}): ${res.error.message}`);
  process.exit(127);
}
process.exit(res.status == null ? 1 : res.status);
