#!/usr/bin/env node
// chacha-office-extract — Chacha 자율 PDF 추출: 추출기 실행 → QA 요약 → 로컬 모델 검증 리포트.
// 사용: npm run chacha:office:extract -- <경로.pdf> [--no-ai] [--model <ollama모델>] [--pages 1-20]
//
// "알아서 추출"의 실체: extract_pdf_data.py가 선별→계층 추출→자가 검증(QA JSON)을 수행하고,
// 로컬 모델(Chacha)이 그 QA를 읽어 신뢰도·수동 확인 지점·재추출 필요를 판단해 보고한다.
// Ollama가 없으면(--no-ai 포함) QA 요약까지만 출력하고 정상 종료한다.
'use strict';

const path = require('node:path');
const fs = require('node:fs');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');

// server.js와 동일하게 .env를 읽는다 (AI_OFFICE_MODEL 등). 기존 환경변수가 우선.
(function loadEnvFile(file) {
  if (!fs.existsSync(file)) return;
  for (const raw of fs.readFileSync(file, 'utf-8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const clean = line.startsWith('export ') ? line.slice(7).trim() : line;
    const eq = clean.indexOf('=');
    if (eq <= 0) continue;
    const key = clean.slice(0, eq).trim();
    let value = clean.slice(eq + 1).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (process.env[key] == null) process.env[key] = value;
  }
})(path.join(ROOT, '.env'));

const { callOllama, ollamaAvailable } = require('./lib/ollama-client');
const { venvPython } = require('./lib/python-bin');

const DEFAULT_MODEL = process.env.AI_OFFICE_MODEL || 'qwen2.5-coder:3b';

function slugify(value) {
  return String(value || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\w가-힣äöüß-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'doc';
}

// 요청 모델이 Ollama에 없으면 설치된 모델로 대체한다 (public 프록시의 '미설치 모델 자동대체'와 같은 방침).
// 선호순: 요청값 그대로 → chacha 오피스 → 아무 chacha → qwen/llama → 아무거나. 하나도 없으면 null.
function pickModel(requested, installed) {
  const models = Array.isArray(installed) ? installed.filter(Boolean) : [];
  if (!models.length) return null;
  const norm = (m) => String(m).replace(/:latest$/, '');
  if (requested) {
    const exact = models.find((m) => m === requested || norm(m) === norm(requested));
    if (exact) return exact;
  }
  const prefer = [
    (m) => /chacha.*office/i.test(m),
    (m) => /^chacha/i.test(m),
    (m) => /qwen|llama/i.test(m),
  ];
  for (const test of prefer) {
    const hit = models.find(test);
    if (hit) return hit;
  }
  return models[0];
}

function parseArgs(argv) {
  const opts = { pdf: null, noAi: false, model: DEFAULT_MODEL, pages: null };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--no-ai') opts.noAi = true;
    else if (arg === '--model') opts.model = argv[++i];
    else if (arg === '--pages') opts.pages = argv[++i];
    else if (!arg.startsWith('--')) opts.pdf = arg;
  }
  return opts;
}

function printQaSummary(qa) {
  const t = qa.triage || {};
  console.log(`문서: ${qa.file}`);
  console.log(`판별: ${t.classification} (디지털 ${t.digital_pages} · 스캔 ${t.scanned_pages} · 빈 ${t.empty_pages})`
    + ` — ${qa.pages_extracted}/${qa.pages_total}쪽 추출${qa.pages_truncated ? ' (잘림)' : ''}`);
  console.log(`텍스트: ${qa.text.chars}자 (${qa.text.pages_with_text}쪽)`);
  const suspicious = (qa.tables.suspicious || []).length;
  console.log(`표: ${qa.tables.count}개${suspicious ? ` — 의심 ${suspicious}건` : ''}`
    + `${(qa.tables.multipage_candidates || []).length ? ` · 다중 페이지 연속 후보 ${JSON.stringify(qa.tables.multipage_candidates)}` : ''}`);
  console.log(`이미지: ${qa.images.count}개${qa.images.dir ? ` → ${qa.images.dir}` : ''}`);
  if ((qa.ocr.needed_pages || []).length) {
    console.log(`OCR: 대상 ${qa.ocr.needed_pages.length}쪽, 수행 ${qa.ocr.attempted_pages.length}쪽`
      + `${qa.ocr.unavailable ? ' — tesseract 미설치' : ` (${qa.ocr.lang})`}`);
  }
  for (const w of qa.warnings || []) console.log(`⚠ ${w}`);
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (!opts.pdf) {
    console.error('사용법: npm run chacha:office:extract -- <경로.pdf> [--no-ai] [--model m] [--pages 1-20]');
    process.exit(1);
  }
  const abs = path.resolve(ROOT, opts.pdf);
  if (!fs.existsSync(abs)) {
    console.error(`PDF가 없습니다: ${abs}`);
    process.exit(1);
  }

  const slug = slugify(path.basename(abs, '.pdf'));
  const outDir = path.join(ROOT, 'out', 'office', 'extract');
  const outMd = path.join(outDir, `${slug}.md`);
  const imagesDir = path.join(outDir, `${slug}-img`);

  const extractorArgs = [
    path.join(ROOT, 'scripts', 'office', 'extract_pdf_data.py'),
    abs, '--auto', '--format', 'json', '--out-md', outMd, '--images-dir', imagesDir,
  ];
  if (opts.pages) extractorArgs.push('--pages', opts.pages);

  const proc = spawnSync(venvPython(ROOT), extractorArgs, { encoding: 'utf-8', maxBuffer: 32 * 1024 * 1024 });
  let qa = null;
  try { qa = JSON.parse(proc.stdout); } catch {}
  if (proc.status !== 0 || !qa) {
    console.error(`추출 실패 (exit ${proc.status}): ${String(proc.stderr || proc.stdout || '').slice(0, 400)}`);
    console.error('pdfplumber가 없다면: .venv 파이썬에 requirements-office.txt 재설치');
    process.exit(1);
  }
  if (!qa.ok) {
    for (const e of qa.errors || []) console.error(`✗ ${e}`);
    process.exit(2);
  }

  printQaSummary(qa);
  console.log(`마크다운: ${path.relative(ROOT, outMd)}`);

  if (opts.noAi) return;
  const status = await ollamaAvailable();
  if (!status.available) {
    console.log(`(Ollama 미가용 — AI 검증 리포트 생략: ${status.error || 'unknown'})`);
    return;
  }
  const model = pickModel(opts.model, status.models);
  if (!model) {
    console.log('(Ollama에 설치된 모델이 없음 — AI 검증 리포트 생략. `ollama pull <모델>` 후 재시도)');
    return;
  }
  if (model !== opts.model) {
    console.log(`(모델 '${opts.model}' 미설치 → 설치된 '${model}'로 대체)`);
  }

  // Chacha에게 QA 해석을 맡긴다 — 추출 결과를 믿을지, 어디를 눈으로 볼지 판단.
  // AI 리포트는 부가 단계다 — 실패해도 추출 결과(마크다운·이미지·QA)는 이미 나왔으므로 명령을 죽이지 않는다.
  const mdHead = fs.existsSync(outMd) ? fs.readFileSync(outMd, 'utf-8').slice(0, 1500) : '';
  const qaCompact = { ...qa };
  delete qaCompact.markdown;
  if (qaCompact.tables) qaCompact.tables = { ...qaCompact.tables, per_table: (qa.tables.per_table || []).slice(0, 20) };
  try {
    const report = await callOllama({
      model,
      messages: [
        {
          role: 'system',
          content: '너는 Chacha, PDF 추출 결과를 검증하는 문서 담당이다. 추출기의 QA JSON과 마크다운 앞부분을 읽고 '
            + '한국어 3~6문장으로 보고하라: ① 추출 신뢰도(근거 수치 인용), ② 눈으로 확인해야 할 페이지·표(의심 표·빈셀·다중 페이지 연속·OCR), '
            + '③ 재추출이나 옵션 조정이 필요한지. 수치는 QA에 있는 것만 인용하고 추측하지 마라.',
        },
        { role: 'user', content: `QA JSON:\n${JSON.stringify(qaCompact, null, 1).slice(0, 4000)}\n\n마크다운 앞부분:\n${mdHead}` },
      ],
      maxTokens: 600,
      numCtx: 8192,
    });
    console.log('\n— Chacha 검증 리포트 —');
    console.log(report);
  } catch (e) {
    console.log(`(AI 검증 리포트 생략 — 모델 호출 실패: ${e && e.message ? e.message : e})`);
  }
}

module.exports = { pickModel };

if (require.main === module) {
  main().catch((e) => {
    console.error(`오류: ${e && e.message ? e.message : e}`);
    process.exit(1);
  });
}
