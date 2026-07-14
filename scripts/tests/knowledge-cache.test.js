'use strict';

// P6 loadKnowledge mtime 캐시 단위 테스트 (node --test) — 히트 시 동일 객체 재사용,
// 파일 변경(mtime) 시 자동 무효화. 임시 디렉터리 사용 — 리포 knowledge/는 건드리지 않는다.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { loadKnowledge } = require('../lib/chacha-knowledge');

test('loadKnowledge: mtime 캐시 히트·무효화', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'chacha-knowledge-'));
  const base = path.join(root, 'knowledge');
  fs.mkdirSync(base);
  const hintsFile = path.join(base, 'local_hints.json');
  fs.writeFileSync(hintsFile, JSON.stringify({ v: 1 }), 'utf-8');

  const first = loadKnowledge(root);
  assert.equal(first.localHints.v, 1);
  const second = loadKnowledge(root);
  assert.equal(second, first); // 같은 객체 — 재읽기 없음 (캐시 히트)

  // mtime을 확실히 다르게 (파일시스템 해상도 대비 미래로 밀어준다)
  fs.writeFileSync(hintsFile, JSON.stringify({ v: 2 }), 'utf-8');
  const future = new Date(Date.now() + 5000);
  fs.utimesSync(hintsFile, future, future);

  const third = loadKnowledge(root);
  assert.notEqual(third, first); // 무효화 — 새로 읽음
  assert.equal(third.localHints.v, 2);

  // 없던 파일이 생겨도 stamp가 바뀌어 무효화된다
  fs.writeFileSync(path.join(base, 'de_terms.json'), JSON.stringify({ neu: true }), 'utf-8');
  const fourth = loadKnowledge(root);
  assert.equal(fourth.deTerms.neu, true);

  fs.rmSync(root, { recursive: true, force: true });
});
