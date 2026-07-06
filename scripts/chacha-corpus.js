#!/usr/bin/env node
'use strict';

// chacha-corpus — 공식문서/PDF를 로컬 코퍼스(corpus/)로 수집하고 청크 인덱스를 관리한다.
//
// 사용:
//   npm run chacha:corpus -- add <url> [--slug=이름]      # 화이트리스트 URL fetch → corpus/<slug>.md
//   npm run chacha:corpus -- pdf <경로> [--slug=이름]      # PDF 텍스트·표·이미지 추출 → corpus/<slug>.md (+corpus/assets/<slug>/)
//   npm run chacha:corpus -- md <파일.md> [--slug=이름]     # 로컬 마크다운 임포트 → corpus/<slug>.md
//   npm run chacha:corpus -- index                          # knowledge/corpus_index.json 재생성
//   npm run chacha:corpus -- search <질의>                  # 검색 테스트
//   npm run chacha:corpus -- list                           # 코퍼스 목록
//
// 원칙: fetch는 화이트리스트 도메인만 (research-pipeline과 동일 목록 공유).
// 코퍼스는 개인 학습·컨텍스트 주입용 로컬 사본이다 — 재배포하지 않는다.

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const { buildIndex, searchIndex, INDEX_REL } = require('./lib/chacha-corpus-index');
const { FETCH_WHITELIST } = require('./lib/research-pipeline');
const { venvPython } = require('./lib/python-bin');

const ROOT = path.resolve(__dirname, '..');
const CORPUS_DIR = path.join(ROOT, 'corpus');
const FETCH_TIMEOUT_MS = 20000;

