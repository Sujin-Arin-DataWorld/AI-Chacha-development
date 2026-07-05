#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const HONESTY_BANNER =
  '이 대시보드는 페르소나 증류·시스템 프롬프트 내장·라우터 가중치 학습 결과입니다. 가중치 파인튜닝이 아니며, Nemotron은 요청 시 프롬프트 주입만 됩니다.';

const STAGE_KO = {
  prepare: '자료준비',
  skills: '스킬참고',
  distill: '증류',
  embed: '내장',
  evaluate: '평가',
  feedback: '피드백',
  learn: '라우터학습',
  dashboard: '대시보드',
};

const STATUS_KO = { ok: '성공', failed: '실패', skip: '스킵' };

function esc(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function readJsonl(file) {
  if (!fs.existsSync(file)) return [];
  return fs
    .readFileSync(file, 'utf-8')
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      try {
        return JSON.parse(line);
      } catch (e) {
        return null;
      }
    })
    .filter(Boolean);
}

function statusBadge(status) {
  const ko = STATUS_KO[status] || status || '-';
  const color = status === 'ok' ? '#16a34a' : status === 'failed' ? '#dc2626' : '#9ca3af';
  return `<span style="color:${color};font-weight:700">${esc(ko)}</span>`;
}

function stageRows(run) {
  const rows = [];
  for (const [stage, info] of Object.entries(run.stages || {})) {
    rows.push({
      model: '(전역)',
      stage,
      status: info.status,
      detail: info.errorKo || info.reason || (info.sections ? info.sections.join(', ') : '') || (info.written != null ? `피드백 ${info.written}건` : '') || (info.adjustments ? `adjustments ${JSON.stringify(info.adjustments)}` : '') || '',
    });
  }
  for (const [kind, perModel] of Object.entries(run.perModel || {})) {
    for (const stage of ['embed', 'evaluate']) {
      const info = perModel[stage];
      if (!info) continue;
      rows.push({
        model: kind,
        stage,
        status: info.status,
        detail:
          info.errorKo ||
          info.reason ||
          info.noteKo ||
          (info.modelName ? `모델 ${info.modelName} 생성됨` : '') ||
          (info.judged != null ? `${info.judged}/${info.total}건 채점, 평균 ${info.avg == null ? '-' : info.avg}점` : ''),
      });
    }
  }
  return rows;
}

function judgeTable(run) {
  const rows = (run.evalRows || []).map((row) => {
    const scores = row.judge ? Object.entries(row.judge.scores || {}).map(([key, value]) => `${key}:${value == null ? '-' : value}`).join(' · ') : '';
    return `<tr>
      <td>${esc(row.kind)}${row.selfJudged ? ' <span class="muted" title="judge 모델이 자기 답변을 채점 — 편향 주의. AI_JUDGE_MODEL로 교차 심판 가능">⚠ 자기 채점</span>' : ''}</td>
      <td>${esc(row.model)}</td>
      <td>${esc(row.fixtureId)}</td>
      <td>${row.ok ? `${row.latencyMs}ms` : '-'}</td>
      <td>${esc(scores)}</td>
      <td>${row.judge ? esc(row.judge.avg == null ? '-' : row.judge.avg) : '-'}</td>
      <td>${row.judge ? esc(row.judge.verdict) : row.error ? `<span style="color:#dc2626">호출 실패</span>` : '<span style="color:#dc2626">채점 실패</span>'}</td>
      <td class="muted">${esc(row.judge ? row.judge.rationaleKo : row.error || row.judgeError || '')}</td>
    </tr>`;
  });
  return rows.join('') || '<tr><td colspan="8" class="muted">평가 결과가 없습니다.</td></tr>';
}

