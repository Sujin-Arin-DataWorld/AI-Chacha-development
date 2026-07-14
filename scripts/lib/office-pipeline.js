'use strict';

// office-pipeline — 요청 → 문서타입 감지 → 스킬 프롬프트 → Ollama(JSON 스펙) →
// pydantic 검증(빌더) → 실패 시 1회 수리 → 실제 파일.
// CLI(scripts/chacha-office.js)와 서버(/api/ai/office)가 공유한다.

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const { callOllama, extractJson } = require('./ollama-client');
const { venvPython } = require('./python-bin');

const DEFAULT_MODEL = process.env.AI_OFFICE_MODEL || 'qwen2.5-coder:3b';

const BUILDERS = {
  docx: 'build_docx.py',
  xlsx: 'build_xlsx.py',
  pptx: 'build_pptx.py',
  pdf: 'build_pdf.py',
  design: 'build_design_html.py',
};

const SKILL_DIRS = {
  docx: 'office-docx',
  xlsx: 'office-xlsx',
  pptx: 'office-pptx',
  pdf: 'office-pdf',
  design: 'design-html',
};

// 한/영/독 키워드 → 문서타입. 모델 호출 없이 결정한다.
const TYPE_RULES = [
  ['xlsx', /엑셀|excel|xlsx|스프레드시트|spreadsheet|tabelle|표\s*계산|시트|수식/i],
  ['pptx', /파워포인트|powerpoint|pptx?|슬라이드|발표|피피티|피치덱|presentation|präsentation|folien|deck/i],
  ['pdf', /pdf|이력서|lebenslauf|인쇄용|druckversion|공문|안내문/i],
  ['design', /디자인|design|랜딩|landing|포스터|poster|인포그래픽|infographic|웹\s*페이지|html/i],
  ['docx', /워드|word|docx|보고서|문서|리포트|report|bericht|dokument|계획서|제안서/i],
];

function detectDocType(text) {
  const normalized = String(text || '').normalize('NFKC');
  for (const [type, re] of TYPE_RULES) {
    if (re.test(normalized)) return type;
  }
  return null;
}

// 3개 언어 자유 전환: 요청 언어를 감지해 내용 언어를 강제한다. --lang으로 오버라이드.
const LANG_LINES = {
  ko: 'Write ALL document content in Korean (한국어).',
  de: 'Write ALL document content in German (Deutsch).',
  en: 'Write ALL document content in English.',
};

function detectLang(text) {
  const raw = String(text || '');
  if (/[가-힣]/.test(raw)) return 'ko';
  if (
    /[äöüß]/i.test(raw) ||
    /\b(und|der|die|das|für|mit|erstelle|erstellen|bitte|bericht|übersicht|woche|monat|umsatz)\b/i.test(raw)
  ) {
    return 'de';
  }
  return 'en';
}

function buildOfficeMessages(root, type, request, lang = null, options = {}) {
  const promptPath = path.join(root, '.agents', 'skills', SKILL_DIRS[type], 'prompt.md');
  const card = fs.readFileSync(promptPath, 'utf-8').trim();
  const langLine = LANG_LINES[lang || detectLang(request)] || LANG_LINES.en;
  // 파인튜닝 모델(chacha-office*)은 예시 없이 학습됨 → 학습 분포와 동일한 무예시 프롬프트 사용.
  let system;
  if (options.noExample) {
    system = `${card}\n${langLine}`;
  } else {
    const examplePath = path.join(root, 'scripts', 'office', 'examples', `${type}.spec.json`);
    const example = fs.readFileSync(examplePath, 'utf-8').trim();
    system = `${card}\n${langLine}\n\nExample output (structure reference only — do NOT copy its language):\n${example}`;
  }
  // 3B 모델은 지시문보다 예시를 따라가므로 언어 지시를 user 메시지에도 반복한다.
  return [
    { role: 'system', content: system },
    { role: 'user', content: `${String(request || '').trim()}\n(${langLine})` },
  ];
}

function isTunedModel(model) {
  return /^chacha-office/.test(String(model || ''));
}

function runBuilder(root, type, specPath, outPath) {
  const py = venvPython(root);
  const builder = path.join(root, 'scripts', 'office', BUILDERS[type]);
  const args = [builder, specPath];
  if (outPath) args.push('-o', outPath);
  const proc = spawnSync(py, args, { encoding: 'utf-8' });
  let result = null;
  try {
    result = JSON.parse(proc.stdout);
  } catch (e) {
    return {
      ok: false,
      errors: [`builder crashed (exit ${proc.status}): ${String(proc.stderr || '').slice(0, 300)}`],
      crashed: true,
    };
  }
  return result;
}

