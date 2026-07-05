'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { venvPython } = require('./python-bin');

const SKILL_RULES = {
  'accelerated-computing-cudf': {
    useFor: 'pandas/cuDF/GPU DataFrame acceleration guidance and advanced ETL learning.',
    mode: 'external-gpu',
    keywords: ['cudf', 'rapids', 'gpu dataframe', 'pandas acceleration', 'dask-cudf', 'gpu', 'etl'],
    required: [{ type: 'command', name: 'nvidia-smi', label: 'NVIDIA GPU driver/runtime' }],
    optional: [{ type: 'python-import', name: 'cudf', label: 'Python cudf package' }],
    fallback: 'Use as reference learning content on this Mac; do not claim local cuDF execution without NVIDIA GPU/runtime.',
  },
  'cuopt-developer': {
    useFor: 'Contributing to the cuOpt source tree, not normal Chacha coaching.',
    mode: 'source-checkout',
    keywords: ['cuopt developer', 'cuda', 'solver internals', 'cuopt source', 'contribute cuopt'],
    required: [{ type: 'path', path: 'build.sh', label: 'cuOpt source checkout build.sh' }],
    fallback: 'Use only as reference unless this repo is a cuOpt checkout.',
  },
  'cuopt-server-common': {
    useFor: 'Conceptual cuOpt REST server flow for routing, LP, and MILP. QP is not available via REST.',
    mode: 'reference',
    keywords: ['cuopt server', 'routing', 'lp', 'milp', 'optimization', 'reqid', 'fleet', 'route'],
    required: [],
    fallback: 'Reference-only skill; no deploy/client code is provided by this skill.',
  },
  'cuopt-skill-evolution': {
    useFor: 'Agent-side skill improvement proposals after a generalizable learning is validated.',
    mode: 'agent-meta',
    keywords: ['skill evolution', 'skill update', 'generalizable learning', 'proposal'],
    required: [],
    fallback: 'Agent workflow only; not exposed to students as a learning tool.',
  },
  'dali-dynamic-mode': {
    useFor: 'DALI dynamic-mode imperative data loading and GPU preprocessing patterns.',
    mode: 'reference',
    keywords: ['dali', 'data loading', 'gpu preprocessing', '학습 파이프라인', 'training pipeline'],
    required: [],
    fallback: 'GPU 학습 실행은 이 환경에서 불가. 데이터 로딩 파이프라인 설계 참고자료로만 사용.',
  },
  'data-designer': {
    useFor: 'Synthetic dataset and problem-data generation.',
    mode: 'external-cli',
    keywords: ['dataset', 'synthetic data', 'generate data', 'problem data', 'data designer', '평가 데이터', '합성 데이터 생성', 'fixture'],
    required: [{ type: 'command', name: 'data-designer', label: 'data-designer CLI' }],
    fallback: 'Use Chacha problem-set JSON generation and local templates until the CLI is installed.',
  },
  'nemo-automodel-model-onboarding': {
    useFor: 'NeMo AutoModel fine-tuning/onboarding checklists: what real weight training requires.',
    mode: 'reference',
    keywords: ['파인튜닝', 'fine-tuning', 'finetune', '모델 온보딩', 'model onboarding', '학습 파이프라인', 'automodel', 'weight training'],
    required: [],
    fallback: 'GPU 학습 실행은 이 환경에서 불가. 실제 파인튜닝에 필요한 요건을 설명하는 참고자료 전용.',
  },
  'nemo-data-designer-plugin': {
    useFor: 'NeMo Platform Data Designer generation flow with model configs/providers.',
    mode: 'external-cli',
    keywords: ['nemo data-designer', 'nemo platform', 'synthetic data', 'model config', '평가 데이터', '페르소나'],
    required: [{ type: 'command', name: 'nemo', label: 'nemo CLI' }],
    fallback: 'Use the local data-designer-style templates unless NeMo Platform CLI is installed/configured.',
  },
  'nemo-mbridge-perf-memory-tuning': {
    useFor: 'Megatron Bridge GPU memory tuning (recompute, expandable segments, parallelism resize).',
    mode: 'reference',
    keywords: ['파인튜닝', 'fine-tuning', 'gpu memory', 'memory tuning', '학습 파이프라인', 'megatron', 'recompute'],
    required: [],
    fallback: 'GPU 학습 실행은 이 환경에서 불가. 메모리 튜닝 개념 참고자료 전용.',
  },
  'nemo-mbridge-perf-parallelism-strategies': {
    useFor: 'Megatron Bridge TP/DP/PP/CP/EP parallelism sizing strategies for training.',
    mode: 'reference',
    keywords: ['파인튜닝', 'fine-tuning', 'parallelism', 'tensor parallel', '학습 파이프라인', 'training', 'megatron'],
    required: [],
    fallback: 'GPU 학습 실행은 이 환경에서 불가. 분산 학습 전략 참고자료 전용.',
  },
  'nemo-retriever': {
    useFor: 'Index/query PDFs, scanned documents, Office files, media, and text corpora.',
    mode: 'external-cli',
    keywords: ['pdf', 'ocr', 'retriever', 'rag', 'document search', 'quote', 'table extraction', '검색', '문서'],
    required: [{ type: 'command', name: 'retriever', label: 'NeMo Retriever CLI' }],
    optional: [{ type: 'path', path: 'lancedb/nv-ingest.lance', label: 'local LanceDB index' }],
    fallback: 'Use local knowledge JSON and lightweight file search; do not pretend a NeMo Retriever index exists.',
  },
  'nemo-rl-session-memory': {
    useFor: 'Durable session checkpoints and handoff files for long-running coding work.',
    mode: 'filesystem',
    keywords: ['session memory', 'handoff', 'checkpoint', 'resume', 'disconnect', '작업 이어서', '체크포인트', '파이프라인 재개', '학습 세션'],
    required: [{ type: 'writable-dir', path: 'session', label: 'repo session/ directory writable' }],
    fallback: 'Create repo-local session notes only when a task is long-running or explicitly asks for memory.',
  },
  'nemotron-retrieval-recipes': {
    useFor: 'Public Nemotron embed/rerank recipe planning, dry-runs, tuning, export, and deployment checks.',
    mode: 'source-checkout',
    keywords: ['nemotron', 'embedding', 'rerank', 'reranker', 'retrieval recipe', 'embed recipe'],
    required: [
      { type: 'command', name: 'uv', label: 'uv' },
      { type: 'path', path: 'src/nemotron/recipes', label: 'Nemotron recipes checkout' },
    ],
    fallback: 'Use as planning/reference only unless this repo contains the Nemotron recipes source tree.',
  },
  'rag-eval': {
    useFor: 'NVIDIA RAG Blueprint filesystem RAGAS evaluation with corpus/ and train.json.',
    mode: 'source-checkout',
    keywords: ['rag eval', 'ragas', 'evaluate_rag', 'train.json', 'corpus', 'retrieval evaluation', 'judge', 'llm judge', '평가', '평가 기준', 'fixture'],
    required: [
      { type: 'command', name: 'uv', label: 'uv' },
      { type: 'path', path: 'scripts/eval/evaluate_rag.py', label: 'NVIDIA RAG evaluate_rag.py checkout' },
    ],
    fallback: 'Use the lightweight Chacha eval harness in this repo unless the NVIDIA RAG Blueprint checkout is present.',
  },
  'office-docx': {
    useFor: 'Generate real .docx reports/documents from a JSON spec via scripts/office/build_docx.py.',
    mode: 'local-script',
    keywords: ['docx', 'word', '워드', '문서 만들', '문서 생성', '보고서 파일', 'report file', 'bericht', 'dokument'],
    required: [
      { type: 'python-import', name: 'docx', label: 'python-docx in .venv' },
      { type: 'writable-dir', path: 'out/office', label: 'out/office writable' },
    ],
    fallback: 'Run .venv/bin/python -m pip install -r requirements-office.txt first.',
  },
  'office-xlsx': {
    useFor: 'Generate .xlsx spreadsheets with live formulas from a JSON spec via scripts/office/build_xlsx.py.',
    mode: 'local-script',
    keywords: ['xlsx', 'excel', '엑셀', '스프레드시트', 'spreadsheet', 'tabelle', '수식', 'formula', '표 계산'],
    required: [
      { type: 'python-import', name: 'openpyxl', label: 'openpyxl in .venv' },
      { type: 'writable-dir', path: 'out/office', label: 'out/office writable' },
    ],
    fallback: 'Run .venv/bin/python -m pip install -r requirements-office.txt first.',
  },
  'office-pptx': {
    useFor: 'Generate .pptx slide decks from a JSON spec via scripts/office/build_pptx.py.',
    mode: 'local-script',
    keywords: ['pptx', 'powerpoint', 'ppt', '슬라이드', '발표', '피피티', 'presentation', 'präsentation', 'folien', 'pitch deck'],
    required: [
      { type: 'python-import', name: 'pptx', label: 'python-pptx in .venv' },
      { type: 'writable-dir', path: 'out/office', label: 'out/office writable' },
    ],
    fallback: 'Run .venv/bin/python -m pip install -r requirements-office.txt first.',
  },
  'office-pdf': {
    useFor: 'Generate print-ready .pdf documents (Korean+umlaut fonts embedded) from a JSON spec via scripts/office/build_pdf.py.',
    mode: 'local-script',
    keywords: ['pdf', '이력서', 'lebenslauf', '인쇄', 'druckversion', '공문', '안내문', 'pdf 문서', 'pdf datei'],
    required: [
      { type: 'python-import', name: 'reportlab', label: 'reportlab in .venv' },
      { type: 'writable-dir', path: 'out/office', label: 'out/office writable' },
    ],
    fallback: 'Run .venv/bin/python -m pip install -r requirements-office.txt first.',
  },
  'design-html': {
    useFor: 'Generate self-contained design pages (HTML+SVG, zero deps) from a JSON spec via scripts/office/build_design_html.py.',
    mode: 'local-script',
    keywords: ['디자인', 'design', 'landing', '랜딩', 'poster', '포스터', '인포그래픽', 'infographic', 'html 페이지', 'webseite'],
    required: [{ type: 'writable-dir', path: 'out/office', label: 'out/office writable' }],
    fallback: 'No extra dependency needed; ensure the repo is writable.',
  },
  'chacha-architect': {
    useFor: 'Lead data-architect mode: pipeline design, SQL/index optimization with Big-O and EXPLAIN reasoning, memory-constrained code.',
    mode: 'reference',
    keywords: ['아키텍처', 'architecture', '설계', '파이프라인 설계', '최적화', 'big-o', 'explain', '인덱스 설계', '병목', 'datenarchitektur'],
    required: [],
    fallback: '깊은 설계 판단은 원격(Nemotron) 경로가 담당 — mode:architect로 호출.',
  },
  'chacha-process': {
    useFor: 'Reference Claude-observed working processes: plan writing, debugging loop, coding order, verification checklist, mistake handling, research order.',
    mode: 'reference',
    keywords: ['플랜', '계획 세우', 'plan', '작업 방식', '프로세스', 'workflow', '디버깅 방법', '검증 방법', '어떻게 시작', 'vorgehen'],
    required: [],
    fallback: '참고자료 모드 — 실행이 아니라 작업 순서 교본이다.',
  },
  'chacha-research': {
    useFor: 'Decompose a question, collect local corpus + whitelisted web sources, and synthesize a cited Korean report via /api/ai/research.',
    mode: 'local-script',
    keywords: ['리서치', 'research', '조사', '현황 정리', '출처', 'quelle', 'recherche', '근거', '인용', 'citation'],
    required: [{ type: 'writable-dir', path: 'out/research', label: 'out/research writable' }],
    fallback: '합성은 원격 키(.env AI_API_KEY)가 필요하다. --dry로 로컬 수집만 확인 가능.',
  },
  'skill-card-generator': {
    useFor: 'Generate/update governance skill cards for existing skill directories.',
    mode: 'local-script',
    keywords: ['skill card', 'governance', 'trustworthy ai', 'skill documentation'],
    required: [
      { type: 'command', name: 'python3', label: 'python3' },
      { type: 'python-import', name: 'jinja2', label: 'Python jinja2 package' },
    ],
    fallback: 'Existing skill-card.md files can be read, but rendering new cards needs jinja2.',
  },
  'rag-perf': {
    useFor: 'RAG server speed benchmarking planning (TTFT/latency/throughput via aiperf); accuracy scoring stays with rag-eval.',
    mode: 'source-checkout',
    keywords: ['rag 성능', 'rag perf', 'aiperf', 'ttft', '부하 테스트', 'latenz', '처리량 측정', '성능 벤치마크'],
    required: [
      { type: 'command', name: 'uv', label: 'uv' },
      { type: 'path', path: 'scripts/rag-perf', label: 'NVIDIA RAG Blueprint rag-perf checkout' },
    ],
    fallback: '실행형 부하테스트는 RAG Blueprint checkout+서버가 있어야 한다. 여기서는 TTFT/지연/처리량 측정 설계 참고자료로만 사용.',
  },
  'nemotron-customize': {
    useFor: 'Nemotron customization pipeline planning (curation→SFT/PEFT→eval→convert); reference for this repo LoRA workflow.',
    mode: 'external-gpu',
    keywords: ['nemotron customize', 'sft', 'peft', 'lora 파이프라인', '커스터마이징 파이프라인', 'dpo', '체크포인트 변환', 'modelopt'],
    required: [{ type: 'command', name: 'nvidia-smi', label: 'NVIDIA GPU driver/runtime' }],
    fallback: 'GPU 학습 실행은 이 환경에서 불가. 로컬 LoRA는 docs/office-lora-notes.md·docs/coach-lora-plan.md의 mlx 경로를 사용.',
  },
  'earth2studio-data-fetch': {
    useFor: 'Weather/climate open-data fetch patterns (variable lexicon → ERA5/GFS → xarray) for heat/climate analysis problems.',
    mode: 'external-cli',
    keywords: ['기후 데이터', '날씨 데이터', 'era5', 'xarray', 'wetterdaten', 'klimadaten', '폭염 데이터', 'earth2studio'],
    required: [{ type: 'python-import', name: 'earth2studio', label: 'Python earth2studio package in .venv' }],
    fallback: '패키지 설치 전까지 개념 참고자료 전용. Wiesbaden 폭염 문제세트는 로컬 CSV/GENESIS 데이터 경로를 사용.',
  },
};

