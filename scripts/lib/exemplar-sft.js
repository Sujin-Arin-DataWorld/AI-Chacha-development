'use strict';

// exemplar-sft — knowledge/exemplars.json의 [과제]/[검증된 풀이]/[접근 힌트]/[핵심 원리]
// 블록을 행동 SFT 레코드로 결정적 변환한다 (원격콜 0, 창작 0 — 원문 재배치만).
//
// 정직한 전제: 이 레코드가 가르치는 것은 "정답을 덤핑하지 않고 원리를 설명하는 행동"이다.
// 검증된 풀이는 항상 user 턴에만 등장한다 — assistant가 완성 코드를 말하는 예시는 만들지 않는다.
// (coach LoRA의 힌트 정책, problemset LoRA의 골드 데이터와 소재는 겹치지만 가르치는 행동이 다르다.)

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const LABELS = ['과제', '검증된 풀이', '접근 힌트', '핵심 원리'];
const LABEL_RE = /\[(과제|검증된\s*풀이(?:\s*\(([^)]*)\))?|접근\s*힌트|핵심\s*원리)\]/g;

function sha1(text) {
  return crypto.createHash('sha1').update(text).digest('hex').slice(0, 12);
}

function clip(text, max) {
  const s = String(text || '').trim();
  return s.length <= max ? s : `${s.slice(0, max)}…`;
}

// [라벨] 블록 파싱 — 라벨 등장 위치로 세그먼트를 자른다. 순서·중복에 관대하다.
function parseExemplarText(text) {
  const src = String(text || '');
  const found = [];
  LABEL_RE.lastIndex = 0;
  let m;
  while ((m = LABEL_RE.exec(src)) !== null) {
    const raw = m[1];
    let name = null;
    if (raw.startsWith('과제')) name = '과제';
    else if (raw.startsWith('검증된')) name = '검증된 풀이';
    else if (raw.replace(/\s/g, '') === '접근힌트') name = '접근 힌트';
    else if (raw.replace(/\s/g, '') === '핵심원리') name = '핵심 원리';
    if (name) found.push({ name, dialect: m[2] || null, start: m.index, bodyStart: m.index + m[0].length });
  }
  const out = {};
  for (let i = 0; i < found.length; i += 1) {
    const cur = found[i];
    const end = i + 1 < found.length ? found[i + 1].start : src.length;
    const body = src.slice(cur.bodyStart, end).trim();
    if (!out[cur.name]) out[cur.name] = { body, dialect: cur.dialect };
  }
  return {
    task: out['과제'] ? out['과제'].body : null,
    solution: out['검증된 풀이'] ? out['검증된 풀이'].body : null,
    dialect: out['검증된 풀이'] ? out['검증된 풀이'].dialect : null,
    hint: out['접근 힌트'] ? out['접근 힌트'].body : null,
    principle: out['핵심 원리'] ? out['핵심 원리'].body : null,
  };
}

function toRecord(systemKo, user, assistant, meta) {
  return {
    messages: [
      { role: 'system', content: systemKo },
      { role: 'user', content: String(user).trim() },
      { role: 'assistant', content: String(assistant).trim() },
    ],
    meta,
  };
}

// 항목 1개 → 후보 레코드 0~2개 (principle / review). 창작 없음: 고정 한국어 틀 + 원문.
function recordsForItem(item, parsed, systemKo) {
  const records = [];
  if (!parsed.task || !parsed.principle || parsed.principle.length < 20) return records;
  const task = clip(parsed.task, 900);

  records.push(
    toRecord(
      systemKo,
      `연습 문제야:\n${task}\n정답 코드는 필요 없고, 이 문제를 푸는 핵심 원리만 설명해줘.`,
      parsed.principle,
      { origin: 'exemplar-derived', exemplarId: item.id, kind: 'principle', engine: item.engine || null }
    )
  );

  if (item.hasSolution && parsed.solution) {
    const dialect = parsed.dialect || item.engine || '';
    records.push(
      toRecord(
        systemKo,
        `이 문제를 풀었어.\n문제: ${task}\n내 풀이${dialect ? ` (${dialect})` : ''}:\n${clip(parsed.solution, 700)}\n왜 이 풀이가 맞는지 핵심 원리를 설명해줘.`,
        parsed.principle,
        { origin: 'exemplar-derived', exemplarId: item.id, kind: 'review', engine: item.engine || null }
      )
    );
  }
  return records;
}

// cap까지 engine별 라운드로빈 — 한 엔진(python 119건)이 데이터셋을 지배하지 못하게 한다.
// 결정적: 항목은 sha1(id) 정렬, 엔진 순회는 엔진명 정렬 순서.
function buildExemplarRecords({ rootDir, cap = 120, systemKo }) {
  const file = path.join(rootDir, 'knowledge', 'exemplars.json');
  const stats = { available: 0, parsed: 0, skipped: 0, withSolution: 0, taken: 0, byEngine: {} };
  if (!fs.existsSync(file)) return { records: [], stats };

  let doc;
  try {
    doc = JSON.parse(fs.readFileSync(file, 'utf-8'));
  } catch {
    return { records: [], stats };
  }
  const items = Array.isArray(doc.items) ? doc.items : [];
  stats.available = items.length;

  const groups = new Map();
  const sorted = [...items].sort((a, b) => sha1(String(a.id)).localeCompare(sha1(String(b.id))));
  for (const item of sorted) {
    const parsed = parseExemplarText(item.text);
    const recs = recordsForItem(item, parsed, systemKo);
    if (!recs.length) {
      stats.skipped += 1;
      continue;
    }
    stats.parsed += 1;
    if (item.hasSolution && parsed.solution) stats.withSolution += 1;
    const engine = item.engine || 'unknown';
    if (!groups.has(engine)) groups.set(engine, []);
    groups.get(engine).push(...recs);
  }

  const engineNames = [...groups.keys()].sort();
  const records = [];
  let exhausted = false;
  while (records.length < cap && !exhausted) {
    exhausted = true;
    for (const engine of engineNames) {
      if (records.length >= cap) break;
      const queue = groups.get(engine);
      if (queue && queue.length) {
        records.push(queue.shift());
        stats.byEngine[engine] = (stats.byEngine[engine] || 0) + 1;
        exhausted = false;
      }
    }
  }
  stats.taken = records.length;
  return { records, stats };
}

module.exports = { buildExemplarRecords, parseExemplarText };
