'use strict';
// 의존성 없는 정적 서버 + 문제세트 로드 API. `node server.js`로 바로 실행.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const PORT = process.env.PORT || 3000;
const ROOT = __dirname;
const PUBLIC = path.join(ROOT, 'public');
const PROBLEMS = path.join(ROOT, 'problems');

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

function send(res, code, body, type) {
  res.writeHead(code, { 'Content-Type': type || 'text/plain; charset=utf-8' });
  res.end(body);
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf-8'));
}

// manifest에 등록된 세트만 서빙 → 경로 조작(path traversal) 차단
function serveSet(res, id) {
  let manifest;
  try {
    manifest = readJson(path.join(PROBLEMS, 'manifest.json'));
  } catch (e) {
    return send(res, 500, JSON.stringify({ error: 'manifest 읽기 실패' }), TYPES['.json']);
  }
  const set = (manifest.sets || []).find((s) => s.id === id);
  if (!set) return send(res, 404, JSON.stringify({ error: 'unknown set: ' + id }), TYPES['.json']);
  const file = path.resolve(PROBLEMS, set.file);
  if (!file.startsWith(path.resolve(PROBLEMS) + path.sep)) {
    return send(res, 400, JSON.stringify({ error: 'invalid path' }), TYPES['.json']);
  }
  try {
    send(res, 200, fs.readFileSync(file), TYPES['.json']);
  } catch (e) {
    send(res, 404, JSON.stringify({ error: 'set file not found: ' + set.file }), TYPES['.json']);
  }
}

// 정답류 필드(prompt/solution_sql/hints/grader/faq/explanation/starter) 없이
// 레벨 집계만 반환하는 진행 대시보드용 인덱스.
function serveIndex(res) {
  let manifest;
  try {
    manifest = readJson(path.join(PROBLEMS, 'manifest.json'));
  } catch (e) {
    return send(res, 500, JSON.stringify({ error: 'manifest 읽기 실패' }), TYPES['.json']);
  }
  const totals = { 기초: 0, 심화: 0, 현업: 0, all: 0 };
  const sets = (manifest.sets || []).map((s) => {
    let problems = [];
    try {
      const file = path.resolve(PROBLEMS, s.file);
      if (!file.startsWith(path.resolve(PROBLEMS) + path.sep)) throw new Error('invalid path');
      const data = readJson(file);
      problems = (data.problems || []).map((p) => ({ id: p.id, level: p.level }));
    } catch (e) {
      problems = []; // 세트 파일 읽기 실패 시 이 세트만 스킵(전체 500 내지 않음)
    }
    problems.forEach((p) => {
      if (Object.prototype.hasOwnProperty.call(totals, p.level)) totals[p.level] += 1;
      totals.all += 1;
    });
    return { id: s.id, lang: s.lang, title: s.title, count: problems.length, problems };
  });
  send(res, 200, JSON.stringify({ totals, sets }), TYPES['.json']);
}

function serveStatic(res, pathname) {
  const rel = pathname === '/' ? '/index.html' : pathname;
  const file = path.resolve(PUBLIC, '.' + rel);
  if (!file.startsWith(path.resolve(PUBLIC))) {
    return send(res, 403, 'forbidden');
  }
  fs.readFile(file, (err, data) => {
    if (err) return send(res, 404, 'not found: ' + rel);
    send(res, 200, data, TYPES[path.extname(file)] || 'application/octet-stream');
  });
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const p = decodeURIComponent(url.pathname);

  if (p === '/api/manifest') {
    try {
      return send(res, 200, fs.readFileSync(path.join(PROBLEMS, 'manifest.json')), TYPES['.json']);
    } catch (e) {
      return send(res, 500, JSON.stringify({ error: 'manifest 읽기 실패' }), TYPES['.json']);
    }
  }
  if (p.startsWith('/api/set/')) {
    return serveSet(res, p.slice('/api/set/'.length));
  }
  if (p === '/api/index') {
    return serveIndex(res);
  }
  if (p.startsWith('/api/')) {
    return send(res, 404, JSON.stringify({ error: 'unknown api' }), TYPES['.json']);
  }
  return serveStatic(res, p);
});

server.listen(PORT, () => {
  console.log(`▶ Übung macht den Meister  http://localhost:${PORT}`);
});