function commandPath(name) {
  // 윈도우 이식성: /bin/sh 가 없으므로 where 로 대체한다.
  const result = process.platform === 'win32'
    ? spawnSync('where', [name], { encoding: 'utf-8', stdio: ['ignore', 'pipe', 'ignore'] })
    : spawnSync('/bin/sh', ['-lc', `command -v ${name}`], { encoding: 'utf-8', stdio: ['ignore', 'pipe', 'ignore'] });
  return result.status === 0 ? String(result.stdout || '').split(/\r?\n/)[0].trim() : '';
}

function pythonImport(name, root) {
  // 프로젝트 .venv 우선: PATH의 python3(Homebrew 3.14)가 아니라 실제 환경(3.12)을 본다.
  const venvPy = root ? venvPython(root) : '';
  const py = venvPy && fs.existsSync(venvPy) ? venvPy : commandPath(process.platform === 'win32' ? 'python' : 'python3');
  if (!py) return false;
  const result = spawnSync(py, ['-c', `import ${name}`], {
    encoding: 'utf-8',
    stdio: ['ignore', 'ignore', 'ignore'],
  });
  return result.status === 0;
}

function readText(file, fallback = '') {
  try {
    return fs.readFileSync(file, 'utf-8');
  } catch (e) {
    return fallback;
  }
}

