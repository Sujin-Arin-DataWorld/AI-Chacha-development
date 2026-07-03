'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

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
  'data-designer': {
    useFor: 'Synthetic dataset and problem-data generation.',
    mode: 'external-cli',
    keywords: ['dataset', 'synthetic data', 'generate data', 'problem data', 'data designer'],
    required: [{ type: 'command', name: 'data-designer', label: 'data-designer CLI' }],
    fallback: 'Use Chacha problem-set JSON generation and local templates until the CLI is installed.',
  },
  'nemo-data-designer-plugin': {
    useFor: 'NeMo Platform Data Designer generation flow with model configs/providers.',
    mode: 'external-cli',
    keywords: ['nemo data-designer', 'nemo platform', 'synthetic data', 'model config'],
    required: [{ type: 'command', name: 'nemo', label: 'nemo CLI' }],
    fallback: 'Use the local data-designer-style templates unless NeMo Platform CLI is installed/configured.',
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
    keywords: ['session memory', 'handoff', 'checkpoint', 'resume', 'disconnect', '작업 이어서'],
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
    keywords: ['rag eval', 'ragas', 'evaluate_rag', 'train.json', 'corpus', 'retrieval evaluation'],
    required: [
      { type: 'command', name: 'uv', label: 'uv' },
      { type: 'path', path: 'scripts/eval/evaluate_rag.py', label: 'NVIDIA RAG evaluate_rag.py checkout' },
    ],
    fallback: 'Use the lightweight Chacha eval harness in this repo unless the NVIDIA RAG Blueprint checkout is present.',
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
};

function commandPath(name) {
  const result = spawnSync('/bin/sh', ['-lc', `command -v ${name}`], {
    encoding: 'utf-8',
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  return result.status === 0 ? result.stdout.trim() : '';
}

function pythonImport(name) {
  const py = commandPath('python3');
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
    return { ...req, ok: pythonImport(req.name) };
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

module.exports = {
  buildNvidiaSkillPromptContext,
  discoverNvidiaSkills,
  routeNvidiaSkills,
  summarizeSkills,
};
