'use strict';

// office-compose 단위 테스트 (node --test — npm run office:compose:test).
// 인라인 픽스처만 사용 — 네트워크·모델·파일시스템 의존 없음.

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  parseGfmTables,
  extractToXlsxSpec,
  parseReportSections,
  researchToDocxSpec,
  researchToPptxSpec,
  rowsToXlsxSpec,
  citeMarkersToFootnotes,
  collectSpecStrings,
  applySpecStrings,
  translateSpec,
} = require('../lib/office-compose');

// ---------- GFM 역파싱 ----------

test('parseGfmTables: 헤더·페이지 귀속·이스케이프(\\| \\\\)·잘림행 드롭', () => {
  const md = [
    '# 개요',
    '',
    '### p.3 표 1 (4×2)',
    '| 지표 | 값 |',
    '| --- | --- |',
    '| 인구 \\| 천명 | 1.234,56 |',
    '| 경로 C:\\\\data | 42 |',
    '| …(잘림) |  |',
    '',
    '본문 텍스트',
  ].join('\n');
  const { tables, warnings } = parseGfmTables(md);
  assert.equal(tables.length, 1);
  assert.equal(tables[0].page, 3);
  assert.deepEqual(tables[0].headers, ['지표', '값']);
  assert.deepEqual(tables[0].rows[0], ['인구 | 천명', '1.234,56']); // 이스케이프 복원 + 원문 수치 보존
  assert.deepEqual(tables[0].rows[1], ['경로 C:\\data', '42']);
  assert.equal(tables[0].rows.length, 2); // 잘림행은 데이터가 아니다
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /절단/);
});

test('parseGfmTables: 헤더 없는 떠돌이 표도 잡고, 표 아닌 | 줄은 무시', () => {
  const md = '| a | b |\n| --- | --- |\n| 1 | 2 |\n\n|이건 표가 아님';
  const { tables } = parseGfmTables(md);
  assert.equal(tables.length, 1);
  assert.equal(tables[0].page, null);
  assert.deepEqual(tables[0].rows, [['1', '2']]);
});

// ---------- 추출 → xlsx ----------

test('extractToXlsxSpec: 시트명 p{page}-표{k}·표 선택·표 없음 에러', () => {
  const qa = { markdown: '### p.1 표 1 (2×2)\n| A | B |\n| --- | --- |\n| 1 | 2 |\n\n### p.2 표 1 (2×1)\n| X |\n| --- |\n| y |' };
  const all = extractToXlsxSpec(qa);
  assert.equal(all.ok, true);
  assert.equal(all.spec.type, 'xlsx');
  assert.equal(all.spec.sheets.length, 2);
  assert.equal(all.spec.sheets[0].name, 'p1-표1');
  const picked = extractToXlsxSpec(qa, { tables: [1], title: '두번째만' });
  assert.equal(picked.spec.sheets.length, 1);
  assert.equal(picked.spec.sheets[0].name, 'p2-표1');
  assert.equal(picked.spec.title, '두번째만');
  const none = extractToXlsxSpec({ markdown: '표 없는 본문뿐' });
  assert.equal(none.ok, false);
});

// ---------- 리포트 파서 ----------

test('parseReportSections: 헤딩·불릿·번호목록·표·문단', () => {
  const report = [
    '# 결론',
    '핵심 요지 한 줄. [L1]',
    '## 근거',
    '- 첫째 근거 [W1]',
    '- 둘째 근거',
    '1. 번호 항목',
    '',
    '| 항목 | 수치 |',
    '| --- | --- |',
    '| a | 1 |',
  ].join('\n');
  const sections = parseReportSections(report);
  assert.equal(sections[0].heading, '결론');
  assert.equal(sections[0].paragraphs[0], '핵심 요지 한 줄. [L1]');
  assert.equal(sections[1].heading, '근거');
  assert.equal(sections[1].bullets.length, 3);
  assert.deepEqual(sections[1].table.rows, [['a', '1']]);
});

