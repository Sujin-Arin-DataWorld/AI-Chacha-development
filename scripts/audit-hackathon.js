#!/usr/bin/env node
'use strict';

const cp = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const noInstall = process.argv.includes('--no-install');
const auditTmp = process.env.AUDIT_TMPDIR || '/tmp';

function rel(p) {
  return path.relative(ROOT, p) || '.';
}

function section(title) {
  console.log(`\n=== ${title} ===`);
}

function run(cmd, args, options = {}) {
  const cwd = options.cwd || ROOT;
  console.log(`\n$ ${cmd} ${args.join(' ')}  # cwd=${rel(cwd)}`);
  const result = cp.spawnSync(cmd, args, {
    cwd,
    stdio: 'inherit',
    env: { ...process.env, PYTHONUNBUFFERED: '1' },
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`${cmd} exited with ${result.status}`);
  }
}

function commandOk(cmd, args, options = {}) {
  const result = cp.spawnSync(cmd, args, {
    cwd: options.cwd || ROOT,
    stdio: 'ignore',
    env: { ...process.env, PYTHONUNBUFFERED: '1' },
  });
  return !result.error && result.status === 0;
}

function pythonBin(venvDir) {
  return path.join(venvDir, process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
}

function canImport(py, modules) {
  return fs.existsSync(py) && commandOk(py, ['-c', modules.map((m) => `import ${m}`).join(';')]);
}

function ensurePython(label, preferred, requirements, modules) {
  const preferredList = Array.isArray(preferred) ? preferred.filter(Boolean) : [preferred].filter(Boolean);
  for (const candidate of preferredList) {
    if (canImport(candidate, modules)) {
      console.log(`Using ${label} Python: ${candidate}`);
      return candidate;
    }
  }

  const venvDir = path.join(auditTmp || os.tmpdir(), `python-sql-trainer-${label}`);
  const py = pythonBin(venvDir);
  if (canImport(py, modules)) {
    console.log(`Using ${label} Python: ${py}`);
    return py;
  }

  if (noInstall) {
    throw new Error(
      `Missing ${label} Python dependencies. Run without --no-install or install: ${requirements}`
    );
  }

  if (!fs.existsSync(py)) {
    run('python3', ['-m', 'venv', venvDir]);
  }
  run(py, ['-m', 'pip', 'install', '--upgrade', 'pip']);
  run(py, ['-m', 'pip', 'install', '-r', path.join(ROOT, requirements)]);

  if (!canImport(py, modules)) {
    throw new Error(`Failed to prepare ${label} Python environment at ${venvDir}`);
  }
  console.log(`Using ${label} Python: ${py}`);
  return py;
}

function listFiles(dir, predicate) {
  const base = path.join(ROOT, dir);
  const out = [];
  function walk(current) {
    for (const name of fs.readdirSync(current)) {
      const full = path.join(current, name);
      const st = fs.statSync(full);
      if (st.isDirectory()) {
        if (name === '.venv' || name === '__pycache__' || name === '.pytest_cache') continue;
        walk(full);
      } else if (!predicate || predicate(full)) {
        out.push(full);
      }
    }
  }
  walk(base);
  return out;
}

function pyCompile(py, files, cwd = ROOT) {
  const relFiles = files.map((f) => path.relative(cwd, f));
  for (let i = 0; i < relFiles.length; i += 80) {
    run(py, ['-m', 'py_compile', ...relFiles.slice(i, i + 80)], { cwd });
  }
}

function validateManifest() {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'problems/manifest.json'), 'utf8'));
  const ids = new Set();
  const errors = [];
  let total = 0;
  const byLang = {};

  for (const set of manifest.sets || []) {
    if (ids.has(set.id)) errors.push(`duplicate set id: ${set.id}`);
    ids.add(set.id);
    byLang[set.lang] = (byLang[set.lang] || 0) + 1;

    const file = path.join(ROOT, 'problems', set.file);
    if (!fs.existsSync(file)) {
      errors.push(`missing set file: ${set.file}`);
      continue;
    }
    let data;
    try {
      data = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (e) {
      errors.push(`invalid JSON ${set.file}: ${e.message}`);
      continue;
    }

    const problems = data.problems || [];
    total += problems.length;
    if (data.id !== set.id) errors.push(`${set.file}: id mismatch ${data.id} != ${set.id}`);
    if (data.lang !== set.lang) errors.push(`${set.file}: lang mismatch ${data.lang} != ${set.lang}`);
    if (problems.length !== set.count) {
      errors.push(`${set.file}: count mismatch ${problems.length} != ${set.count}`);
    }

    const problemIds = new Set();
    for (const problem of problems) {
      if (!problem.id || problemIds.has(problem.id)) {
        errors.push(`${set.file}: bad/duplicate problem id ${problem.id || '(missing)'}`);
      }
      problemIds.add(problem.id);
      if (!['기초', '심화', '현업'].includes(problem.level)) {
        errors.push(`${set.file}:${problem.id}: bad level ${problem.level}`);
      }
      if (!problem.prompt || !problem.starter || !problem.grader) {
        errors.push(`${set.file}:${problem.id}: missing prompt/starter/grader`);
      }
      if ((set.lang === 'sql' || set.lang === 'postgres') && !problem.solution_sql) {
        errors.push(`${set.file}:${problem.id}: missing solution_sql`);
      }
      if ((set.lang === 'python' || set.lang === 'r') && problem.grader.type !== 'io_cases') {
        errors.push(`${set.file}:${problem.id}: expected io_cases`);
      }
      if ((set.lang === 'sql' || set.lang === 'postgres') && problem.grader.type !== 'result_set') {
        errors.push(`${set.file}:${problem.id}: expected result_set`);
      }
    }
  }

  console.log(JSON.stringify({ sets: (manifest.sets || []).length, problems: total, byLang }, null, 2));
  if (errors.length) {
    errors.slice(0, 80).forEach((e) => console.error(e));
    throw new Error(`manifest audit failed with ${errors.length} errors`);
  }
}

