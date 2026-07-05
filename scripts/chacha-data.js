#!/usr/bin/env node
'use strict';

// Chacha 실데이터 조회 CLI — 사용자의 로컬 Postgres/PostGIS를 읽기 전용으로 조회한다.
//   npm run chacha:data -- tables                     # 테이블 카탈로그
//   npm run chacha:data -- describe ortsbezirke       # 컬럼 목록
//   npm run chacha:data -- --sql "SELECT count(*) FROM ortsbezirke"
//   npm run chacha:data -- "비스바덴 구역이 몇 개야?"   # 자연어 → SQL 생성(로컬 모델) → 실행
// 답변에는 항상 실행한 SQL과 행수를 표기한다 — "방금 조회했다"의 근거를 숨기지 않는다.

const { loadEnvFile } = require('./lib/chacha-common');
const { callOllamaChat, ollamaAvailable, ollamaBaseUrl } = require('./lib/chacha-ollama');
const { buildCatalogContext, dataConfig, describeTable, listTables, runReadOnlyQuery, validateReadOnlySql } = require('./lib/chacha-data');

const path = require('node:path');
const ROOT = path.resolve(__dirname, '..');
loadEnvFile(path.join(ROOT, '.env'));

function printRows(result) {
  console.log(`SQL: ${result.sql}`);
  console.log(`${result.honesty}`);
  if (!result.rows.length) {
    console.log('(0행 — 조건에 맞는 데이터 없음)');
    return;
  }
  console.log(result.columns.join(' | '));
  for (const row of result.rows) console.log(row.join(' | '));
}

async function generateSql(question) {
  const baseUrl = ollamaBaseUrl();
  const status = await ollamaAvailable(baseUrl);
  if (!status.available) {
    return { ok: false, error: 'Ollama가 없어 자연어→SQL 생성을 할 수 없다 (로컬 모델 필요). --sql "SELECT ..."로 직접 실행하거나 Ollama를 켜라.' };
  }
  // 컬럼까지 주지 않으면 모델이 컬럼명을 지어낸다 — 카탈로그 컨텍스트(컬럼·타입 포함) 사용.
  const catalog = buildCatalogContext();
  if (!catalog.ok) return { ok: false, error: `카탈로그 조회 실패: ${catalog.error}` };
  const tableList = catalog.text;
  const model = process.env.AI_OLLAMA_MODEL || 'qwen2.5-coder:3b';
  const raw = await callOllamaChat(baseUrl, [
    {
      role: 'system',
      content: '너는 PostgreSQL/PostGIS 조회 SQL 생성기다. 출력은 SQL 한 문장뿐이어야 한다 (코드펜스·설명 금지). SELECT/WITH만 허용되고 쓰기 문장은 절대 금지다. 확실하지 않은 테이블/컬럼은 지어내지 말고 information_schema를 조회하는 SQL을 내라.',
    },
    { role: 'user', content: `사용 가능한 테이블: ${tableList}\n\n질문: ${question}\n\nSQL 한 문장:` },
  // think: false — qwen3.5 계열 thinking 모델이 생각으로 토큰 예산을 소진해
  // SQL이 빈 채로 잘리는 것 방지 (라운드2 평가 1.57점 사고와 같은 계열).
  ], { model, maxTokens: 350, temperature: 0, think: false });
  const sql = String(raw || '').replace(/^```(?:sql)?/i, '').replace(/```$/, '').trim();
  return { ok: true, sql, model };
}

async function main() {
  const args = process.argv.slice(2);
  const config = dataConfig();

  // dbs: 로컬 Postgres의 DB 목록 — AI_DATA_DB 설정 "전"에 이름을 찾는 용도라
  // 유일하게 미설정 상태에서도 동작한다 (유지보수 DB 'postgres' 대상, 역시 읽기 전용).
  if (args[0] === 'dbs') {
    const result = runReadOnlyQuery({
      db: 'postgres',
      sql: 'SELECT datname FROM pg_database WHERE NOT datistemplate ORDER BY 1',
      rowLimit: 100,
    });
    if (!result.ok) { console.error(result.error); process.exit(1); }
    printRows(result);
    console.log('\n→ 이 중 하나를 .env의 AI_DATA_DB에 넣는다 (이 저장소 프로젝트 기준: postgis_demo=지리데이터, dbadv=postgres-advanced).');
    return;
  }

  if (!config.db) {
    console.error('AI_DATA_DB가 설정되지 않았다 — .env에 조회할 로컬 DB 이름을 넣으면 켜진다 (조회 전용, 데이터 변경 불가).');
    console.error('이름을 모르면: npm run chacha:data -- dbs');
    process.exit(1);
  }

  if (args[0] === 'tables') {
    const result = listTables();
    if (!result.ok) { console.error(result.error); process.exit(1); }
    printRows(result);
    return;
  }
  if (args[0] === 'describe') {
    const result = describeTable(args[1]);
    if (!result.ok) { console.error(result.error); process.exit(1); }
    printRows(result);
    return;
  }
  const sqlFlag = args.indexOf('--sql');
  if (sqlFlag >= 0) {
    const result = runReadOnlyQuery({ sql: args[sqlFlag + 1] || '' });
    if (!result.ok) { console.error(result.error); process.exit(result.rejected ? 2 : 1); }
    printRows(result);
    return;
  }

  const question = args.join(' ').trim();
  if (!question) {
    console.error('사용법: dbs | tables | describe <테이블> | --sql "SELECT ..." | "자연어 질문"');
    process.exit(1);
  }
  const generated = await generateSql(question);
  if (!generated.ok) { console.error(generated.error); process.exit(1); }
  console.log(`생성 SQL (${generated.model}): ${generated.sql}`);
  const validated = validateReadOnlySql(generated.sql);
  if (!validated.ok) {
    console.error(`생성된 SQL이 검증에 거부됨 (${validated.reason}) — 모델 출력을 신뢰하지 않고 실행하지 않았다. --sql로 직접 작성하라.`);
    process.exit(2);
  }
  const result = runReadOnlyQuery({ sql: generated.sql });
  if (!result.ok) { console.error(result.error); process.exit(1); }
  printRows(result);
}

main().catch((e) => {
  console.error(`오류: ${e && e.message ? e.message : e}`);
  process.exit(1);
});
