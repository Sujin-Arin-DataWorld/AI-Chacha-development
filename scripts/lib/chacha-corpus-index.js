'use strict';

// chacha-corpus-index — 코퍼스(corpus/*.md) + exemplar(knowledge/exemplars.json)의
// 청크 단위 검색. 제로 의존성 BM25-lite (벡터 DB 없음 — 이 규모에선 불필요한 복잡도).
// 주의: 인덱스(knowledge/corpus_index.json)는 .gitignore 대상이라 커밋되지 **않는다** —
// 신규 체크아웃은 `npm run chacha:corpus:index`로 생성해야 하며, 없으면 searchIndex가
// 빈 배열을 반환해 rag-eval이 조용히 6/11로 떨어진다(2026-07-14 실측 — 이전 주석
// "커밋되어 pull만으로 동작"은 .gitignore와 모순된 거짓이었다).

const fs = require('node:fs');
const path = require('node:path');

const INDEX_REL = path.join('knowledge', 'corpus_index.json');
const CORPUS_DIR = 'corpus';
const EXEMPLARS_REL = path.join('knowledge', 'exemplars.json');
const MAX_CHUNK_CHARS = 900;

// 한↔영/독 기술용어 질의 확장 (코퍼스는 대부분 영/독 문서, 질의는 한국어인 갭을 좁힌다)
const QUERY_EXPANSIONS = {
  '윈도우': ['window'],
  '윈도우함수': ['window', 'function'],
  '함수': ['function'],
  '집계': ['aggregate', 'aggregation'],
  '조인': ['join'],
  '인덱스': ['index', 'gist', 'btree'],
  '공간': ['spatial', 'geometry', 'postgis'],
  '좌표': ['coordinate', 'srid', 'crs'],
  '지도': ['map', 'maplibre', 'layer'],
  '레이어': ['layer', 'source'],
  '시각화': ['visualization', 'chart', 'plot'],
  '데이터프레임': ['dataframe', 'pandas'],
  '결측': ['missing', 'nan', 'null', 'fillna'],
  '병합': ['merge', 'join', 'concat'],
  '그룹': ['groupby', 'group'],
  '정렬': ['sort', 'order'],
  '쿼리': ['query', 'select'],
  '테이블': ['table'],
  '스키마': ['schema'],
  '수식': ['formula'],
  '검증': ['validation', 'validate'],
  '통계': ['statistics', 'statistik', 'genesis'],
  '오픈데이터': ['open', 'data', 'opendata', 'dcat'],
  '메타데이터': ['metadata', 'dcat'],
  '라이선스': ['license', 'lizenz', 'dl-de'],
  '버스': ['bus', 'transit', 'gtfs'],
  '인구': ['population', 'bevölkerung', 'bevoelkerung'],
  // 독일어 C1 문법 축 (2026-07-15): 한국어 질의("명사화 규칙")가 독일어 문법 코퍼스
  // (corpus/german-c1-*.md — Telc 가이드 임포트분)에 닿게 하는 짝. 코퍼스 부재 시 무해(매칭 0).
  '명사화': ['nominalisierung', 'nominalstil'],
  '수동태': ['passiv', 'vorgangspassiv', 'passiversatz'],
  '접속법': ['konjunktiv'],
  '접속사': ['konnektor', 'konnektoren'],
  '전치사': ['präposition', 'praeposition', 'genitiv'],
  '기능동사': ['nomen-verb-verbindung', 'funktionsverbgefüge'],
  '작문': ['schreiben', 'redemittel'],
  '첨삭': ['korrektur', 'schreiben'],
  '괄호외치': ['ausklammerung'],
  '어순': ['wortstellung', 'satzklammer', 'ausklammerung'],
  '시험': ['prüfung', 'pruefung', 'telc', 'goethe', 'testdaf'],
};