function slugify(value) {
  const text = String(value || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\w가-힣äöüß-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return text || 'office-request';
}

// ── 미리보기(VORSCHAU)·검증·스펙-빌드 ──────────────────────────────────────────
// public/chacha/index.html(officePreview·buildDesignHtml·officeValidate)에서 이식.
// 웹 오피스 탭은 실제 문서를 서버가 만들되(파일은 결정적 빌더가), 스펙 JSON을 가벼운
// HTML로 렌더해 브라우저 iframe에 미리 보여준다. 문서-레이아웃 로직을 서버 한곳에 둔다.
function esc(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function buildDesignHtml(spec) {
  const acc = (spec.theme && /^#[0-9a-fA-F]{3,8}$/.test(spec.theme.accent || '') && spec.theme.accent) || '#f5a942';
  const blocks = (spec.blocks || []).map((b) => {
    if (b.kind === 'hero') return '<header style="padding:56px 0 30px"><div style="font-size:12px;letter-spacing:.22em;color:' + acc + ';font-weight:700">REPORT</div><h1 style="font-size:44px;line-height:1.12;margin:10px 0 8px">' + esc(b.title) + '</h1><p style="font-size:16px;color:#5c6672;margin:0">' + esc(b.subtitle) + '</p></header>';
    if (b.kind === 'stats') { const its = b.items || []; return '<section style="display:grid;grid-template-columns:repeat(' + Math.min(4, Math.max(1, its.length)) + ',1fr);gap:14px;margin:22px 0">' + its.map((it) => '<div style="border:1px solid #e3e7ee;border-radius:10px;padding:16px 18px;background:#fff"><div style="font-size:28px;font-weight:800">' + esc(it.value) + '</div><div style="font-size:12px;color:#5c6672;margin-top:2px">' + esc(it.label) + '</div></div>').join('') + '</section>'; }
    if (b.kind === 'bars') { const its = b.items || []; const mx = Math.max(1, ...its.map((i) => +i.value || 0)); return '<section style="margin:28px 0"><h2 style="font-size:18px;margin:0 0 12px">' + esc(b.title) + '</h2>' + its.map((it) => '<div style="display:grid;grid-template-columns:150px 1fr 54px;gap:10px;align-items:center;margin:7px 0;font-size:13px"><span>' + esc(it.label) + '</span><div style="height:10px;background:#e9edf3;border-radius:5px"><div style="width:' + Math.round((+it.value || 0) / mx * 100) + '%;height:100%;background:' + acc + ';border-radius:5px"></div></div><span style="text-align:right;color:#5c6672">' + esc(it.value) + '</span></div>').join('') + '</section>'; }
    if (b.kind === 'table') return '<section style="margin:28px 0"><h2 style="font-size:18px;margin:0 0 12px">' + esc(b.title) + '</h2><table style="width:100%;border-collapse:collapse;font-size:13px;background:#fff">' + (b.headers ? '<tr>' + b.headers.map((h) => '<th style="text-align:left;padding:9px 11px;border-bottom:2px solid ' + acc + '">' + esc(h) + '</th>').join('') + '</tr>' : '') + (b.rows || []).map((r) => '<tr>' + r.map((c) => '<td style="padding:9px 11px;border-bottom:1px solid #e3e7ee">' + esc(c) + '</td>').join('') + '</tr>').join('') + '</table></section>';
    return '<section style="margin:28px 0"><h2 style="font-size:18px;margin:0 0 8px">' + esc(b.title) + '</h2><p style="font-size:14.5px;line-height:1.7;color:#333a44;margin:0">' + esc(b.body) + '</p></section>';
  }).join('\n');
  return '<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + esc(spec.title) + '</title></head><body style="margin:0;background:#f6f7f9;color:#1c222b;font-family:ui-sans-serif,system-ui,\'Segoe UI\',sans-serif"><main style="max-width:920px;margin:0 auto;padding:0 28px 64px">' + blocks + '<footer style="margin-top:40px;padding-top:14px;border-top:1px solid #e3e7ee;font-size:11px;color:#8a93a0">Erzeugt von Chacha Office — Inhalt: Modell · Form: deterministischer Builder</footer></main></body></html>';
}

// docx/pdf가 공유하는 DocxSection[] 렌더 — PdfSpec.sections는 DocxSection 재사용이라 동일 구조.
function renderSectionsHtml(sections) {
  let h = '';
  (sections || []).forEach((s) => {
    const hl = Math.min(3, (parseInt(s.level, 10) || 1) + 1);
    if (s.heading) h += '<h' + hl + ' style="margin:14px 0 6px">' + esc(s.heading) + '</h' + hl + '>';
    (s.paragraphs || []).forEach((p) => { h += '<p style="margin:6px 0">' + esc(p) + '</p>'; });
    if ((s.bullets || []).length) h += '<ul style="margin:6px 0 6px 18px;padding:0">' + s.bullets.map((b) => '<li>' + esc(b) + '</li>').join('') + '</ul>';
    const t = s.table;
    if (t && t.headers) h += '<table style="border-collapse:collapse;margin:8px 0;font-size:12px"><tr>' + t.headers.map((x) => '<th style="border:1px solid #cdd4de;padding:4px 8px;background:#f0f2f6;text-align:left">' + esc(x) + '</th>').join('') + '</tr>' + (t.rows || []).map((r) => '<tr>' + r.map((c) => '<td style="border:1px solid #cdd4de;padding:4px 8px">' + esc(c) + '</td>').join('') + '</tr>').join('') + '</table>';
  });
  return h;
}

function renderPreviewHtml(type, spec) {
  if (!spec || typeof spec !== 'object') return '';
  const head = '<!DOCTYPE html><html><head><meta charset="utf-8"></head><body style="margin:0;padding:16px;font-family:ui-sans-serif,system-ui,sans-serif;color:#1c222b;background:#fff;font-size:13px;line-height:1.5">';
  const tail = '</body></html>';
  if (type === 'design') return buildDesignHtml(spec);
  if (type === 'docx') {
    let h = '<div style="max-width:640px;margin:0 auto;border:1px solid #e3e7ee;padding:32px 36px;box-shadow:0 2px 10px rgba(0,0,0,.06)">';
    h += '<h1 style="font-size:22px;margin:0 0 14px">' + esc(spec.title) + '</h1>';
    h += renderSectionsHtml(spec.sections);
    return head + h + '</div>' + tail;
  }
  if (type === 'pdf') {
    // PdfSpec = title·subtitle·sections(DocxSection[])·footer — 인쇄 페이지 느낌으로 렌더.
    // (이전엔 pdf가 아래 JSON <pre> 폴백으로 떨어졌다 — 2026-07-14 수정.)
    let h = '<div style="max-width:640px;margin:0 auto;border:1px solid #e3e7ee;padding:40px 44px;box-shadow:0 2px 10px rgba(0,0,0,.08);background:#fff">';
    h += '<h1 style="font-size:22px;margin:0 0 4px">' + esc(spec.title) + '</h1>';
    if (spec.subtitle) h += '<div style="font-size:13px;color:#5c6672;margin:0 0 14px">' + esc(spec.subtitle) + '</div>';
    h += renderSectionsHtml(spec.sections);
    if (spec.footer) h += '<div style="margin-top:24px;padding-top:10px;border-top:1px solid #e3e7ee;font-size:11px;color:#8a93a0">' + esc(spec.footer) + '</div>';
    return head + h + '</div>' + tail;
  }
  if (type === 'xlsx') {
    let h = '<h2 style="font-size:15px;margin:0 0 10px">' + esc(spec.title) + '</h2>';
    (spec.sheets || []).forEach((sh) => {
      h += '<div style="font-weight:700;font-size:12px;margin:10px 0 5px">▦ ' + esc(sh.name) + '</div>';
      const cols = (sh.columns || []).map((c) => (c && typeof c === 'object') ? c.name : c);
      h += '<table style="border-collapse:collapse;font-size:12px">';
      if (cols.length) h += '<tr>' + cols.map((c) => '<th style="border:1px solid #cdd4de;padding:4px 9px;background:#eef1f6;text-align:left">' + esc(c) + '</th>').join('') + '</tr>';
      (sh.rows || []).forEach((r) => { h += '<tr>' + (Array.isArray(r) ? r : [r]).map((c) => '<td style="border:1px solid #cdd4de;padding:4px 9px">' + esc(c) + '</td>').join('') + '</tr>'; });
      h += '</table>';
      if ((sh.formulas || []).length) h += '<div style="margin:7px 0 0;font-size:11px">' + sh.formulas.map((f) => '<span style="display:inline-block;margin:2px 4px 2px 0;padding:2px 8px;background:#fff4e2;border:1px solid #f0c987;border-radius:4px;font-family:ui-monospace,monospace">' + esc(f.cell) + ' ' + esc(f.formula) + (f.label ? ' · ' + esc(f.label) : '') + '</span>').join('') + '</div>';
    });
    return head + h + tail;
  }
  if (type === 'pptx') {
    let h = '<h2 style="font-size:15px;margin:0 0 10px">' + esc(spec.title) + '</h2><div style="display:flex;flex-wrap:wrap;gap:10px">';
    (spec.slides || []).forEach((sl, i) => {
      let inner = '<div style="font-weight:700;font-size:10.5px;margin-bottom:4px">' + esc(sl.title) + '</div>';
      if (sl.layout === 'title') inner += '<div style="font-size:9px;color:#5c6672">' + esc(sl.subtitle) + '</div>';
      else if (sl.layout === 'two-col') inner += '<div style="display:flex;gap:6px;font-size:8.5px"><div style="flex:1">' + (sl.left || []).map(esc).join('<br>') + '</div><div style="flex:1">' + (sl.right || []).map(esc).join('<br>') + '</div></div>';
      else if (sl.layout === 'table' && sl.table) inner += '<table style="border-collapse:collapse;font-size:8px"><tr>' + ((sl.table.headers || []).map((x) => '<th style="border:1px solid #cdd4de;padding:1px 4px;background:#eef1f6">' + esc(x) + '</th>').join('')) + '</tr>' + (sl.table.rows || []).slice(0, 3).map((r) => '<tr>' + r.map((c) => '<td style="border:1px solid #cdd4de;padding:1px 4px">' + esc(c) + '</td>').join('') + '</tr>').join('') + '</table>';
      else inner += '<ul style="margin:0 0 0 12px;padding:0;font-size:8.5px">' + (sl.bullets || []).map((b) => '<li>' + esc(b) + '</li>').join('') + '</ul>';
      h += '<div style="width:210px;height:120px;border:1px solid #cdd4de;border-radius:6px;padding:8px 10px;overflow:hidden;position:relative;background:#fff"><div style="position:absolute;right:6px;bottom:3px;font-size:8px;color:#8a93a0">' + (i + 1) + ' · ' + esc(sl.layout) + '</div>' + inner + '</div>';
    });
    return head + h + '</div>' + tail;
  }
  return head + '<pre style="font-size:11px">' + esc(JSON.stringify(spec, null, 2)) + '</pre>' + tail;
}

// public/chacha officeValidate 이식 — 빌더의 pydantic 검증 전에 브라우저에서 빠르게 거른다.
function validateSpec(type, spec) {
  const e = [];
  if (!spec || typeof spec !== 'object') return ['Spec ist kein Objekt'];
  if (!spec.title) e.push('title: fehlt');
  if (type === 'docx') {
    const ss = spec.sections;
    if (!Array.isArray(ss) || !ss.length) e.push('sections: leer');
    else ss.forEach((s, i) => { if (!s.heading && !(s.paragraphs || []).length && !(s.bullets || []).length && !s.table) e.push('sections[' + i + ']: leer'); });
  } else if (type === 'xlsx') {
    const sh = spec.sheets;
    if (!Array.isArray(sh) || !sh.length) e.push('sheets: leer');
    else sh.forEach((s, i) => {
      if (!(s.columns || []).length && !(s.rows || []).length) e.push('sheets[' + i + ']: keine Daten');
      (s.formulas || []).forEach((f, j) => { if (!String(f.formula || '').startsWith('=')) e.push('sheets[' + i + '].formulas[' + j + ']: muss mit = beginnen'); });
    });
  } else if (type === 'pptx') {
    const sl = spec.slides;
    if (!Array.isArray(sl) || !sl.length) e.push('slides: leer');
    else sl.forEach((s, i) => { if (['title', 'bullets', 'two-col', 'table'].indexOf(s.layout) < 0) e.push('slides[' + i + '].layout: ungültig'); });
  } else if (type === 'design') {
    const bl = spec.blocks;
    if (!Array.isArray(bl) || !bl.length) e.push('blocks: leer');
    else bl.forEach((b, i) => { if (['hero', 'stats', 'bars', 'table', 'text'].indexOf(b.kind) < 0) e.push('blocks[' + i + '].kind: ungültig'); });
  } else if (type === 'pdf') {
    // 2026-07-14 수정: pdf 분기가 없어 아래 else로 떨어져 buildFromSpec(스펙 에디터·예시
    // 재빌드 경로)이 pdf 스펙을 항상 422 거부하던 라이브 버그. 모델 생성 경로는 pydantic만
    // 거쳐 정상이었고 office:smoke는 빌더 직접 spawn이라 그린 — 그래서 안 잡혔다.
    const ss = spec.sections;
    if (!Array.isArray(ss) || !ss.length) e.push('sections: leer');
  } else e.push('type: unbekannt (' + type + ')');
  return e.slice(0, 5);
}

// 편집된(또는 예시) 스펙을 모델 호출 없이 파일로 빌드한다. 웹 오피스 탭의 '▶ Bauen'·
// 'Beispiel bauen'이 여기로 온다. 반환 shape는 runOfficePipeline과 맞춘다.
function buildFromSpec({ root, type, spec, outDir = null }) {
  if (!BUILDERS[type]) {
    return { ok: false, errors: [`type: unbekannt (${type}) — docx|xlsx|pptx|pdf|design`] };
  }
  const preErrors = validateSpec(type, spec);
  if (preErrors.length) return { ok: false, docType: type, errors: preErrors };
  const targetDir = outDir || path.join(root, 'out', 'office');
  fs.mkdirSync(targetDir, { recursive: true });
  const specPath = path.join(targetDir, `${slugify(spec.title || type)}.spec.json`);
  fs.writeFileSync(specPath, JSON.stringify(spec, null, 2), 'utf-8');
  const result = runBuilder(root, type, specPath, null);
  if (!result.ok) {
    return { ok: false, docType: type, specPath, errors: result.errors || ['unknown builder failure'] };
  }
  return {
    ok: true,
    docType: type,
    outputPath: result.path,
    specPath,
    previewHtml: renderPreviewHtml(type, spec),
    warnings: result.warnings || [],
  };
}

async function runOfficePipeline({
  root,
  request,
  type = null,
  lang = null,
  model = DEFAULT_MODEL,
  outDir = null,
  onProgress = () => {},
}) {
  const docType = type || detectDocType(request);
  if (!docType) {
    return {
      ok: false,
      errors: [
        '문서 타입을 감지하지 못했습니다. --type docx|xlsx|pptx|design 으로 지정하세요.',
        '예: 보고서/워드→docx, 엑셀/표계산→xlsx, 발표/슬라이드→pptx, 랜딩/인포그래픽→design',
      ],
    };
  }

  const targetDir = outDir || path.join(root, 'out', 'office');
  fs.mkdirSync(targetDir, { recursive: true });
  const slug = slugify(request);
  const specPath = path.join(targetDir, `${slug}.spec.json`);

  const messages = buildOfficeMessages(root, docType, request, lang, { noExample: isTunedModel(model) });
  const promptUsed = (messages[0] && messages[0].content) || '';
  const attempts = [];

  for (let attempt = 1; attempt <= 2; attempt += 1) {
    onProgress({ stage: attempt === 1 ? 'model' : 'repair', docType, model, attempt });
    const rawText = await callOllama({ model, messages, format: 'json' });

    let spec = null;
    let failure = null;
    try {
      spec = extractJson(rawText);
    } catch (e) {
      failure = { errors: [`spec: ${e.message}`] };
      fs.writeFileSync(`${specPath}.raw.txt`, rawText, 'utf-8'); // 디버깅/학습 데이터용 원본 보존
    }

    if (spec) {
      fs.writeFileSync(specPath, JSON.stringify(spec, null, 2), 'utf-8');
      onProgress({ stage: 'build', docType, specPath, attempt });
      const result = runBuilder(root, docType, specPath, null);
      if (result.ok) {
        return {
          ok: true,
          docType,
          model,
          outputPath: result.path,
          specPath,
          spec,
          previewHtml: renderPreviewHtml(docType, spec),
          promptUsed,
          warnings: result.warnings || [],
          attempts: attempt,
        };
      }
      if (result.crashed) {
        return { ok: false, docType, model, specPath, errors: result.errors, attempts: attempt };
      }
      failure = { errors: result.errors || ['unknown validation failure'] };
    }

    attempts.push(failure);
    if (attempt === 2) {
      return { ok: false, docType, model, specPath, errors: failure.errors, attempts: attempt };
    }

    // 1회 수리 왕복: 이전 출력 + 검증 오류를 붙여 완전한 수정 JSON만 다시 요구.
    messages.push({ role: 'assistant', content: rawText });
    messages.push({
      role: 'user',
      content: `Your JSON failed validation:\n${failure.errors.map((e) => `- ${e}`).join('\n')}\nReturn the complete corrected JSON object only. No markdown, no explanation.`,
    });
  }
  return { ok: false, docType, model, errors: ['unreachable'], attempts: 2 };
}

module.exports = {
  detectDocType,
  detectLang,
  buildOfficeMessages,
  isTunedModel,
  runBuilder,
  runOfficePipeline,
  renderPreviewHtml,
  validateSpec,
  buildFromSpec,
  DEFAULT_MODEL,
  SKILL_DIRS,
  BUILDERS,
};