test('parseReportSections: 구조 없는 자유 텍스트 → 단일 섹션 폴백 (절대 빈손 금지)', () => {
  const sections = parseReportSections('그냥 문장 하나.\n\n그리고 둘.');
  assert.equal(sections.length, 1);
  assert.equal(sections[0].paragraphs.length, 2);
});

// ---------- 리서치 → docx/pptx ----------

const REPORT = {
  question: '독일 공공데이터 표준',
  reportKo: '# 요약\n표준은 DCAT-AP.de다. [L1]\n## 상세\n- 메타데이터 표준 [W1]\n- 포털: GovData',
  sources: [
    { id: 'L1', kind: 'corpus', ref: 'corpus/opendata.md' },
    { id: 'W1', kind: 'web', ref: 'https://www.dcat-ap.de' },
  ],
};

test('researchToDocxSpec: 섹션 변환 + 출처 표 자동 추가', () => {
  const { ok, spec } = researchToDocxSpec(REPORT);
  assert.equal(ok, true);
  assert.equal(spec.type, 'docx');
  assert.equal(spec.title, '독일 공공데이터 표준');
  const last = spec.sections[spec.sections.length - 1];
  assert.equal(last.heading, '출처');
  assert.equal(last.table.rows.length, 2);
});

test('researchToPptxSpec: 타이틀 슬라이드 + 불릿 6개 분할 + 출처 슬라이드', () => {
  const many = { ...REPORT, reportKo: '# 항목\n' + Array.from({ length: 8 }, (_, i) => `- 불릿 ${i + 1}`).join('\n') };
  const { ok, spec } = researchToPptxSpec(many);
  assert.equal(ok, true);
  assert.equal(spec.slides[0].layout, 'title');
  const bulletSlides = spec.slides.filter((s) => s.layout === 'bullets');
  assert.equal(bulletSlides.length, 2); // 8개 → 6+2 분할
  assert.equal(bulletSlides[0].bullets.length, 6);
  assert.equal(spec.slides[spec.slides.length - 1].title, '출처');
});

// ---------- rows → xlsx ----------

test('rowsToXlsxSpec: Daten+Query 시트', () => {
  const { ok, spec } = rowsToXlsxSpec({ columns: ['jahr', 'wert'], rows: [[2024, 10], [2025, null]], sql: 'SELECT 1' });
  assert.equal(ok, true);
  assert.deepEqual(spec.sheets[0].rows[1], ['2025', '']); // null → '' 문자열화
  assert.equal(spec.sheets[1].name, 'Query');
});

// ---------- 각주 ----------

test('citeMarkersToFootnotes: 알려진 마커만 링크, 출처 블록 추가', () => {
  const html = '<body><p>근거 [L1] 그리고 [W9]</p></body>';
  const out = citeMarkersToFootnotes(html, [{ id: 'L1', kind: 'corpus', ref: 'x.md' }]);
  assert.match(out, /href="#src-L1"/);
  assert.match(out, /\[W9\]/); // 모델이 지어낸 마커는 그대로
  assert.doesNotMatch(out, /href="#src-W9"/);
  assert.match(out, /출처/);
});

// ---------- 스펙 문자열 수집/재조립 ----------

const XLSX_SPEC = {
  type: 'xlsx',
  title: '분기 보고',
  sheets: [{
    name: '매출',
    columns: ['지역', '금액'],
    rows: [['서울', '1,234'], ['부산', '999']],
    formulas: [{ cell: 'C2', formula: '=SUM(B2:B3)', label: '합계' }],
  }],
};

test('collectSpecStrings: 수식·숫자·enum 제외, 사람 글만', () => {
  const entries = collectSpecStrings('xlsx', XLSX_SPEC);
  const texts = entries.map((e) => e.text);
  assert.ok(texts.includes('분기 보고'));
  assert.ok(texts.includes('매출'));
  assert.ok(texts.includes('서울'));
  assert.ok(!texts.includes('=SUM(B2:B3)')); // formulas 통째 제외
  assert.ok(!texts.includes('합계'));
  assert.ok(!texts.includes('1,234')); // 숫자·구두점만인 셀 제외
  assert.ok(!texts.includes('xlsx'));
});

