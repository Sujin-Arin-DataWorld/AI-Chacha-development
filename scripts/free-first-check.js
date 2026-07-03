#!/usr/bin/env node
'use strict';

const cp = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const failures = [];

function rel(file) {
  return path.relative(ROOT, file);
}

function commandExists(cmd, args = ['--version']) {
  const result = cp.spawnSync(cmd, args, {
    cwd: ROOT,
    encoding: 'utf-8',
    stdio: 'pipe',
  });
  return !result.error && result.status === 0;
}

function run(label, cmd, args, options = {}) {
  const optional = !!options.optional;
  const result = cp.spawnSync(cmd, args, {
    cwd: options.cwd || ROOT,
    encoding: 'utf-8',
    stdio: 'pipe',
    maxBuffer: 12 * 1024 * 1024,
  });

  if (result.error && result.error.code === 'ENOENT') {
    if (optional) {
      console.log(`- SKIP ${label}: ${cmd} not installed`);
      if (options.tip) console.log(`  tip: ${options.tip}`);
      return true;
    }
    failures.push(`${label}: ${cmd} not found`);
    console.log(`- FAIL ${label}: ${cmd} not found`);
    return false;
  }

  const ok = !result.error && result.status === 0;
  console.log(`- ${ok ? 'OK' : 'FAIL'} ${label}`);
  const out = `${result.stdout || ''}${result.stderr || ''}`.trim();
  if (out && (!ok || options.verbose)) {
    console.log(
      out
        .split('\n')
        .slice(0, 40)
        .map((line) => `  ${line}`)
        .join('\n')
    );
  }
  if (!ok) failures.push(`${label}: exit ${result.status}`);
  return ok;
}

function collectFiles(dir, pred, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.venv' || entry.name === 'out') continue;
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) collectFiles(file, pred, out);
    else if (pred(file)) out.push(file);
  }
  return out;
}

function nodeSyntax() {
  const files = [
    path.join(ROOT, 'server.js'),
    ...collectFiles(path.join(ROOT, 'public'), (f) => f.endsWith('.js')),
    ...collectFiles(path.join(ROOT, 'scripts'), (f) => f.endsWith('.js')),
  ];
  for (const file of files) {
    run(`node --check ${rel(file)}`, process.execPath, ['--check', file]);
  }
}

function ruffCheck() {
  if (!commandExists('ruff')) {
    console.log('- SKIP Ruff: ruff not installed');
    console.log('  tip: python3 -m pip install --user ruff');
    return;
  }
  const targets = ['projects/hackathon-kit'];
  run('Ruff serious Python check', 'ruff', ['check', '--select', 'F,E9', ...targets]);
}

function sqlfluffCheck() {
  const sqlFiles = collectFiles(ROOT, (f) => f.endsWith('.sql'));
  if (!sqlFiles.length) {
    console.log('- SKIP SQLFluff: no .sql files found');
    return;
  }
  if (!commandExists('sqlfluff')) {
    console.log('- SKIP SQLFluff: sqlfluff not installed');
    console.log('  tip: python3 -m pip install --user sqlfluff');
    return;
  }
  run('SQLFluff SQLite/Postgres lint', 'sqlfluff', ['lint', '--dialect', 'postgres', ...sqlFiles.map(rel)]);
}

function pytestCheck() {
  const python = commandExists('python3') ? 'python3' : commandExists('python') ? 'python' : '';
  if (!python) {
    console.log('- SKIP pytest: python not installed');
    return;
  }
  const hasPytest = cp.spawnSync(python, ['-c', 'import pytest'], {
    cwd: ROOT,
    encoding: 'utf-8',
    stdio: 'pipe',
  });
  if (hasPytest.status !== 0) {
    console.log('- SKIP pytest: pytest not installed');
    console.log('  tip: python3 -m pip install --user pytest');
    return;
  }
  if (!fs.existsSync(path.join(ROOT, 'projects/hackathon-kit/tests'))) {
    console.log('- SKIP pytest: no hackathon-kit tests found');
    return;
  }
  run('pytest hackathon-kit', python, ['-m', 'pytest', '-q'], {
    cwd: path.join(ROOT, 'projects/hackathon-kit'),
  });
}

function eslintCheck() {
  const configs = ['eslint.config.js', 'eslint.config.mjs', '.eslintrc', '.eslintrc.json']
    .map((name) => path.join(ROOT, name))
    .filter(fs.existsSync);
  if (!configs.length) {
    console.log('- SKIP ESLint: no ESLint config in repo; node --check already covered syntax');
    return;
  }
  run('ESLint', 'npx', ['eslint', 'server.js', 'public/app.js', 'scripts'], {
    optional: true,
    tip: 'npm install -D eslint',
  });
}

function ollamaCheck() {
  if (!commandExists('ollama', ['--version'])) {
    console.log('- SKIP Ollama: ollama not installed');
    console.log('  tip: install Ollama, then run: ollama pull qwen2.5-coder:3b');
    return;
  }
  run('Ollama local models', 'ollama', ['list'], {
    optional: true,
    tip: 'ollama pull qwen2.5-coder:3b',
  });
}

function chachaRouterEval() {
  run('Chacha router eval', process.execPath, ['scripts/chacha-router-eval.js']);
}

function main() {
  console.log('Free-first local check');
  console.log('This runs free/local checks before spending any AI tokens.\n');
  nodeSyntax();
  chachaRouterEval();
  ruffCheck();
  sqlfluffCheck();
  pytestCheck();
  eslintCheck();
  ollamaCheck();

  if (failures.length) {
    console.log('\nFailures:');
    failures.forEach((f) => console.log(`- ${f}`));
    process.exit(1);
  }
  console.log('\nOK: free-first checks completed.');
}

main();
