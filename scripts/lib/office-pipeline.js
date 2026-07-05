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

module.exports = { detectDocType, detectLang, buildOfficeMessages, isTunedModel, runBuilder, runOfficePipeline, DEFAULT_MODEL, SKILL_DIRS };
