'use strict';

// 실데이터 읽기 전용 쿼리 — Chacha가 사용자의 로컬 Postgres/PostGIS를 조회해
// "추측이 아니라 방금 조회한 결과"로 답하기 위한 기반.
//
// 안전 설계 (2중):
//  ① 정적 검증: 단일 문장 + SELECT/WITH 시작 + 쓰기 키워드 거부 (아래 validateReadOnlySql)
//  ② 서버측 강제: PGOPTIONS로 default_transaction_read_only=on + statement_timeout —
//     정적 검증을 우회해도 DB 자체가 쓰기를 거부한다. 쓰기 지원은 영구적으로 하지 않는다.
//
// zero-dep 원칙: npm pg 대신 psql CLI(spawnSync). Windows는 PATH의 psql
// 또는 .env AI_DATA_PSQL로 경로 지정 (venvPython 헬퍼와 같은 철학).

const { spawnSync } = require('node:child_process');

const WRITE_KEYWORDS = /\b(insert|update|delete|drop|alter|create|truncate|grant|revoke|copy|vacuum|call|do|refresh|reindex|cluster|comment|security|lock|listen|notify|prepare|deallocate|import)\b/i;

function dataConfig(env = process.env) {
  return {
    db: String(env.AI_DATA_DB || '').trim(),
    psql: String(env.AI_DATA_PSQL || 'psql').trim(),
    rowLimit: Math.max(1, Number(env.AI_DATA_ROW_LIMIT) || 50),
    timeoutMs: Math.max(1000, Number(env.AI_DATA_TIMEOUT_MS) || 5000),
  };
}

// 순수 함수 — 읽기 전용 문장만 통과시킨다. 통과해도 ②의 read-only 트랜잭션이 최종 방어선.
// EXPLAIN ANALYZE는 대상 문장을 실제 실행하므로 불허 (EXPLAIN SELECT는 실행 없이 계획만 — 허용).
function validateReadOnlySql(sql) {
  const trimmed = String(sql || '').trim().replace(/;\s*$/, '');
  if (!trimmed) return { ok: false, reason: '빈 SQL' };
  if (trimmed.includes(';')) return { ok: false, reason: '단일 문장만 허용 (세미콜론 체이닝 금지)' };
  const allowedStart =
    /^\s*(select|with|show)\b/i.test(trimmed) ||
    /^\s*explain\s+(select|with)\b/i.test(trimmed);
  if (!allowedStart) return { ok: false, reason: 'SELECT/WITH/SHOW/EXPLAIN SELECT로 시작하는 조회만 허용' };
  if (WRITE_KEYWORDS.test(trimmed)) {
    return { ok: false, reason: `쓰기/DDL 키워드 감지 — 조회 전용 모드다 (${(trimmed.match(WRITE_KEYWORDS) || [])[0]})` };
  }
  return { ok: true, sql: trimmed };
}

// LIMIT 강제 — 없으면 부착, 있으면 상한으로 자른다 (학습용 조회에 수천 행은 불필요).
function enforceLimit(sql, max) {
  const m = sql.match(/\blimit\s+(\d+)\s*$/i);
  if (m) {
    const n = Number(m[1]);
    if (n <= max) return sql;
    return sql.replace(/\blimit\s+\d+\s*$/i, `LIMIT ${max}`);
  }
  // 집계 단일값(SELECT count(*) ...)에도 LIMIT은 무해하다.
  return `${sql} LIMIT ${max}`;
}

