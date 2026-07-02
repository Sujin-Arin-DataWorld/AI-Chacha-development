#!/usr/bin/env node
'use strict';

const cp = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const {
  callChat,
  clip,
  ensureDir,
  getAiConfig,
  readJsonIfExists,
  timestampForFile,
} = require('./lib/chacha-common');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'out/chacha');
const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const skipAudit = args.includes('--skip-audit');
const noInstall = args.includes('--no-install');

function argValue(name, fallback = '') {
  const i = args.indexOf(name);
  if (i >= 0 && args[i + 1]) return args[i + 1];
  const prefixed = args.find((a) => a.startsWith(`${name}=`));
  return prefixed ? prefixed.slice(name.length + 1) : fallback;
}

function runCapture(cmd, cmdArgs, options = {}) {
  const result = cp.spawnSync(cmd, cmdArgs, {
    cwd: options.cwd || ROOT,
    encoding: 'utf-8',
    maxBuffer: 12 * 1024 * 1024,
    env: { ...process.env, PYTHONUNBUFFERED: '1' },
  });
  return {
    ok: !result.error && result.status === 0,
    status: result.status,
    stdout: result.stdout || '',
    stderr: result.stderr || (result.error ? String(result.error) : ''),
  };
}

function collectManifestFacts() {
  const manifest = readJsonIfExists(path.join(ROOT, 'problems/manifest.json'), { sets: [] });
  const byLang = {};
  let problems = 0;
  for (const set of manifest.sets || []) {
    byLang[set.lang] = (byLang[set.lang] || 0) + 1;
    problems += Number(set.count || 0);
  }
  return { sets: (manifest.sets || []).length, problems, byLang };
}

function fileSizeLabel(file) {
  if (!fs.existsSync(file)) return 'missing';
  return `${fs.statSync(file).size.toLocaleString()} B`;
}

function collectProjectFacts() {
  const projects = [
    'projects/hackathon-kit',
    'projects/flagship-hitze-potenzial',
    'projects/flagship-hitze-gerechtigkeit',
    'projects/flagship-zustaendigkeitsfinder',
    'projects/flagship-erreichbarkeit',
    'projects/flagship-barrierefrei',
    'projects/flagship-oepnv-schatten',
  ];
  return projects
    .map((project) => {
      const dir = path.join(ROOT, project);
      const readme = fs.existsSync(path.join(dir, 'README.md'))
        ? clip(fs.readFileSync(path.join(dir, 'README.md'), 'utf-8'), 1300)
        : '';
      const dashboard = fileSizeLabel(path.join(dir, 'out/dashboard.html'));
      const facts = [
        readJsonIfExists(path.join(dir, 'out/metrics.json')),
        readJsonIfExists(path.join(dir, 'out/analysis.json')),
        readJsonIfExists(path.join(dir, 'out/analyze_meta.json')),
        readJsonIfExists(path.join(dir, 'out/pruefbericht.json')),
      ].filter(Boolean);
      return [
        `## ${project}`,
        `dashboard: ${dashboard}`,
        facts.length ? `facts:\n${clip(JSON.stringify(facts, null, 2), 2600)}` : '',
        readme ? `README excerpt:\n${readme}` : '',
      ]
        .filter(Boolean)
        .join('\n');
    })
    .join('\n\n');
}

function buildBundle(audit) {
  const status = runCapture('git', ['status', '--short']);
  const head = runCapture('git', ['log', '--oneline', '-5']);
  return [
    '# Chacha Context Bundle',
    '',
    `Generated: ${new Date().toISOString()}`,
    '',
    '## Repository Facts',
    JSON.stringify({ manifest: collectManifestFacts() }, null, 2),
    '',
    '## Git HEAD',
    clip(head.stdout, 1200),
    '',
    '## Git Dirty State',
    clip(status.stdout || '(clean)', 1800),
    '',
    '## Audit Output',
    audit
      ? [
          `ok: ${audit.ok}`,
          `status: ${audit.status}`,
          'stdout:',
          clip(audit.stdout, 18000),
          'stderr:',
          clip(audit.stderr, 5000),
        ].join('\n')
      : '(audit skipped)',
    '',
    '## Project Facts',
    collectProjectFacts(),
  ].join('\n');
}

