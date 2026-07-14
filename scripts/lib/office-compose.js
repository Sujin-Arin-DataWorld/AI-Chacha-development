'use strict';

// office-compose — 결정적(모델-프리) 변환기 모음 (Chacha Office 컴포저의 서버 몫, 2026-07-14).
//   추출 QA JSON → XlsxSpec · 리서치 리포트 → Docx/PptxSpec · 데이터 rows → XlsxSpec ·
//   스펙 문자열 수집/재조립(문서 번역용). 모델 호출은 translateSpec의 주입(translateBatch)으로만.
//
// 왜 서버 몫인가: ① GFM/md 파서는 회귀망(node --test)에서 단위 검증돼야 하고 ② qa.markdown
// (≤300KB)을 클라이언트가 재업로드하지 않도록 서버가 저장본을 경로로 읽으며 ③ CLI가 공유한다.
// 원칙: 파서는 절대 throw로 죽지 않는다 — 못 읽는 조각은 warnings로 알리고 남는 것으로 진행.

const crypto = require('node:crypto');

const { renderPreviewHtml } = require('./office-pipeline');

function sha1(text) {
  return crypto.createHash('sha1').update(String(text)).digest('hex').slice(0, 12);
}

function clip(text, max) {
  const s = String(text == null ? '' : text).trim();
  return s.length <= max ? s : `${s.slice(0, max)}…`;
}

// ---------- GFM 표 역파싱 (extract_pdf_data.py table_to_gfm의 정확한 역함수) ----------

// 이스케이프 복원: 추출기는 셀을 \\ → \\\\, | → \| 로 이스케이프했다.
function unescapeCell(cell) {
  let out = '';
  for (let i = 0; i < cell.length; i += 1) {
    const ch = cell[i];
    if (ch === '\\' && i + 1 < cell.length && (cell[i + 1] === '\\' || cell[i + 1] === '|')) {
      out += cell[i + 1];
      i += 1;
    } else {
      out += ch;
    }
  }
  return out.trim();
}

// GFM 행 "| a | b |" → 셀 배열. 이스케이프된 \|는 구분자가 아니다.
function splitGfmRow(line) {
  const inner = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  const cells = [];
  let cur = '';
  for (let i = 0; i < inner.length; i += 1) {
    const ch = inner[i];
    if (ch === '\\' && i + 1 < inner.length) {
      cur += ch + inner[i + 1];
      i += 1;
      continue;
    }
    if (ch === '|') {
      cells.push(unescapeCell(cur));
      cur = '';
      continue;
    }
    cur += ch;
  }
  cells.push(unescapeCell(cur));
  return cells;
}

function isSeparatorRow(line) {
  const t = line.trim();
  return /^\|(\s*:?-{2,}:?\s*\|)+$/.test(t);
}

// qa.markdown 전체에서 "### p.{no} 표 {k} (...)" 헤더가 붙은 GFM 표들을 파싱한다.
// 헤더 없는 떠돌이 GFM 표도 잡되 page/index는 null. '…(잘림)' 행은 드롭하고 warning.
function parseGfmTables(markdown) {
  const lines = String(markdown || '').split('\n');
  const tables = [];
  const warnings = [];
  let pending = null; // { page, index, label } — 직전 "### p.N 표 K" 헤더
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const head = line.match(/^###\s+p\.(\d+)\s+표\s+(\d+)\s*\(([^)]*)\)\s*$/);
    if (head) {
      pending = { page: Number(head[1]), index: Number(head[2]), label: head[3] };
      i += 1;
      continue;
    }
    if (/^\s*\|/.test(line) && line.includes('|', 1)) {
      // 표 블록 수집
      const block = [];
      while (i < lines.length && /^\s*\|/.test(lines[i])) {
        block.push(lines[i]);
        i += 1;
      }
      if (block.length >= 2 && isSeparatorRow(block[1])) {
        const headers = splitGfmRow(block[0]);
        const rows = [];
        let truncated = false;
        for (const rowLine of block.slice(2)) {
          if (isSeparatorRow(rowLine)) continue;
          const cells = splitGfmRow(rowLine);
          if (cells[0] === '…(잘림)') {
            truncated = true;
            continue;
          }
          rows.push(cells);
        }
        const meta = pending || { page: null, index: tables.length + 1, label: null };
        if (truncated) warnings.push(`p.${meta.page ?? '?'} 표 ${meta.index}: 추출 시 --max-table-rows 절단 — 잘린 행은 원본 PDF 참조`);
        tables.push({ page: meta.page, index: meta.index, headers, rows });
      }
      pending = null;
      continue;
    }
    if (line.trim()) pending = null; // 헤더와 표 사이에 다른 내용이 끼면 귀속 해제
    i += 1;
  }
  return { tables, warnings };
}