test('applySpecStrings: 왕복 재조립 — 원본 불변', () => {
  const entries = collectSpecStrings('xlsx', XLSX_SPEC);
  for (const e of entries) e.text = `DE:${e.text}`;
  const out = applySpecStrings(XLSX_SPEC, entries);
  assert.equal(out.title, 'DE:분기 보고');
  assert.equal(out.sheets[0].rows[0][0], 'DE:서울');
  assert.equal(out.sheets[0].formulas[0].formula, '=SUM(B2:B3)'); // 수식 불변
  assert.equal(XLSX_SPEC.title, '분기 보고'); // 원본 불변
});

// ---------- translateSpec 배치 프로토콜 ----------

test('translateSpec: 정상 배치 번역', async () => {
  const fake = async (texts) => texts.map((t) => `[de]${t}`);
  const { ok, spec, stats } = await translateSpec({ type: 'xlsx', spec: XLSX_SPEC, to: 'de', translateBatch: fake });
  assert.equal(ok, true);
  assert.equal(spec.title, '[de]분기 보고');
  assert.equal(stats.fallbacks, 0);
  assert.ok(stats.strings >= 5);
});

test('translateSpec: 길이 불일치 → 배치 재시도 → 개별 폴백, 실패분 원문 유지', async () => {
  let calls = 0;
  const flaky = async (texts) => {
    calls += 1;
    if (texts.length > 1) return ['하나만']; // 배치는 항상 길이 불일치
    if (texts[0] === '서울') throw new Error('boom'); // 개별 중 하나는 실패
    return [`[de]${texts[0]}`];
  };
  const { ok, spec, stats, warnings } = await translateSpec({ type: 'xlsx', spec: XLSX_SPEC, to: 'de', translateBatch: flaky });
  assert.equal(ok, true);
  assert.equal(spec.title, '[de]분기 보고');
  assert.equal(spec.sheets[0].rows[0][0], '서울'); // 실패분 원문 유지 — 조용한 손상 금지
  assert.equal(stats.fallbacks, 1);
  assert.ok(warnings.some((w) => /원문 유지/.test(w)));
  assert.ok(calls > 2);
});

test('translateSpec: 전수 실패 → ok:false (원문 그대로 ok는 정직하지 않다)', async () => {
  const dead = async () => { throw new Error('no model'); };
  const r = await translateSpec({ type: 'xlsx', spec: XLSX_SPEC, to: 'de', translateBatch: dead });
  assert.equal(r.ok, false);
  assert.equal(r.allFailed, true);
  assert.match(r.errors[0], /전수 실패/);
});

test('extractToXlsxSpec/rowsToXlsxSpec: columns는 {name} 객체 (pydantic XlsxColumn 계약)', () => {
  const qa = { markdown: '### p.1 표 1 (2×2)\n| A | B |\n| --- | --- |\n| 1 | 2 |' };
  const e = extractToXlsxSpec(qa);
  assert.deepEqual(e.spec.sheets[0].columns[0], { name: 'A' });
  const d = rowsToXlsxSpec({ columns: ['x'], rows: [['1']] });
  assert.deepEqual(d.spec.sheets[0].columns[0], { name: 'x' });
});

test('translateSpec: 상한 초과 422 재료', async () => {
  const big = { type: 'docx', title: 't', sections: [{ paragraphs: Array.from({ length: 500 }, (_, i) => `문단 ${i} 내용`) }] };
  const r = await translateSpec({ type: 'docx', spec: big, to: 'de', translateBatch: async (t) => t });
  assert.equal(r.ok, false);
  assert.match(r.errors[0], /상한/);
});