function promptFor(mode, bundle) {
  const system = [
    '당신은 Chacha, Wiesbaden 공공데이터/Geo/Civic 해커톤 프로젝트의 검증·피치 보조 AI입니다.',
    '규칙:',
    '- 제공된 context bundle에 없는 숫자, 출처, 날짜를 만들지 마세요.',
    '- 실패/한계/illustrativ/keine Kausalaussage를 숨기지 마세요.',
    '- 한국어로 답하되, 피치 문구는 독일어 원문 + 한국어 발표 메모를 같이 주세요.',
    '- 출력은 바로 파일에 저장할 수 있는 Markdown만 작성하세요.',
  ].join('\n');

  const tasks = {
    report: [
      '감사 결과를 바탕으로 기술 검증 리포트를 작성하세요.',
      '섹션: 결론, 검증 근거, 생성된 산출물, 리스크/한계, 다음 액션.',
      '짧고 단단하게. 실패가 있으면 맨 위에 실패라고 쓰세요.',
    ].join('\n'),
    pitch: [
      '해커톤용 5분 피치 초안을 작성하세요.',
      '포트폴리오 전체를 한 도시 데이터 제품군처럼 묶고, 3대상(Öffentlichkeit/Politik/Fachbereich) 언어를 구분하세요.',
      '독일어 슬라이드 문장과 한국어 speaker notes를 함께 주세요.',
    ].join('\n'),
    model: [
      '현재 Chacha 설정을 프로젝트에 더 맞게 쓰는 운영 메모를 작성하세요.',
      '섹션: 현재 모델의 역할, 바꾸지 않고 최적화할 부분, 다른 OpenAI-compatible 모델을 시험할 때의 평가표, 금지할 사용법.',
      '최신 리더보드 순위는 단정하지 말고, 이 프로젝트의 테스트 루프 중심으로 말하세요.',
    ].join('\n'),
  };

  return [
    { role: 'system', content: system },
    { role: 'user', content: `${tasks[mode]}\n\n${bundle}` },
  ];
}

async function main() {
  ensureDir(OUT);
  const modes = argValue('--mode', 'report,pitch,model')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const auditArgs = [path.join(ROOT, 'scripts/audit-hackathon.js')];
  if (noInstall) auditArgs.push('--no-install');
  const audit = skipAudit
    ? null
    : runCapture(process.execPath, auditArgs);
  const bundle = buildBundle(audit);
  const stamp = timestampForFile();
  const bundleFile = path.join(OUT, `context-${stamp}.md`);
  fs.writeFileSync(bundleFile, bundle + '\n', 'utf-8');
  console.log(`context: ${bundleFile}`);

  if (dryRun) {
    console.log('dry-run: API 호출 없이 context bundle만 저장했습니다.');
    if (audit && !audit.ok) process.exitCode = 1;
    return;
  }

  const config = getAiConfig(ROOT);
  console.log(`model: ${config.providerLabel} / ${config.model}`);
  const outputs = {
    report: 'audit-report.md',
    pitch: 'pitch-draft.md',
    model: 'model-ops.md',
  };
  for (const mode of modes) {
    if (!outputs[mode]) throw new Error(`unknown mode: ${mode}`);
    const answer = await callChat(config, promptFor(mode, bundle), {
      maxTokens: process.env.AI_REPORT_MAX_TOKENS || 3200,
      temperature: mode === 'pitch' ? 0.35 : 0.2,
    });
    const file = path.join(OUT, outputs[mode]);
    fs.writeFileSync(file, answer.trim() + '\n', 'utf-8');
    console.log(`${mode}: ${file}`);
  }
  if (audit && !audit.ok) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e.message || e);
  process.exit(1);
});