function learnSection(run, learning) {
  const stats = (learning && learning.providerStats) || [];
  const statRows = stats
    .map(
      (stat) => `<tr>
        <td>${esc(stat.provider)}</td>
        <td>${stat.samples}</td>
        <td>${stat.avgRating == null ? '-' : stat.avgRating.toFixed(2)}</td>
        <td>${stat.helpful} / ${stat.unhelpful}</td>
        <td><b>${stat.adjustment > 0 ? '+' : ''}${stat.adjustment}</b>${stat.enoughSamples ? '' : ' <span class="muted">(샘플 부족 → 미적용)</span>'}</td>
      </tr>`
    )
    .join('');
  const preview = (run.stages && run.stages.learn && run.stages.learn.preview) || [];
  const previewRows = preview
    .map(
      (row) => `<tr>
        <td>${esc(row.question)}</td>
        <td>${esc(row.before.provider)}/${esc(row.before.model)} (${esc(row.before.valueScore)})</td>
        <td>${esc(row.after.provider)}/${esc(row.after.model)} (${esc(row.after.valueScore)}${row.after.feedbackAdjustment ? `, 보정 ${row.after.feedbackAdjustment > 0 ? '+' : ''}${row.after.feedbackAdjustment}` : ''})</td>
      </tr>`
    )
    .join('');
  return `
    <section>
      <h2>라우터 학습 요약</h2>
      <table>
        <thead><tr><th>Provider</th><th>샘플</th><th>평균 별점</th><th>도움됨 / 아쉬움</th><th>가중치 보정</th></tr></thead>
        <tbody>${statRows || '<tr><td colspan="5" class="muted">knowledge/router_learning.json이 아직 없습니다.</td></tr>'}</tbody>
      </table>
      <h3>학습 전/후 라우팅 미리보기 (valueScore)</h3>
      <table>
        <thead><tr><th>질문</th><th>학습 전</th><th>학습 후</th></tr></thead>
        <tbody>${previewRows || '<tr><td colspan="3" class="muted">미리보기 데이터가 없습니다.</td></tr>'}</tbody>
      </table>
      <p class="muted">보정값은 .env에 AI_ROUTER_LEARNING=1을 설정해야 서버 라우팅에 적용됩니다.</p>
    </section>`;
}

function skillsSection(run) {
  const rows = (run.skillSummary || [])
    .map(
      (skill) => `<tr>
        <td>${esc(skill.name)}</td>
        <td>${esc(skill.state)}</td>
        <td>${esc((skill.blockers || []).join(', ') || '-')}</td>
        <td>${esc(skill.usage || '참고자료')}</td>
        <td class="muted">${esc(skill.useFor)}</td>
      </tr>`
    )
    .join('');
  return `
    <section>
      <h2>NVIDIA Skills 참고자료 (정직 모드)</h2>
      <p class="muted">blocked 스킬의 CLI/GPU는 이 Mac에서 실행되지 않았습니다. 문서 내용만 증류·평가 설계의 참고자료로 사용했습니다.</p>
      <table>
        <thead><tr><th>스킬</th><th>상태</th><th>차단 요인</th><th>사용 방식</th><th>용도</th></tr></thead>
        <tbody>${rows || '<tr><td colspan="5" class="muted">수집된 스킬 참고자료가 없습니다.</td></tr>'}</tbody>
      </table>
    </section>`;
}