// ---------- 추출 QA → XlsxSpec ----------

function sheetName(base, used) {
  // xlsx 시트명 31자·중복 금지 (openpyxl 규칙) — 초과분은 잘라내고 중복엔 접미사.
  let name = String(base).replace(/[\\/*?:[\]]/g, '-').slice(0, 28) || 'Sheet';
  let candidate = name;
  let n = 2;
  while (used.has(candidate)) {
    candidate = `${name}-${n}`;
    n += 1;
  }
  used.add(candidate);
  return candidate;
}

function extractToXlsxSpec(qa, options = {}) {
  const markdown = qa && (qa.markdown || qa.md);
  if (!markdown) return { ok: false, errors: ['qa.markdown이 없습니다 — extract 결과(JSON)를 그대로 넘겨주세요.'] };
  const { tables, warnings } = parseGfmTables(markdown);
  if (!tables.length) return { ok: false, errors: ['추출 마크다운에서 표를 찾지 못했습니다 (표 없는 PDF이거나 스캔본).'] };
  const pick = Array.isArray(options.tables) && options.tables.length
    ? tables.filter((t, idx) => options.tables.includes(idx))
    : tables;
  if (!pick.length) return { ok: false, errors: ['선택한 표 인덱스가 결과에 없습니다.'] };
  const maxRows = Math.max(1, Number(options.maxRows) || 300);
  const used = new Set();
  const sheets = pick.map((t) => {
    const rows = t.rows.slice(0, maxRows).map((r) => r.map((c) => String(c)));
    if (t.rows.length > maxRows) warnings.push(`p.${t.page ?? '?'} 표 ${t.index}: ${t.rows.length}행 중 ${maxRows}행만 시트에 담음`);
    return {
      name: sheetName(t.page != null ? `p${t.page}-표${t.index}` : `표${t.index}`, used),
      // XlsxColumn은 {name} 객체 (spec_models.py:67 — 문자열이면 pydantic 422)
      columns: t.headers.map((h, idx) => ({ name: String(h || `열${idx + 1}`) })),
      rows,
    };
  });
  const spec = {
    type: 'xlsx',
    title: clip(options.title || (qa.source ? `${qa.source} 추출 표` : 'PDF 추출 표'), 120) || 'PDF 추출 표',
    sheets,
  };
  return { ok: true, spec, warnings };
}

// ---------- 리서치 리포트(md 유사 자유 텍스트) → 섹션 ----------

// 방어적 파서: 모델 출력이라 형식 보장이 없다 — 헤딩·불릿·번호목록·GFM 표·문단을 인식하고,
// 아무 구조도 없으면 전체를 한 섹션으로. 절대 실패하지 않는다.
function parseReportSections(reportKo) {
  const lines = String(reportKo || '').split('\n');
  const sections = [];
  let cur = null;
  const ensure = () => {
    if (!cur) {
      cur = { heading: null, level: 1, paragraphs: [], bullets: [], table: null };
      sections.push(cur);
    }
    return cur;
  };
  let para = [];
  const flushPara = () => {
    if (para.length) {
      ensure().paragraphs.push(para.join(' ').trim());
      para = [];
    }
  };
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const h = line.match(/^(#{1,4})\s+(.+)$/);
    if (h) {
      flushPara();
      cur = { heading: h[2].replace(/[#*]+$/g, '').trim(), level: Math.min(3, h[1].length), paragraphs: [], bullets: [], table: null };
      sections.push(cur);
      i += 1;
      continue;
    }
    if (/^\s*\|/.test(line)) {
      const block = [];
      while (i < lines.length && /^\s*\|/.test(lines[i])) {
        block.push(lines[i]);
        i += 1;
      }
      if (block.length >= 2 && isSeparatorRow(block[1])) {
        flushPara();
        const section = ensure();
        const table = {
          headers: splitGfmRow(block[0]),
          rows: block.slice(2).filter((l) => !isSeparatorRow(l)).map(splitGfmRow),
        };
        if (section.table) sections.push({ heading: null, level: section.level, paragraphs: [], bullets: [], table });
        else section.table = table;
      } else {
        para.push(...block.map((l) => l.trim()));
      }
      continue;
    }
    const bullet = line.match(/^\s*(?:[-*•]|\d+[.)])\s+(.+)$/);
    if (bullet) {
      flushPara();
      ensure().bullets.push(bullet[1].trim());
      i += 1;
      continue;
    }
    if (!line.trim()) {
      flushPara();
      i += 1;
      continue;
    }
    para.push(line.trim());
    i += 1;
  }
  flushPara();
  return sections.filter((s) => s.heading || s.paragraphs.length || s.bullets.length || s.table);
}

function toDocxSection(s) {
  const out = { level: s.level || 1 };
  if (s.heading) out.heading = clip(s.heading, 200);
  if (s.paragraphs.length) out.paragraphs = s.paragraphs.map((p) => clip(p, 2000));
  if (s.bullets.length) out.bullets = s.bullets.map((b) => clip(b, 500));
  if (s.table && Array.isArray(s.table.headers) && s.table.headers.length) {
    out.table = { headers: s.table.headers.map(String), rows: (s.table.rows || []).map((r) => r.map(String)) };
  }
  return out;
}

function sourcesTable(sources) {
  const list = Array.isArray(sources) ? sources : [];
  if (!list.length) return null;
  return {
    headers: ['ID', '종류', '출처'],
    rows: list.map((s) => [String(s.id || '?'), String(s.kind || '?'), clip(String(s.ref || s.title || ''), 160)]),
  };
}

function researchToDocxSpec(report, meta = {}) {
  const parsed = parseReportSections(report && report.reportKo != null ? report.reportKo : report);
  const warnings = [];
  if (!parsed.length) return { ok: false, errors: ['리포트 본문이 비어 있습니다.'] };
  const title = clip(meta.question || (report && report.question) || (parsed[0].heading || '리서치 보고서'), 120) || '리서치 보고서';
  const sections = parsed.map(toDocxSection).filter((s) => s.heading || (s.paragraphs || []).length || (s.bullets || []).length || s.table);
  const st = sourcesTable(meta.sources || (report && report.sources));
  if (st) sections.push({ heading: '출처', level: 1, paragraphs: ['본문 인용 [L#]=로컬 코퍼스 · [W#]=웹(화이트리스트).'], table: st });
  else warnings.push('출처 목록이 없어 출처 섹션을 생략했습니다.');
  return { ok: true, spec: { type: 'docx', title, sections }, warnings };
}

function researchToPptxSpec(report, meta = {}, options = {}) {
  const maxSlides = Math.max(3, Number(options.maxSlides) || 12);
  const parsed = parseReportSections(report && report.reportKo != null ? report.reportKo : report);
  const warnings = [];
  if (!parsed.length) return { ok: false, errors: ['리포트 본문이 비어 있습니다.'] };
  const title = clip(meta.question || (report && report.question) || (parsed[0].heading || '리서치 발표'), 120) || '리서치 발표';
  const slides = [{ layout: 'title', title: clip(title, 80), subtitle: 'Chacha Research — 인용 [L#]/[W#]는 마지막 출처 슬라이드 참조' }];
  for (const s of parsed) {
    if (slides.length >= maxSlides - 1) {
      warnings.push(`슬라이드 상한(${maxSlides}) 도달 — 나머지 섹션 ${parsed.indexOf(s) < parsed.length ? parsed.length - parsed.indexOf(s) : 0}개 생략`);
      break;
    }
    const slideTitle = clip(s.heading || (s.paragraphs[0] ? s.paragraphs[0].slice(0, 40) : '내용'), 80);
    if (s.table && s.table.headers && s.table.headers.length) {
      slides.push({ layout: 'table', title: slideTitle, table: { headers: s.table.headers.map(String), rows: (s.table.rows || []).slice(0, 8).map((r) => r.map(String)) } });
      continue;
    }
    // 불릿 6개 초과는 슬라이드 분할 — 발표 슬라이드 밀도 규칙.
    const bullets = (s.bullets.length ? s.bullets : s.paragraphs).map((b) => clip(b, 160));
    if (!bullets.length) continue;
    for (let start = 0; start < bullets.length && slides.length < maxSlides - 1; start += 6) {
      slides.push({
        layout: 'bullets',
        title: start === 0 ? slideTitle : `${slideTitle} (계속)`,
        bullets: bullets.slice(start, start + 6),
      });
    }
  }
  const st = sourcesTable(meta.sources || (report && report.sources));
  if (st) slides.push({ layout: 'table', title: '출처', table: { headers: st.headers, rows: st.rows.slice(0, 10) } });
  return { ok: true, spec: { type: 'pptx', title, slides }, warnings };
}

// ---------- 실데이터 rows → XlsxSpec ----------

function rowsToXlsxSpec(result, options = {}) {
  const columns = Array.isArray(result && result.columns) ? result.columns.map(String) : [];
  const rows = Array.isArray(result && result.rows) ? result.rows.map((r) => (Array.isArray(r) ? r.map((c) => (c == null ? '' : String(c))) : [String(r)])) : [];
  if (!columns.length && !rows.length) return { ok: false, errors: ['columns/rows가 비어 있습니다 — /api/ai/data 결과를 그대로 넘겨주세요.'] };
  const sheets = [{ name: 'Daten', columns: columns.length ? columns.map((c, i) => ({ name: c || `열${i + 1}` })) : undefined, rows }];
  if (result && result.sql) {
    sheets.push({ name: 'Query', columns: [{ name: '실행 SQL (read-only)' }], rows: [[clip(String(result.sql), 1000)]] });
  }
  const spec = { type: 'xlsx', title: clip(options.title || 'SQL 조회 결과', 120) || 'SQL 조회 결과', sheets };
  return { ok: true, spec, warnings: [] };
}

// ---------- 인용 마커 → 각주 링크 (리서치 미리보기) ----------

function citeMarkersToFootnotes(html, sources) {
  const list = Array.isArray(sources) ? sources : [];
  const known = new Set(list.map((s) => String(s.id || '')));
  let used = false;
  const out = String(html || '').replace(/\[([LW]\d+)\]/g, (m, id) => {
    if (!known.has(id)) return m; // 출처에 없는 마커는 건드리지 않는다 (모델이 지어냈을 수 있음)
    used = true;
    return `<sup style="font-size:9px"><a href="#src-${id}" style="color:#3562d6;text-decoration:none">[${id}]</a></sup>`;
  });
  if (!used || !list.length) return out;
  const items = list.map((s) => `<li id="src-${String(s.id || '')}" style="margin:2px 0"><code>${String(s.id || '')}</code> · ${String(s.kind || '')} · ${clip(String(s.ref || ''), 160).replace(/</g, '&lt;')}</li>`).join('');
  const block = `<hr style="margin:18px 0 10px;border:none;border-top:1px solid #e3e7ee"><div style="font-size:11px;color:#5c6672"><b>출처</b><ol style="margin:6px 0 0 18px;padding:0">${items}</ol></div>`;
  return out.includes('</body>') ? out.replace('</body>', `${block}</body>`) : out + block;
}

function researchPreviewHtml(report, meta = {}) {
  const converted = researchToDocxSpec(report, meta);
  if (!converted.ok) return null;
  const html = renderPreviewHtml('docx', converted.spec);
  return citeMarkersToFootnotes(html, meta.sources || (report && report.sources));
}

// ---------- 스펙 문자열 수집/재조립 (문서 번역) ----------

// 번역해도 문서가 깨지지 않는 "사람이 읽는 문자열"만 수집한다.
// 제외: type/layout/kind/level/lang/format/align 같은 enum 필드, formulas(cell·formula),
// theme 색상값, URL·숫자·불리언. 포함: title·subtitle·footer·heading·paragraphs·bullets·
// 표 headers/rows·sheet name·column name·slide title/subtitle/left/right·design 텍스트류.
// 'text'는 제외하지 않는다 — design 블록의 kind:'text'는 SKIP_KEYS의 'kind'로 걸러지고,
// theme 색상은 key==='theme' 통째 제외로 걸러진다 (DesignBlock.body/heading은 사람 글).
const SKIP_KEYS = new Set(['type', 'layout', 'kind', 'level', 'lang', 'format', 'align', 'cell', 'formula', 'accent', 'id']);

function isTranslatableString(value) {
  const s = String(value);
  if (!s.trim()) return false;
  if (/^https?:\/\//i.test(s.trim())) return false;
  if (/^[\d\s.,:%€$₩+\-/()]+$/.test(s)) return false; // 숫자·단위·구두점만
  return true;
}

function collectSpecStrings(type, spec) {
  const entries = [];
  const walk = (node, pathStr) => {
    if (node == null) return;
    if (Array.isArray(node)) {
      node.forEach((v, i) => walk(v, `${pathStr}[${i}]`));
      return;
    }
    if (typeof node === 'object') {
      for (const [key, value] of Object.entries(node)) {
        if (SKIP_KEYS.has(key) && typeof value !== 'object') continue;
        if (key === 'formulas' || key === 'theme') continue; // 통째 제외 — 수식·색은 번역 금지
        walk(value, pathStr ? `${pathStr}.${key}` : key);
      }
      return;
    }
    if (typeof node === 'string' && isTranslatableString(node)) {
      entries.push({ path: pathStr, text: node });
    }
  };
  walk(spec, '');
  return entries;
}

// path 문자열("sections[0].paragraphs[1]")로 값을 세팅 — structuredClone 후 재조립.
function setByPath(obj, pathStr, value) {
  const parts = pathStr.match(/[^.[\]]+/g) || [];
  let cur = obj;
  for (let i = 0; i < parts.length - 1; i += 1) {
    cur = cur[parts[i]];
    if (cur == null) return false;
  }
  cur[parts[parts.length - 1]] = value;
  return true;
}

function applySpecStrings(spec, entries) {
  const clone = structuredClone(spec);
  for (const entry of entries) setByPath(clone, entry.path, entry.text);
  return clone;
}

// 배치 번역 — translateBatch(texts[], to) => texts[] 를 주입받는다 (서버=callOfficeText, 테스트=fake).
// 배치 ≤25개·≤2500자. 응답 길이 불일치 → 그 배치 1회 재시도 → 개별 폴백 → 남은 실패는 원문 유지+warning.
async function translateSpec({ type, spec, to, translateBatch, maxStrings = 400, batchSize = 25, batchChars = 2500 }) {
  const entries = collectSpecStrings(type, spec);
  if (entries.length > maxStrings) {
    return { ok: false, errors: [`번역 대상 문자열 ${entries.length}개 — 상한 ${maxStrings} 초과 (문서를 나눠 번역하세요)`] };
  }
  if (!entries.length) return { ok: true, spec: structuredClone(spec), stats: { strings: 0, batches: 0, fallbacks: 0 }, warnings: ['번역할 문자열이 없습니다.'] };
  const batches = [];
  let cur = [];
  let curChars = 0;
  for (const entry of entries) {
    if (cur.length >= batchSize || (curChars + entry.text.length > batchChars && cur.length)) {
      batches.push(cur);
      cur = [];
      curChars = 0;
    }
    cur.push(entry);
    curChars += entry.text.length;
  }
  if (cur.length) batches.push(cur);
  const warnings = [];
  let fallbacks = 0;
  let lastError = null;
  for (const batch of batches) {
    const texts = batch.map((e) => e.text);
    let translated = null;
    for (let attempt = 1; attempt <= 2 && !translated; attempt += 1) {
      try {
        const result = await translateBatch(texts, to);
        if (Array.isArray(result) && result.length === texts.length) translated = result.map(String);
        else if (attempt === 2) warnings.push(`배치 ${batches.indexOf(batch) + 1}: 응답 길이 불일치(${Array.isArray(result) ? result.length : typeof result}≠${texts.length}) — 개별 번역으로 폴백`);
      } catch (e) {
        lastError = String((e && e.message) || e);
        if (attempt === 2) warnings.push(`배치 ${batches.indexOf(batch) + 1}: ${lastError} — 개별 번역으로 폴백`);
      }
    }
    if (translated) {
      batch.forEach((entry, i) => { entry.text = translated[i].trim() || entry.text; });
      continue;
    }
    for (const entry of batch) {
      try {
        const single = await translateBatch([entry.text], to);
        if (Array.isArray(single) && single.length === 1 && String(single[0]).trim()) {
          entry.text = String(single[0]).trim();
        } else {
          fallbacks += 1;
        }
      } catch (e) {
        lastError = String((e && e.message) || e);
        fallbacks += 1; // 원문 유지 — 조용한 손상 금지, 개수는 stats로 보고
      }
    }
  }
  // 전수 실패 = 번역이 아예 안 된 것 — "원문 그대로 ok"는 정직하지 않다 (모델 부재/장애를 숨김).
  if (fallbacks >= entries.length) {
    return { ok: false, allFailed: true, errors: [`번역 전수 실패(${fallbacks}/${entries.length})${lastError ? ` — 마지막 오류: ${lastError}` : ''} — 로컬 Ollama/원격 키를 확인하세요.`] };
  }
  if (fallbacks) warnings.push(`${fallbacks}개 문자열은 번역 실패로 원문 유지`);
  return { ok: true, spec: applySpecStrings(spec, entries), stats: { strings: entries.length, batches: batches.length, fallbacks }, warnings };
}

module.exports = {
  parseGfmTables,
  extractToXlsxSpec,
  parseReportSections,
  researchToDocxSpec,
  researchToPptxSpec,
  rowsToXlsxSpec,
  citeMarkersToFootnotes,
  researchPreviewHtml,
  collectSpecStrings,
  applySpecStrings,
  translateSpec,
  sha1,
};
