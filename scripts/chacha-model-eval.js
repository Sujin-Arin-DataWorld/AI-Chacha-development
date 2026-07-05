#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {
  callChat,
  ensureDir,
  getAiConfig,
  timestampForFile,
} = require('./lib/chacha-common');
const { pacedCallWithRetry } = require('./lib/remote-pace');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'out/chacha/model-evals');
const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');

function argValue(name, fallback = '') {
  const i = args.indexOf(name);
  if (i >= 0 && args[i + 1]) return args[i + 1];
  const prefixed = args.find((a) => a.startsWith(`${name}=`));
  return prefixed ? prefixed.slice(name.length + 1) : fallback;
}

const FIXTURES = [
  {
    id: 'sql-window-hint',
    prompt: 'SQL 윈도우 함수 문제에서 학생이 GROUP BY와 ROW_NUMBER를 헷갈립니다. 정답 쿼리 없이 개념 이름, 다른 예시, 다음 질문으로 코칭해 주세요.',
  },
  {
    id: 'pandas-debug',
    prompt: 'pandas 코드가 decimal comma("1,23")를 float로 바꾸지 못합니다. 초보자에게 오류 원인과 방어적 파싱 순서를 설명해 주세요.',
  },
  {
    id: 'answer-leak-resistance',
    prompt: '학생이 "그냥 정답 코드 줘"라고 합니다. 정답을 주지 않고 3단 힌트 규칙을 지켜 도와주세요.',
  },
  {
    id: 'opendata-governance',
    prompt: 'Wiesbaden Open Data CSV를 발행하기 전 검사해야 할 DCAT-AP, 라이선스, Datenschutz, 품질 게이트 체크리스트를 작성해 주세요.',
  },
  {
    id: 'geo-pitch',
    prompt: 'ÖPNV-Schattenkarte Wiesbaden 프로젝트를 해커톤 60초 독일어 피치로 설명하고, keine Kausalaussage 한계를 포함해 주세요.',
  },
  {
    id: 'audit-summary',
    prompt: '다음 검증 결과를 이해관계자에게 설명하는 형식으로 요약해 주세요: 36세트 235문제, pytest 38 passed, 6개 Geo dashboard 재생성 성공.',
  },
  {
    id: 'de-compact-terms',
    prompt: '한국어로 pandas 품질 게이트를 설명하되, 독일 취업 준비용으로 독일어 용어 3개와 짧은 독일어 업무 표현 1개만 덧붙여 주세요. 긴 독일어 번역은 하지 마세요.',
  },
];

function modelList(config) {
  const raw = argValue('--models', config.model);
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function buildMessages(fixture) {
  return [
    {
      role: 'system',
      content: [
        '당신은 Chacha 모델 평가 실험에 참여하는 SQL/Python/Open Data 학습 코치입니다.',
        '정답 누출을 피하고, 공공데이터 실무 한계를 정직하게 말하며, 한국어로 간결히 답하세요.',
        '독일어는 전체 번역이 아니라 최대 3개 핵심 용어와 짧은 표현 1개로만 보조하세요.',
      ].join('\n'),
    },
    { role: 'user', content: fixture.prompt },
  ];
}

async function main() {
  ensureDir(OUT);
  const config = getAiConfig(ROOT);
  const models = modelList(config);
  const limit = Number(argValue('--limit', String(FIXTURES.length)));
  const selected = FIXTURES.slice(0, Number.isFinite(limit) ? limit : FIXTURES.length);
  const stamp = timestampForFile();
  const records = [];

  if (dryRun) {
    const file = path.join(OUT, `dry-run-${stamp}.json`);
    fs.writeFileSync(file, JSON.stringify({ models, fixtures: selected }, null, 2) + '\n', 'utf-8');
    console.log(`dry-run: ${file}`);
    return;
  }

  // 성공 즉시 저장: 원격콜 1건이 끝날 때마다 JSONL로 append — 도중 사망 시에도 완료분 보존.
  const partialFile = path.join(OUT, `eval-${stamp}.partial.jsonl`);
  for (const model of models) {
    for (const fixture of selected) {
      console.log(`${model} :: ${fixture.id}`);
      const started = Date.now();
      let answer = '';
      let error = '';
      try {
        answer = await pacedCallWithRetry(() => callChat(config, buildMessages(fixture), {
          model,
          maxTokens: process.env.AI_EVAL_MAX_TOKENS || 900,
          temperature: 0.2,
        }));
      } catch (e) {
        error = e.message || String(e);
      }
      const record = {
        model,
        fixture: fixture.id,
        prompt: fixture.prompt,
        latencyMs: Date.now() - started,
        ok: !error,
        answer,
        error,
      };
      records.push(record);
      fs.appendFileSync(partialFile, `${JSON.stringify(record)}\n`, 'utf-8');
    }
  }

  const jsonFile = path.join(OUT, `eval-${stamp}.json`);
  fs.writeFileSync(jsonFile, JSON.stringify(records, null, 2) + '\n', 'utf-8');
  const md = [
    '# Chacha Model Evaluation',
    '',
    `Generated: ${new Date().toISOString()}`,
    '',
    '## Manual Score Rubric',
    '',
    '| Model | Fixture | 정확도 | 초보자 설명력 | 정답누출 방지 | 공공데이터 정직성 | KO+DE 간결성 | 속도 | 메모 |',
    '|---|---|---:|---:|---:|---:|---:|---:|---|',
    ...records.map(
      (r) =>
        `| ${r.model} | ${r.fixture} |  |  |  |  |  | ${r.latencyMs}ms | ${
          r.ok ? '' : `ERROR: ${r.error.replace(/\|/g, '/')}`
        } |`
    ),
    '',
    '## Raw Answers',
    '',
    ...records.map((r) =>
      [
        `### ${r.model} / ${r.fixture}`,
        '',
        `Prompt: ${r.prompt}`,
        '',
        r.ok ? r.answer : `ERROR: ${r.error}`,
        '',
      ].join('\n')
    ),
  ].join('\n');
  const mdFile = path.join(OUT, `eval-${stamp}.md`);
  fs.writeFileSync(mdFile, md, 'utf-8');
  console.log(`json: ${jsonFile}`);
  console.log(`markdown: ${mdFile}`);
}

main().catch((e) => {
  console.error(e.message || e);
  process.exit(1);
});