function parseCsv(text) {
  // psql --csv 출력 파서 (따옴표/이스케이프 처리 — 지오메트리 WKT 등 콤마 포함 값 대응).
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  const s = String(text || '');
  for (let i = 0; i < s.length; i += 1) {
    const ch = s[i];
    if (inQuotes) {
      if (ch === '"') {
        if (s[i + 1] === '"') { field += '"'; i += 1; } else inQuotes = false;
      } else field += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
    else if (ch !== '\r') field += ch;
  }
  if (field.length || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.length > 1 || (r.length === 1 && r[0] !== ''));
}

function runPsql(config, sql) {
  const env = {
    ...process.env,
    // 최종 방어선: 이 프로세스의 모든 트랜잭션은 읽기 전용 + 타임아웃.
    PGOPTIONS: `-c default_transaction_read_only=on -c statement_timeout=${config.timeoutMs}`,
  };
  const result = spawnSync(config.psql, ['--csv', '-v', 'ON_ERROR_STOP=1', '-X', '-d', config.db, '-c', sql], {
    encoding: 'utf-8',
    env,
    timeout: config.timeoutMs + 3000,
  });
  if (result.error && result.error.code === 'ENOENT') {
    return { ok: false, error: `psql 실행 파일을 찾지 못함 (${config.psql}) — Postgres 설치 후 .env에 AI_DATA_PSQL로 경로 지정 가능` };
  }
  if (result.status !== 0) {
    return { ok: false, error: String(result.stderr || result.stdout || 'psql 실패').trim().slice(0, 500) };
  }
  return { ok: true, stdout: String(result.stdout || '') };
}

function runReadOnlyQuery(options = {}) {
  const config = { ...dataConfig(), ...options };
  if (!config.db) {
    return { ok: false, error: 'AI_DATA_DB가 비어 있음 — .env에 조회할 로컬 DB 이름을 설정해야 실데이터 모드가 켜진다. 이 기능은 조회 전용이라 데이터를 바꾸지 않는다.' };
  }
  const validated = validateReadOnlySql(options.sql);
  if (!validated.ok) return { ok: false, error: `정적 검증 거부: ${validated.reason}`, rejected: true };
  const finalSql = enforceLimit(validated.sql, config.rowLimit);
  const run = runPsql(config, finalSql);
  if (!run.ok) return { ok: false, error: run.error, sql: finalSql };
  const parsed = parseCsv(run.stdout);
  const columns = parsed.length ? parsed[0] : [];
  const rows = parsed.slice(1);
  return {
    ok: true,
    sql: finalSql,
    columns,
    rows,
    rowCount: rows.length,
    honesty: `실측 — ${config.db}에서 방금 조회 (읽기 전용 트랜잭션, ${rows.length}행)`,
  };
}

// SQL 생성 컨텍스트용 카탈로그 — 이것도 read-only 경로로만 조회한다.
function listTables(options = {}) {
  return runReadOnlyQuery({
    ...options,
    sql: "SELECT table_schema, table_name FROM information_schema.tables WHERE table_schema NOT IN ('pg_catalog','information_schema') ORDER BY 1,2",
    rowLimit: 200,
  });
}

function describeTable(name, options = {}) {
  const safe = String(name || '').replace(/[^\w.]/g, '');
  if (!safe) return { ok: false, error: '테이블 이름이 비어 있음' };
  const [schema, table] = safe.includes('.') ? safe.split('.') : ['public', safe];
  return runReadOnlyQuery({
    ...options,
    sql: `SELECT column_name, data_type FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = '${table}' ORDER BY ordinal_position`,
    rowLimit: 200,
  });
}

// PostGIS 설치가 딸려 보내는 카탈로그성 테이블 — 학습 대상이 아니므로 SQL 생성 컨텍스트에서 제외.
const CATALOG_NOISE = new Set([
  'geography_columns', 'geometry_columns', 'spatial_ref_sys', 'raster_columns', 'raster_overviews',
  'pointcloud_columns', 'pointcloud_formats', 'mobilitydb_opcache', 'us_gaz', 'us_lex', 'us_rules',
  'layer', 'topology',
]);

// SQL 생성용 카탈로그 컨텍스트 — 테이블 이름만 주면 모델이 컬럼을 지어낸다(환각).
// 사용자 테이블(public 우선, PostGIS 부속 제외) 상위 N개의 컬럼·타입까지 포함.
function buildCatalogContext(options = {}) {
  const maxTables = Math.max(1, Number(options.maxTables) || 8);
  const tables = listTables(options);
  if (!tables.ok) return { ok: false, error: tables.error };
  const names = tables.rows
    .filter((r) => !CATALOG_NOISE.has(r[1]) && !['tiger', 'topology'].includes(r[0]))
    .map((r) => `${r[0]}.${r[1]}`);
  const prioritized = [...names.filter((n) => n.startsWith('public.')), ...names.filter((n) => !n.startsWith('public.'))];
  const detailed = [];
  for (const full of prioritized.slice(0, maxTables)) {
    const described = describeTable(full, options);
    detailed.push(
      described.ok && described.rows.length
        ? `${full}(${described.rows.map((r) => `${r[0]} ${r[1]}`).join(', ')})`
        : full
    );
  }
  const omitted = prioritized.length - Math.min(prioritized.length, maxTables);
  return {
    ok: true,
    tableCount: prioritized.length,
    text: detailed.join('\n') + (omitted > 0 ? `\n(+${omitted}개 테이블 생략)` : ''),
  };
}

module.exports = {
  buildCatalogContext,
  dataConfig,
  describeTable,
  enforceLimit,
  listTables,
  runReadOnlyQuery,
  validateReadOnlySql,
};