function tokenize(text) {
  return String(text || '')
    .normalize('NFKC')
    .toLowerCase()
    .split(/[^\p{L}\p{N}_]+/u)
    .filter((t) => t.length >= 2);
}

function expandTerms(terms) {
  const out = new Set(terms);
  for (const term of terms) {
    for (const [ko, extras] of Object.entries(QUERY_EXPANSIONS)) {
      if (term.includes(ko)) extras.forEach((e) => out.add(e));
    }
  }
  return [...out];
}

// 헤딩 인지 청킹: 헤딩 경로를 유지하며 ~MAX_CHUNK_CHARS 단위로 자른다 (문단 경계 우선).
function chunkMarkdown(text, file) {
  const chunks = [];
  const lines = String(text).split(/\r?\n/);
  const headingPath = [];
  let buffer = [];

  const flush = () => {
    const body = buffer.join('\n').trim();
    buffer = [];
    if (!body) return;
    const heading = headingPath.join(' > ') || '(문서 서두)';
    // 문단 경계로 분할
    let remaining = body;
    while (remaining.length) {
      let piece = remaining;
      if (piece.length > MAX_CHUNK_CHARS) {
        let cut = remaining.lastIndexOf('\n\n', MAX_CHUNK_CHARS);
        if (cut < MAX_CHUNK_CHARS * 0.4) cut = remaining.lastIndexOf('\n', MAX_CHUNK_CHARS);
        if (cut < MAX_CHUNK_CHARS * 0.4) cut = MAX_CHUNK_CHARS;
        piece = remaining.slice(0, cut);
      }
      remaining = remaining.slice(piece.length).trim();
      const chunkText = piece.trim();
      if (chunkText.length >= 40) {
        chunks.push({ file, heading, text: chunkText });
      }
    }
  };

  for (const line of lines) {
    const match = line.match(/^(#{1,4})\s+(.*)$/);
    if (match) {
      flush();
      const level = match[1].length;
      headingPath.splice(level - 1);
      headingPath[level - 1] = match[2].trim();
      continue;
    }
    buffer.push(line);
  }
  flush();
  return chunks;
}

// repo 문서(docs/, reference/)도 인덱싱 — 리서치 모드가 청크 단위로 검색할 수 있게.
// 코칭(retrieveContext)은 corpus/exemplar만 쿼터로 쓰고 repo-doc은 리서치 전용.
const REPO_DOC_DIRS = ['docs', 'reference'];

function buildIndex(root) {
  const chunks = [];
  const corpusDir = path.join(root, CORPUS_DIR);
  if (fs.existsSync(corpusDir)) {
    for (const name of fs.readdirSync(corpusDir).sort()) {
      if (!/\.md$/i.test(name)) continue;
      const text = fs.readFileSync(path.join(corpusDir, name), 'utf-8');
      for (const chunk of chunkMarkdown(text, `${CORPUS_DIR}/${name}`)) {
        chunks.push({ ...chunk, kind: 'corpus' });
      }
    }
  }
  for (const dir of REPO_DOC_DIRS) {
    const base = path.join(root, dir);
    if (!fs.existsSync(base)) continue;
    const stack = [base];
    while (stack.length) {
      const current = stack.pop();
      for (const entry of fs.readdirSync(current, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
        const full = path.join(current, entry.name);
        if (entry.isDirectory()) {
          if (!['node_modules', '.venv', '__pycache__'].includes(entry.name)) stack.push(full);
        } else if (/\.md$/i.test(entry.name)) {
          const rel = path.relative(root, full).replace(/\\/g, '/');
          const text = fs.readFileSync(full, 'utf-8');
          for (const chunk of chunkMarkdown(text, rel)) {
            chunks.push({ ...chunk, kind: 'repo-doc' });
          }
        }
      }
    }
  }
  const exemplarsFile = path.join(root, EXEMPLARS_REL);
  if (fs.existsSync(exemplarsFile)) {
    try {
      const exemplars = JSON.parse(fs.readFileSync(exemplarsFile, 'utf-8'));
      for (const ex of exemplars.items || []) {
        if (!ex.text) continue;
        // heading에 id를 보존 — retrieveContext의 정답 유출 가드(현재 문제 제외)가 이 id로 매칭한다.
        chunks.push({ file: EXEMPLARS_REL.replace(/\\/g, '/'), heading: `${ex.id} ${ex.title || ''}`.trim(), text: String(ex.text).slice(0, MAX_CHUNK_CHARS * 2), kind: 'exemplar' });
      }
    } catch {
      /* 손상된 exemplar 파일은 무시 */
    }
  }

  // 문서 빈도(df) 계산
  const df = {};
  const chunkTokens = chunks.map((chunk) => {
    const tokens = tokenize(`${chunk.heading} ${chunk.text}`);
    for (const token of new Set(tokens)) df[token] = (df[token] || 0) + 1;
    return tokens;
  });
  const avgLen = chunkTokens.length ? chunkTokens.reduce((s, t) => s + t.length, 0) / chunkTokens.length : 1;

  const index = {
    version: 1,
    generatedAt: new Date().toISOString(),
    totalChunks: chunks.length,
    avgLen: Number(avgLen.toFixed(1)),
    df,
    chunks: chunks.map((chunk, i) => ({ id: i, file: chunk.file, heading: chunk.heading, kind: chunk.kind, text: chunk.text })),
  };
  const outFile = path.join(root, INDEX_REL);
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, `${JSON.stringify(index)}\n`, 'utf-8');
  return index;
}

let indexCache = null;
let indexCacheMtime = 0;

function loadIndex(root) {
  const file = path.join(root, INDEX_REL);
  if (!fs.existsSync(file)) return null;
  const mtime = fs.statSync(file).mtimeMs;
  if (!indexCache || mtime !== indexCacheMtime) {
    try {
      indexCache = JSON.parse(fs.readFileSync(file, 'utf-8'));
      indexCacheMtime = mtime;
    } catch {
      return null;
    }
  }
  return indexCache;
}

// BM25-lite: idf = ln(1+(N-df+0.5)/(df+0.5)), tf 포화(k1=1.4), 길이 보정(b=0.4)
function searchIndex(root, query, options = {}) {
  const limit = Math.max(1, Math.min(10, Number(options.limit || 4)));
  const kinds = options.kinds || null; // 예: ['corpus'] 또는 ['exemplar']
  const index = loadIndex(root);
  if (!index || !index.chunks.length) return [];
  const terms = expandTerms(tokenize(query));
  if (!terms.length) return [];
  const N = index.totalChunks;
  const K1 = 1.4;
  const B = 0.4;

  const scored = [];
  for (const chunk of index.chunks) {
    if (kinds && !kinds.includes(chunk.kind)) continue;
    const hay = `${chunk.heading} ${chunk.text}`.normalize('NFKC').toLowerCase();
    const tokens = tokenize(hay);
    const len = tokens.length || 1;
    let score = 0;
    for (const term of terms) {
      let tf = 0;
      for (const token of tokens) if (token === term) tf += 1;
      if (!tf && term.length >= 3 && hay.includes(term)) tf = 0.5; // 부분일치 보조 (한국어 조사 등)
      if (!tf) continue;
      const dfT = index.df[term] || 0.5;
      const idf = Math.log(1 + (N - dfT + 0.5) / (dfT + 0.5));
      score += idf * ((tf * (K1 + 1)) / (tf + K1 * (1 - B + B * (len / index.avgLen))));
    }
    if (score > 0) scored.push({ chunk, score });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map(({ chunk, score }) => ({
    source: `${chunk.file}#${chunk.heading}`,
    kind: chunk.kind,
    score: Number(score.toFixed(2)),
    text: chunk.text,
  }));
}

module.exports = { buildIndex, searchIndex, chunkMarkdown, loadIndex, INDEX_REL };
