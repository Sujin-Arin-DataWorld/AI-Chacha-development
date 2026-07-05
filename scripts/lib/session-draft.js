'use strict';

// session-draft — session/<타임스탬프>/ 노트(nemo-rl-session-memory 산출 4파일)를
// traces.md 형식의 트레이스 "초안 블록"으로 결정적 변환한다 (원격콜 0, 창작 0 — 원문 발췌만).
// 소비자 2곳: chacha-session-harvest.js(주간 일괄 초안), chacha-session-note.js(SessionEnd 훅의
// 미기록 세션 자동 스텁). ⚠️ 표시가 남아 있는 한 trace-sft 게이트가 학습 변환에서 제외한다.

const fs = require('node:fs');
const path = require('node:path');

const SESSION_DIR_RE = /^\d{8}_\d{6}$/;

function clip(text, max) {
  const s = String(text || '').trim();
  return s.length <= max ? s : `${s.slice(0, max)}…`;
}

function readIfExists(file) {
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf-8') : '';
}

// '## 헤딩' 절 하나의 본문만 뽑는다 (다음 '## '헤딩 또는 파일 끝까지). 없으면 빈 문자열.
function extractSection(md, heading) {
  const lines = md.split(/\r?\n/);
  const startIdx = lines.findIndex((line) => line.trim() === `## ${heading}`);
  if (startIdx === -1) return '';
  const bodyLines = [];
  for (let i = startIdx + 1; i < lines.length; i += 1) {
    if (/^##\s/.test(lines[i])) break;
    bodyLines.push(lines[i]);
  }
  return bodyLines.join('\n').trim();
}

// timeline.md의 '## <timestamp>' 항목들에서 불릿('- ...')을 최신 항목 우선으로 최대 max개 모은다.
function extractTimelineBullets(md, max) {
  const lines = md.split(/\r?\n/);
  const entries = [];
  let current = null;
  for (const line of lines) {
    if (/^##\s/.test(line)) {
      current = { header: line.replace(/^##\s*/, '').trim(), bullets: [] };
      entries.push(current);
      continue;
    }
    if (current && /^[-*]\s/.test(line.trim())) {
      current.bullets.push(line.trim().replace(/^[-*]\s*/, ''));
    }
  }
  const collected = [];
  for (let i = entries.length - 1; i >= 0 && collected.length < max; i -= 1) {
    for (const bullet of entries[i].bullets) {
      if (collected.length >= max) break;
      collected.push(clip(bullet, 200));
    }
  }
  return collected;
}

// files.md의 '## Changed' 불릿 원문 발췌 (최대 max개, 각 200자 클립).
function extractChangedBullets(md, max) {
  const section = extractSection(md, 'Changed');
  if (!section) return [];
  return section
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => /^[-*]\s/.test(line))
    .map((line) => clip(line.replace(/^[-*]\s*/, ''), 200))
    .slice(0, max);
}

function firstNonEmptyLine(text, max) {
  const line = String(text || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l.length > 0);
  return clip(line || '', max);
}

function readSessionFiles(sessionsRoot, dirName) {
  const dir = path.join(sessionsRoot, dirName);
  return {
    sessionState: readIfExists(path.join(dir, 'session_state.md')),
    timeline: readIfExists(path.join(dir, 'timeline.md')),
    filesMd: readIfExists(path.join(dir, 'files.md')),
    handoff: readIfExists(path.join(dir, 'handoff.md')),
  };
}

// 세션 디렉터리 1개 → 초안 블록 문자열 (원문 발췌 + 고정 한국어 틀). 창작 없음.
// options.headingSuffix — 소비자별 헤딩 꼬리표 (기본: 주간 수확 초안 문구)
// options.extraFacts   — 기계적으로 아는 사실 줄들 (예: git 요약) → 해결·검증·코딩 후보에 덧붙임
function buildDraftBlock(dirName, files, options = {}) {
  const { sessionState, timeline, filesMd, handoff } = files;
  const headingSuffix = options.headingSuffix || '(수확 초안 — 검토·보완 후 traces.md에 append)';
  const extraFacts = Array.isArray(options.extraFacts) ? options.extraFacts.filter(Boolean) : [];

  const goalSection = extractSection(sessionState, 'Goal');
  const subtaskSection = extractSection(sessionState, 'Current Subtask');
  const situation = subtaskSection || goalSection || '⚠️수동 — session_state.md에 Goal/Current Subtask 없음';

  const titleSource = subtaskSection || goalSection || dirName;
  const title = firstNonEmptyLine(titleSource, 80) || dirName;

  const actionBullets = extractTimelineBullets(timeline, 8);
  const action = actionBullets.length ? actionBullets.map((b) => `  - ${b}`).join('\n') : '⚠️수동 — timeline.md 불릿 없음';

  const resumeSection = extractSection(handoff, 'Resume From Here');
  const currentStatusSection = extractSection(sessionState, 'Current Status');
  const result = resumeSection || currentStatusSection || '⚠️수동 — handoff.md Resume From Here / session_state.md Current Status 없음';

  const changedBullets = [...extractChangedBullets(filesMd, 8), ...extraFacts.map((f) => clip(f, 200))];
  const resolved = changedBullets.length ? changedBullets.map((b) => `  - ${b}`).join('\n') : '⚠️수동';

  const dateMatch = dirName.match(/^(\d{4})(\d{2})(\d{2})_/);
  const dateStr = dateMatch ? `${dateMatch[1]}-${dateMatch[2]}-${dateMatch[3]}` : '⚠️수동';

  return [
    `## ${dateStr} · 세션 ${dirName} ${headingSuffix}`,
    '',
    `### ${title}`,
    `- **상황**: ${situation}`,
    '- **사고**: ⚠️수동 — 세션 당사자가 채울 것 (스크립트는 추론을 지어내지 않는다)',
    `- **행동**:\n${action}`,
    `- **결과**: ${result}`,
    '- **모델**: ⚠️수동 (session_state.md에 모델 표기가 있으면 그 원문)',
    `- **해결·검증·코딩**:\n${resolved}`,
    '- **→Chacha 교육**: ⚠️수동 — 이 세션에서 Chacha에게 가르칠 것 1가지 이상',
    '',
  ].join('\n');
}

module.exports = { SESSION_DIR_RE, buildDraftBlock, readSessionFiles, clip };
