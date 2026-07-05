#!/usr/bin/env node
'use strict';

// chacha-session-note — CLAUDE.md 규율 3의 기계 보증 (훅 실행기, 차단 없음 — 항상 exit 0).
//   start  : SessionStart 훅. session/<YYYYMMDD_HHMMSS>/ 스켈레톤을 무조건 생성하고
//            규율 3 리마인더를 stdout으로 출력한다 (세션 컨텍스트에 주입됨).
//   ensure : SessionEnd 훅. 세션이 traces.md에 append하지 않은 채 끝나면, 세션 폴더 기반
//            자동 스텁 블록을 traces.md에 1회 append 한다 (⚠️ 필드가 남은 스텁은
//            trace-sft 게이트가 학습 변환에서 자동 제외 — 오염 없음).
// 원칙: 훅은 세션을 절대 방해하지 않는다 — 모든 오류는 삼키고 exit 0.
// 사용: node scripts/chacha-session-note.js <start|ensure> [--root=<dir>]

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { execSync } = require('node:child_process');

const { buildDraftBlock, readSessionFiles } = require('./lib/session-draft');

const argv = process.argv.slice(2);
const cmd = argv[0];
const rootArg = argv.find((a) => a.startsWith('--root='));
const ROOT = rootArg ? path.resolve(rootArg.split('=')[1]) : path.resolve(__dirname, '..');

const SESSIONS_ROOT = path.join(ROOT, 'session');
const STATE_FILE = path.join(SESSIONS_ROOT, '.current-note.json');
const TRACES_FILE = path.join(ROOT, '.agents', 'skills', 'chacha-process', 'traces.md');

function sha1File(file) {
  try {
    return crypto.createHash('sha1').update(fs.readFileSync(file)).digest('hex');
  } catch (e) {
    return null;
  }
}

function readState() {
  try {
    const parsed = JSON.parse(fs.readFileSync(STATE_FILE, 'utf-8'));
    if (parsed && typeof parsed === 'object') return parsed;
  } catch (e) {
    /* 없거나 손상 — 새로 시작 */
  }
  return null;
}

function saveState(state) {
  fs.mkdirSync(SESSIONS_ROOT, { recursive: true });
  fs.writeFileSync(STATE_FILE, `${JSON.stringify(state, null, 2)}\n`, 'utf-8');
}

function readStdinJson() {
  try {
    const raw = fs.readFileSync(0, 'utf-8');
    return raw.trim() ? JSON.parse(raw) : {};
  } catch (e) {
    return {};
  }
}

function git(cmdLine) {
  try {
    return execSync(`git ${cmdLine}`, { cwd: ROOT, encoding: 'utf-8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch (e) {
    return '';
  }
}

function nowStamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

function cmdStart() {
  const input = readStdinJson();
  const source = input.source || 'startup';
  const prev = readState();

  // resume/clear/compact 재발화 시: 기존 세션 폴더가 살아 있으면 재사용 (폴더 난립 방지).
  // tracesSha는 진짜 시작 시점 값을 보존한다 — resume 중간 append도 "기록했음"으로 인정.
  if (prev && prev.dir && source !== 'startup' && fs.existsSync(path.join(SESSIONS_ROOT, prev.dir))) {
    console.log(`[규율 3] 세션 노트 계속: session/${prev.dir}/ — 종료 전 traces.md에 3필드(모델/해결·검증·코딩/→Chacha 교육) 트레이스를 append하고 커밋할 것.`);
    return;
  }

  const dir = nowStamp();
  const dirPath = path.join(SESSIONS_ROOT, dir);
  fs.mkdirSync(dirPath, { recursive: true });
  const branch = git('branch --show-current') || '(unknown)';
  const startedAt = new Date().toISOString();

  const write = (name, body) => fs.writeFileSync(path.join(dirPath, name), body, 'utf-8');
  write('session_state.md', [
    '# Session State', '',
    `- Session: ${dir}`, `- Repo: ${ROOT}`, `- Branch: ${branch}`, `- Started: ${startedAt}`, '',
    '## Goal', '(세션이 채움)', '',
    '## Current Subtask', '(세션이 채움)', '',
    '## Current Status', '(세션이 채움)', '',
  ].join('\n'));
  write('timeline.md', ['# Timeline', '', `## ${startedAt}`, '- 세션 시작 (훅 자동 생성)', ''].join('\n'));
  write('files.md', ['# Files', '', '## Inspected', '', '## Changed', '', '## Generated', ''].join('\n'));
  write('handoff.md', ['# Handoff', '', '## Resume From Here', '(세션이 채움)', '', '## Next Actions', '', '## Watch Outs', ''].join('\n'));

  saveState({ dir, startedAt, tracesSha: sha1File(TRACES_FILE), stubAppended: false });
  console.log([
    `[규율 3] 세션 노트 생성됨: session/${dir}/ (session_state·timeline·files·handoff — 작업하며 채울 것).`,
    '세션 종료 전 .agents/skills/chacha-process/traces.md에 상황→사고→행동→결과 + 3필드',
    '(모델 / 해결·검증·코딩 / →Chacha 교육) 트레이스를 append하고 커밋해야 한다 (CLAUDE.md 규율 3).',
    '미기록 시 SessionEnd 훅이 ⚠️ 스텁을 자동 append 한다 — 스텁은 학습에서 제외되므로 직접 쓰는 것이 낫다.',
  ].join(' '));
}

function cmdEnsure() {
  const state = readState();
  if (!state || !state.dir) return; // 시작 훅이 안 돌았던 세션 — 조용히 통과

  const nowSha = sha1File(TRACES_FILE);
  if (!nowSha) return; // traces.md 자체가 없는 루트(테스트 등) — 통과
  if (state.tracesSha && nowSha !== state.tracesSha) {
    console.log('[규율 3] traces.md가 세션 중 갱신됨 — 스텁 불필요.');
    return;
  }
  if (state.stubAppended) return; // 이미 1회 append — 중복 금지

  // 기계적으로 아는 사실만 스텁에 싣는다 (추론·교훈 창작 금지).
  const facts = [];
  const diffStat = git('diff --stat').split('\n').pop();
  if (diffStat && diffStat.trim()) facts.push(`git diff 요약: ${diffStat.trim()}`);
  const commits = state.startedAt ? git(`log --oneline --since="${state.startedAt}"`) : '';
  for (const line of commits.split('\n').filter(Boolean).slice(0, 5)) {
    facts.push(`커밋: ${line}`);
  }

  const files = readSessionFiles(SESSIONS_ROOT, state.dir);
  const stub = buildDraftBlock(state.dir, files, {
    headingSuffix: '(자동 기록 — 세션이 트레이스를 남기지 않아 훅이 생성. ⚠️ 필드는 검토·보완 대상)',
    extraFacts: facts,
  });
  fs.appendFileSync(TRACES_FILE, `\n${stub}`, 'utf-8');
  saveState({ ...state, stubAppended: true });
  console.log(`[규율 3] 미기록 세션 — 자동 스텁을 traces.md에 append 함 (세션 ${state.dir}). ⚠️ 필드를 채우면 학습에 편입된다.`);
}

try {
  if (cmd === 'start') cmdStart();
  else if (cmd === 'ensure') cmdEnsure();
  else console.log('사용: node scripts/chacha-session-note.js <start|ensure> [--root=<dir>]');
} catch (e) {
  // 훅은 세션을 깨지 않는다 — 오류는 로그만 남기고 정상 종료.
  console.log(`[규율 3] 세션 노트 훅 오류 (세션 진행에는 영향 없음): ${e && e.message ? e.message : e}`);
}
process.exitCode = 0;
