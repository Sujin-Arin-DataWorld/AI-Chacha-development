'use strict';

// nvidia-evals-sft — 옆에 클론된 NVIDIA 스킬 카탈로그(NvidiaSkill)의 eval 케이스를,
// skills-lock.json 에 등재된(=이 프로젝트가 채택한) 스킬만 걸러 정규화해 반환한다.
//
// 원격콜 0, 파일 쓰기 0 — 순수 로더/정규화 모듈. 이 케이스들은 이후 데이터셋 빌더가
// Nemotron 합성(영→한 각색)에 쓴다. 여기서는 로드·필터·정규화만 담당한다.

const fs = require('node:fs');
const path = require('node:path');

// 값을 문자열 배열로 정규화. 배열이 아니면(없거나 단일 값이면) 빈 배열.
function toStringArray(value) {
  if (!Array.isArray(value)) return [];
  return value.map((v) => (typeof v === 'string' ? v : JSON.stringify(v)));
}

// ground truth 등 임의 값을 문자열 또는 null로 정규화.
function toStringOrNull(value) {
  if (value === undefined || value === null) return null;
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

// 스키마 A/B 공통 원소 → 정규화 케이스. question 이 문자열이 아니면 null(스킵).
function normalizeCaseFromItem(item, skill, sourceFile, fallbackIndex) {
  if (!item || typeof item !== 'object') return null;
  const question = item.prompt || item.question;
  if (typeof question !== 'string' || !question.trim()) return null;
  const groundTruth = toStringOrNull(item.ground_truth !== undefined ? item.ground_truth : item.expected_output);
  const expectedBehavior = toStringArray(item.expected_behavior || item.assertions);
  const id = item.id !== undefined && item.id !== null ? String(item.id) : `${skill}-${fallbackIndex}`;
  return { id, skill, question, groundTruth, expectedBehavior, sourceFile };
}

// 스키마 C(rag-* 계열) expects 원소 → 정규화 케이스.
function normalizeCaseFromExpect(expect, skill, sourceFile, fallbackIndex) {
  if (!expect || typeof expect !== 'object') return null;
  const question = expect.query;
  if (typeof question !== 'string' || !question.trim()) return null;
  const expectedBehavior = toStringArray(expect.checks);
  const id = `${skill}-${fallbackIndex}`;
  return { id, skill, question, groundTruth: null, expectedBehavior, sourceFile };
}

// <nv>/skills/<skill>/evals/evals.json (스키마 A: 배열, 스키마 B: 단일 객체) 파싱.
function parseEvalsJsonFile(nvDir, skill, stats) {
  const file = path.join(nvDir, 'skills', skill, 'evals', 'evals.json');
  if (!fs.existsSync(file)) return [];
  let doc;
  try {
    doc = JSON.parse(fs.readFileSync(file, 'utf-8'));
  } catch (err) {
    stats.parseErrors.push({ file, reason: String(err && err.message ? err.message : err) });
    return [];
  }
  const cases = [];
  if (Array.isArray(doc)) {
    doc.forEach((item, idx) => {
      const c = normalizeCaseFromItem(item, skill, file, idx);
      if (c) cases.push(c);
    });
  } else if (doc && typeof doc === 'object') {
    if (Array.isArray(doc.evals)) {
      // 스키마 D (dali 계열): {skill_name, evals:[{id, prompt, ...}]} — 중첩 배열을 스키마 A처럼 취급.
      doc.evals.forEach((item, idx) => {
        const c = normalizeCaseFromItem(item, skill, file, idx);
        if (c) cases.push(c);
      });
    } else {
      const c = normalizeCaseFromItem(doc, skill, file, 0);
      if (c) cases.push(c);
    }
  }
  return cases;
}

// <nv>/skills/<skill>/eval/*.json (스키마 C: rag-* 계열, expects 배열) 파싱.
function parseEvalDir(nvDir, skill, stats) {
  const dir = path.join(nvDir, 'skills', skill, 'eval');
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) return [];
  let entries;
  try {
    entries = fs.readdirSync(dir).filter((f) => f.toLowerCase().endsWith('.json'));
  } catch (err) {
    stats.parseErrors.push({ file: dir, reason: String(err && err.message ? err.message : err) });
    return [];
  }
  const cases = [];
  for (const entry of entries) {
    const file = path.join(dir, entry);
    let doc;
    try {
      doc = JSON.parse(fs.readFileSync(file, 'utf-8'));
    } catch (err) {
      stats.parseErrors.push({ file, reason: String(err && err.message ? err.message : err) });
      continue;
    }
    const expects = doc && Array.isArray(doc.expects) ? doc.expects : [];
    expects.forEach((expect, idx) => {
      const c = normalizeCaseFromExpect(expect, skill, file, idx);
      if (c) cases.push(c);
    });
  }
  return cases;
}

// rootDir 기준 NvidiaSkill 클론 루트 해석 (get_my_smarty의 CHACHA_GMS_DIR 관례와 동형).
function resolveNvSkillDir(rootDir) {
  return process.env.CHACHA_NVSKILL_DIR || path.join(rootDir, '..', 'NvidiaSkill');
}

// skills-lock.json 에 등재된(=채택된) 스킬만 걸러, NvidiaSkill의 eval 케이스를 로드·정규화한다.
// 스킬명 정렬 순으로 라운드로빈하여 cap까지 채운다 — 케이스 많은 스킬이 지배하지 못하게.
function loadNvidiaEvalCases({ rootDir, cap = 60 } = {}) {
  const nvDir = resolveNvSkillDir(rootDir);
  if (!fs.existsSync(nvDir)) {
    return { cases: [], stats: { reason: 'nvskill-not-found' } };
  }

  const lockFile = path.join(rootDir, 'skills-lock.json');
  if (!fs.existsSync(lockFile)) {
    return { cases: [], stats: { reason: 'skills-lock-not-found' } };
  }
  let lockDoc;
  try {
    lockDoc = JSON.parse(fs.readFileSync(lockFile, 'utf-8'));
  } catch {
    return { cases: [], stats: { reason: 'skills-lock-parse-failed' } };
  }
  const trackedSkills = lockDoc && lockDoc.skills ? Object.keys(lockDoc.skills) : [];

  const stats = {
    skillsTracked: trackedSkills.length,
    skillsWithEvals: 0,
    casesFound: 0,
    taken: 0,
    bySkill: {},
    parseErrors: [],
  };

  const groups = new Map();
  for (const skill of trackedSkills) {
    const cases = [...parseEvalsJsonFile(nvDir, skill, stats), ...parseEvalDir(nvDir, skill, stats)];
    if (cases.length) {
      stats.skillsWithEvals += 1;
      stats.casesFound += cases.length;
      groups.set(skill, cases);
    }
  }

  const skillNames = [...groups.keys()].sort();
  const cases = [];
  let exhausted = false;
  while (cases.length < cap && !exhausted) {
    exhausted = true;
    for (const skill of skillNames) {
      if (cases.length >= cap) break;
      const queue = groups.get(skill);
      if (queue && queue.length) {
        cases.push(queue.shift());
        stats.bySkill[skill] = (stats.bySkill[skill] || 0) + 1;
        exhausted = false;
      }
    }
  }
  stats.taken = cases.length;

  return { cases, stats };
}

module.exports = { loadNvidiaEvalCases, parseEvalsJsonFile, parseEvalDir, normalizeCaseFromItem, normalizeCaseFromExpect };
