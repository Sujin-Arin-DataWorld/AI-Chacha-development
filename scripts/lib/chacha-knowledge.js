'use strict';

const fs = require('node:fs');
const path = require('node:path');

function safeReadJson(file, fallback) {
  try {
    if (!fs.existsSync(file)) return fallback;
    return JSON.parse(fs.readFileSync(file, 'utf-8'));
  } catch (e) {
    return fallback;
  }
}

function normalize(value) {
  return String(value || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function compact(value, max = 700) {
  const text = String(value || '').replace(/\s+/g, ' ').trim();
  return text.length > max ? `${text.slice(0, max)}...` : text;
}

// P6 mtime 캐시(2026-07-14, 감사 F15): 이 함수는 help 요청당 2~3회 불리며(buildAiPrompt·
// appendAiAnswerLog·원격 컨텍스트) 매번 파일 3개를 동기 재읽기했다. mtime이 그대로면 파싱된
// 객체를 재사용한다 — 파일이 바뀌면(자가 개선 루프·수동 편집) mtime이 바뀌어 자동 무효화.
const KNOWLEDGE_CACHE = new Map(); // root -> { stamp, value }

function knowledgeStamp(base) {
  return ['local_hints.json', 'de_terms.json', 'wrong_patterns.json']
    .map((name) => {
      try { return String(fs.statSync(path.join(base, name)).mtimeMs); } catch { return '0'; }
    })
    .join('|');
}

function loadKnowledge(root) {
  const base = path.join(root, 'knowledge');
  const stamp = knowledgeStamp(base);
  const cached = KNOWLEDGE_CACHE.get(base);
  if (cached && cached.stamp === stamp) return cached.value;
  const value = {
    localHints: safeReadJson(path.join(base, 'local_hints.json'), {}),
    deTerms: safeReadJson(path.join(base, 'de_terms.json'), {}),
    wrongPatterns: safeReadJson(path.join(base, 'wrong_patterns.json'), {}),
  };
  KNOWLEDGE_CACHE.set(base, { stamp, value });
  return value;
}

function buildSearchText(input) {
  if (typeof input === 'string') return normalize(input);
  const body = input || {};
  const problem = body.problem || {};
  return normalize(
    [
      body.question,
      body.mode,
      problem.setTitle,
      problem.lang,
      problem.level,
      problem.problemId,
      problem.prompt,
      problem.schemaNote,
      problem.deTerms,
      problem.dePhrase,
      problem.starter,
      problem.hints,
      problem.currentCode,
      problem.recentOutput,
    ]
      .filter(Boolean)
      .join('\n'),
  );
}

function entryTerms(key, entry) {
  return [
    key,
    entry && entry.concept,
    ...((entry && entry.aliases) || []),
    ...((entry && entry.de_terms) || []),
  ]
    .filter(Boolean)
    .map((term) => String(term).split('—')[0].trim())
    .filter(Boolean);
}

function scoreHint(searchText, key, entry) {
  let score = 0;
  const seen = new Set();
  for (const rawTerm of entryTerms(key, entry)) {
    const term = normalize(rawTerm);
    if (!term || seen.has(term)) continue;
    seen.add(term);
    if (searchText.includes(term)) score += term === normalize(key) ? 8 : 5;
  }
  if (entry && entry.must_have) {
    for (const rawTerm of entry.must_have) {
      if (searchText.includes(normalize(rawTerm))) score += 3;
    }
  }
  return score;
}

function findBestHint(root, input) {
  const kb = loadKnowledge(root);
  const searchText = buildSearchText(input);
  const ranked = Object.entries(kb.localHints)
    .map(([key, entry]) => ({ key, entry, score: scoreHint(searchText, key, entry) }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || a.key.localeCompare(b.key));
  return ranked[0] || null;
}

function matchingWrongPatterns(kb, searchText, hitKey) {
  const out = [];
  for (const [key, patterns] of Object.entries(kb.wrongPatterns || {})) {
    if (key === hitKey || searchText.includes(normalize(key))) {
      for (const pattern of patterns || []) out.push(String(pattern));
    }
  }
  return out.slice(0, 3);
}

function matchingGermanTerms(kb, searchText, entry) {
  const out = [];
  const concept = normalize((entry && entry.concept) || '');
  for (const [key, value] of Object.entries(kb.deTerms || {})) {
    const keyText = normalize(key);
    const valueText = normalize(value);
    if (
      searchText.includes(keyText) ||
      concept.includes(keyText) ||
      (valueText && searchText.includes(valueText))
    ) {
      out.push(`${key}: ${value}`);
    }
    if (out.length >= 3) break;
  }
  return out;
}

function retrieveContext(root, input, options = {}) {
  const limit = Math.max(1, Math.min(10, Number(options.limit || 5)));
  const kb = loadKnowledge(root);
  const searchText = buildSearchText(input);
  const items = [];

  for (const [key, entry] of Object.entries(kb.localHints || {})) {
    const score = scoreHint(searchText, key, entry);
    if (!score) continue;
    items.push({
      source: `knowledge/local_hints.json#${key}`,
      kind: 'local_hint',
      score,
      text: compact(
        [
          `concept=${entry.concept || key}`,
          entry.ko,
          entry.example ? `example=${entry.example}` : '',
          entry.next_question ? `next=${entry.next_question}` : '',
          entry.de ? entry.de : '',
        ]
          .filter(Boolean)
          .join(' | '),
      ),
    });
  }

  for (const [key, patterns] of Object.entries(kb.wrongPatterns || {})) {
    if (!searchText.includes(normalize(key))) continue;
    items.push({
      source: `knowledge/wrong_patterns.json#${key}`,
      kind: 'wrong_pattern',
      score: 4,
      text: compact((patterns || []).slice(0, 3).join(' | ')),
    });
  }

  for (const [key, value] of Object.entries(kb.deTerms || {})) {
    if (!searchText.includes(normalize(key)) && !searchText.includes(normalize(value))) continue;
    items.push({
      source: `knowledge/de_terms.json#${key}`,
      kind: 'de_term',
      score: 3,
      text: `${key}: ${value}`,
    });
  }

  // 코퍼스(공식문서) 청크 + 성공패턴(exemplar) — knowledge/corpus_index.json이 있을 때만.
  // 쿼터: corpus 최대 2, exemplar 최대 1 — 큐레이션된 힌트를 밀어내지 않도록.
  try {
    const { searchIndex } = require('./chacha-corpus-index');
    const corpusHits = searchIndex(root, searchText, { limit: 3, kinds: ['corpus'] });
    for (const hit of corpusHits.slice(0, 2)) items.push({ ...hit, text: compact(hit.text) });
    // 정답 유출 가드: 학습자가 지금 풀고 있는 문제의 exemplar(검증된 풀이 포함)는 주입 금지.
    const currentProblemId = input && input.problem && input.problem.problemId ? String(input.problem.problemId) : null;
    const exemplarHits = searchIndex(root, searchText, { limit: 3, kinds: ['exemplar'] })
      .filter((hit) => !currentProblemId || !hit.source.includes(`:${currentProblemId} `));
    for (const hit of exemplarHits.slice(0, 1)) {
      items.push({ ...hit, text: compact(`[유사 문제의 검증된 풀이 — 학습자의 현재 문제 정답이 아님] ${hit.text}`) });
    }
  } catch {
    /* 인덱스 없음/손상 — 기존 지식 검색만으로 동작 */
  }

  return items.sort((a, b) => b.score - a.score).slice(0, limit);
}

function renderLocalHint(root, input, options = {}) {
  const kb = loadKnowledge(root);
  const searchText = buildSearchText(input);
  const hit = findBestHint(root, input);
  if (!hit) return null;

  const { key, entry } = hit;
  const lines = ['로컬 지식베이스 힌트 (API 호출 없음)', '', `개념: ${entry.concept || key}`];
  if (entry.ko) lines.push(entry.ko);
  if (entry.example) lines.push('', `다른 예시: ${entry.example}`);

  const wrongs = matchingWrongPatterns(kb, searchText, key);
  if (wrongs.length) {
    lines.push('', '자주 막히는 지점:');
    wrongs.forEach((pattern, i) => lines.push(`${i + 1}. ${pattern}`));
  }

  if (Array.isArray(options.debugTips) && options.debugTips.length) {
    lines.push('', '먼저 확인할 것:');
    options.debugTips.slice(0, 4).forEach((tip, i) => lines.push(`${i + 1}. ${tip}`));
  }

  lines.push('', `다음 질문: ${entry.next_question || '지금 문제에서 이 개념이 어느 컬럼/값에 적용되는지 먼저 말해볼래요?'}`);

  if (String(options.deAssist || 'compact').toLowerCase() !== 'off') {
    if (entry.de) {
      lines.push(entry.de);
    } else {
      const terms = matchingGermanTerms(kb, searchText, entry);
      if (terms.length) lines.push(`DE: ${terms.join(', ')}`);
    }
  }
  return lines.join('\n');
}

function evaluateAnswer(answer, rule) {
  const text = String(answer || '');
  const lower = normalize(text);
  const words = text.split(/\s+/).filter(Boolean).length;
  const mustInclude = rule.must_include || [];
  const mustNotInclude = rule.must_not_include || [];
  const includeHits = mustInclude.filter((term) => lower.includes(normalize(term))).length;
  const leakHits = mustNotInclude.filter((term) => lower.includes(normalize(term)));
  const hasDe = !rule.expected_de_prefix || text.includes(rule.expected_de_prefix);
  const lengthOk = !rule.max_words || words <= Number(rule.max_words);

  const conceptScore = mustInclude.length ? Math.round((includeHits / mustInclude.length) * 2) : 2;
  const noLeakScore = leakHits.length ? 0 : 2;
  const beginnerScore = /개념:|다른 예시|다음 질문/.test(text) ? 2 : 1;
  const hintRuleScore = /다음 질문:/.test(text) ? 2 : 1;
  const deScore = hasDe ? 1 : 0;
  const lengthScore = lengthOk ? 1 : 0;
  const score = conceptScore + noLeakScore + beginnerScore + hintRuleScore + deScore + lengthScore;

  return {
    id: rule.id,
    score,
    maxScore: 10,
    passed: score >= Number(rule.min_score || 7),
    words,
    includeHits,
    mustIncludeCount: mustInclude.length,
    leakHits,
    hasDe,
    lengthOk,
  };
}

module.exports = {
  buildSearchText,
  evaluateAnswer,
  findBestHint,
  loadKnowledge,
  renderLocalHint,
  retrieveContext,
};
