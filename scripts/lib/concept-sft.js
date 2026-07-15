'use strict';

// concept-sft — problems/*/*.json의 concept 카드(name·summary·example)를 "직접 답변" SFT
// 레코드로 결정적 변환한다 (원격콜 0, 창작 0 — 카드 원문 재배치만).
//
// 왜(2026-07-14, 감사 D6): v8은 규칙행(nemotron-rule)이 87.8%로 편중돼 있었고, 등록 v6 FT는
// 직접 질문("COUNT(*)가 뭐야?")에 답 대신 학습 메타를 토하는 과적합을 보였다(세션 AU 실측).
// 이 변환기는 그 반대 축 — "질문에 실제로 답하는 행동" — 을 카드 원문으로 공급한다.
//
// 유출 안전: concept.example은 저작 규범상 "이 문제의 컬럼·변수·리터럴 재사용 금지 — 다른
// 도메인 데이터로 개념만 시연"이 강제돼 있다(세션 AE/AJ, prompts/generate-problemset.md).
// 즉 카드 원문은 문제 정답을 담지 않는다 — 그대로 assistant 턴에 써도 안전하다.
// (그래도 스냅샷 전 chacha:audit:leakage 게이트는 항상 돈다.)

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const ENGINE_LABEL = {
  postgres: 'PostgreSQL',
  sql: 'SQL(SQLite)',
  python: 'Python',
  r: 'R',
};

function sha1(text) {
  return crypto.createHash('sha1').update(text).digest('hex').slice(0, 12);
}

// 질문 템플릿 — 조사(이/가·은/는) 문제를 피하려고 이름 뒤에 대시/줄임 형태만 쓴다.
// 어떤 템플릿을 쓸지는 카드 해시로 결정 — 재실행해도 같은 질문이 나온다(결정적).
const QUESTION_TEMPLATES = [
  (name, engine) => `${engine} 공부 중인데, "${name}" — 이게 뭐야?`,
  (name, engine) => `"${name}" 개념을 간단히 설명해 줘. (${engine})`,
  (name, engine) => `${engine}에서 "${name}" — 언제 쓰는 거야?`,
  (name, engine) => `"${name}" 이해가 안 돼. 예시 하나만 곁들여 설명해 줘.`,
];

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

function conceptAnswer(card, engineLabel) {
  const parts = [String(card.summary || '').trim()];
  const example = String(card.example || '').trim();
  if (example) {
    // 코드 예시는 펜스로 — 카드가 이미 다른 도메인 데이터로 개념만 시연하는 완성 예시다.
    parts.push(`예시 (${engineLabel}):\n\`\`\`\n${example}\n\`\`\``);
  }
  return parts.join('\n\n');
}

// problems/ 아래 전 세트를 스캔해 concept 카드를 레코드로 변환한다.
// 같은 카드(name+summary 동일)가 여러 문제에 반복 등장하면 1회만 쓴다.
function buildConceptRecords(root, { systemKo, cap = 600 } = {}) {
  const baseDir = path.join(root, 'problems');
  const records = [];
  const seen = new Set();
  const stats = { sets: 0, cards: 0, dedup: 0, taken: 0, engines: {} };
  if (!fs.existsSync(baseDir)) return { records, stats };
  const engines = fs.readdirSync(baseDir).filter((d) => fs.statSync(path.join(baseDir, d)).isDirectory()).sort();
  for (const engine of engines) {
    const engineLabel = ENGINE_LABEL[engine] || engine;
    const files = fs.readdirSync(path.join(baseDir, engine)).filter((f) => f.endsWith('.json')).sort();
    for (const file of files) {
      let set;
      try {
        set = JSON.parse(fs.readFileSync(path.join(baseDir, engine, file), 'utf-8'));
      } catch {
        continue; // 손상 파일은 건너뛴다 — 이 변환기의 몫이 아니다 (problems:audit가 잡는다)
      }
      if (!set || !Array.isArray(set.problems)) continue;
      stats.sets += 1;
      for (const problem of set.problems) {
        const card = problem && problem.concept;
        if (!card || typeof card !== 'object') continue;
        const name = String(card.name || '').trim();
        const summary = String(card.summary || '').trim();
        if (!name || !summary || summary.length < 20) continue;
        stats.cards += 1;
        const key = sha1(`${name}\n${summary}`);
        if (seen.has(key)) {
          stats.dedup += 1;
          continue;
        }
        seen.add(key);
        const template = QUESTION_TEMPLATES[parseInt(key.slice(0, 6), 16) % QUESTION_TEMPLATES.length];
        const user = template(name, engineLabel);
        const assistant = conceptAnswer(card, engineLabel);
        records.push(toRecord(systemKo, user, assistant, {
          origin: 'concept-qa',
          engine,
          setId: set.id || file.replace(/\.json$/, ''),
          problemId: problem.id || null,
          conceptKey: key,
        }));
        stats.engines[engine] = (stats.engines[engine] || 0) + 1;
      }
    }
  }
  // cap — 해시 정렬로 결정적 선별 (파일 순서 변동에도 같은 부분집합이 나온다)
  records.sort((a, b) => a.meta.conceptKey.localeCompare(b.meta.conceptKey));
  const taken = cap > 0 ? records.slice(0, cap) : records;
  stats.taken = taken.length;
  return { records: taken, stats };
}

module.exports = { buildConceptRecords };
