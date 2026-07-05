#!/usr/bin/env node
// eval_model — office 파이프라인 base vs tuned 모델 비교 평가.
// 학습 데이터에 없는 요청 20개(4타입×5, 한/독/영 혼합)로
// 1차 시도 성공률 / 수리 필요율 / 최종 성공률 / 평균 시간을 비교한다.
// 사용: node scripts/office/eval_model.js [--models qwen2.5-coder:3b,chacha-office] [--limit N]
'use strict';

const path = require('node:path');
const fs = require('node:fs');
const { execSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const { runOfficePipeline } = require(path.join(ROOT, 'scripts', 'lib', 'office-pipeline'));
const { ollamaAvailable } = require(path.join(ROOT, 'scripts', 'lib', 'ollama-client'));

// 학습 템플릿과 다른 표현/주제로 구성한 held-out 요청들.
const CASES = [
  { type: 'docx', req: '지난 분기 회고 문서 하나 정리해줘. 잘한 점과 아쉬운 점 포함해서' },
  { type: 'docx', req: '신입사원 온보딩 안내 문서를 만들어줘' },
  { type: 'docx', req: 'Bitte ein kurzes Protokoll der heutigen Teambesprechung als Dokument' },
  { type: 'docx', req: 'Draft a short proposal document for switching to open-source tools' },
  { type: 'docx', req: '카페 창업 사업계획서 초안 문서로 만들어줘' },
  { type: 'xlsx', req: '올해 상반기 지출 내역을 시트로 만들어줘. 월별 합계 포함' },
  { type: 'xlsx', req: '동아리 회비 납부 현황 엑셀 시트 부탁해' },
  { type: 'xlsx', req: 'Erstelle bitte eine Tabelle mit Quartalszahlen und Gesamtsumme' },
  { type: 'xlsx', req: 'Track my monthly gym visits in a spreadsheet with an average' },
  { type: 'xlsx', req: 'Eine Übersicht der Projektstunden pro Woche als Excel bitte' },
  { type: 'pptx', req: '독서 모임 소개 발표자료 4장 정도로 만들어줘' },
  { type: 'pptx', req: '분기 실적 공유용 슬라이드 짧게 준비해줘' },
  { type: 'pptx', req: 'Erstelle Folien für einen Vortrag über nachhaltige Mobilität' },
  { type: 'pptx', req: 'Slides for a lightning talk about our new API, keep it tight' },
  { type: 'pptx', req: 'Präsentation zur Vorstellung unseres Vereins bitte' },
  { type: 'design', req: '우리 팀 성과 요약 한 장짜리 페이지 예쁘게 만들어줘' },
  { type: 'design', req: '독일어 스터디 모집 안내 페이지 디자인해줘' },
  { type: 'design', req: 'Eine Infoseite über unsere Stadtbibliothek gestalten' },
  { type: 'design', req: 'One-pager showing our open data portal usage stats' },
  { type: 'design', req: 'Design a simple year-in-review page for a small bakery' },
];

function parseArgs(argv) {
  const opts = { models: ['qwen2.5-coder:3b', 'chacha-office'], limit: CASES.length };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--models') opts.models = argv[++i].split(',').map((s) => s.trim()).filter(Boolean);
    else if (argv[i] === '--limit') opts.limit = Number(argv[++i]) || CASES.length;
  }
  return opts;
}

async function evalModel(model, cases) {
  const outDir = path.join(ROOT, 'out', 'office', 'eval', model.replace(/[^\w.-]+/g, '_'));
  fs.mkdirSync(outDir, { recursive: true });
  const rows = [];
  for (const [i, c] of cases.entries()) {
    const started = Date.now();
    let result;
    try {
      result = await runOfficePipeline({ root: ROOT, request: c.req, type: c.type, model, outDir });
    } catch (e) {
      result = { ok: false, errors: [String(e.message || e)], attempts: 0 };
    }
    const secs = (Date.now() - started) / 1000;
    const row = { case: i, type: c.type, ok: result.ok, attempts: result.attempts || 0, secs };
    rows.push(row);
    // 성공 즉시 저장: 케이스별 지표를 바로 append — 39번째에서 죽어도 측정치가 남는다.
    fs.appendFileSync(path.join(outDir, 'rows.jsonl'), `${JSON.stringify({ model, ...row })}\n`, 'utf-8');
    process.stdout.write(result.ok ? (result.attempts === 1 ? '✓' : 'r') : '✗');
  }
  process.stdout.write('\n');
  return rows;
}

function summarize(model, rows) {
  const n = rows.length;
  const firstTry = rows.filter((r) => r.ok && r.attempts === 1).length;
  const repaired = rows.filter((r) => r.ok && r.attempts > 1).length;
  const failed = rows.filter((r) => !r.ok).length;
  const avgSecs = rows.reduce((a, r) => a + r.secs, 0) / n;
  return {
    model,
    n,
    firstTryRate: `${firstTry}/${n} (${Math.round((firstTry / n) * 100)}%)`,
    repairedRate: `${repaired}/${n}`,
    finalSuccess: `${n - failed}/${n} (${Math.round(((n - failed) / n) * 100)}%)`,
    avgSecs: avgSecs.toFixed(1),
  };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const status = await ollamaAvailable();
  if (!status.available) {
    console.error('Ollama에 연결할 수 없습니다.');
    process.exit(1);
  }
  const cases = CASES.slice(0, opts.limit);
  const summaries = [];
  const detail = {};
  for (const model of opts.models) {
    console.log(`\n▶ ${model} — ${cases.length}건 (✓=1차 성공, r=수리 후 성공, ✗=실패)`);
    const rows = await evalModel(model, cases);
    summaries.push(summarize(model, rows));
    detail[model] = rows;
    // 8GB: 다음 모델 로드 전에 언로드
    try { execSync(`ollama stop ${model}`, { stdio: 'ignore' }); } catch (e) { /* ignore */ }
  }
  console.log('\n=== 비교 결과 ===');
  console.table(summaries);
  const reportPath = path.join(ROOT, 'out', 'office', 'eval', 'report.json');
  fs.writeFileSync(reportPath, JSON.stringify({ summaries, detail }, null, 2), 'utf-8');
  console.log(`상세: ${reportPath}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