function parseFrontmatter(text) {
  const match = String(text || '').match(/^---\n([\s\S]*?)\n---/);
  const out = {};
  if (!match) return out;
  for (const raw of match[1].split(/\r?\n/)) {
    const m = raw.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    if (!m) continue;
    const value = m[2].trim().replace(/^['"]|['"]$/g, '');
    out[m[1]] = value;
  }
  return out;
}

function skillDirs(root) {
  const base = path.join(root, '.agents', 'skills');
  if (!fs.existsSync(base)) return [];
  return fs
    .readdirSync(base, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => path.join(base, entry.name))
    .sort();
}

function checkRequirement(root, req) {
  if (req.type === 'command') {
    const found = commandPath(req.name);
    return { ...req, ok: !!found, found };
  }
  if (req.type === 'python-import') {
    return { ...req, ok: pythonImport(req.name, root) };
  }
  if (req.type === 'path') {
    const abs = path.join(root, req.path);
    return { ...req, ok: fs.existsSync(abs), found: fs.existsSync(abs) ? abs : '' };
  }
  if (req.type === 'writable-dir') {
    try {
      fs.accessSync(root, fs.constants.W_OK);
      return { ...req, ok: true, found: path.join(root, req.path) };
    } catch (e) {
      return { ...req, ok: false };
    }
  }
  return { ...req, ok: false };
}

function stateFor(rule, requiredChecks) {
  if (!rule) return 'reference';
  if (rule.mode === 'reference' || rule.mode === 'agent-meta') return 'reference';
  if (requiredChecks.every((check) => check.ok)) return 'ready';
  return 'blocked';
}

function discoverNvidiaSkills(root) {
  return skillDirs(root).map((dir) => {
    const name = path.basename(dir);
    const skillFile = path.join(dir, 'SKILL.md');
    const text = readText(skillFile);
    const fm = parseFrontmatter(text);
    const rule = SKILL_RULES[name] || {
      useFor: fm.description || 'Installed agent skill.',
      mode: 'reference',
      keywords: [name],
      required: [],
      fallback: 'No runtime adapter is defined; use as reference only.',
    };
    const required = (rule.required || []).map((req) => checkRequirement(root, req));
    const optional = (rule.optional || []).map((req) => checkRequirement(root, req));
    const state = stateFor(rule, required);
    return {
      name,
      description: fm.description || rule.useFor,
      license: fm.license || '',
      mode: rule.mode,
      useFor: rule.useFor,
      state,
      blockers: required.filter((check) => !check.ok).map((check) => check.label || check.name || check.path),
      required,
      optional,
      fallback: rule.fallback,
      path: path.relative(root, dir),
      hasSkillCard: fs.existsSync(path.join(dir, 'skill-card.md')),
      hasSignature: fs.existsSync(path.join(dir, 'skill.oms.sig')),
      keywords: rule.keywords || [],
    };
  });
}

function summarizeSkills(skills) {
  const counts = { installed: skills.length, ready: 0, blocked: 0, reference: 0 };
  for (const skill of skills) {
    if (Object.prototype.hasOwnProperty.call(counts, skill.state)) counts[skill.state] += 1;
  }
  return counts;
}

function normalize(value) {
  return String(value || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function routeNvidiaSkills(root, input, limit = 3) {
  const text = normalize(typeof input === 'string' ? input : JSON.stringify(input || {}));
  if (!text) return [];
  return discoverNvidiaSkills(root)
    .map((skill) => {
      const haystack = normalize(
        [skill.name, skill.description, skill.useFor, skill.mode, ...(skill.keywords || [])].join(' '),
      );
      let score = 0;
      for (const token of text.split(/[^a-z0-9가-힣äöüß_+-]+/i).filter((t) => t.length >= 3)) {
        if (haystack.includes(normalize(token))) score += token.length > 6 ? 2 : 1;
      }
      for (const keyword of skill.keywords || []) {
        if (text.includes(normalize(keyword))) score += 6;
      }
      return { ...skill, score };
    })
    .filter((skill) => skill.score > 0)
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
    .slice(0, limit);
}

function buildNvidiaSkillPromptContext(root, input) {
  const matches = routeNvidiaSkills(root, input, 3);
  if (!matches.length) return '';
  const lines = ['NVIDIA skills runtime context:'];
  for (const skill of matches) {
    const state =
      skill.state === 'ready'
        ? 'ready'
        : skill.state === 'blocked'
          ? `blocked: ${skill.blockers.join(', ')}`
          : 'reference-only';
    lines.push(`- ${skill.name} (${state}): ${skill.useFor}`);
    if (skill.state !== 'ready' && skill.fallback) lines.push(`  fallback: ${skill.fallback}`);
  }
  lines.push('Use this context honestly. Do not claim that a blocked CLI, GPU, index, or source checkout exists.');
  return lines.join('\n');
}

function stripFrontmatter(text) {
  return String(text || '').replace(/^---\n[\s\S]*?\n---\n?/, '');
}

function readSkillContent(root, name, options = {}) {
  const maxChars = Math.max(500, Number(options.maxChars) || 12000);
  const dir = path.join(root, '.agents', 'skills', name);
  const skillFile = path.join(dir, 'SKILL.md');
  const raw = readText(skillFile);
  if (!raw) return null;
  const skills = discoverNvidiaSkills(root).filter((skill) => skill.name === name);
  const meta = skills[0] || { name, state: 'reference', mode: 'reference' };
  const body = stripFrontmatter(raw).trim();
  const truncated = body.length > maxChars;
  return {
    name,
    path: path.relative(root, skillFile),
    state: meta.state,
    mode: meta.mode,
    truncated,
    text: truncated ? `${body.slice(0, maxChars)}\n...[truncated]` : body,
  };
}

function collectSkillReferences(root, topic, options = {}) {
  const limit = Math.max(1, Number(options.limit) || 6);
  const maxCharsPerSkill = Math.max(500, Number(options.maxCharsPerSkill) || 6000);
  const matches = routeNvidiaSkills(root, topic, limit);
  const references = [];
  for (const skill of matches) {
    const content = readSkillContent(root, skill.name, { maxChars: maxCharsPerSkill });
    if (!content) continue;
    const header =
      skill.state === 'ready'
        ? `[참고자료 — ${skill.name} (ready)]`
        : `[참고자료 모드 — ${skill.name} (${skill.state}${skill.blockers.length ? `: ${skill.blockers.join(', ')}` : ''}) — 이 Mac에서 GPU/CLI 실행 불가, 문서 내용만 참고]`;
    references.push({
      name: skill.name,
      state: skill.state,
      mode: skill.mode,
      blockers: skill.blockers,
      useFor: skill.useFor,
      score: skill.score,
      truncated: content.truncated,
      header,
      text: `${header}\n${content.text}`,
    });
  }
  return references;
}

module.exports = {
  buildNvidiaSkillPromptContext,
  collectSkillReferences,
  discoverNvidiaSkills,
  readSkillContent,
  routeNvidiaSkills,
  summarizeSkills,
};