function dashboardMustExist(project, minBytes = 1000) {
  const html = path.join(ROOT, project, 'out/dashboard.html');
  const size = fs.existsSync(html) ? fs.statSync(html).size : 0;
  if (size < minBytes) throw new Error(`${project}: dashboard.html missing or too small (${size} B)`);
  console.log(`${project}: dashboard.html ${size.toLocaleString()} B`);
}

function cachedArgs(project, cacheFiles, cachedArgsValue, liveArgsValue = []) {
  const ok = cacheFiles.every((f) => fs.existsSync(path.join(ROOT, project, f)));
  return ok ? cachedArgsValue : liveArgsValue;
}

function main() {
  section('Node syntax');
  run('node', ['--check', 'server.js']);
  run('node', ['--check', 'public/app.js']);
  run('node', ['--check', 'public/progress.js']);

  section('Problem manifest');
  validateManifest();

  section('Python environments');
  const hackathonPy = ensurePython(
    'hackathon-audit',
    [
      pythonBin('/tmp/hackathon-kit-audit'),
      pythonBin(path.join(ROOT, 'projects/hackathon-kit/.venv')),
    ],
    'requirements-hackathon.txt',
    ['pandas', 'pandera', 'pytest']
  );
  const preferredGeo = pythonBin(path.join(ROOT, 'projects/flagship-erreichbarkeit/.venv'));
  const geoPy = ensurePython(
    'geo-audit',
    preferredGeo,
    'requirements-geo.txt',
    ['geopandas', 'pandas', 'pyproj', 'requests', 'shapely']
  );

  section('hackathon-kit');
  const kitDir = path.join(ROOT, 'projects/hackathon-kit');
  pyCompile(
    hackathonPy,
    listFiles('projects/hackathon-kit', (f) => f.endsWith('.py')),
    kitDir
  );
  run(hackathonPy, ['-m', 'pytest', '-q'], { cwd: kitDir });
  run(hackathonPy, ['run.py', '--offline'], { cwd: kitDir });
  dashboardMustExist('projects/hackathon-kit');

  section('Geo flagships');
  pyCompile(
    geoPy,
    listFiles('projects', (f) => f.endsWith('.py') && f.includes(`${path.sep}flagship-`))
  );

  const runs = [
    ['projects/flagship-barrierefrei', ['run.py', '--no-fetch']],
    ['projects/flagship-erreichbarkeit', ['run.py', '--no-fetch']],
    ['projects/flagship-oepnv-schatten', ['run.py', '--no-fetch']],
    [
      'projects/flagship-zustaendigkeitsfinder',
      cachedArgs(
        'projects/flagship-zustaendigkeitsfinder',
        ['out/ortsbezirke.geojson', 'out/behoerden.geojson'],
        ['run.py', '--skip-fetch'],
        ['run.py']
      ),
    ],
    [
      'projects/flagship-hitze-potenzial',
      cachedArgs(
        'projects/flagship-hitze-potenzial',
        ['out/raw/nutzung.geojson'],
        ['run.py', '--skip-fetch'],
        ['run.py']
      ),
    ],
    ['projects/flagship-hitze-gerechtigkeit', ['run.py']],
  ];

  for (const [project, args] of runs) {
    run(geoPy, args, { cwd: path.join(ROOT, project) });
    dashboardMustExist(project);
  }

  console.log('\nOK: hackathon/trainer audit completed.');
}

try {
  main();
} catch (e) {
  console.error(`\nAUDIT FAILED: ${e.message || e}`);
  process.exit(1);
}