function renderLearningDashboard(run, extras = {}) {
  const pipelineLog = extras.pipelineLog || [];
  const learning = extras.learning || null;
  const rows = stageRows(run);
  const okCount = rows.filter((row) => row.status === 'ok').length;
  const failCount = rows.filter((row) => row.status === 'failed').length;
  const skipCount = rows.filter((row) => row.status === 'skip').length;
  const judged = (run.evalRows || []).filter((row) => row.judge && row.judge.avg != null);
  const judgeAvg = judged.length ? (judged.reduce((sum, row) => sum + row.judge.avg, 0) / judged.length).toFixed(2) : '-';
  const failTail = pipelineLog.filter((record) => record.event === 'fail').slice(-20).reverse();
  const durationMs = run.startedAt && run.finishedAt ? new Date(run.finishedAt) - new Date(run.startedAt) : null;

  return `<!doctype html>
<html lang="ko">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Fable 5 학습 파이프라인 대시보드</title>
  <style>
    :root { color-scheme: light; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
    body { margin: 0; background: #f6f7f9; color: #1f2937; }
    header { background: #111827; color: white; padding: 24px max(24px, calc((100vw - 1120px) / 2)); }
    main { max-width: 1120px; margin: 0 auto; padding: 24px; }
    h1, h2, h3 { margin: 0 0 12px; letter-spacing: 0; }
    .banner { background: #fef3c7; border: 1px solid #f59e0b; border-radius: 8px; padding: 12px 16px; margin-bottom: 20px; font-size: 14px; }
    .grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; margin-bottom: 24px; }
    .metric, section { background: white; border: 1px solid #e5e7eb; border-radius: 8px; padding: 16px; }
    .metric b { display: block; font-size: 26px; margin-top: 6px; }
    section { margin-bottom: 18px; overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; font-size: 14px; }
    th, td { padding: 10px 8px; border-bottom: 1px solid #edf0f3; text-align: left; vertical-align: top; }
    th { color: #4b5563; font-weight: 700; }
    .muted { color: #6b7280; }
    code { background: #f3f4f6; padding: 2px 6px; border-radius: 4px; }
    pre { background: #111827; color: #e5e7eb; padding: 14px; border-radius: 8px; overflow-x: auto; font-size: 13px; }
    @media (max-width: 820px) { .grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
    @media (max-width: 520px) { .grid { grid-template-columns: 1fr; } main { padding: 16px; } }
  </style>
</head>
<body>
  <header>
    <h1>Fable 5 학습 파이프라인 대시보드</h1>
    <div class="muted">runId ${esc(run.runId)} · 생성 ${esc(new Date().toISOString())}</div>
  </header>
  <main>
    <div class="banner">⚠ ${esc(HONESTY_BANNER)}</div>
    <div class="grid">
      <div class="metric">단계 성공 / 실패 / 스킵<b>${okCount} / ${failCount} / ${skipCount}</b></div>
      <div class="metric">총 소요<b>${durationMs == null ? '-' : `${(durationMs / 1000).toFixed(0)}s`}</b></div>
      <div class="metric">채점된 평가<b>${judged.length}건</b></div>
      <div class="metric">판정 평균<b>${esc(judgeAvg)}점</b></div>
    </div>
    <section>
      <h2>모델 × 단계 타임라인</h2>
      <table>
        <thead><tr><th>모델</th><th>단계</th><th>상태</th><th>상세 / 실패 사유</th></tr></thead>
        <tbody>${rows
          .map(
            (row) => `<tr>
          <td>${esc(row.model)}</td>
          <td>${esc(STAGE_KO[row.stage] || row.stage)}</td>
          <td>${statusBadge(row.status)}</td>
          <td class="muted">${esc(row.detail || '-')}</td>
        </tr>`
          )
          .join('')}</tbody>
      </table>
    </section>
    <section>
      <h2>Judge 점수표 (judge: ${esc(run.judgeModel || '-')})</h2>
      <table>
        <thead><tr><th>모델</th><th>이름</th><th>Fixture</th><th>지연</th><th>기준별 점수</th><th>평균</th><th>판정</th><th>근거/오류</th></tr></thead>
        <tbody>${judgeTable(run)}</tbody>
      </table>
    </section>
    ${learnSection(run, learning)}
    ${skillsSection(run)}
    <section>
      <h2>실패 로그 (최근 20건)</h2>
      <table>
        <thead><tr><th>시각</th><th>단계</th><th>모델</th><th>메시지</th></tr></thead>
        <tbody>${failTail
          .map(
            (record) => `<tr>
          <td>${esc(record.ts)}</td>
          <td>${esc(STAGE_KO[record.stage] || record.stage)}</td>
          <td>${esc(record.model || '-')}</td>
          <td class="muted">${esc(record.messageKo)}</td>
        </tr>`
          )
          .join('') || '<tr><td colspan="4" class="muted">실패 기록이 없습니다. 🎉</td></tr>'}</tbody>
      </table>
    </section>
    <section>
      <h2>.env 반영 안내</h2>
      <p>아래 내용을 <code>.env</code>에 반영한 뒤 <code>node server.js</code>를 재시작하세요 (파이프라인은 .env를 자동 수정하지 않습니다):</p>
      <pre>${esc((run.envSuggestion || []).join('\n') || '(제안 없음)')}</pre>
    </section>
  </main>
</body>
</html>`;
}

function writeDashboard(root, run) {
  const outDir = path.join(root, 'out', 'chacha');
  const outFile = path.join(outDir, 'learning-dashboard.html');
  const pipelineLog = readJsonl(path.join(root, 'logs', 'learning_pipeline.jsonl')).filter((record) => record.runId === run.runId);
  let learning = null;
  try {
    learning = JSON.parse(fs.readFileSync(path.join(root, 'knowledge', 'router_learning.json'), 'utf-8'));
  } catch (e) {
    learning = null;
  }
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(outFile, renderLearningDashboard(run, { pipelineLog, learning }), 'utf-8');
  return outFile;
}

function latestRunFile(root) {
  const base = path.join(root, 'out', 'chacha', 'fable-learning');
  if (!fs.existsSync(base)) return null;
  const candidates = fs
    .readdirSync(base, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => path.join(base, entry.name, 'run.json'))
    .filter((file) => fs.existsSync(file))
    .sort();
  return candidates.length ? candidates[candidates.length - 1] : null;
}

if (require.main === module) {
  const ROOT = path.resolve(__dirname, '..');
  const runFile = process.argv[2] ? path.resolve(process.argv[2]) : latestRunFile(ROOT);
  if (!runFile) {
    console.error('run.json을 찾을 수 없습니다. 먼저 npm run chacha:learn:fable 을 실행하세요.');
    process.exit(1);
  }
  const run = JSON.parse(fs.readFileSync(runFile, 'utf-8'));
  const outFile = writeDashboard(ROOT, run);
  console.log(`# Fable 학습 대시보드`);
  console.log(`run: ${path.relative(ROOT, runFile)}`);
  console.log(`html: ${path.relative(ROOT, outFile)}`);
}

module.exports = { renderLearningDashboard, writeDashboard };