function slugify(value) {
  return String(value || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/[^\w가-힣äöüß-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'doc';
}

function isWhitelisted(url) {
  try {
    const host = new URL(url).hostname;
    return FETCH_WHITELIST.some((allowed) => host === allowed || host.endsWith(`.${allowed}`));
  } catch {
    return false;
  }
}

function stripHtml(html) {
  return String(html)
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<nav[\s\S]*?<\/nav>/gi, ' ')
    .replace(/<(h[1-4])[^>]*>/gi, (m, tag) => `\n${'#'.repeat(Number(tag[1]))} `)
    .replace(/<\/(h[1-4])>/gi, '\n')
    .replace(/<(p|li|tr|div|section)[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&[a-z#0-9]+;/gi, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function writeCorpusFile(slug, frontMatter, body) {
  fs.mkdirSync(CORPUS_DIR, { recursive: true });
  const file = path.join(CORPUS_DIR, `${slug}.md`);
  const head = ['---', ...Object.entries(frontMatter).map(([k, v]) => `${k}: ${v}`), '---', ''].join('\n');
  fs.writeFileSync(file, `${head}${body}\n`, 'utf-8');
  return file;
}

async function cmdAdd(url, slugOverride) {
  if (!isWhitelisted(url)) {
    console.error(`화이트리스트 밖 도메인 — 거부: ${url}`);
    console.error(`허용: ${FETCH_WHITELIST.join(', ')}`);
    process.exit(1);
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  const response = await fetch(url, { signal: controller.signal, redirect: 'follow' });
  clearTimeout(timer);
  if (!response.ok) {
    console.error(`fetch 실패 (${response.status}): ${url}`);
    process.exit(1);
  }
  const raw = await response.text();
  const body = stripHtml(raw);
  if (body.length < 200) {
    console.error(`추출된 본문이 너무 짧습니다 (${body.length}자) — JS 렌더링 페이지일 수 있음. 다른 URL(정적 문서 페이지)을 시도하세요.`);
    process.exit(1);
  }
  const slug = slugify(slugOverride || url);
  const file = writeCorpusFile(slug, { source: url, fetchedAt: new Date().toISOString(), kind: 'web-doc' }, body.slice(0, 200000));
  console.log(`저장: ${path.relative(ROOT, file)} (${body.length}자)`);
  const index = buildIndex(ROOT);
  console.log(`인덱스 갱신: ${index.totalChunks} 청크`);
}

function cmdPdf(pdfPath, slugOverride) {
  const abs = path.resolve(ROOT, pdfPath);
  if (!fs.existsSync(abs)) {
    console.error(`PDF가 없습니다: ${abs}`);
    process.exit(1);
  }
  const slug = slugify(slugOverride || path.basename(pdfPath, '.pdf'));
  const py = venvPython(ROOT);
  // 텍스트+표+이미지+필요시 OCR 전체 루프 — 강등(라이브러리 부재)은 추출기 내부가 경고로 처리
  const imagesDir = path.join(ROOT, 'corpus', 'assets', slug);
  const proc = spawnSync(py, [
    path.join(ROOT, 'scripts', 'office', 'extract_pdf_data.py'),
    abs, '--auto', '--format', 'md', '--images-dir', imagesDir,
  ], {
    encoding: 'utf-8',
    maxBuffer: 32 * 1024 * 1024,
  });
  if (proc.status !== 0 || !proc.stdout.trim()) {
    console.error(`PDF 추출 실패: ${String(proc.stderr || '').slice(0, 300)}`);
    console.error('pdfplumber/pypdf가 없다면: .venv 파이썬에 requirements-office.txt 재설치');
    process.exit(1);
  }
  if (proc.stderr && proc.stderr.trim()) {
    for (const line of proc.stderr.trim().split(/\r?\n/).slice(0, 8)) console.error(line);
  }
  const file = writeCorpusFile(slug, { source: path.relative(ROOT, abs), fetchedAt: new Date().toISOString(), kind: 'pdf-extract' }, proc.stdout.trim().slice(0, 300000));
  console.log(`저장: ${path.relative(ROOT, file)} (${proc.stdout.length}자)`);
  const index = buildIndex(ROOT);
  console.log(`인덱스 갱신: ${index.totalChunks} 청크`);
}

function cmdMd(mdPath, slugOverride) {
  const abs = path.resolve(ROOT, mdPath);
  if (!fs.existsSync(abs) || path.extname(abs).toLowerCase() !== '.md') {
    console.error(`마크다운 파일이 없거나 .md가 아닙니다: ${abs}`);
    process.exit(1);
  }
  const raw = fs.readFileSync(abs, 'utf-8');
  const slug = slugify(slugOverride || path.basename(mdPath, '.md'));
  const file = writeCorpusFile(slug, { source: path.relative(ROOT, abs), fetchedAt: new Date().toISOString(), kind: 'local-md' }, raw.slice(0, 300000));
  console.log(`저장: ${path.relative(ROOT, file)} (${raw.length}자)`);
  const index = buildIndex(ROOT);
  console.log(`인덱스 갱신: ${index.totalChunks} 청크`);
}

function cmdIndex() {
  const index = buildIndex(ROOT);
  const kinds = {};
  for (const chunk of index.chunks) kinds[chunk.kind] = (kinds[chunk.kind] || 0) + 1;
  console.log(`인덱스 생성: ${INDEX_REL} — 청크 ${index.totalChunks}개 (${JSON.stringify(kinds)})`);
}

function cmdSearch(query) {
  const hits = searchIndex(ROOT, query, { limit: 5 });
  if (!hits.length) {
    console.log('검색 결과 없음 — 인덱스가 있는지 확인: npm run chacha:corpus -- index');
    return;
  }
  for (const hit of hits) {
    console.log(`\n[${hit.kind}] ${hit.source} (score ${hit.score})`);
    console.log(`  ${hit.text.slice(0, 220).replace(/\n/g, ' ')}…`);
  }
}

function cmdList() {
  if (!fs.existsSync(CORPUS_DIR)) {
    console.log('corpus/ 비어 있음');
    return;
  }
  for (const name of fs.readdirSync(CORPUS_DIR).sort()) {
    const size = fs.statSync(path.join(CORPUS_DIR, name)).size;
    console.log(`${name} (${(size / 1024).toFixed(0)}KB)`);
  }
}

async function main() {
  const argv = process.argv.slice(2);
  const command = argv[0];
  const slugArg = (argv.find((a) => a.startsWith('--slug=')) || '').slice(7) || null;
  const positional = argv.slice(1).filter((a) => !a.startsWith('--'));

  if (command === 'add' && positional[0]) return cmdAdd(positional[0], slugArg);
  if (command === 'pdf' && positional[0]) return cmdPdf(positional[0], slugArg);
  if (command === 'md' && positional[0]) return cmdMd(positional[0], slugArg);
  if (command === 'index') return cmdIndex();
  if (command === 'search' && positional.length) return cmdSearch(positional.join(' '));
  if (command === 'list') return cmdList();
  console.error('사용법: chacha-corpus <add url|pdf 경로|md 파일.md|index|search 질의|list> [--slug=이름]');
  process.exit(1);
}

main().catch((e) => {
  console.error(`코퍼스 오류: ${e && e.message ? e.message : e}`);
  process.exit(1);
});
