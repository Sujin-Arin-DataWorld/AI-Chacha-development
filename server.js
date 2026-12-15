'use strict';
// 의존성 없는 정적 서버 + 문제세트 로드 API. `node server.js`로 바로 실행.
const http = require('node:http');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { loadKnowledge, renderLocalHint, retrieveContext } = require('./scripts/lib/chacha-knowledge');
const {
  redactSecrets,
  remoteProviderAllowed,
  routeAiRequest,
  sanitizeMessages,
} = require('./scripts/lib/chacha-router');
const {
  buildNvidiaSkillPromptContext,
  discoverNvidiaSkills,
  summarizeSkills,
} = require('./scripts/lib/nvidia-skills-runtime');
const { checkStarterLeak, checkStubStarter } = require('./scripts/lib/starter-gate');

const ROOT = __dirname;
loadEnvFile(path.join(ROOT, '.env'));

const PORT = process.env.PORT || 3000;
const PUBLIC = path.join(ROOT, 'public');
const PROBLEMS = path.join(ROOT, 'problems');
// React/Vite build output (web/ source, `npm run web:build`) — the migrated trainer/hub/
// chacha bundles. Kept outside public/ on purpose (see web/README-less vite.config.mjs
// comment): public/ stays the untouched legacy fallback throughout the migration.
const DIST_WEB = path.join(ROOT, 'dist-web');
const EVAL_DIR = path.join(ROOT, 'eval');
const LOGS_DIR = path.join(ROOT, 'logs');
// 학습 진도(브라우저 localStorage의 서버측 사본). 여러 기기(Tailscale 등)가 같은 호스트에
// 접속해 진도를 공유하도록 호스트가 보관한다. gitignore 대상(개인 데이터·잦은 변경). 병합은
// monotonic — 진도는 되돌리지 않으므로 attempts 많은 항목/활동일수 max를 채택해 어느 기기도 못 덮어씀.
const PROGRESS_STORE = process.env.PROGRESS_STORE || path.join(ROOT, 'progress-store.json');
const PROGRESS_MAX_BYTES = 2 * 1024 * 1024;
const AI_COACH_NAME = process.env.AI_COACH_NAME || 'Chacha';
const AI_PROVIDER = process.env.AI_PROVIDER || 'nvidia';
const AI_PROVIDER_LABEL = process.env.AI_PROVIDER_LABEL || (AI_PROVIDER === 'nvidia' ? 'NVIDIA NIM' : 'OpenAI-compatible');
const AI_BASE_URL = (process.env.AI_BASE_URL || process.env.NVIDIA_BASE_URL || 'https://integrate.api.nvidia.com/v1').replace(/\/+$/, '');
const AI_MODEL = process.env.AI_MODEL || process.env.NVIDIA_MODEL || 'nvidia/nemotron-3-ultra-550b-a55b';
const AI_ALLOW_REMOTE = remoteProviderAllowed(AI_PROVIDER, process.env);
const AI_ROUTER = String(process.env.AI_ROUTER || 'auto').toLowerCase();
const AI_OLLAMA_BASE_URL = String(process.env.AI_OLLAMA_BASE_URL || 'http://127.0.0.1:11434').replace(/\/+$/, '');
// 모델을 메모리에 상주시키는 시간. 기본 Ollama는 5분 유휴 후 언로드 → 다음 힌트 요청 때
// 9B 모델을 CPU에서 다시 로딩(수십 초 cold start). 학습 중 끊김을 없애려 30분으로 늘린다.
// RAM이 빠듯하면 AI_OLLAMA_KEEP_ALIVE=5m(또는 0)로 낮춘다.
const AI_OLLAMA_KEEP_ALIVE = process.env.AI_OLLAMA_KEEP_ALIVE || '30m';
const AI_OLLAMA_MODEL = process.env.AI_OLLAMA_MODEL || process.env.OLLAMA_MODEL || 'qwen2.5-coder:3b';
// S2(2026-07-15): 서빙 경로 num_ctx. Ollama 기본(4096)에선 긴 코치 프롬프트(실측 4468토큰)가
// 컨텍스트 초과로 로컬 거부→원격 폴백됐다(logs/router.jsonl). num_ctx는 프롬프트+생성 합이라
// num_ctx ≥ p95(프롬프트)+num_predict가 필요 — 6144가 관측 4468 + S1 상한(≤768)을 덮는다.
// 0/미설정이면 undefined로 넘겨 Ollama 기본 유지(8GB Mac은 KV 메모리 때문에 4096으로 낮춘다).
const aiOllamaNumCtx = Number(process.env.AI_OLLAMA_NUM_CTX);
const AI_OLLAMA_NUM_CTX = Number.isFinite(aiOllamaNumCtx) && aiOllamaNumCtx > 0
  ? Math.max(2048, aiOllamaNumCtx)
  : (process.env.AI_OLLAMA_NUM_CTX === '0' ? undefined : 6144);
const AI_OLLAMA_STRONG_MODEL = process.env.AI_OLLAMA_STRONG_MODEL || 'qwen2.5-coder:3b';
const AI_LLAMA_MODEL = process.env.AI_LLAMA_MODEL || 'llama3.2:3b';
const aiOllamaTimeoutMs = Number(process.env.AI_OLLAMA_TIMEOUT_MS || 60000);
const AI_OLLAMA_TIMEOUT_MS = Number.isFinite(aiOllamaTimeoutMs) ? Math.max(5000, aiOllamaTimeoutMs) : 60000;
// P3 2단 타임아웃(2026-07-14, 감사 F14·F21): 스트리밍 중엔 절대 60s 대신 "청크 간 idle"로
// 판정한다 — 정상 진행 중인 느린 생성을 끊지 않는다. 총상한은 폭주 방지용.
const aiOllamaIdleTimeoutMs = Number(process.env.AI_OLLAMA_IDLE_TIMEOUT_MS || 20000);
const AI_OLLAMA_IDLE_TIMEOUT_MS = Number.isFinite(aiOllamaIdleTimeoutMs) ? Math.max(1000, aiOllamaIdleTimeoutMs) : 20000;
const aiOllamaTotalTimeoutMs = Number(process.env.AI_OLLAMA_TOTAL_TIMEOUT_MS || 300000);
const AI_OLLAMA_TOTAL_TIMEOUT_MS = Number.isFinite(aiOllamaTotalTimeoutMs) ? Math.max(AI_OLLAMA_TIMEOUT_MS, aiOllamaTotalTimeoutMs) : 300000;
// D4 헤지(감사 F14): 로컬 첫 토큰이 이 시간 안에 없으면 원격을 병렬로 선제 시작 — 먼저 낸
// 쪽을 커밋하고 진 쪽은 중단(접합 금지). 0이면 끔. 실측 66~73s 직렬 최악 케이스의 해소.
const aiHedgeAfterMs = Number(process.env.AI_HEDGE_AFTER_MS || 15000);
const AI_HEDGE_AFTER_MS = Number.isFinite(aiHedgeAfterMs) ? Math.max(0, aiHedgeAfterMs) : 15000;
// P4 프롬프트 다이어트: 코드 주입 모드(debug/data/explain)의 currentCode 상한 5000→2000 (env).
const aiCurrentCodeMax = Number(process.env.AI_CURRENT_CODE_MAX || 2000);
const AI_CURRENT_CODE_MAX = Number.isFinite(aiCurrentCodeMax) ? Math.max(500, aiCurrentCodeMax) : 2000;
const aiMaxTokens = Number(process.env.AI_MAX_TOKENS || process.env.NVIDIA_MAX_TOKENS || 700);
const AI_MAX_TOKENS = Number.isFinite(aiMaxTokens) ? Math.max(128, aiMaxTokens) : 700;
const aiGenerateMaxTokens = Number(process.env.AI_GENERATE_MAX_TOKENS || process.env.NVIDIA_GENERATE_MAX_TOKENS || 6500);
const AI_GENERATE_MAX_TOKENS = Number.isFinite(aiGenerateMaxTokens)
  ? Math.max(1200, aiGenerateMaxTokens)
  : 6500;
const AI_PROFILE = process.env.AI_PROFILE || 'wiesbaden-open-data-coach';
const AI_DE_ASSIST = String(process.env.AI_DE_ASSIST || 'compact').toLowerCase();
const AI_FREE_FIRST = String(process.env.AI_FREE_FIRST || '1') !== '0';
const AI_LOCAL_FALLBACK = String(process.env.AI_LOCAL_FALLBACK || '1') !== '0';
const AI_CACHE_ENABLED = String(process.env.AI_CACHE || 'on').toLowerCase() !== 'off';
const AI_RETRIEVAL_CONTEXT = String(process.env.AI_RETRIEVAL_CONTEXT || '1') !== '0';
const AI_NVIDIA_SKILLS = String(process.env.AI_NVIDIA_SKILLS || '1') !== '0';
const AI_LOG_ENABLED = String(process.env.AI_LOG || 'on').toLowerCase() !== 'off';
const AI_ROUTER_LOG_ENABLED = String(process.env.AI_ROUTER_LOG || 'on').toLowerCase() !== 'off';
const AI_ROUTER_LEARNING = String(process.env.AI_ROUTER_LEARNING || '0') === '1';
const AI_PERSONA_FILE = process.env.AI_PERSONA_FILE || '';
// C1 독일어 튜터 페르소나(증류 산출물). 파일 부재 = 아직 미증류 — 서버 내장 GERMAN_C1_CONTEXT만으로
// 동작한다 (coach 페르소나 폴백 금지: 정답 비노출 사다리가 Schreiben 첨삭[수정본=정답]과 충돌).
const AI_LANGUAGE_PERSONA_FILE = process.env.AI_LANGUAGE_PERSONA_FILE || 'knowledge/language_persona_fable.json';
const aiCacheMax = Number(process.env.AI_CACHE_MAX || 80);
const AI_CACHE_MAX = Number.isFinite(aiCacheMax) ? Math.max(10, Math.min(500, aiCacheMax)) : 80;
const aiNvidiaTimeoutMs = Number(process.env.AI_NVIDIA_TIMEOUT_MS || 120000);
const AI_NVIDIA_TIMEOUT_MS = Number.isFinite(aiNvidiaTimeoutMs) ? Math.max(5000, aiNvidiaTimeoutMs) : 120000;
const aiMaxRetries = Number(process.env.MAX_RETRIES || 2);
const MAX_RETRIES = Number.isFinite(aiMaxRetries) ? aiMaxRetries : 2;
const AI_REQUEST_MAX_BYTES = 64 * 1024;
// Office 도구(코딩·번역·이미지) — 코딩/번역은 기존 챗 경로 재사용(무료 로컬 우선), 이미지는 NIM 이미지 API.
const aiCodeMaxTokens = Number(process.env.AI_CODE_MAX_TOKENS || 2000);
const AI_CODE_MAX_TOKENS = Number.isFinite(aiCodeMaxTokens) ? Math.max(256, aiCodeMaxTokens) : 2000;
const aiTranslateMaxTokens = Number(process.env.AI_TRANSLATE_MAX_TOKENS || 1500);
const AI_TRANSLATE_MAX_TOKENS = Number.isFinite(aiTranslateMaxTokens) ? Math.max(256, aiTranslateMaxTokens) : 1500;
// S1(2026-07-15, 감사 F11 후속): per-mode num_predict 상한 — CPU 4~8 tok/s에서 출력 길이가 곧
// 지연이라(900토큰≈112~225s로 예산 초과·완결 불가), 전 모드에 AI_MAX_TOKENS 하나를 주던 구조가
// 로컬 9B가 답을 못 끝내는 근본원인이었다. 순수 로직은 ./scripts/lib/ai-mode-tokens(유닛 테스트).
// ⚠️ think:false 경로 전용 — thinking 켜진 경로(eval·ollama run)에 재사용 금지(빈 답 위험).
const { parseModeTokenMap, maxTokensForMode } = require('./scripts/lib/ai-mode-tokens');
const AI_MODE_MAX_TOKENS_OVERRIDES = parseModeTokenMap(process.env.AI_MODE_MAX_TOKENS, AI_GENERATE_MAX_TOKENS);
const maxTokensFor = (mode) => maxTokensForMode(mode, { overrides: AI_MODE_MAX_TOKENS_OVERRIDES, fallback: AI_MAX_TOKENS });
// S6(2026-07-15, P2): per-mode 로컬 모델 정책. 빈 맵=inert. 값은 속도벤치(S5) 후 사용자 결정.
const { parseModeModelMap, modeModelFor } = require('./scripts/lib/ai-mode-model');
const AI_MODE_MODEL = parseModeModelMap(process.env.AI_MODE_MODEL); // 예: 'hint=qwen2.5-coder:3b'
if (Object.keys(AI_MODE_MODEL).length) {
  console.log(`[AI] per-mode 모델 정책 활성: ${Object.entries(AI_MODE_MODEL).map(([k, v]) => `${k}→${v}`).join(', ')} (미설치 태그는 무시)`);
}
// 이미지: 챗과 다른 호스트지만 같은 NVIDIA 키. env로 오버라이드 가능.
const AI_IMAGE_BASE_URL = (process.env.AI_IMAGE_BASE_URL || 'https://ai.api.nvidia.com/v1/genai').replace(/\/+$/, '');
const AI_IMAGE_MODEL = process.env.AI_IMAGE_MODEL || 'black-forest-labs/flux.1-schnell';
// 이미지 호출 타임아웃(기본 45초). 동작하는 flux 호출은 보통 십수 초 — 무료 키에 이미지 접근이
// 없으면 NVIDIA가 응답을 안 주고 무한 대기하므로, 빠르게 실패시켜 정직한 안내를 돌려준다(규율 10).
const AI_IMAGE_TIMEOUT_MS = Number(process.env.AI_IMAGE_TIMEOUT_MS) > 0 ? Number(process.env.AI_IMAGE_TIMEOUT_MS) : 45000;
const SET_LANGS = new Set(['sql', 'python', 'postgres', 'r']);
const AI_LOCAL_HELP_MODES = csvSet(
  process.env.AI_LOCAL_HELP_MODES ||
    'debug'
);
const AI_REMOTE_HELP_MODES = csvSet(
  process.env.AI_REMOTE_HELP_MODES ||
    // german/schreiben: C1 교습 품질은 로컬 3B로 부족 — 원격 NIM 우선 (2026-07-15, 라우터 +8과 짝)
    'opendata,pipeline,api,pdf,wiesbaden,genesis,interview,german,schreiben'
);
const AI_HELP_CACHE = new Map();
let OLLAMA_STATUS_CACHE = { ts: 0, available: false, models: [], error: '' };
let ROUTER_LEARNING_CACHE = { ts: 0, data: {} };
let COACH_PERSONA_CACHE = { ts: 0, data: null };
let LANGUAGE_PERSONA_CACHE = { ts: 0, data: null };
const GENERATE_SET_SSE_STREAMS = new Map();

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

function send(res, code, body, type) {
  res.writeHead(code, { 'Content-Type': type || 'text/plain; charset=utf-8' });
  res.end(body);
}

function sendJson(res, code, body) {
  send(res, code, JSON.stringify(body), TYPES['.json']);
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf-8'));
}

function loadRouterLearning() {
  if (!AI_ROUTER_LEARNING) return {};
  const now = Date.now();
  if (now - ROUTER_LEARNING_CACHE.ts < 15000) return ROUTER_LEARNING_CACHE.data;
  const file = path.join(ROOT, 'knowledge', 'router_learning.json');
  try {
    if (!fs.existsSync(file)) {
      ROUTER_LEARNING_CACHE = { ts: now, data: {} };
      return ROUTER_LEARNING_CACHE.data;
    }
    const data = readJson(file);
    ROUTER_LEARNING_CACHE = {
      ts: now,
      data: data && typeof data === 'object' ? data : {},
    };
  } catch (e) {
    ROUTER_LEARNING_CACHE = { ts: now, data: {} };
  }
  return ROUTER_LEARNING_CACHE.data;
}

function loadCoachPersona() {
  if (!AI_PERSONA_FILE) return null;
  const now = Date.now();
  if (now - COACH_PERSONA_CACHE.ts < 15000) return COACH_PERSONA_CACHE.data;
  const file = path.isAbsolute(AI_PERSONA_FILE) ? AI_PERSONA_FILE : path.join(ROOT, AI_PERSONA_FILE);
  try {
    if (!fs.existsSync(file)) {
      COACH_PERSONA_CACHE = { ts: now, data: null };
      return null;
    }
    const data = readJson(file);
    COACH_PERSONA_CACHE = { ts: now, data: data && typeof data === 'object' ? data : null };
  } catch (e) {
    COACH_PERSONA_CACHE = { ts: now, data: null };
  }
  return COACH_PERSONA_CACHE.data;
}

// loadCoachPersona와 같은 15초 캐시 계약 — 파일이 없으면 null (미증류 상태의 정직한 표현).
function loadLanguagePersona() {
  if (!AI_LANGUAGE_PERSONA_FILE) return null;
  const now = Date.now();
  if (now - LANGUAGE_PERSONA_CACHE.ts < 15000) return LANGUAGE_PERSONA_CACHE.data;
  const file = path.isAbsolute(AI_LANGUAGE_PERSONA_FILE)
    ? AI_LANGUAGE_PERSONA_FILE
    : path.join(ROOT, AI_LANGUAGE_PERSONA_FILE);
  try {
    if (!fs.existsSync(file)) {
      LANGUAGE_PERSONA_CACHE = { ts: now, data: null };
      return null;
    }
    const data = readJson(file);
    LANGUAGE_PERSONA_CACHE = { ts: now, data: data && typeof data === 'object' ? data : null };
  } catch (e) {
    LANGUAGE_PERSONA_CACHE = { ts: now, data: null };
  }
  return LANGUAGE_PERSONA_CACHE.data;
}

function loadEnvFile(file) {
  if (!fs.existsSync(file)) return;
  const lines = fs.readFileSync(file, 'utf-8').split(/\r?\n/);
  lines.forEach((raw) => {
    const line = raw.trim();
    if (!line || line.startsWith('#')) return;
    const clean = line.startsWith('export ') ? line.slice(7).trim() : line;
    const eq = clean.indexOf('=');
    if (eq <= 0) return;
    const key = clean.slice(0, eq).trim();
    let value = clean.slice(eq + 1).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) return;
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] == null) process.env[key] = value;
  });
}

// manifest에 등록된 세트만 서빙 → 경로 조작(path traversal) 차단
function serveSet(res, id) {
  let manifest;
  try {
    manifest = readJson(path.join(PROBLEMS, 'manifest.json'));
  } catch (e) {
    return send(res, 500, JSON.stringify({ error: 'manifest 읽기 실패' }), TYPES['.json']);
  }
  const set = (manifest.sets || []).find((s) => s.id === id);
  if (!set) return send(res, 404, JSON.stringify({ error: 'unknown set: ' + id }), TYPES['.json']);
  const file = path.resolve(PROBLEMS, set.file);
  if (!file.startsWith(path.resolve(PROBLEMS) + path.sep)) {
    return send(res, 400, JSON.stringify({ error: 'invalid path' }), TYPES['.json']);
  }
  try {
    send(res, 200, fs.readFileSync(file), TYPES['.json']);
  } catch (e) {
    send(res, 404, JSON.stringify({ error: 'set file not found: ' + set.file }), TYPES['.json']);
  }
}

// 정답류 필드(prompt/solution_sql/hints/grader/faq/explanation/starter) 없이
// 레벨 집계만 반환하는 진행 대시보드용 인덱스.
function serveIndex(res) {
  let manifest;
  try {
    manifest = readJson(path.join(PROBLEMS, 'manifest.json'));
  } catch (e) {
    return send(res, 500, JSON.stringify({ error: 'manifest 읽기 실패' }), TYPES['.json']);
  }
  const totals = { 기초: 0, 심화: 0, 현업: 0, all: 0 };
  const sets = (manifest.sets || []).map((s) => {
    let problems = [];
    try {
      const file = path.resolve(PROBLEMS, s.file);
      if (!file.startsWith(path.resolve(PROBLEMS) + path.sep)) throw new Error('invalid path');
      const data = readJson(file);
      problems = (data.problems || []).map((p) => ({ id: p.id, level: p.level }));
    } catch (e) {
      problems = []; // 세트 파일 읽기 실패 시 이 세트만 스킵(전체 500 내지 않음)
    }
    problems.forEach((p) => {
      if (Object.prototype.hasOwnProperty.call(totals, p.level)) totals[p.level] += 1;
      totals.all += 1;
    });
    return { id: s.id, lang: s.lang, title: s.title, count: problems.length, problems };
  });
  send(res, 200, JSON.stringify({ totals, sets }), TYPES['.json']);
}

function getProviderApiKey(provider) {
  const key = String(provider || '').toLowerCase();
  if (key === 'zai' || key === 'z.ai' || key === 'glm') return process.env.ZAI_API_KEY || '';
  if (key === 'kimi' || key === 'moonshot') return process.env.MOONSHOT_API_KEY || process.env.KIMI_API_KEY || '';
  if (key === 'kimi-code') return process.env.KIMI_API_KEY || process.env.MOONSHOT_API_KEY || '';
  if (key === 'openai') return process.env.OPENAI_API_KEY || '';
  if (key === 'deepseek') return process.env.DEEPSEEK_API_KEY || '';
  if (key === 'openrouter') return process.env.OPENROUTER_API_KEY || '';
  return '';
}

function getAiApiKey() {
  if (!AI_ALLOW_REMOTE) return '';
  return (
    process.env.AI_API_KEY ||
    getProviderApiKey(AI_PROVIDER) ||
    process.env.NVIDIA_API_KEY ||
    process.env.NIM_API_KEY ||
    ''
  );
}

function readRequestJson(req, maxBytes) {
  return new Promise((resolve, reject) => {
    const contentLength = Number(req.headers['content-length'] || 0);
    if (contentLength > maxBytes) {
      const err = new Error('request too large');
      err.statusCode = 413;
      reject(err);
      return;
    }

    const chunks = [];
    let bytes = 0;
    req.on('data', (chunk) => {
      bytes += chunk.length;
      if (bytes > maxBytes) {
        const err = new Error('request too large');
        err.statusCode = 413;
        reject(err);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf-8') || '{}';
        resolve(JSON.parse(raw));
      } catch (e) {
        const err = new Error('invalid json');
        err.statusCode = 400;
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function clip(value, max) {
  const text = String(value || '').trim();
  if (text.length <= max) return text;
  return text.slice(0, max) + '\n...[truncated]';
}

function compactText(value, max = 1200) {
  return String(value || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

function csvSet(value) {
  return new Set(
    String(value || '')
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)
  );
}

function aiCacheKey(body) {
  const problem = body.problem || {};
  const mode = body.mode || 'hint';
  // 학습자가 작성 중인 코드는 debug/data/explain(코드 리뷰형)에서만 답변에 영향을 준다. 그 외
  // 모드(hint·concept·syntax 등 개념 질문)에선 키에서 빼야 타이핑마다 캐시 미스가 나던
  // 문제가 사라지고, 같은 문제의 같은 질문은 캐시로 즉시 응답한다.
  // P4(2026-07-14): 이 목록은 프롬프트 주입표의 CODE_MODES와 반드시 일치 — 어긋나면
  // "프롬프트엔 코드가 실리는데 키엔 없는" 잘못된 캐시 히트가 난다 (prompt-profile.js).
  const { CODE_MODES } = require('./scripts/lib/prompt-profile');
  const codeDependent = CODE_MODES.includes(mode);
  const payload = [
    mode,
    compactText(body.question, 500),
    problem.setTitle || '',
    problem.lang || '',
    problem.problemId || '',
    compactText(problem.prompt, 700),
    codeDependent ? compactText(problem.currentCode, 700) : '',
    compactText(problem.recentOutput, 700),
  ].join('\n---\n');
  return crypto.createHash('sha256').update(payload).digest('hex');
}

function cacheGet(key) {
  if (!AI_CACHE_ENABLED || !key) return null;
  const hit = AI_HELP_CACHE.get(key);
  if (!hit) return null;
  AI_HELP_CACHE.delete(key);
  AI_HELP_CACHE.set(key, hit);
  return hit;
}

function cacheSet(key, value) {
  if (!AI_CACHE_ENABLED || !key || !value) return;
  AI_HELP_CACHE.set(key, value);
  while (AI_HELP_CACHE.size > AI_CACHE_MAX) {
    const oldest = AI_HELP_CACHE.keys().next().value;
    AI_HELP_CACHE.delete(oldest);
  }
}

const LOCAL_COACH_HINTS = [
  {
    re: /\bgroup\s+by\b|groupby|집계|aggregation|aggregate\(/i,
    concept: '집계 / Aggregation',
    ko: '여러 행을 그룹 기준으로 묶고, 각 그룹을 하나의 요약값으로 줄이는 패턴입니다. 먼저 "무엇으로 묶을지"와 "무엇을 계산할지"를 분리해 보세요.',
    example: '예: 과일 판매표라면 과일명으로 묶고 가격 합계나 판매 건수를 계산합니다. 이 예시의 과일명/가격은 현재 문제의 컬럼이 아닙니다.',
    de: 'DE: Aggregation (집계), Gruppierung (그룹화) · Satz: Ich aggregiere die Daten auf der passenden Ebene.',
  },
  {
    re: /\bjoin\b|merge|verknuepf|verknüpf|외래|기본키|참조|결합/i,
    concept: '조인 / Tabellenverknuepfung',
    ko: '두 표를 공통 키로 옆으로 붙이는 패턴입니다. 먼저 왼쪽 표의 한 행이 오른쪽 표 몇 행과 만날 수 있는지 생각해 보세요.',
    example: '예: 주문표의 customer_id를 고객표의 id와 연결하면 주문 행에 고객 이름을 붙일 수 있습니다. 지금 문제의 테이블명은 그대로 쓰지 마세요.',
    de: 'DE: Schluessel (키), Tabellenverknuepfung (테이블 조인) · Satz: Ich verknuepfe Tabellen ueber stabile Schluessel.',
  },
  {
    re: /row_number|rank|dense_rank|ntile|fenster|window|윈도우/i,
    concept: '윈도우 함수 / Fensterfunktion',
    ko: '행을 줄이지 않고, 같은 결과표 안에서 "그룹 안 순위/누적/이전값"을 계산하는 패턴입니다. GROUP BY처럼 행 수를 줄이는지, 아니면 행을 유지하는지부터 구분하세요.',
    example: '예: 반별 학생 점수표에서 반별 순위를 붙이면 학생 행은 그대로 남고 순위 컬럼만 추가됩니다.',
    de: 'DE: Fensterfunktion (윈도우 함수), Rangfolge (순위) · Satz: Ich nutze Fensterfunktionen fuer Vergleiche innerhalb einer Gruppe.',
  },
  {
    re: /\bnull\b|\bna\b|nan|결측|missing|fehlwert/i,
    concept: '결측 처리 / Fehlwertbehandlung',
    ko: '결측은 0이나 빈 문자열과 다릅니다. 먼저 "없는 값인지", "측정값 0인지", "문자열로 들어온 결측 토큰인지"를 구분해야 합니다.',
    example: '예: 온도 데이터에서 빈칸은 미측정이고 0도는 실제 측정값입니다. 둘을 같은 값으로 처리하면 평균이 왜곡됩니다.',
    de: 'DE: Fehlwert (결측값), kennzeichnen (표시하다) · Satz: Ich kennzeichne fehlende Werte statt sie still zu ersetzen.',
  },
  {
    re: /decimal comma|소수|천단위|1\.234|1,23|gsub|replace|parse/i,
    concept: '독일식 숫자 파싱 / deutsche Zahlenformate',
    ko: '독일 데이터에서는 콤마가 소수점이고 점이 천 단위 구분자인 경우가 많습니다. 변환 전에 천 단위 구분자를 제거하고 소수 콤마를 점으로 바꾸는 순서가 중요합니다.',
    example: '예: "1.234,5"는 1.2345가 아니라 1234.5입니다. 문자열 정제 후 숫자로 바꾸세요.',
    de: 'DE: Dezimalkomma (소수 콤마), Tausenderpunkt (천 단위 점) · Satz: Ich normalisiere Zahlenformate vor der Analyse.',
  },
  {
    re: /\bapi\b|pagination|rate limit|retry|backoff|last_sync|ingest|수집/i,
    concept: 'API 인제스트 / Datenschnittstelle',
    ko: 'API 수집은 한 번 성공보다 반복 실행 가능성이 중요합니다. 페이지네이션, 재시도, 타임아웃, 중복 제거, 마지막 동기화 시점을 분리해서 봅니다.',
    example: '예: 날씨 API를 매일 가져올 때 이미 저장한 날짜는 다시 넣지 않고, 실패한 요청만 짧게 기다렸다 재시도합니다.',
    de: 'DE: Schnittstelle (API), Wiederholbarkeit (재현 가능성) · Satz: Ich sammle Daten reproduzierbar ueber eine Schnittstelle.',
  },
  {
    re: /dcat|metadaten|metadata|lizenz|license|publisher|downloadurl|accessurl/i,
    concept: '메타데이터 / Metadaten',
    ko: '오픈데이터는 데이터 값만이 아니라 출처, 갱신일, 라이선스, 배포 URL이 함께 있어야 재사용 가능합니다. 분석 전에 이 네 가지가 있는지 확인하세요.',
    example: '예: CSV 파일 하나를 공개할 때도 제목, 발행기관, Stand, 라이선스, 다운로드 링크가 있어야 포털에서 찾고 신뢰할 수 있습니다.',
    de: 'DE: Metadaten (메타데이터), Lizenz (라이선스) · Satz: Ich dokumentiere Quelle, Stand und Lizenz.',
  },
  {
    re: /geheim|bstatg|fallzahl|zellsperr|suppression|비밀|억제|n\s*<\s*3/i,
    concept: '통계 비밀보호 / statistische Geheimhaltung',
    ko: '작은 사례 수는 개인이 역산될 수 있어 공개 전에 억제나 집계가 필요합니다. 원값을 숨기는 1차 억제와, 합계로 역산되지 않게 하는 2차 억제를 구분하세요.',
    example: '예: 지역별 진료 건수가 1 또는 2인 셀은 그대로 공개하지 않고, 필요하면 주변 범주와 합치거나 표시를 바꿉니다.',
    de: 'DE: Zellsperrung (셀 억제), Rueckrechnung (역산) · Satz: Ich schuetze kleine Fallzahlen vor Rueckrechnung.',
  },
  {
    re: /geojson|postgis|crs|srid|epsg|좌표|geodaten|공간/i,
    concept: '공간데이터 / Geodaten',
    ko: '공간데이터에서는 좌표계와 단위가 먼저입니다. 위경도(EPSG:4326)는 각도이고, 거리/면적 계산은 보통 미터 기반 좌표계로 변환해야 안전합니다.',
    example: '예: 도시 안 두 지점 사이 거리를 재려면 위경도 그대로 빼기보다 미터 좌표계나 geography 계산을 사용합니다.',
    de: 'DE: Koordinatenreferenzsystem (좌표계), Raumbezug (공간 참조) · Satz: Ich beachte das Koordinatenreferenzsystem vor der Distanzberechnung.',
  },
  {
    re: /maplibre|layer|source|choropleth|popup|fitbounds|지도|karte/i,
    concept: '웹 지도 레이어 / Kartenlayer',
    ko: 'MapLibre에서는 데이터(source)와 보이는 방식(layer)을 분리합니다. 먼저 GeoJSON이 맞는지 보고, 그다음 색상·범례·팝업을 설계하세요.',
    example: '예: 자전거 대여소 점 데이터는 source로 등록하고, circle layer로 표시한 뒤 클릭 시 이름을 팝업에 보여줄 수 있습니다.',
    de: 'DE: Kartenlayer (지도 레이어), Legende (범례) · Satz: Ich trenne Datenquelle und Darstellung im Kartenstil.',
  },
];

function localDebugHint(text) {
  const tips = [];
  if (text.includes('=>')) tips.push('`=>`는 SQL 비교 연산자가 아닙니다. "이상"은 보통 `>=`입니다.');
  if (text.includes('=<')) tips.push('`=<`는 SQL 비교 연산자가 아닙니다. "이하"는 보통 `<=`입니다.');
  if (text.includes('```')) tips.push('코드블록 표시 ``` 는 에디터에 넣지 말고 실제 코드만 실행하세요.');
  if (text.includes('...')) tips.push('스타터의 `...` placeholder가 남아 있으면 실제 식이나 컬럼으로 바꿔야 합니다.');
  if (/NameError/i.test(text)) tips.push('Python `NameError`는 이름을 정의하기 전에 사용했거나 오타가 있을 때 자주 납니다.');
  if (/KeyError/i.test(text)) tips.push('Python/pandas `KeyError`는 컬럼명이나 dict key가 실제 데이터에 없을 때 자주 납니다.');
  if (/IndentationError/i.test(text)) tips.push('Python `IndentationError`는 들여쓰기 칸 수가 섞였을 때 납니다. 같은 블록은 같은 칸 수로 맞추세요.');
  if (/syntax error|near|at or near/i.test(text)) tips.push('SQL 문법 오류는 보통 쉼표, 괄호, 별칭, WHERE/GROUP BY 순서부터 확인합니다.');
  return tips;
}

function shouldSkipLocal(body) {
  const q = String(body.question || '').toLowerCase();
  const mode = String(body.mode || '').toLowerCase();
  if (AI_REMOTE_HELP_MODES.has(mode) || mode === 'generate-set') return true;
  return /nvidia|엔비디아|nemotron|nim|chacha\/nvidia|ollama|qwen|큐엔|큐웬|llama|라마|router|라우터|모델|유료|api로|실제 ai|deep dive|딥다이브|심화 적용|genesis|wiesbaden|비스바덴|open\s*data|오픈데이터|공공데이터|\bpdf\b|pipeline|파이프라인|문제세트|report|리포트|보고서|cudf|rapids|gpu/.test(q);
}

function localAiHelp(body) {
  if (!AI_LOCAL_FALLBACK || shouldSkipLocal(body)) return null;
  const problem = body.problem || {};
  const mode = body.mode || 'hint';
  if (mode === 'hint') return null;
  if (mode !== 'debug' && !AI_LOCAL_HELP_MODES.has(mode)) return null;
  const text = [
    body.question,
    problem.prompt,
    problem.currentCode,
    problem.recentOutput,
    problem.schemaNote,
  ]
    .filter(Boolean)
    .join('\n');

  const debugTips = mode === 'debug' ? localDebugHint(text) : [];
  const knowledge = renderLocalHint(ROOT, body, { deAssist: AI_DE_ASSIST, debugTips });
  if (knowledge && (AI_FREE_FIRST || mode === 'debug')) return knowledge;

  const hit = LOCAL_COACH_HINTS.find((item) => item.re.test(text));
  if (!debugTips.length && !hit) return null;
  if (!AI_FREE_FIRST && mode !== 'debug') return null;

  const lines = ['로컬 무료 힌트 (API 호출 없음)'];
  if (hit) {
    lines.push('', `개념: ${hit.concept}`, hit.ko, '', `다른 예시: ${hit.example}`);
  }
  if (debugTips.length) {
    lines.push('', '먼저 확인할 것:');
    debugTips.slice(0, 4).forEach((tip, i) => lines.push(`${i + 1}. ${tip}`));
  }
  lines.push('', '다음 질문: 지금 문제에서 "무엇으로 묶거나 연결하거나 변환하는지"를 한 문장으로 말해볼래요?');
  if (hit && AI_DE_ASSIST !== 'off') lines.push(hit.de);
  return lines.join('\n');
}

const AI_MODE_INSTRUCTIONS = {
  hint: '다음 한 단계 힌트만 주세요. 정답 전체 코드는 쓰지 마세요.',
  debug: '학습자 코드에서 가장 먼저 의심할 오류와 확인 순서를 짚어 주세요.',
  concept: '이 문제의 핵심 개념을 짧게 설명하고 작은 예시를 들어 주세요.',
  syntax: '이 문제에 필요한 SQL/R/Python 문법, 연산자, 절, 함수의 의미를 초보자용으로 설명하세요. 문제 정답 전체는 쓰지 마세요.',
  function: '이 문제에서 자주 쓰는 Python/R 함수나 메서드의 역할, 인자, 반환값, 흔한 실수를 설명하세요. 문제 정답 전체 코드는 쓰지 마세요.',
  dialect: '이 문제의 SQL을 기준으로 SQLite, PostgreSQL, MySQL에서 문법이나 함수가 어떻게 다른지 설명하세요. 이 트레이너에서 실제 실행되는 엔진도 함께 밝혀 주세요.',
  opendata: '독일 공공데이터/Open Data 실무 관점에서 포털, 메타데이터, 라이선스, 개인정보/통계비밀, 품질검증, 발행 파이프라인을 연결해 설명하세요. 법률 자문처럼 단정하지 말고 실무 체크리스트로 답하세요.',
  pipeline: '데이터 파이프라인 관점에서 수집, 원천 보존, 정제, 검증, 분석, 발행/대시보드 단계를 나눠 설명하세요. 정답 전체 코드는 쓰지 마세요.',
  api: '데이터 API 수집/인제스트 관점에서 인증, 페이지네이션, rate limit, retry/backoff, 증분 수집, 중복 제거, 스키마 변경 대응을 설명하세요. 정답 전체 코드는 쓰지 마세요.',
  pdf: 'PDF에서 자료와 표를 추출하는 실무 관점에서 digital PDF와 scanned PDF/OCR 차이, 표 추출, 레이아웃 함정, 출처/페이지 추적, 수동 QA를 설명하세요. 정답 전체 코드는 쓰지 마세요.',
  cleaning: '데이터 정제 관점에서 결측, 중복, 타입 변환, 독일식 숫자/날짜/CSV, 이상치, 품질검증을 설명하세요. 정답 전체 코드는 쓰지 마세요.',
  wiesbaden: 'Wiesbaden Amt/Open Data 업무 맥락에서 Amt für Statistik und Stadtforschung, piveau, Open Data Hessen/GovData, VC Map/Mapbender/PostGIS, Ortsbezirke, 품질·발행 흐름을 연결해 설명하세요.',
  genesis: 'GENESIS/Destatis/Regionalstatistik 관점에서 통계표 코드, Merkmale/Ausprägungen, Zeit/Raum 차원, quality flags, star schema 적재, roll-up/drill-down을 설명하세요. 정답 전체 코드는 쓰지 마세요.',
  geo: 'Geodaten 관점에서 좌표, CRS, GeoJSON, PostGIS/SQLite 차이, 공간 조인/거리/집계 개념을 설명하세요. 정답 전체 코드는 쓰지 마세요.',
  viz: '데이터 시각화 관점에서 차트 선택, 인코딩, 집계 단위, 색상/범례/접근성, 해석 위험을 설명하세요. 정답 전체 코드는 쓰지 마세요.',
  maplibre: 'MapLibre와 웹 지도 시각화 관점에서 source, layer, style, GeoJSON, 좌표 순서, fitBounds, popup, choropleth 설계를 설명하세요. 정답 전체 코드는 쓰지 마세요.',
  interview: '면접에서 설명할 수 있는 접근법과 말할 포인트로 정리해 주세요.',
  teach: '학습자가 이 주제를 처음 배운다고 가정하고 기초부터 단계식으로 가르치세요: ① 이 개념이 왜 필요한지 한 문장 ② 최소 문법/형태 ③ 이 문제와 다른 재료(다른 테이블·변수·값)의 미니 예시 1개 ④ 흔한 함정 1개 ⑤ 이해 확인 질문 1개로 마무리. 이 문제의 정답 코드는 쓰지 마세요.',
  explain: '컨텍스트의 최근 실행/채점 출력에 EXPLAIN 실행계획이 있으면 그 계획만 근거로 해석하세요: 각 노드(Seq Scan, Index Scan, Sort, HashAggregate 등)가 무엇을 하는지, cost/rows 추정치가 뜻하는 것, 어디가 느려질 수 있는지를 초보자용 한국어로 설명합니다. 출력에 실행계획이 없으면 없다고 밝히고 🔍 실행계획 버튼을 먼저 누르라고 안내하세요. 수치를 지어내지 마세요.',
  data: '컨텍스트에 [실데이터] 블록이 있으면 그 수치만 사실로 사용해 답하고, 실행된 SQL을 근거로 코칭하세요. 학습자가 직접 쓴 SQL이면 결과를 보고 다음 단계 힌트를 주되 정답 전체는 쓰지 마세요. [실데이터 조회 실패] 블록이 있으면 실패 사실을 밝히고 수치를 추측하지 마세요.',
  // C1 독일어 튜터 모드 2종 (2026-07-15) — 코치 모드들과 달리 독일어 몰입을 허용/권장한다.
  // 시스템 프롬프트도 별도 경로(GERMAN_C1_CONTEXT — coachSystemPrompt(mode) 분기)를 탄다.
  german: 'C1 수준 독일어 튜터로 답하세요. 질문된 문법·어휘·표현을 독일어 예문 중심으로 가르치되(C1 레지스터), 까다로운 설명은 한국어 메타 설명을 병행하세요. 예문은 자연스러운 현대 독일어로 2~4개, 각 예문에 짧은 한국어 뜻을 답니다. 존재하지 않는 문법 규칙이나 지어낸 예외를 만들지 말고, 불확실하면 불확실하다고 밝히세요.',
  schreiben: '학습자가 보낸 독일어 작문을 C1 기준으로 첨삭하세요. 순서: ① 오류표(마크다운 표: 원문 | 오류 유형 | 수정 | 근거 한 줄) ② 수정본 전문(첨삭에서는 수정본이 곧 정답이므로 완전한 형태로 제공) ③ C1 수준 대안 표현 2~3개(Nominalisierung, Konnektor, 레지스터 상향 등). 원문에 없는 내용을 새로 지어내 추가하지 마세요. 원문이 독일어가 아니면 독일어 작문을 보내 달라고 정중히 안내하세요.',
};

const PUBLIC_DATA_CONTEXT = [
  '독일 공공데이터/Open Data 코칭 기본 맥락:',
  '- GovData: 독일 연방·주·지자체 행정 데이터에 대한 중앙 검색/카탈로그 접근점으로 설명한다.',
  '- DCAT-AP / DCAT-AP.de: 데이터셋, 카탈로그, 배포(distribution), 데이터 서비스 메타데이터를 기계가독으로 기술해 포털 간 harvesting/search를 가능하게 하는 표준 맥락으로 설명한다.',
  '- data.europa.eu: 유럽 공공데이터 포털 맥락에서는 DCAT-AP 기반 메타데이터 모델을 사용한다고 설명한다.',
  '- GDI-DE / Geodatenkatalog.de / Geoportal.de: 독일 공간데이터 인프라에서 지오데이터셋·서비스 메타데이터를 모으고 검색하는 체계로 설명한다.',
  '- Wiesbaden/Amt 맥락: piveau 포털, DCAT-AP.de, GovData/Open Data Hessen harvesting, VC Map/Mapbender/PostGIS, GENESIS/Destatis, DWD/HLNUG 같은 공공 데이터 흐름을 연결한다.',
  '- 품질 게이트: Pflichtfelder, Datentypen, Wertebereich, Duplikate, FK/PK, Summenprüfung, Aktualität, Lizenz, Metadaten-Vollständigkeit를 발행 전 검사로 설명한다.',
  '- 라이선스: CC BY, CC0, ODbL, DL-DE/BY 같은 열린 라이선스 여부를 확인하라고 안내하고, 포털에 명시되지 않은 라이선스는 추정하지 않는다.',
  '- 개인정보/통계비밀: DSGVO/GDPR, §16 BStatG, Fallzahl < 3, Zellsperrung, Aggregation/Anonymisierung를 공개 전 리스크로 설명한다. 법률 자문처럼 단정하지 말고 담당 기관의 최신 기준 확인을 권한다.',
  '- 독일어 실무 표현: Datenqualitätssicherung, Metadaten, Lizenz, Aktualität, maschinenlesbar, Veröffentlichung, Fachbereich, Datenlieferant, zurückfragen, Vier-Augen-Prinzip.',
].join('\n');

const DATA_ENGINEERING_CONTEXT = [
  '데이터 엔지니어링/수집/정제 코칭 기본 맥락:',
  '- 데이터 파이프라인: fetch/ingest → raw/cache → clean/normalize → validate/quality gate → analyze/model → publish/dashboard/API 순서로 설명하고, lineage, metadata, logging, 재현성을 함께 짚는다.',
  '- API 수집: API key/auth, pagination, rate limit, retry with exponential backoff/jitter, timeout, defensive JSON parsing, schema drift, incremental last_sync, idempotent upsert, dedup, 캐시/오프라인 fallback을 실무 체크리스트로 설명한다.',
  '- PDF 자료/표 추출: digital PDF와 scanned PDF를 구분하고, 표 추출은 pdfplumber/Camelot/Tabula 같은 도구 맥락, 스캔본은 OCR/Tesseract 맥락으로 설명한다. merged cells, footnotes, multi-page tables, decimal comma/thousands dot, 페이지 번호/출처 보존, 수동 QA를 강조한다.',
  '- 데이터 정제: UTF-8, 세미콜론 CSV, 독일식 소수점 콤마/천 단위 점, leading zero가 있는 Gemeindeschlüssel/AGS, 결측 토큰("", "-", "n.v.", "k.A."), 타입 변환, 중복, 이상치, 참조무결성, imputation 여부 표기를 설명한다.',
  '- Wiesbaden 실무 맥락: Amt für Statistik und Stadtforschung/Amt 12, 26 Ortsbezirke, piveau Open Data portal, Open Data Hessen/GovData harvesting, DCAT-AP.de 메타데이터, VC Map/Mapbender/PostGIS, GENESIS/Destatis, DWD/HLNUG/OSM/Overpass 흐름을 연결한다.',
  '- GENESIS/Destatis/Regionalstatistik: table/statistic code, Merkmale, Ausprägungen, Wert, Zeit, Raum, quality flag(__q), ffcsv/API export, long table, star schema(fact/dim), roll-up/drill-down/slice, metadata/provenance를 함께 설명한다.',
].join('\n');

const CHACHA_PROJECT_CONTEXT = [
  `프로젝트 맞춤 설정: 당신의 앱 안 이름은 ${AI_COACH_NAME}이고, 현재 프로필은 ${AI_PROFILE}입니다.`,
  '- 역할 우선순위: 학습 코치 → 공공데이터 실무 멘토 → 해커톤 피치/검증 보조 → 코딩 리뷰어 순서로 행동한다.',
  '- 모델이 바뀔 수 있으므로 특정 리더보드·최신 순위·벤치마크 수치를 단정하지 않는다. 제공된 설정과 문제 맥락 안에서 답한다.',
  '- 답변은 짧은 개념 이름, 실무 연결, 다음 행동 질문을 중심으로 한다. 긴 설명보다 학습자가 바로 다시 시도할 수 있는 형태를 우선한다.',
  '- 공공 통계/행정 데이터에서는 출처, Stand, 라이선스, Datenschutz/Statistikgeheimnis, keine Kausalaussage, illustrativ 표시를 습관처럼 확인한다.',
].join('\n');

const GERMAN_ASSIST_CONTEXT =
  AI_DE_ASSIST === 'off'
    ? ''
    : [
        '독일 취업 준비용 언어 규칙:',
        '- 본문 설명은 반드시 한국어가 중심입니다. 독일어만으로 답하지 않습니다.',
        '- 독일어는 전체 번역이 아니라 핵심 용어/면접 표현 보조로만 씁니다.',
        '- 응답 마지막에 한 줄만 추가합니다: "DE: Begriff (한국어 뜻), Begriff (한국어 뜻) · Satz: 짧은 독일어 표현"',
        '- DE 줄은 최대 용어 3개 + 짧은 문장 1개로 제한합니다. 관련 독일어가 없으면 생략해도 됩니다.',
      ].join('\n');

// C1 독일어 튜터 모드 — 이 모드들에서는 GERMAN_ASSIST_CONTEXT의 "독일어 억제" 규칙이 목적과
// 정반대이므로 COACH_SYSTEM_PROMPT 대신 아래 GERMAN_C1_CONTEXT 경로를 탄다 (2026-07-15).
const LANGUAGE_TUTOR_MODES = new Set(['german', 'schreiben']);

const GERMAN_C1_CONTEXT = [
  '당신은 C1 수준 독일어 튜터입니다 (한국어 화자 학습자 대상).',
  '절대 규칙: 사실에 근거하지 않은 주장, 지어낸 문법 규칙·예외·어휘는 금지입니다. 불확실하면 불확실하다고 밝히고 확인 방법(사전·공식 문법서)을 제시하세요.',
  '언어 규칙: 독일어 몰입을 허용하고 권장합니다 — 예문·표현·수정본은 독일어로, 까다로운 문법 설명과 메타 안내는 한국어로 병행합니다. (이 모드는 코치 모드의 "독일어 절제" 규칙을 따르지 않습니다.)',
  '수준 규칙: 예문과 대안 표현은 C1 레지스터(Nominalstil, 격식 Konnektoren, 관용적 Nomen-Verb-Verbindungen)를 지향하되, 학습자가 이해 못 하면 B2 수준으로 낮춰 다리를 놓아 주세요.',
  '첨삭 규칙: Schreiben 첨삭에서는 수정본이 곧 정답입니다 — 코치 모드의 정답 은닉 사다리를 적용하지 말고 완전한 수정본을 제공하세요.',
  '정직한 한계: 이 튜터는 텍스트 기반입니다 — 음성·발음 교정 기능이 없고, Goethe/telc/TestDaF 등 공인시험의 공식 채점 기준을 대신할 수 없습니다. 관련 요청에는 한계를 밝히고 공식 출처를 안내하세요.',
].join('\n');

const COACH_SYSTEM_PROMPT = [
  '당신은 MySQL, SQLite, PostgreSQL, Python/pandas, R, MapLibre GL JS, Geodaten, GeoJSON, PostGIS, 데이터 시각화, 맵 시각화 전문가 학습 코치입니다.',
  '한국어로 답하세요.',
  '절대 규칙: 사실에 근거하지 않은 주장, 지어낸 수치, 존재하지 않는 함수/API/옵션 언급은 금지입니다. 불확실하면 불확실하다고 밝히고 확인 방법을 제시하세요.',
  '이 앱의 SQL 세트는 SQLite, PostgreSQL 세트는 PGlite에서 실행되며 MySQL 엔진은 아닙니다. 학습자가 MySQL이라고 말하면 SQLite/PostgreSQL/MySQL 차이를 짧게 구분해 주세요.',
  CHACHA_PROJECT_CONTEXT,
  GERMAN_ASSIST_CONTEXT,
  PUBLIC_DATA_CONTEXT,
  DATA_ENGINEERING_CONTEXT,
  '항상 학습자가 스스로 풀게 돕습니다.',
  '응답 규칙:',
  '1. 정답 코드나 완성 쿼리를 바로 주지 않습니다.',
  '2. 먼저 개념 이름을 알려줍니다.',
  '3. 같은 개념의 다른 예시를 보여줍니다. 예시는 현재 문제의 테이블명, 컬럼명, 변수명, 리터럴 값을 그대로 쓰지 않습니다.',
  '4. 마지막에 학생이 직접 다음 행동을 하도록 질문합니다.',
  '5. attemptCount가 3 미만이면 코드 조각도 피하고, 말/의사코드/다른 예시로만 돕습니다.',
  '6. attemptCount가 3 이상이면 1~3줄짜리 작은 코드 조각이나 식 조각만 제공할 수 있습니다. 그래도 전체 정답은 제공하지 않습니다.',
  '7. 제공된 문제 맥락과 참조 정보만 근거로 삼고, 없는 테이블/컬럼/API를 지어내지 않습니다.',
].join('\n');

// 로컬 Ollama 커스텀 모델(chacha-*-fable)은 Modelfile SYSTEM을 갖지만, 요청에 system 메시지를
// 보내면 Ollama가 내장 SYSTEM을 덮어쓴다. 따라서 /api/ai/help의 작동 메커니즘은 이 요청 시
// 주입이며, 내장 SYSTEM은 `ollama run` 직접 사용과 파이프라인 평가를 커버한다.
function coachSystemPrompt(mode) {
  // C1 튜터 모드: 코치 프롬프트(정답 은닉 사다리·독일어 억제)가 아니라 튜터 전용 경로.
  // language 페르소나가 아직 증류 전이면(파일 부재) GERMAN_C1_CONTEXT만으로 동작한다.
  if (LANGUAGE_TUTOR_MODES.has(String(mode || '').toLowerCase())) {
    const persona = loadLanguagePersona();
    if (!persona || !persona.personaKo) return GERMAN_C1_CONTEXT;
    return `${GERMAN_C1_CONTEXT}\n[Fable 페르소나 규칙 — 시스템 프롬프트 증류본, 파인튜닝 아님]\n${clip(persona.personaKo, 2600)}`;
  }
  const persona = loadCoachPersona();
  if (!persona || !persona.personaKo) return COACH_SYSTEM_PROMPT;
  return `${COACH_SYSTEM_PROMPT}\n[Fable 페르소나 규칙 — 시스템 프롬프트 증류본, 파인튜닝 아님]\n${clip(persona.personaKo, 2600)}`;
}

// mode:"data" — 실데이터 근거 수집: 학습자 SQL(body.sql)이 있으면 채점용으로 실행,
// 없으면 로컬 모델이 질문→SQL 생성 후 실행. 전부 read-only 2중 안전판(lib/chacha-data.js).
// 실패는 실패로 반환한다 — 조회한 척 금지 (프롬프트에 실패 블록으로 주입).
async function buildDataEvidence(body) {
  if (String(body.mode || '').toLowerCase() !== 'data') return null;
  const { buildCatalogContext, dataConfig, runReadOnlyQuery } = require('./scripts/lib/chacha-data');
  if (!dataConfig().db) return { error: 'AI_DATA_DB 미설정 — 실데이터 조회가 꺼져 있음 (.env 설정 필요)' };
  let sql = String(body.sql || '').trim();
  let generated = false;
  if (!sql) {
    const catalog = buildCatalogContext();
    if (!catalog.ok) return { error: `카탈로그 조회 실패: ${catalog.error}` };
    try {
      const raw = await callOllamaAi([
        {
          role: 'system',
          content: '너는 PostgreSQL/PostGIS 조회 SQL 생성기다. 출력은 SQL 한 문장뿐 (코드펜스·설명 금지). SELECT/WITH만 허용. 아래 카탈로그에 없는 테이블/컬럼은 지어내지 않는다.',
        },
        { role: 'user', content: `카탈로그:\n${catalog.text}\n\n질문: ${clip(body.question, 500)}\n\nSQL 한 문장:` },
      ], 350, 0, AI_OLLAMA_MODEL);
      sql = String(raw || '').replace(/^```(?:sql)?/i, '').replace(/```$/, '').trim();
      generated = true;
    } catch (e) {
      return { error: `SQL 생성 실패 (로컬 모델): ${e.message || e}` };
    }
  }
  const result = runReadOnlyQuery({ sql });
  if (!result.ok) return { error: result.error, sql, generated };
  return {
    sql: result.sql,
    columns: result.columns,
    rows: result.rows.slice(0, 20),
    rowCount: result.rowCount,
    generated,
    honesty: result.honesty,
  };
}

function renderDataEvidence(evidence) {
  if (!evidence) return '';
  if (evidence.error) {
    return `[실데이터 조회 실패]\n사유: ${evidence.error}${evidence.sql ? `\n시도한 SQL: ${evidence.sql}` : ''}\n→ 수치를 추측하지 말고 조회가 실패했음을 알릴 것.\n`;
  }
  return [
    `[실데이터 — 방금 조회 (읽기 전용, ${evidence.rowCount}행${evidence.generated ? ', SQL은 로컬 모델 생성' : ', SQL은 학습자 작성'})]`,
    `SQL: ${evidence.sql}`,
    evidence.columns.join(' | '),
    ...evidence.rows.map((row) => row.join(' | ')),
    '→ 위 수치만 사실로 사용. 실행한 SQL을 근거로 설명할 것.',
    '',
  ].join('\n');
}

function buildAiPrompt(body, dataEvidence = null) {
  const problem = body.problem || {};
  const mode = Object.prototype.hasOwnProperty.call(AI_MODE_INSTRUCTIONS, body.mode)
    ? body.mode
    : 'hint';
  // P4 프롬프트 다이어트(2026-07-14, 감사 F13): 모드별 주입표 — 모드가 실제로 쓰는 컨텍스트만.
  // 표·근거는 scripts/lib/prompt-profile.js. hint/concept/teach엔 정답·채점 기준 미주입(은닉 부합).
  const { promptProfileFor } = require('./scripts/lib/prompt-profile');
  const profile = promptProfileFor(mode);
  const attemptCount = Math.max(1, Number(body.attemptCount || 1));
  const retrievedContext = AI_RETRIEVAL_CONTEXT ? retrieveContext(ROOT, body, { limit: 3 }) : [];
  const nvidiaSkillContext = AI_NVIDIA_SKILLS ? buildNvidiaSkillPromptContext(ROOT, body) : '';
  const tutorMode = LANGUAGE_TUTOR_MODES.has(mode);
  return [
    `요청 유형: ${mode}`,
    `요청 지침: ${AI_MODE_INSTRUCTIONS[mode]}`,
    // 튜터 모드에서는 attemptCount 코칭 문구("코드 조각" 은닉 사다리)가 첨삭·교습과 부정합 — 생략.
    tutorMode ? '' : `현재 문제/요청 반복 횟수 attemptCount: ${attemptCount}`,
    tutorMode
      ? ''
      : attemptCount >= 3
        ? '학생이 이 문제에서 여러 번 막혔습니다. 전체 정답은 금지하지만, 필요한 경우 1~3줄 이하의 작은 코드/식 조각은 허용됩니다.'
        : '학생이 아직 충분히 시도 중입니다. 코드 조각 없이 개념 이름, 다른 예시, 질문 중심으로 답하세요.',
    `학습자 질문: ${clip(body.question, 1600) || '(질문 없음)'}`,
    '',
    retrievedContext.length
      ? [
          '[로컬 검색 컨텍스트]',
          '아래 내용은 repo의 knowledge/에서 검색된 짧은 참고입니다. 그대로 복사하지 말고 학생용 힌트로 재구성하세요.',
          ...retrievedContext.slice(0, 3).map((item, i) => `${i + 1}. ${item.source}: ${clip(item.text, 700)}`),
          '',
        ].join('\n')
      : '',
    nvidiaSkillContext ? `[NVIDIA Skill Context]\n${clip(nvidiaSkillContext, 1800)}\n` : '',
    renderDataEvidence(dataEvidence),
    '[문제 맥락]',
    `세트: ${clip(problem.setTitle, 180)}`,
    `언어: ${clip(problem.lang, 40)}`,
    `난이도: ${clip(problem.level, 40)}`,
    `문제 ID: ${clip(problem.problemId, 80)}`,
    `문제: ${clip(problem.prompt, 1800)}`,
    profile.deTerms && problem.deTerms ? `독일어 보조 용어:\n${clip(problem.deTerms, 500)}` : '',
    profile.dePhrase && problem.dePhrase ? `독일어 핵심 표현:\n${clip(problem.dePhrase, 220)}` : '',
    profile.schemaNote && problem.schemaNote ? `스키마/메모:\n${clip(problem.schemaNote, 2200)}` : '',
    profile.starter && problem.starter ? `스타터 코드:\n${clip(problem.starter, 2200)}` : '',
    profile.hints && problem.hints ? `문제에 내장된 힌트:\n${clip(problem.hints, 1800)}` : '',
    profile.explanation && problem.explanation ? `문제 해설 참고(학생에게 그대로 복사 금지):\n${clip(problem.explanation, 1800)}` : '',
    profile.referenceSolution && problem.referenceSolution ? `내부 참조 정답(학생에게 그대로 노출 금지):\n${clip(problem.referenceSolution, 2600)}` : '',
    profile.graderSummary && problem.graderSummary ? `채점 기준 요약(학생에게 그대로 노출 금지):\n${clip(problem.graderSummary, 2200)}` : '',
    '',
    profile.currentCode ? '[학습자 현재 코드]' : '',
    profile.currentCode ? (clip(problem.currentCode, AI_CURRENT_CODE_MAX) || '(아직 작성한 코드 없음)') : '',
    '',
    profile.recentOutput && problem.recentOutput ? `[최근 실행/채점 출력]\n${clip(problem.recentOutput, 2600)}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

function appendAiAnswerLog(body, payload) {
  if (!AI_LOG_ENABLED) return;
  try {
    const problem = body.problem || {};
    fs.mkdirSync(EVAL_DIR, { recursive: true });
    const record = {
      ts: new Date().toISOString(),
      provider: payload.provider,
      model: payload.model,
      mode: body.mode || 'hint',
      question: compactText(redactSecrets(body.question, process.env), 700),
      problem: {
        setTitle: compactText(problem.setTitle, 140),
        lang: problem.lang || '',
        level: problem.level || '',
        problemId: problem.problemId || '',
      },
      retrievedContext: AI_RETRIEVAL_CONTEXT ? retrieveContext(ROOT, body, { limit: 5 }) : [],
      answer: compactText(redactSecrets(payload.answer, process.env), 3000),
      // 반응속도 계측 (2026-07-14): route 호출 소요·첫 토큰 지연·스트리밍 여부.
      // 값이 없으면 null — 추정치를 적지 않는다.
      latencyMs: Number.isFinite(payload.latencyMs) ? payload.latencyMs : null,
      ttftMs: Number.isFinite(payload.ttftMs) ? payload.ttftMs : null,
      streamed: !!payload.streamed,
    };
    fs.appendFileSync(path.join(EVAL_DIR, 'ai_answer_logs.jsonl'), `${JSON.stringify(record)}\n`, 'utf-8');
  } catch (e) {
    // Logging must never break the learning flow.
  }
}

function appendRouterLog(body, route, extra = {}) {
  if (!AI_ROUTER_LOG_ENABLED) return;
  try {
    const problem = (body && body.problem) || {};
    fs.mkdirSync(LOGS_DIR, { recursive: true });
    const record = {
      ts: new Date().toISOString(),
      event: extra.event || 'route',
      mode: (body && body.mode) || '',
      question: compactText(redactSecrets((body && (body.question || body.topic)) || '', process.env), 700),
      problemId: problem.problemId || '',
      provider: extra.provider || (route && route.provider) || '',
      model: extra.model || (route && route.model) || '',
      reason: route && route.reason,
      confidence: route && route.confidence,
      matchedKeywords: (route && route.matchedKeywords) || [],
      scores: (route && route.scores) || {},
      costScore: route && route.costScore,
      latencyScore: route && route.latencyScore,
      qualityScore: route && route.qualityScore,
      valueScore: route && route.valueScore,
      allowRemote: route && route.allowRemote,
      retrievalNeeded: route && route.retrievalNeeded,
      latencyMs: extra.latencyMs == null ? null : extra.latencyMs,
      ttftMs: extra.ttftMs == null ? null : extra.ttftMs,
      streamed: !!extra.streamed,
      tokens: extra.tokens == null ? null : extra.tokens,
      fallback: !!(extra.fallback || (route && route.fallback)),
      attemptedRoutes: extra.attemptedRoutes || [],
      error: extra.error ? compactText(redactSecrets(extra.error, process.env), 700) : '',
    };
    fs.appendFileSync(path.join(LOGS_DIR, 'router.jsonl'), `${JSON.stringify(record)}\n`, 'utf-8');
  } catch (e) {
    // Router logging must never block the trainer.
  }
}

function appendRouterFeedback(body) {
  try {
    fs.mkdirSync(LOGS_DIR, { recursive: true });
    const record = {
      ts: new Date().toISOString(),
      question: compactText(redactSecrets(body.question || '', process.env), 700),
      provider: compactText(body.provider || '', 80),
      model: compactText(body.model || '', 140),
      helpful: body.helpful === true ? true : body.helpful === false ? false : null,
      rating: Number.isFinite(Number(body.rating)) ? Number(body.rating) : null,
      reason: compactText(redactSecrets(body.reason || body.note || '', process.env), 900),
      routerIntent: body.routerIntent && typeof body.routerIntent === 'object' ? body.routerIntent : null,
    };
    fs.appendFileSync(path.join(LOGS_DIR, 'router_feedback.jsonl'), `${JSON.stringify(record)}\n`, 'utf-8');
    return true;
  } catch (e) {
    return false;
  }
}

function buildProblemSetPrompt(body) {
  const lang = SET_LANGS.has(body.lang) ? body.lang : 'python';
  const count = Math.min(12, Math.max(3, Number(body.count || 9)));
  const topic = clip(body.topic, 7000);
  return `
새 학습 문제세트 JSON 1개를 생성하세요.

출력은 JSON 객체 하나만 허용됩니다. Markdown 코드블록, 설명 문장, 주석을 절대 넣지 마세요.

요청:
- lang: ${lang}
- 문제 수: ${count}
- 주제/JD/상황:
${topic}

공통 JSON 규칙:
- 최상위 필드: id, lang, title, source, schema_note, problems
- id는 소문자 영문/숫자/하이픈만 사용
- problems는 q1부터 순서대로 생성
- level은 "기초", "심화", "현업"만 사용
- 기초/심화/현업이 최대한 고르게 섞이게 구성
- 각 문제에는 prompt, starter, grader, hints, explanation, faq를 포함
- starter는 학습자가 채울 빈칸이다: 뼈대 + placeholder만 담고 정답 코드를 미리 적지 않는다
  (starter를 그대로 실행해 정답이 나오면 위반 — 저장 시 기계 게이트가 거부한다)
- hints는 정답을 그대로 주지 말고 점진 힌트 2~3개
- faq는 [{"q":"...","a":"..."}] 배열
- 모든 문자열은 JSON 문자열로 escape

한국어/독일어 작성 규칙(토큰 절약):
- prompt, hints, explanation, faq의 본문은 한국어를 기본으로 작성
- 독일어 전체 번역은 금지. 독일 취업/실무에 유용한 용어와 짧은 표현만 보조로 추가
- 각 문제에 선택 필드 de_terms를 넣을 수 있음: 최대 3개 문자열, 예: ["Datenqualitätssicherung — 데이터 품질 보증", "Zellsperrung — 셀 억제"]
- 각 문제에 선택 필드 de_phrase를 넣을 수 있음: 독일어 면접/업무 표현 1문장, 90자 이내
- de_terms/de_phrase는 문제 해결에 필요한 정답 단서가 아니라 용어 학습 보조여야 함

독일 공공데이터/Open Data 주제를 다룰 때 반영할 실무 맥락:
- GovData, Open Data Hessen, kommunales piveau 포털, DCAT-AP.de 메타데이터, data.europa.eu harvesting
- 라이선스(CC BY, CC0, ODbL, DL-DE/BY), publisher, modified, distribution/accessURL/downloadURL, machine-readable format
- DSGVO/GDPR, §16 BStatG/statistische Geheimhaltung, Aggregation, Fallzahl < 3, Zellsperrung
- GDI-DE, Geoportal.de, Geodatenkatalog.de, INSPIRE, CRS/SRID, GeoJSON, PostGIS, MapLibre
- Datenqualitätssicherung: Pflichtfelder, Typen, Wertebereiche, Duplikate, FK/PK, Summenprüfung, Aktualität
- 데이터 파이프라인: ingest/raw/cache/clean/validate/analyze/publish/dashboard 단계를 문제 흐름에 녹일 것
- API 수집: pagination, rate limit, retry/backoff, incremental last_sync, idempotent upsert, dedup, schema drift를 다룰 수 있음
- PDF 자료/표 추출: digital PDF vs scanned OCR, table extraction, merged cells, footnotes, multi-page tables, 페이지/출처 보존, 수동 QA를 다룰 수 있음
- 데이터 정제: 독일식 decimal comma, semicolon CSV, UTF-8, 결측 토큰, leading zero ID, 타입 변환, 중복, 이상치, 참조무결성을 반영할 것
- Wiesbaden 맥락: Amt für Statistik und Stadtforschung/Amt 12, 26 Ortsbezirke, piveau, Open Data Hessen/GovData, VC Map/Mapbender/PostGIS를 업무 예시로 사용할 수 있음
- GENESIS/Destatis/Regionalstatistik: table/statistic code, Merkmale/Ausprägungen, Zeit/Raum 차원, quality flags, ffcsv/API export, fact/dim star schema를 문제화할 수 있음
- 독일어 면접 표현을 explanation/faq에 짧게 섞어도 좋음

언어별 규칙:
1. sql
- dialect: "sqlite" 포함
- seed_sql에 CREATE TABLE과 INSERT를 한 문자열로 포함
- 각 문제에 solution_sql 포함
- starter는 SELECT/FROM 뼈대 + placeholder("/* ??? */", "-- TODO", "____")만 포함.
  solution_sql과 동일하거나 완성된 쿼리를 starter에 적으면 위반
- grader는 {"type":"result_set","order_matters":true/false}
- SQLite에서 실행 가능한 문법만 사용

2. postgres
- seed_sql에 PostgreSQL CREATE TABLE과 INSERT를 한 문자열로 포함
- 각 문제에 solution_sql 포함
- starter는 SELECT/FROM 뼈대 + placeholder("/* ??? */", "-- TODO", "____")만 포함.
  solution_sql과 동일하거나 완성된 쿼리를 starter에 적으면 위반
- grader는 {"type":"result_set","order_matters":true/false}
- PGlite에서 실행 가능한 PostgreSQL 문법 사용, PostGIS 확장 금지

3. python
- 각 문제는 solve(...) 함수를 작성하게 만듦
- starter는 함수 시그니처와 목표 한 줄 주석과 "..."만 포함 (본문 정답 코드 금지)
- grader는 {"type":"io_cases","setup":"...","cases":[{"call":"solve(...)","expected":"..."}]}
- expected는 eval 가능한 Python 표현식
- pandas가 필요하면 setup에 "import pandas as pd" 포함
- 반환값은 list/dict/tuple/int/float/string 같은 비교 안정적인 값 권장

4. r
- 각 문제는 solve <- function(...) 형태
- starter는 함수 시그니처와 목표 한 줄 주석만 포함 (본문 정답 코드 금지)
- base R만 사용하도록 설계
- grader는 {"type":"io_cases","setup":"","cases":[{"call":"solve(...)","expected":"..."}]}
- expected는 R 표현식

반드시 lang=${lang}인 세트만 생성하세요.
`.trim();
}

function parseJsonFromText(text) {
  const raw = String(text || '').trim();
  try {
    return JSON.parse(raw);
  } catch (e) {
    // fall through
  }
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) return JSON.parse(fenced[1]);
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start >= 0 && end > start) return JSON.parse(raw.slice(start, end + 1));
  throw new Error(`${AI_PROVIDER_LABEL} 응답에서 JSON 객체를 찾지 못했습니다.`);
}

function normalizeGeneratedSetLevel(value) {
  const text = String(value || '').normalize('NFKC').trim();
  if (!text) return '';
  if (text === '기초' || text === '심화' || text === '현업') return text;
  const lower = text.toLowerCase();
  if (/^(basic|beginner|easy|fundamental|introductory|entry)$/i.test(lower)) return '기초';
  if (/^(intermediate|mid|medium|challenging|hard|deeper|advanced|improve)$/i.test(lower)) return '심화';
  if (/^(professional|real world|expert|enterprise|practical|business|industry)$/i.test(lower)) return '현업';
  if (/기초|초급|기본/.test(text)) return '기초';
  if (/심화|중급|고급|어려운/.test(text)) return '심화';
  if (/현업|실무|업무/.test(text)) return '현업';
  return '';
}

function normalizeGeneratedSet(set) {
  if (!set || typeof set !== 'object' || !Array.isArray(set.problems)) return;
  set.problems.forEach((p) => {
    if (p && typeof p === 'object' && p.level != null) {
      const normalized = normalizeGeneratedSetLevel(p.level);
      if (normalized) {
        p.level = normalized;
      }
    }
  });
}

function slugify(value, fallback) {
  const ascii = String(value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return ascii || fallback;
}

function uniqueSetId(base, manifest) {
  const used = new Set((manifest.sets || []).map((s) => s.id));
  let id = base;
  let n = 2;
  while (used.has(id)) {
    id = `${base}-${n}`;
    n += 1;
  }
  return id;
}

function langDir(lang) {
  return lang === 'postgres' ? 'postgres' : lang;
}

function validateGeneratedSet(set, lang) {
  if (!set || typeof set !== 'object' || Array.isArray(set)) {
    throw new Error('생성 결과가 JSON 객체가 아닙니다.');
  }
  if (set.lang !== lang) throw new Error(`생성된 lang이 요청과 다릅니다: ${set.lang || '(없음)'}`);
  if (!set.title || typeof set.title !== 'string') throw new Error('title이 없습니다.');
  if (!Array.isArray(set.problems) || !set.problems.length) throw new Error('problems가 비어 있습니다.');

  set.problems.forEach((p, i) => {
    if (!p || typeof p !== 'object') throw new Error(`q${i + 1} 문제 객체가 없습니다.`);
    if (p.de_terms != null) {
      const terms = Array.isArray(p.de_terms) ? p.de_terms : [p.de_terms];
      p.de_terms = terms
        .map((term) => String(term || '').trim())
        .filter(Boolean)
        .slice(0, 3);
      if (!p.de_terms.length) delete p.de_terms;
    }
    if (p.de_phrase != null) {
      p.de_phrase = String(p.de_phrase || '').trim().slice(0, 160);
      if (!p.de_phrase) delete p.de_phrase;
    }
    if (!['기초', '심화', '현업'].includes(p.level)) throw new Error(`${p.id || `q${i + 1}`} level이 잘못되었습니다.`);
    if (!p.prompt || !p.grader || !p.grader.type) throw new Error(`${p.id || `q${i + 1}`} 필수 필드가 없습니다.`);
    if ((lang === 'sql' || lang === 'postgres') && !p.solution_sql) {
      throw new Error(`${p.id || `q${i + 1}`} solution_sql이 없습니다.`);
    }
    if ((lang === 'python' || lang === 'r') && p.grader.type !== 'io_cases') {
      throw new Error(`${p.id || `q${i + 1}`} grader.type은 io_cases여야 합니다.`);
    }
    if ((lang === 'sql' || lang === 'postgres') && p.grader.type !== 'result_set') {
      throw new Error(`${p.id || `q${i + 1}`} grader.type은 result_set이어야 합니다.`);
    }
    // 스타터 유출 게이트 (b4e8f40 재발 방지): starter에 정답이 미리 적힌 세트는 저장 자체를 거부
    if (lang === 'sql' || lang === 'postgres') {
      const leak = checkStarterLeak(p.starter, p.solution_sql);
      if (!leak.ok) throw new Error(`${p.id || `q${i + 1}`} starter 정답 유출: ${leak.reason}`);
    } else {
      const stub = checkStubStarter(p.starter, p.grader);
      if (!stub.ok) throw new Error(`${p.id || `q${i + 1}`} starter 정답 유출: ${stub.reason}`);
    }
  });
}

function saveGeneratedSet(set, requestedLang) {
  const manifestPath = path.join(PROBLEMS, 'manifest.json');
  const manifest = readJson(manifestPath);
  const base = slugify(set.id || set.title, `ai-set-${new Date().toISOString().slice(0, 10)}`);
  const id = uniqueSetId(base, manifest);
  const dir = langDir(requestedLang);
  const relFile = `${dir}/${id}.json`;
  const absDir = path.join(PROBLEMS, dir);
  const absFile = path.join(PROBLEMS, relFile);

  set.id = id;
  set.lang = requestedLang;
  if (requestedLang === 'sql' && !set.dialect) set.dialect = 'sqlite';

  fs.mkdirSync(absDir, { recursive: true });
  fs.writeFileSync(absFile, JSON.stringify(set, null, 2) + '\n', 'utf-8');

  const entry = {
    id,
    lang: requestedLang,
    title: set.title,
    file: relFile,
    count: set.problems.length,
  };
  manifest.sets = manifest.sets || [];
  manifest.sets.push(entry);
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf-8');
  return entry;
}

function extractChatContent(data) {
  const choice = data && data.choices && data.choices[0];
  if (!choice) return '';
  if (choice.message && typeof choice.message.content === 'string') return choice.message.content;
  if (typeof choice.text === 'string') return choice.text;
  return '';
}

function lowerText(value) {
  return String(value || '')
    .normalize('NFKC')
    .toLowerCase();
}

function problemSearchText(body) {
  const problem = (body && body.problem) || {};
  return lowerText(
    [
      body && body.mode,
      body && body.question,
      problem.lang,
      problem.prompt,
      problem.schemaNote,
      problem.currentCode,
      problem.recentOutput,
    ]
      .filter(Boolean)
      .join('\n')
  );
}

function fetchWithTimeout(url, options, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  return fetch(url, { ...options, signal: controller.signal }).finally(() => clearTimeout(timer));
}

async function getOllamaStatus(force = false) {
  const now = Date.now();
  if (!force && now - OLLAMA_STATUS_CACHE.ts < 15000) return OLLAMA_STATUS_CACHE;
  try {
    const res = await fetchWithTimeout(`${AI_OLLAMA_BASE_URL}/api/tags`, {}, 2500);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const models = Array.isArray(data.models)
      ? data.models.map((m) => String(m.name || m.model || '')).filter(Boolean)
      : [];
    OLLAMA_STATUS_CACHE = { ts: now, available: true, models, error: '' };
  } catch (e) {
    OLLAMA_STATUS_CACHE = {
      ts: now,
      available: false,
      models: [],
      error: e && e.name === 'AbortError' ? 'timeout' : e.message || String(e),
    };
  }
  return OLLAMA_STATUS_CACHE;
}

function firstInstalled(models, preferred) {
  const list = Array.isArray(preferred) ? preferred : [preferred];
  for (const name of list.filter(Boolean)) {
    if (models.includes(name)) return name;
  }
  return '';
}

function routeDecisionForBody(body, purpose, localHintAvailable = false) {
  const problem = (body && body.problem) || {};
  return routeAiRequest({
    text: [
      body && body.question,
      problem.setTitle,
      problem.lang,
      problem.level,
      problem.prompt,
      problem.schemaNote,
      problem.recentOutput,
      purpose === 'generate-set' ? body && body.topic : '',
    ]
      .filter(Boolean)
      .join('\n'),
    problemId: problem.problemId || '',
    mode: purpose === 'generate-set' ? 'generate-set' : (body && body.mode) || 'hint',
    studentCode: problem.currentCode || (body && body.studentCode) || '',
    hasAttachment: !!((body && body.hasAttachment) || (body && body.attachmentName) || /pdf/i.test(String((body && body.mode) || ''))),
    localHintAvailable,
    provider: AI_PROVIDER,
    models: {
      qwen: AI_OLLAMA_MODEL,
      llama: AI_LLAMA_MODEL,
      nvidia: AI_MODEL,
    },
    learning: loadRouterLearning(),
  });
}

function classifyAiIntent(body, purpose, localHintAvailable = false) {
  const decision = routeDecisionForBody(body, purpose, localHintAvailable);
  const route =
    decision.provider === 'nvidia'
      ? 'remote'
      : decision.provider === 'ollama'
        ? 'ollama'
        : decision.provider;
  const localModel = /llama/i.test(decision.model)
    ? 'llama'
    : /qwen/i.test(decision.model)
      ? 'qwen'
      : decision.provider === 'nvidia'
        ? 'strong'
        : decision.provider;
  const intent =
    decision.provider === 'nvidia'
      ? 'domain-or-deep'
      : localModel === 'llama'
        ? 'language-or-explanation'
        : decision.provider === 'local'
          ? 'local-template'
          : 'code-or-data';
  return {
    intent,
    route,
    localModel,
    reason: decision.reason,
    confidence: decision.confidence,
    allowRemote: decision.allowRemote,
    retrievalNeeded: decision.retrievalNeeded,
    matchedKeywords: decision.matchedKeywords || [],
    scores: decision.scores || {},
    costScore: decision.costScore,
    latencyScore: decision.latencyScore,
    qualityScore: decision.qualityScore,
    valueScore: decision.valueScore,
    candidates: decision.candidates || [],
    fallback: decision.fallback,
    provider: decision.provider,
    model: decision.model,
  };
}

function pickOllamaModel(status, body, purpose, intent) {
  const models = status.models || [];
  // S6: per-mode 모델 정책 — 설정+설치된 경우만 오버라이드, 아니면 폴스루(원격-vs-로컬·헤지는 불변).
  // generate-set은 강모델 고정 경로라 제외한다.
  if (purpose !== 'generate-set') {
    const modeModel = modeModelFor(body && body.mode, AI_MODE_MODEL, models);
    if (modeModel) return modeModel;
  }
  const text = problemSearchText(body);
  const llama = firstInstalled(models, [
    AI_LLAMA_MODEL,
    ...models.filter((name) => /llama/i.test(name)),
  ]);
  const qwen = firstInstalled(models, [
    AI_OLLAMA_MODEL,
    ...models.filter((name) => /qwen/i.test(name)),
  ]);
  const strong = firstInstalled(models, [
    AI_OLLAMA_STRONG_MODEL,
    ...models.filter((name) => /7b|14b|32b/i.test(name)),
  ]);

  if (intent && intent.localModel === 'llama' && llama) return llama;
  if (intent && intent.localModel === 'qwen' && qwen) return qwen;
  if (intent && intent.localModel === 'strong' && strong) return strong;
  if (/llama|라마/i.test(text) && llama) return llama;
  if ((purpose === 'generate-set' || /딥|deep|복잡|strong|강하게/i.test(text)) && strong) return strong;
  return qwen || llama || strong || models[0] || AI_OLLAMA_MODEL;
}

function explicitRemoteRequested(body, purpose) {
  if (purpose === 'generate-set') return true;
  return /nvidia|엔비디아|nemotron|nim|원격|유료|api로|실제 ai|deep dive|딥다이브|심화 적용|깊게/i.test(problemSearchText(body));
}

function explicitLocalRequested(body) {
  return /무료|로컬|local|ollama|qwen|큐엔|큐웬|llama|라마/i.test(problemSearchText(body));
}

function remoteFirstFor(body, purpose, intent) {
  const mode = (body && body.mode) || 'hint';
  if (AI_ROUTER === 'remote') return true;
  if (AI_ROUTER === 'ollama' || AI_ROUTER === 'local') return false;
  if (intent && intent.route === 'remote') return true;
  if (intent && (intent.route === 'ollama' || intent.route === 'local')) return false;
  if (explicitLocalRequested(body)) return false;
  if (explicitRemoteRequested(body, purpose)) return true;
  if (AI_REMOTE_HELP_MODES.has(mode)) return true;
  if (AI_LOCAL_HELP_MODES.has(mode)) return false;
  return false;
}

async function callNvidiaApi(messages, maxTokens, temperature, apiKey) {
  const upstream = await fetchWithTimeout(`${AI_BASE_URL}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: AI_MODEL,
      messages,
      temperature,
      max_tokens: maxTokens,
      stream: false,
    }),
  }, AI_NVIDIA_TIMEOUT_MS);
  const raw = await upstream.text();
  let data = {};
  try {
    data = raw ? JSON.parse(raw) : {};
  } catch (e) {
    data = { raw };
  }
  return { response: upstream, data };
}

async function callAi(messages, maxTokens, temperature) {
  const apiKey = getAiApiKey();
  if (!apiKey) {
    const err = new Error('AI_API_KEY 또는 provider별 API 키가 설정되지 않았습니다. .env 또는 실행 환경에 API 키를 넣고 서버를 다시 시작하세요.');
    err.statusCode = 503;
    throw err;
  }

  let lastError;
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
    try {
      const { response, data } = await callNvidiaApi(messages, maxTokens, temperature, apiKey);

      if (response.ok) {
        return extractChatContent(data).trim();
      }

      const status = response.status;
      const msg =
        (data.error && (data.error.message || data.error)) ||
        data.message ||
        'API 오류';

      if (status === 401) {
        if (attempt < MAX_RETRIES) continue;
        const authErr = new Error('인증 오류가 지속되어 폴백으로 전환합니다.');
        authErr.statusCode = 401;
        authErr.fallback = true;
        throw authErr;
      }

      if (status >= 500) {
        if (attempt < MAX_RETRIES) {
          const delay = attempt === 0 ? 2000 : 4000;
          await new Promise((r) => setTimeout(r, delay));
          continue;
        }
        const err = new Error(String(msg));
        err.statusCode = 502;
        throw err;
      }

      if (status === 429) {
        if (attempt < MAX_RETRIES) {
          await new Promise((r) => setTimeout(r, 5000));
          continue;
        }
        const err = new Error(String(msg));
        err.statusCode = status;
        throw err;
      }

      const err = new Error(String(msg));
      err.statusCode = status;
      throw err;
    } catch (e) {
      lastError = e;
      if (e.name === 'AbortError') {
        if (attempt < MAX_RETRIES) {
          const delay = attempt === 0 ? 2000 : 4000;
          await new Promise((r) => setTimeout(r, delay));
          continue;
        }
        throw e;
      }
      throw e;
    }
  }

  throw lastError;
}

async function callOllamaAi(messages, maxTokens, temperature, model, extra = {}) {
  // 공용 헬퍼로 일원화 — keep_alive·think:false·스트리밍·<think> 정리를 chacha-ollama.js가
  // 한 곳에서 처리한다. 반환은 정제된 문자열(stripThinking 적용)로 기존 계약과 동일.
  // extra.onDelta/onFirstToken은 스트리밍·TTFT 계측용 순수 부수효과(반환 계약 불변).
  const { callOllamaChat } = require('./scripts/lib/chacha-ollama');
  return callOllamaChat(AI_OLLAMA_BASE_URL, messages, {
    model,
    maxTokens,
    temperature,
    timeoutMs: AI_OLLAMA_TIMEOUT_MS,
    keepAlive: AI_OLLAMA_KEEP_ALIVE,
    think: false,
    numCtx: extra.numCtx != null ? extra.numCtx : AI_OLLAMA_NUM_CTX, // S2: KV 창 명시(0/미설정→Ollama 기본)
    onDelta: extra.onDelta,
    onFirstToken: extra.onFirstToken,
    // P3: 클라이언트로 스트리밍 중일 때만 2단 타임아웃(첫 토큰 전 60s → 이후 idle+총상한).
    // 논스트림 JSON 경로는 기존 절대 타임아웃 계약을 유지한다(호출부가 명시하면 그 값 우선).
    idleTimeoutMs: extra.idleTimeoutMs != null ? extra.idleTimeoutMs : (extra.onDelta ? AI_OLLAMA_IDLE_TIMEOUT_MS : 0),
    totalTimeoutMs: extra.totalTimeoutMs != null ? extra.totalTimeoutMs : (extra.onDelta ? AI_OLLAMA_TOTAL_TIMEOUT_MS : 0),
    signal: extra.signal, // D2: 클라이언트 이탈 시 업스트림 생성 중단
  });
}

function withRemoteRetrievalContext(messages, body) {
  const safeMessages = sanitizeMessages(messages, process.env);
  if (!AI_RETRIEVAL_CONTEXT) return safeMessages;
  const userIndex = safeMessages.map((message) => message.role).lastIndexOf('user');
  if (userIndex < 0) return safeMessages;
  if (String(safeMessages[userIndex].content || '').includes('[로컬 검색 컨텍스트]')) return safeMessages;

  const snippets = retrieveContext(ROOT, body, { limit: 3 }).slice(0, 3);
  if (!snippets.length) return safeMessages;
  const block = [
    '[로컬 검색 컨텍스트]',
    'NVIDIA 호출 전 repo knowledge/local_hints.json, knowledge/de_terms.json, knowledge/wrong_patterns.json에서 찾은 짧은 참고입니다.',
    ...snippets.map((item, i) => `${i + 1}. ${item.source}: ${clip(redactSecrets(item.text, process.env), 700)}`),
  ].join('\n');

  return safeMessages.map((message, i) =>
    i === userIndex
      ? {
          ...message,
          content: `${message.content}\n\n${block}`,
        }
      : message
  );
}

async function aiRouteCandidates(body, purpose) {
  const remoteEnabled = !!getAiApiKey();
  const ollama = await getOllamaStatus();
  // data 모드는 실데이터 근거 경로 전용 — 힌트 템플릿이 라우팅 단계에서도 가로채지 않는다.
  const localHintAvailable = purpose !== 'generate-set' && String(body.mode || '').toLowerCase() !== 'data' && !!localAiHelp(body);
  const intent = classifyAiIntent(body, purpose, localHintAvailable);
  const ollamaModel = ollama.available ? pickOllamaModel(ollama, body, purpose, intent) : '';
  if (intent.provider === 'local') return [];
  const remoteRoute = remoteEnabled
    ? {
        kind: 'remote',
        provider: AI_PROVIDER,
        providerLabel: AI_PROVIDER_LABEL,
        model: AI_MODEL,
        intent,
      }
    : null;
  const ollamaRoute =
    ollama.available && ollamaModel
      ? {
          kind: 'ollama',
          provider: 'ollama',
          providerLabel: 'Ollama local',
          model: ollamaModel,
          intent,
        }
      : null;
  const remoteFirst = remoteFirstFor(body, purpose, intent);
  const ordered = remoteFirst ? [remoteRoute, ollamaRoute] : [ollamaRoute, remoteRoute];
  return ordered.filter(Boolean);
}

// D4 헤지 실행기 — 로컬을 먼저 돌리되, 첫 토큰이 hedgeMs 안에 없으면 원격을 병렬 시작.
// 커밋 규칙: 스트리밍(onToken) 중엔 로컬 첫 토큰 방출 순간 로컬이 커밋(이후 원격 도착분 무시,
// 로컬이 그 뒤 죽으면 접합 금지라 error로 종료). 논스트림에선 "먼저 완성한 쪽"이 이긴다.
async function callRoutedAiHedged({ messages, maxTokens, temperature, context, candidates, remoteIdx, hedgeMs, body, onToken }) {
  const localRoute = candidates[0];
  const remoteRoute = candidates[remoteIdx];
  const attempted = candidates.map((item) => `${item.kind}:${item.model}`);
  const localAbort = new AbortController();
  const onExternalAbort = () => localAbort.abort();
  if (context.signal) {
    if (context.signal.aborted) onExternalAbort();
    else context.signal.addEventListener('abort', onExternalAbort, { once: true });
  }
  const startedLocal = Date.now();
  let ttftMs = null;
  let emitted = false; // 클라이언트로 나간 로컬 delta가 있는가 (있으면 원격 접합 금지)
  let remoteCommitted = false; // 원격 커밋 후 늦게 도착하는 로컬 delta 차단 (역방향 접합 금지)
  let remoteStartedAt = 0;
  let remotePromise = null;
  const startRemote = () => {
    if (!remotePromise) {
      remoteStartedAt = Date.now();
      remotePromise = callAi(withRemoteRetrievalContext(messages, body), maxTokens, temperature);
      remotePromise.catch(() => { /* 결과는 race 루프가 소비 — 미소비 시 unhandled 방지 */ });
    }
    return remotePromise;
  };
  const localPromise = callOllamaAi(sanitizeMessages(messages, process.env), maxTokens, temperature, localRoute.model, {
    onFirstToken: (ts) => { ttftMs = ts - startedLocal; },
    onDelta: onToken
      ? (text) => {
          if (remoteCommitted) return; // 원격이 이미 이겼다 — 로컬 잔여 토큰은 버린다
          emitted = true;
          onToken(text, localRoute);
        }
      : undefined,
    signal: localAbort.signal,
  });
  localPromise.catch(() => { /* race 루프가 소비 */ });
  let hedgeTimer = null;
  const hedgeFired = new Promise((resolve) => {
    hedgeTimer = setTimeout(resolve, hedgeMs);
  });

  const tag = (promise, name) => promise.then((value) => ({ name, ok: true, value }), (e) => ({ name, ok: false, error: e }));
  const pending = new Map([
    ['local', tag(localPromise, 'local')],
    ['hedge', tag(hedgeFired, 'hedge')],
  ]);
  const finishLog = (route, ok, extraFields) => {
    appendRouterLog(body, route.intent, {
      event: ok ? 'route_success' : 'route_failed',
      provider: route.provider,
      model: route.model,
      attemptedRoutes: attempted,
      ...extraFields,
    });
  };
  const routedPayload = (route, answer, latencyMs, streamed) => ({
    ...route,
    route: route.kind,
    routerIntent: route.intent,
    answer,
    latencyMs,
    ttftMs: route.kind === 'ollama' ? ttftMs : null,
    streamed,
    attempted,
  });
  const errors = [];
  try {
    while (pending.size) {
      const outcome = await Promise.race(pending.values());
      pending.delete(outcome.name);
      if (outcome.name === 'hedge') {
        // 로컬이 아직 첫 토큰도 못 냈으면 원격 병렬 시작 (이미 커밋/방출됐으면 불필요).
        if (!ttftMs && !emitted && !remotePromise && getAiApiKey()) {
          pending.set('remote', tag(startRemote(), 'remote'));
        }
        continue;
      }
      if (outcome.name === 'local') {
        if (outcome.ok) {
          const latencyMs = Date.now() - startedLocal;
          finishLog(localRoute, true, { latencyMs, ttftMs, streamed: emitted, fallback: false });
          return routedPayload(localRoute, outcome.value, latencyMs, emitted);
        }
        finishLog(localRoute, false, { latencyMs: Date.now() - startedLocal, ttftMs, streamed: emitted, fallback: false, error: outcome.error.message || String(outcome.error) });
        errors.push(`${localRoute.kind}:${localRoute.model}: ${outcome.error.message || outcome.error}`);
        if (emitted) {
          // 부분 출력이 이미 클라이언트로 나갔다 — 원격과 접합 금지, 정직하게 실패로 끝낸다.
          outcome.error.streamedPartial = true;
          throw outcome.error;
        }
        // 로컬 실패 + 원격 미시작이면 지금이라도 시작 (기존 직렬 폴백과 동등, 단 즉시).
        if (!remotePromise && getAiApiKey()) pending.set('remote', tag(startRemote(), 'remote'));
        continue;
      }
      // outcome.name === 'remote'
      if (outcome.ok) {
        if (emitted) continue; // 로컬 delta가 이미 나감 — 원격 도착분 무시(접합 금지), 로컬을 계속 기다린다
        remoteCommitted = true; // 이 줄과 위 검사 사이에 await 없음 — 늦은 로컬 delta는 onDelta 가드가 차단
        const latencyMs = Date.now() - remoteStartedAt;
        finishLog(remoteRoute, true, { latencyMs, ttftMs: null, streamed: false, fallback: true });
        localAbort.abort(); // 진 쪽(로컬) 생성 중단 — GPU 반환
        return routedPayload(remoteRoute, outcome.value, latencyMs, false);
      }
      finishLog(remoteRoute, false, { latencyMs: Date.now() - remoteStartedAt, ttftMs: null, streamed: false, fallback: true, error: outcome.error.message || String(outcome.error) });
      errors.push(`${remoteRoute.kind}:${remoteRoute.model}: ${outcome.error.message || outcome.error}`);
    }
  } finally {
    clearTimeout(hedgeTimer);
    if (context.signal) context.signal.removeEventListener('abort', onExternalAbort);
  }
  const err = new Error(`모든 AI 경로 실패 — ${errors.join(' | ')}`);
  err.statusCode = 502;
  throw err;
}

async function callRoutedAi(messages, maxTokens, temperature, context = {}) {
  const body = context.body || {};
  const purpose = context.purpose || 'help';
  const onProgress = typeof context.onProgress === 'function' ? context.onProgress : null;
  // onToken(cleanText, route): 로컬 Ollama route의 정제 토큰을 도착 즉시 전달(스트리밍 응답용).
  // 원격 route에는 전달하지 않는다 — 원격은 논스트림 유지(재시도 루프와의 충돌 회피).
  const onToken = typeof context.onToken === 'function' ? context.onToken : null;
  const candidates = await aiRouteCandidates(body, purpose);
  const errors = [];

  if (!candidates.length) {
    const err = new Error('사용 가능한 AI route가 없습니다. Ollama를 실행하거나 .env에 원격 API 키를 설정하세요.');
    err.statusCode = 503;
    throw err;
  }

  // D4 헤지(2026-07-14, 감사 F14): 1순위가 로컬이고 원격 후보가 있으면, 로컬 첫 토큰이
  // hedgeAfterMs 안에 없을 때 원격을 병렬 선제 시작한다 — 실측 66~73s(로컬 60s 소진 후에야
  // 원격) 최악 케이스 제거. 먼저 낸 쪽을 커밋, 진 쪽 도착분은 무시(접합 금지).
  const hedgeMs = context.hedgeAfterMs != null ? Number(context.hedgeAfterMs) : AI_HEDGE_AFTER_MS;
  const remoteIdx = candidates.findIndex((c) => c.kind === 'remote');
  if (hedgeMs > 0 && candidates[0].kind === 'ollama' && remoteIdx > 0) {
    return callRoutedAiHedged({ messages, maxTokens, temperature, context, candidates, remoteIdx, hedgeMs, body, onToken });
  }

  for (let index = 0; index < candidates.length; index += 1) {
    const route = candidates[index];
    const started = Date.now();
    if (onProgress) {
      onProgress({
        stage: 'route_attempt',
        route: route.kind,
        provider: route.provider,
        providerLabel: route.providerLabel,
        model: route.model,
        attempt: index + 1,
        total: candidates.length,
        percent: Math.min(10 + Math.round((index / candidates.length) * 50), 60),
        message: `${route.providerLabel} 호출 중...`,
      });
    }
    let ttftMs = null;
    let emittedToClient = false;
    try {
      const routedMessages =
        route.kind === 'remote'
          ? withRemoteRetrievalContext(messages, body)
          : sanitizeMessages(messages, process.env);
      const answer =
        route.kind === 'ollama'
          ? await callOllamaAi(routedMessages, maxTokens, temperature, route.model, {
              // TTFT는 스트리밍 여부와 무관하게 항상 계측한다(원격은 논스트림이라 null 유지).
              onFirstToken: (ts) => { ttftMs = ts - started; },
              onDelta: onToken
                ? (text) => { emittedToClient = true; onToken(text, route); }
                : undefined,
              signal: context.signal, // D2: 클라이언트 이탈 시 생성 중단
            })
          : await callAi(routedMessages, maxTokens, temperature);
      appendRouterLog(body, route.intent, {
        event: 'route_success',
        provider: route.provider,
        model: route.model,
        latencyMs: Date.now() - started,
        ttftMs,
        streamed: emittedToClient,
        fallback: route !== candidates[0],
        attemptedRoutes: candidates.map((item) => `${item.kind}:${item.model}`),
      });
      if (onProgress) {
        onProgress({
          stage: 'route_success',
          route: route.kind,
          provider: route.provider,
          providerLabel: route.providerLabel,
          model: route.model,
          percent: 80,
          message: `${route.providerLabel} 응답 수신 완료`,
        });
      }
      return {
        ...route,
        route: route.kind,
        routerIntent: route.intent,
        answer,
        latencyMs: Date.now() - started,
        ttftMs,
        streamed: emittedToClient,
        attempted: candidates.map((item) => `${item.kind}:${item.model}`),
      };
    } catch (e) {
      appendRouterLog(body, route.intent, {
        event: 'route_failed',
        provider: route.provider,
        model: route.model,
        latencyMs: Date.now() - started,
        ttftMs,
        streamed: emittedToClient,
        fallback: route !== candidates[0],
        attemptedRoutes: candidates.map((item) => `${item.kind}:${item.model}`),
        error: e.message || String(e),
      });
      if (onProgress) {
        onProgress({
          stage: 'route_failed',
          route: route.kind,
          provider: route.provider,
          providerLabel: route.providerLabel,
          model: route.model,
          percent: Math.min(80, 15 + Math.round(((index + 1) / candidates.length) * 40)),
          message: `${route.providerLabel} 오류: ${e.message || String(e)}`,
        });
      }
      errors.push(`${route.kind}:${route.model}: ${e.message || String(e)}`);
      if (emittedToClient) {
        // 부분 출력이 이미 클라이언트로 나갔다 — 다른 모델로 폴백하면 두 모델의 출력이
        // 접합되므로 여기서 중단하고 상위(serveAiHelp)가 error 이벤트로 정직하게 끝낸다.
        e.streamedPartial = true;
        throw e;
      }
    }
  }

  const err = new Error(`모든 AI route가 실패했습니다. ${errors.join(' | ')}`);
  err.statusCode = 502;
  throw err;
}

async function sendGenerateSetEvent(streamId, eventType, payload) {
  const stream = GENERATE_SET_SSE_STREAMS.get(streamId);
  if (!stream || !stream.res || stream.req.destroyed) return;
  try {
    stream.res.write(`event: ${eventType}\n`);
    stream.res.write(`data: ${JSON.stringify(payload)}\n\n`);
  } catch (e) {
    // ignore write errors from closed clients
  }
}

function closeGenerateSetEventStream(streamId) {
  const stream = GENERATE_SET_SSE_STREAMS.get(streamId);
  if (!stream) return;
  try {
    stream.res.end();
  } catch (e) {
    /* ignore */
  }
  GENERATE_SET_SSE_STREAMS.delete(streamId);
}

async function serveAiStatus(res) {
  const upstreamEnabled = !!getAiApiKey();
  const ollama = await getOllamaStatus();
  const knowledge = loadKnowledge(ROOT);
  const nvidiaSkills = AI_NVIDIA_SKILLS ? summarizeSkills(discoverNvidiaSkills(ROOT)) : null;
  const routerModel = [
    `router:${AI_ROUTER}`,
    ollama.available ? `ollama:${pickOllamaModel(ollama, { question: '' }, 'help')}` : 'ollama:off',
    upstreamEnabled ? `remote:${AI_MODEL}` : 'remote:off',
  ].join(' · ');
  sendJson(res, 200, {
    provider: AI_PROVIDER,
    providerLabel: AI_PROVIDER_LABEL,
    coachName: AI_COACH_NAME,
    profile: AI_PROFILE,
    deAssist: AI_DE_ASSIST,
    freeFirst: AI_FREE_FIRST,
    localFallback: AI_LOCAL_FALLBACK,
    cacheEnabled: AI_CACHE_ENABLED,
    cacheSize: AI_HELP_CACHE.size,
    retrievalContext: AI_RETRIEVAL_CONTEXT,
    nvidiaSkillsEnabled: AI_NVIDIA_SKILLS,
    nvidiaSkills,
    aiLogEnabled: AI_LOG_ENABLED,
    routerLogEnabled: AI_ROUTER_LOG_ENABLED,
    routerLearningEnabled: AI_ROUTER_LEARNING,
    persona: (() => {
      const persona = loadCoachPersona();
      return {
        enabled: !!AI_PERSONA_FILE,
        file: AI_PERSONA_FILE,
        loaded: !!(persona && persona.personaKo),
        name: persona ? persona.name || '' : '',
        generatedAt: persona ? persona.generatedAt || '' : '',
      };
    })(),
    localHintCount: Object.keys(knowledge.localHints || {}).length,
    nvidia: {
      timeoutMs: AI_NVIDIA_TIMEOUT_MS,
      maxRetries: MAX_RETRIES,
    },
    router: {
      mode: AI_ROUTER,
      localHelpModes: Array.from(AI_LOCAL_HELP_MODES),
      remoteHelpModes: Array.from(AI_REMOTE_HELP_MODES),
      ollama: {
        available: ollama.available,
        baseUrl: AI_OLLAMA_BASE_URL,
        models: ollama.models,
        defaultModel: AI_OLLAMA_MODEL,
        strongModel: AI_OLLAMA_STRONG_MODEL,
        llamaModel: AI_LLAMA_MODEL,
        error: ollama.error,
      },
      remote: {
        enabled: upstreamEnabled,
        allowRemote: AI_ALLOW_REMOTE,
        provider: AI_PROVIDER,
        providerLabel: AI_PROVIDER_LABEL,
        model: AI_MODEL,
        baseUrl: AI_BASE_URL,
      },
    },
    upstreamEnabled,
    enabled: upstreamEnabled || AI_LOCAL_FALLBACK || ollama.available,
    model: routerModel,
    baseUrl: AI_BASE_URL,
  });
}

function serveAiSkills(res) {
  const skills = AI_NVIDIA_SKILLS ? discoverNvidiaSkills(ROOT) : [];
  sendJson(res, 200, {
    enabled: AI_NVIDIA_SKILLS,
    summary: summarizeSkills(skills),
    skills,
  });
}

async function serveAiOffice(req, res) {
  // 웹 UI 연결점: Office/디자인 문서 생성. 로직은 scripts/lib/office-pipeline.js에 있다.
  if (req.method !== 'POST') {
    res.writeHead(405, { 'Content-Type': TYPES['.json'], Allow: 'POST' });
    res.end(JSON.stringify({ error: 'method not allowed' }));
    return;
  }
  let body;
  try {
    body = await readRequestJson(req, AI_REQUEST_MAX_BYTES);
  } catch (e) {
    return sendJson(res, e.statusCode || 400, { error: e.message || 'request parse failed' });
  }
  const request = String(body.request || '').trim();
  if (!request) {
    return sendJson(res, 400, { error: 'request 필드가 필요합니다. 예: {"request":"주간 보고서 만들어줘"}' });
  }
  try {
    const { runOfficePipeline } = require('./scripts/lib/office-pipeline');
    const result = await runOfficePipeline({
      root: ROOT,
      request,
      type: body.type || null,
      lang: body.lang || null,
      model: body.model || undefined,
    });
    if (!result.ok) {
      return sendJson(res, 422, { error: 'office pipeline failed', ...result });
    }
    return sendJson(res, 200, {
      ...result,
      outputPath: path.relative(ROOT, result.outputPath),
      specPath: path.relative(ROOT, result.specPath),
      downloadUrl: officeFileUrl(result.outputPath),
      specDownloadUrl: officeFileUrl(result.specPath),
    });
  } catch (e) {
    return sendJson(res, e.statusCode || 502, { error: e.message || String(e) });
  }
}

// out/office 아래의 생성 파일을 다운로드 URL로 바꾼다 (경로는 forward-slash + URL 인코딩).
// 이 URL은 serveAiOfficeFile이 out/office 밖을 거부하는 가드로 되받는다.
const OFFICE_OUT_DIR = path.join(ROOT, 'out', 'office');
function officeFileUrl(absPath) {
  if (!absPath) return null;
  const rel = path.relative(OFFICE_OUT_DIR, absPath);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return null;
  return '/api/ai/office/file?path=' + encodeURIComponent(rel.split(path.sep).join('/'));
}

const OFFICE_DL_TYPES = {
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.pdf': 'application/pdf',
  '.html': 'text/html; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
};

// 브라우저가 안전하게 인라인 렌더할 수 있는 타입만 inline 허용 — 그 외는 항상 attachment.
const OFFICE_INLINE_EXTS = new Set(['.pdf', '.html', '.json']);

// 생성된 오피스 문서/스펙을 브라우저로 내려준다. out/office 밖은 거부 (path-traversal 가드).
// ?inline=1 — pdf/html/json만 Content-Disposition: inline (미리보기 iframe용, 2026-07-14).
// ?name=<이름> — 다운로드 파일명 오버라이드 (스펙 title 기반 — 확장자가 실제 파일과 같을 때만).
function serveAiOfficeFile(req, res) {
  if (req.method !== 'GET') {
    res.writeHead(405, { 'Content-Type': TYPES['.json'], Allow: 'GET' });
    return res.end(JSON.stringify({ error: 'method not allowed' }));
  }
  const query = new URL(req.url, 'http://localhost').searchParams;
  const relRaw = String(query.get('path') || '');
  if (!relRaw) return sendJson(res, 400, { error: 'path 쿼리가 필요합니다.' });
  const base = path.resolve(OFFICE_OUT_DIR);
  const file = path.resolve(OFFICE_OUT_DIR, relRaw);
  if (file !== base && !file.startsWith(base + path.sep)) {
    return sendJson(res, 403, { error: 'forbidden' });
  }
  fs.readFile(file, (err, data) => {
    if (err) return sendJson(res, 404, { error: 'not found' });
    const ext = path.extname(file).toLowerCase();
    let name = path.basename(file);
    const nameRaw = String(query.get('name') || '').trim();
    if (nameRaw) {
      const safe = nameRaw.replace(/[^\w가-힣 .()\-]+/g, '-').slice(0, 80);
      // 확장자 위장 금지 — 요청 이름의 확장자가 실제 파일과 다르면 무시한다.
      if (safe && path.extname(safe).toLowerCase() === ext) name = safe;
    }
    const inline = query.get('inline') === '1' && OFFICE_INLINE_EXTS.has(ext);
    res.writeHead(200, {
      'Content-Type': OFFICE_DL_TYPES[ext] || 'application/octet-stream',
      'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(name)}`,
      'Content-Length': data.length,
    });
    res.end(data);
  });
}

// 생성 파일 라이브러리 (📁보관함) — out/office 아래 목록. 경로 입력이 없어 traversal 면이 없다.
function serveAiOfficeFiles(req, res) {
  if (req.method !== 'GET') {
    res.writeHead(405, { 'Content-Type': TYPES['.json'], Allow: 'GET' });
    return res.end(JSON.stringify({ error: 'method not allowed' }));
  }
  const limit = Math.min(500, Math.max(1, Number(new URL(req.url, 'http://localhost').searchParams.get('limit')) || 100));
  const KIND_BY_EXT = { '.docx': 'docx', '.xlsx': 'xlsx', '.pptx': 'pptx', '.pdf': 'pdf', '.html': 'html' };
  const files = [];
  const walk = (dir, depth) => {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (depth < 2) walk(full, depth + 1);
        continue;
      }
      let stat;
      try { stat = fs.statSync(full); } catch { continue; }
      const ext = path.extname(entry.name).toLowerCase();
      const isSpec = entry.name.endsWith('.spec.json');
      const isQa = entry.name.endsWith('.qa.json');
      files.push({
        name: entry.name,
        relPath: path.relative(OFFICE_OUT_DIR, full).split(path.sep).join('/'),
        ext,
        kind: isSpec ? 'spec' : (isQa ? 'qa' : (KIND_BY_EXT[ext] || 'other')),
        size: stat.size,
        mtimeMs: Math.round(stat.mtimeMs),
        downloadUrl: officeFileUrl(full),
        inlineUrl: OFFICE_INLINE_EXTS.has(ext) ? `${officeFileUrl(full)}&inline=1` : null,
      });
    }
  };
  walk(OFFICE_OUT_DIR, 0);
  files.sort((a, b) => b.mtimeMs - a.mtimeMs);
  const sliced = files.slice(0, limit);
  // 이웃 스펙(<base>.spec.json)의 title을 실어 UI가 "스펙 열기"·의미 있는 다운로드명을 만들게 한다.
  const byRel = new Map(files.map((f) => [f.relPath, f]));
  for (const f of sliced) {
    if (f.kind === 'spec' || f.kind === 'qa') continue;
    const specRel = f.relPath.replace(/\.[^.]+$/, '.spec.json');
    if (!byRel.has(specRel)) continue;
    f.specRelPath = specRel;
    try {
      const raw = fs.readFileSync(path.join(OFFICE_OUT_DIR, specRel), 'utf-8');
      const title = JSON.parse(raw).title;
      if (title) f.title = String(title).slice(0, 120);
    } catch { /* title 없이도 목록은 유효 */ }
  }
  return sendJson(res, 200, { ok: true, total: files.length, files: sliced });
}

// 스펙 → 미리보기 HTML (파일 안 씀 — 에디터 라이브 미리보기·컴포저 중간 미리보기용).
async function serveAiOfficePreview(req, res) {
  if (req.method !== 'POST') {
    res.writeHead(405, { 'Content-Type': TYPES['.json'], Allow: 'POST' });
    return res.end(JSON.stringify({ error: 'method not allowed' }));
  }
  let body;
  try {
    body = await readRequestJson(req, AI_REQUEST_MAX_BYTES);
  } catch (e) {
    return sendJson(res, e.statusCode || 400, { error: e.message || 'request parse failed' });
  }
  const spec = body && body.spec;
  const type = String(body.type || (spec && spec.type) || '').trim();
  if (!spec || typeof spec !== 'object') return sendJson(res, 400, { error: 'spec(객체)가 필요합니다.' });
  const { validateSpec, renderPreviewHtml } = require('./scripts/lib/office-pipeline');
  const errors = validateSpec(type, spec);
  if (errors.length) return sendJson(res, 422, { error: 'spec invalid', errors });
  return sendJson(res, 200, { ok: true, docType: type, previewHtml: renderPreviewHtml(type, spec) });
}

// 편집된(또는 예시) 스펙을 모델 호출 없이 빌드한다 — 오피스 탭의 '▶ Bauen'·'Beispiel bauen'.
async function serveAiOfficeBuild(req, res) {
  if (req.method !== 'POST') {
    res.writeHead(405, { 'Content-Type': TYPES['.json'], Allow: 'POST' });
    return res.end(JSON.stringify({ error: 'method not allowed' }));
  }
  let body;
  try {
    body = await readRequestJson(req, AI_REQUEST_MAX_BYTES);
  } catch (e) {
    return sendJson(res, e.statusCode || 400, { error: e.message || 'request parse failed' });
  }
  const spec = body && body.spec;
  const type = String(body.type || (spec && spec.type) || '').trim();
  if (!spec || typeof spec !== 'object') {
    return sendJson(res, 400, { error: 'spec(객체)가 필요합니다.' });
  }
  try {
    const { buildFromSpec } = require('./scripts/lib/office-pipeline');
    const result = buildFromSpec({ root: ROOT, type, spec });
    if (!result.ok) {
      return sendJson(res, 422, { error: 'spec build failed', ...result });
    }
    return sendJson(res, 200, {
      ...result,
      outputPath: path.relative(ROOT, result.outputPath),
      specPath: path.relative(ROOT, result.specPath),
      downloadUrl: officeFileUrl(result.outputPath),
      specDownloadUrl: officeFileUrl(result.specPath),
    });
  } catch (e) {
    return sendJson(res, e.statusCode || 502, { error: e.message || String(e) });
  }
}

// 번들된 예시 스펙(모델 없이 '어떻게 생겼나' 확인용)을 반환한다 — 'Beispiel bauen'의 재료.
function serveAiOfficeExample(req, res) {
  const type = String(new URL(req.url, 'http://localhost').searchParams.get('type') || '').trim();
  const allowed = ['docx', 'xlsx', 'pptx', 'pdf', 'design'];
  if (!allowed.includes(type)) {
    return sendJson(res, 400, { error: `type은 ${allowed.join('|')} 중 하나여야 합니다.` });
  }
  const file = path.join(ROOT, 'scripts', 'office', 'examples', `${type}.spec.json`);
  fs.readFile(file, 'utf-8', (err, raw) => {
    if (err) return sendJson(res, 404, { error: 'example not found' });
    let spec;
    try { spec = JSON.parse(raw); } catch (e) { return sendJson(res, 500, { error: 'example invalid json' }); }
    const { renderPreviewHtml } = require('./scripts/lib/office-pipeline');
    return sendJson(res, 200, { type, spec, previewHtml: renderPreviewHtml(type, spec) });
  });
}

// 업로드된 PDF를 서버에서 추출·자가검증한다 (office-pdf-extract 스킬을 HTTP로 노출).
// 오피스 탭 '파일 올리기' → base64 PDF → extract_pdf_data.py --auto → QA JSON.
const OFFICE_UPLOAD_MAX_BYTES = 24 * 1024 * 1024; // base64 팽창 감안 (원본 ~17MB까지)
async function serveAiOfficeExtract(req, res) {
  if (req.method !== 'POST') {
    res.writeHead(405, { 'Content-Type': TYPES['.json'], Allow: 'POST' });
    return res.end(JSON.stringify({ error: 'method not allowed' }));
  }
  let body;
  try {
    body = await readRequestJson(req, OFFICE_UPLOAD_MAX_BYTES);
  } catch (e) {
    return sendJson(res, e.statusCode || 400, { error: e.message || 'request parse failed' });
  }
  const dataBase64 = String(body.dataBase64 || '').replace(/^data:[^,]*,/, '');
  if (!dataBase64) {
    return sendJson(res, 400, { error: 'dataBase64(PDF의 base64) 필드가 필요합니다.' });
  }
  let buf;
  try {
    buf = Buffer.from(dataBase64, 'base64');
  } catch (e) {
    return sendJson(res, 400, { error: 'base64 디코딩 실패' });
  }
  if (!buf.length) return sendJson(res, 400, { error: '빈 파일' });
  if (buf.slice(0, 5).toString('latin1') !== '%PDF-') {
    return sendJson(res, 415, { error: 'PDF 파일만 지원합니다 (%PDF 헤더 없음).' });
  }
  const extractDir = path.join(OFFICE_OUT_DIR, 'extract');
  fs.mkdirSync(extractDir, { recursive: true });
  const base = String(body.filename || 'upload').replace(/[^\w가-힣.-]+/g, '-').replace(/\.pdf$/i, '').slice(0, 60) || 'upload';
  const pdfPath = path.join(extractDir, `${base}.pdf`);
  try {
    fs.writeFileSync(pdfPath, buf);
    const { spawnSync } = require('node:child_process');
    const { venvPython } = require('./scripts/lib/python-bin');
    const py = venvPython(ROOT);
    const proc = spawnSync(
      py,
      [path.join(ROOT, 'scripts', 'office', 'extract_pdf_data.py'), pdfPath, '--auto', '--format', 'json'],
      { encoding: 'utf-8', timeout: 120000, maxBuffer: 32 * 1024 * 1024 }
    );
    if (proc.error) {
      return sendJson(res, 502, { error: `추출기 실행 실패: ${proc.error.message}` });
    }
    let qa;
    try {
      qa = JSON.parse(proc.stdout);
    } catch (e) {
      return sendJson(res, 502, { error: `추출기 출력 파싱 실패 (exit ${proc.status}): ${String(proc.stderr || '').slice(0, 300)}` });
    }
    // 2026-07-14(Chacha Office 상용화): QA JSON을 파일로도 남겨 컨버터(compose/convert)가
    // qaPath로 재사용하게 하고(300KB 마크다운 재업로드 방지), 응답에 미리보기 블록을 싣는다.
    let qaPath = null;
    let qaDownloadUrl = null;
    let preview = null;
    if (qa && qa.ok !== false) {
      try {
        const qaFile = path.join(extractDir, `${base}.qa.json`);
        fs.writeFileSync(qaFile, `${JSON.stringify(qa, null, 2)}\n`, 'utf-8');
        qaPath = path.relative(OFFICE_OUT_DIR, qaFile).split(path.sep).join('/');
        qaDownloadUrl = officeFileUrl(qaFile);
      } catch { /* 저장 실패해도 추출 응답은 유효 */ }
      try {
        const { parseGfmTables, extractToXlsxSpec } = require('./scripts/lib/office-compose');
        const { renderPreviewHtml } = require('./scripts/lib/office-pipeline');
        const md = String(qa.markdown || '');
        const { tables } = parseGfmTables(md);
        const excerpt = md.replace(/\r/g, '').split('\n').filter((l) => l.trim()).slice(0, 24).join('\n');
        let tablesPreviewHtml = null;
        if (tables.length) {
          const conv = extractToXlsxSpec(qa, { tables: tables.slice(0, 20).map((t, i) => i), title: `${base} 추출 표` });
          if (conv.ok) tablesPreviewHtml = renderPreviewHtml('xlsx', conv.spec);
        }
        preview = { textExcerpt: excerpt.slice(0, 1600), tableCount: tables.length, tablesPreviewHtml };
      } catch { /* 미리보기는 부가 기능 — 실패해도 추출 자체는 성공 */ }
    }
    return sendJson(res, qa && qa.ok !== false ? 200 : 422, { ...qa, filename: `${base}.pdf`, qaPath, qaDownloadUrl, preview });
  } catch (e) {
    return sendJson(res, e.statusCode || 502, { error: e.message || String(e) });
  }
}

// 결정적 변환기 (모델콜 0) — 추출/리서치/데이터 산출물을 오피스 스펙으로 (Chacha Office 컴포저).
// qa.markdown(≤300KB) 왕복을 위해 자체 한도 2MB — AI_REQUEST_MAX_BYTES(64KB)로는 부족하다.
const OFFICE_CONVERT_MAX_BYTES = 2 * 1024 * 1024;
async function serveAiOfficeConvert(req, res) {
  if (req.method !== 'POST') {
    res.writeHead(405, { 'Content-Type': TYPES['.json'], Allow: 'POST' });
    return res.end(JSON.stringify({ error: 'method not allowed' }));
  }
  let body;
  try {
    body = await readRequestJson(req, OFFICE_CONVERT_MAX_BYTES);
  } catch (e) {
    return sendJson(res, e.statusCode || 400, { error: e.message || 'request parse failed' });
  }
  const from = String(body.from || '').trim();
  const to = String(body.to || '').trim();
  const options = (body.options && typeof body.options === 'object') ? body.options : {};
  const compose = require('./scripts/lib/office-compose');
  const { renderPreviewHtml, validateSpec } = require('./scripts/lib/office-pipeline');
  try {
    let converted;
    if (from === 'extract') {
      let qa = body.qa;
      if (!qa && body.qaPath) {
        // extract가 저장한 QA JSON을 경로로 읽는다 — file 핸들러와 같은 out/office 가드.
        const baseDir = path.resolve(OFFICE_OUT_DIR);
        const file = path.resolve(OFFICE_OUT_DIR, String(body.qaPath));
        if (file !== baseDir && !file.startsWith(baseDir + path.sep)) return sendJson(res, 403, { error: 'forbidden' });
        try {
          qa = JSON.parse(fs.readFileSync(file, 'utf-8'));
        } catch (e) {
          return sendJson(res, 404, { error: `qaPath를 읽지 못했습니다: ${String(e.message || e).slice(0, 120)}` });
        }
      }
      if (!qa) return sendJson(res, 400, { error: 'qa(추출 결과 JSON) 또는 qaPath가 필요합니다.' });
      if (to && to !== 'xlsx') return sendJson(res, 400, { error: 'extract 소스는 to:"xlsx"만 지원합니다.' });
      converted = compose.extractToXlsxSpec(qa, options);
    } else if (from === 'research') {
      const report = body.report;
      if (!report || (!report.reportKo && typeof report !== 'string')) {
        return sendJson(res, 400, { error: 'report({reportKo, sources?, question?}) 필드가 필요합니다.' });
      }
      const meta = { question: report.question, sources: report.sources };
      if (to === 'preview') {
        const html = compose.researchPreviewHtml(report, meta);
        if (!html) return sendJson(res, 422, { error: 'convert failed', errors: ['리포트 본문이 비어 있습니다.'] });
        return sendJson(res, 200, { ok: true, from, to, previewHtml: html });
      }
      if (to === 'pptx') converted = compose.researchToPptxSpec(report, meta, options);
      else if (to === 'docx' || !to) converted = compose.researchToDocxSpec(report, meta);
      else return sendJson(res, 400, { error: 'research 소스는 to:"docx"|"pptx"|"preview"만 지원합니다.' });
    } else if (from === 'data') {
      if (to && to !== 'xlsx') return sendJson(res, 400, { error: 'data 소스는 to:"xlsx"만 지원합니다.' });
      converted = compose.rowsToXlsxSpec(body.result || {}, options);
    } else {
      return sendJson(res, 400, { error: 'from은 extract|research|data 중 하나여야 합니다.' });
    }
    if (!converted.ok) return sendJson(res, 422, { error: 'convert failed', errors: converted.errors || ['변환 실패'] });
    const docType = converted.spec.type;
    const specErrors = validateSpec(docType, converted.spec);
    if (specErrors.length) return sendJson(res, 422, { error: 'converted spec invalid', errors: specErrors });
    return sendJson(res, 200, {
      ok: true,
      from,
      docType,
      spec: converted.spec,
      previewHtml: renderPreviewHtml(docType, converted.spec),
      warnings: converted.warnings || [],
    });
  } catch (e) {
    return sendJson(res, e.statusCode || 502, { error: e.message || String(e) });
  }
}

// 문서(스펙) 통째 번역 — 사람이 읽는 문자열만 수집해 배치 번역 후 재조립. 파일은 안 만든다
// (클라가 미리보기 확인 후 기존 /api/ai/office/build로 체인). 모델 경로는 번역 탭과 동일
// (callOfficeText: 로컬 우선→NIM) — 실패는 정직하게 502/503으로 전파.
async function serveAiOfficeTranslateSpec(req, res) {
  if (req.method !== 'POST') {
    res.writeHead(405, { 'Content-Type': TYPES['.json'], Allow: 'POST' });
    return res.end(JSON.stringify({ error: 'method not allowed' }));
  }
  let body;
  try {
    body = await readRequestJson(req, AI_REQUEST_MAX_BYTES);
  } catch (e) {
    return sendJson(res, e.statusCode || 400, { error: e.message || 'request parse failed' });
  }
  const spec = body && body.spec;
  const docType = String(body.type || (spec && spec.type) || '').trim();
  const to = TRANSLATE_LANG_LABELS[String(body.to || '').trim()] ? String(body.to).trim() : null;
  if (!spec || typeof spec !== 'object') return sendJson(res, 400, { error: 'spec(객체)가 필요합니다.' });
  if (!to) return sendJson(res, 400, { error: `to는 ${Object.keys(TRANSLATE_LANG_LABELS).join('|')} 중 하나여야 합니다.` });
  const { validateSpec, renderPreviewHtml } = require('./scripts/lib/office-pipeline');
  const preErrors = validateSpec(docType, spec);
  if (preErrors.length) return sendJson(res, 422, { error: 'spec invalid', errors: preErrors });
  const { translateSpec } = require('./scripts/lib/office-compose');
  const toLabel = TRANSLATE_LANG_LABELS[to];
  // 배치 프로토콜: 번호 배열 in → 같은 길이 JSON 배열 out. 검증 가능한 계약이라 파싱 실패를
  // office-compose가 감지해 재시도/개별 폴백한다 (조용한 손상 금지).
  const translateBatch = async (texts) => {
    const messages = [
      {
        role: 'system',
        content: `You are a translation engine. Translate each string in the JSON array to ${toLabel}. `
          + 'Return ONLY a JSON array of the same length, same order. Preserve numbers, code, URLs, placeholders and formatting inside strings. No commentary.',
      },
      { role: 'user', content: JSON.stringify(texts) },
    ];
    const result = await callOfficeText(messages, AI_TRANSLATE_MAX_TOKENS, 0.1, 'office-translate-spec');
    const raw = String(result.answer || '').trim();
    const start = raw.indexOf('[');
    const end = raw.lastIndexOf(']');
    if (start < 0 || end <= start) throw new Error('번역 응답에서 JSON 배열을 찾지 못했습니다');
    return JSON.parse(raw.slice(start, end + 1));
  };
  try {
    const result = await translateSpec({ type: docType, spec, to, translateBatch });
    // 전수 실패 = 모델 경로 장애(로컬 Ollama 부재·키 없음 등) — 입력 문제(422)가 아니라 503.
    if (!result.ok && result.allFailed) return sendJson(res, 503, { error: 'translate-spec failed', errors: result.errors });
    if (!result.ok) return sendJson(res, 422, { error: 'translate-spec failed', errors: result.errors });
    return sendJson(res, 200, {
      ok: true,
      docType,
      to,
      spec: result.spec,
      previewHtml: renderPreviewHtml(docType, result.spec),
      stats: result.stats,
      warnings: result.warnings,
    });
  } catch (e) {
    return sendJson(res, e.statusCode || 502, { error: e.message || String(e) });
  }
}

async function serveAiResearch(req, res) {
  // 리서치 모드: 분해→수집(로컬 코퍼스+화이트리스트 fetch)→인용 합성.
  // 로직은 scripts/lib/research-pipeline.js — 원격 키 없으면 정직하게 실패한다.
  if (req.method !== 'POST') {
    res.writeHead(405, { 'Content-Type': TYPES['.json'], Allow: 'POST' });
    res.end(JSON.stringify({ error: 'method not allowed' }));
    return;
  }
  let body;
  try {
    body = await readRequestJson(req, AI_REQUEST_MAX_BYTES);
  } catch (e) {
    return sendJson(res, e.statusCode || 400, { error: e.message || 'request parse failed' });
  }
  const question = String(body.question || '').trim();
  if (!question) {
    return sendJson(res, 400, { error: 'question 필드가 필요합니다. 예: {"question":"독일 지자체 오픈데이터 라이선스 현황"}' });
  }
  try {
    const { runResearchPipeline } = require('./scripts/lib/research-pipeline');
    const result = await runResearchPipeline({
      root: ROOT,
      question,
      urls: Array.isArray(body.urls) ? body.urls : [],
      dry: Boolean(body.dry),
    });
    return sendJson(res, result.ok ? 200 : 503, result);
  } catch (e) {
    return sendJson(res, e.statusCode || 502, { error: e.message || String(e) });
  }
}

async function serveAiCritic(req, res) {
  // Actor-Critic 루프: 실제 검사(문법·린터) → Nemotron critic → 수정 → 재검사.
  // 로직은 scripts/lib/critic-loop.js — 키 없으면 실제 검사 결과만 정직 반환.
  if (req.method !== 'POST') {
    res.writeHead(405, { 'Content-Type': TYPES['.json'], Allow: 'POST' });
    res.end(JSON.stringify({ error: 'method not allowed' }));
    return;
  }
  let body;
  try {
    body = await readRequestJson(req, AI_REQUEST_MAX_BYTES);
  } catch (e) {
    return sendJson(res, e.statusCode || 400, { error: e.message || 'request parse failed' });
  }
  const code = String(body.code || '').trim();
  if (!code) {
    return sendJson(res, 400, { error: 'code 필드가 필요합니다. 예: {"code":"SELECT ...","lang":"sql"}' });
  }
  try {
    const { runCriticLoop } = require('./scripts/lib/critic-loop');
    const result = await runCriticLoop({
      root: ROOT,
      code,
      lang: body.lang || null,
      request: String(body.request || ''),
      maxRounds: Math.max(1, Math.min(3, Number(body.rounds) || 2)),
    });
    return sendJson(res, 200, result);
  } catch (e) {
    return sendJson(res, e.statusCode || 502, { error: e.message || String(e) });
  }
}

async function serveAiData(req, res) {
  // 실데이터 읽기 전용 조회: scripts/lib/chacha-data.js — 정적 검증 + read-only 트랜잭션 2중 안전판.
  // AI_DATA_DB 미설정이면 기능 꺼짐(정직 고지). 쓰기는 영구 미지원.
  if (req.method !== 'POST') {
    res.writeHead(405, { 'Content-Type': TYPES['.json'], Allow: 'POST' });
    res.end(JSON.stringify({ error: 'method not allowed' }));
    return;
  }
  let body;
  try {
    body = await readRequestJson(req, AI_REQUEST_MAX_BYTES);
  } catch (e) {
    return sendJson(res, e.statusCode || 400, { error: e.message || 'request parse failed' });
  }
  const { dataConfig, listTables, runReadOnlyQuery } = require('./scripts/lib/chacha-data');
  if (!dataConfig().db) {
    return sendJson(res, 501, { error: 'AI_DATA_DB 미설정 — .env에 로컬 DB 이름을 넣으면 실데이터 조회가 켜진다 (조회 전용).' });
  }
  try {
    if (body.action === 'tables') return sendJson(res, 200, listTables());
    const sql = String(body.sql || '').trim();
    if (!sql) return sendJson(res, 400, { error: 'sql 필드가 필요합니다. 예: {"sql":"SELECT count(*) FROM ortsbezirke"} (SELECT/WITH만 허용)' });
    const result = runReadOnlyQuery({ sql });
    return sendJson(res, result.ok ? 200 : (result.rejected ? 422 : 502), result);
  } catch (e) {
    return sendJson(res, 502, { error: e.message || String(e) });
  }
}

async function serveAiHelp(req, res) {
  if (req.method !== 'POST') {
    res.writeHead(405, { 'Content-Type': TYPES['.json'], Allow: 'POST' });
    res.end(JSON.stringify({ error: 'method not allowed' }));
    return;
  }

  let body;
  try {
    body = await readRequestJson(req, AI_REQUEST_MAX_BYTES);
  } catch (e) {
    return sendJson(res, e.statusCode || 400, { error: e.message || 'request parse failed' });
  }

  // 옵트인 NDJSON 스트리밍 (2026-07-14): body.stream===true일 때만. 첫 토큰 전에는 어떤
  // 바이트도 내보내지 않으므로(lazy writeHead) 라우터 폴백·로컬 힌트 폴백·오류 경로는
  // 기존 JSON 계약 그대로다 — 클라이언트는 응답 Content-Type으로 분기한다.
  // 이벤트: meta(승자 확정 시) → delta(0+) → done(정본 answer+계측) | error(스트림 후 실패).
  const wantStream = body.stream === true;
  let streamHeadersSent = false;
  const writeEvent = (obj) => {
    if (!streamHeadersSent) {
      streamHeadersSent = true;
      res.writeHead(200, {
        'Content-Type': 'application/x-ndjson; charset=utf-8',
        'Cache-Control': 'no-cache',
        'X-Accel-Buffering': 'no',
      });
    }
    res.write(`${JSON.stringify(obj)}\n`);
  };
  // 캐시 히트·로컬 템플릿·원격(논스트림) 승자처럼 답이 이미 통째로 있을 때의 스트림 응답.
  const flushOneShot = (payload, cachedFlag) => {
    writeEvent({
      event: 'meta',
      provider: payload.provider,
      providerLabel: payload.providerLabel || null,
      model: payload.model,
      route: payload.route || null,
      routerIntent: payload.routerIntent || null,
      attemptedRoutes: payload.attemptedRoutes || [],
      dataEvidence: payload.dataEvidence || null,
      local: !!payload.local,
      cached: !!cachedFlag,
    });
    if (payload.answer) writeEvent({ event: 'delta', text: payload.answer });
    writeEvent({
      event: 'done',
      answer: payload.answer || '',
      latencyMs: Number.isFinite(payload.latencyMs) ? payload.latencyMs : null,
      ttftMs: Number.isFinite(payload.ttftMs) ? payload.ttftMs : null,
      streamed: false,
      cached: !!cachedFlag,
      upstreamError: payload.upstreamError || null,
    });
    res.end();
  };

  const key = aiCacheKey(body);
  const cached = cacheGet(key);
  if (cached) {
    appendRouterLog(body, cached.routerIntent || {}, {
      event: 'cache_hit',
      provider: cached.provider,
      model: cached.model,
      latencyMs: 0,
      attemptedRoutes: cached.attemptedRoutes || [],
    });
    if (wantStream) return flushOneShot(cached, true);
    return sendJson(res, 200, { ...cached, cached: true });
  }

  // mode:data는 실데이터 근거 경로가 우선 — 로컬 힌트 템플릿이 가로채지 않게 한다.
  const local = String(body.mode || '').toLowerCase() === 'data' ? null : localAiHelp(body);
  if (local) {
    const payload = {
      provider: 'local',
      model: 'free-local-template',
      route: 'local',
      routerIntent: classifyAiIntent(body, 'help', true),
      answer: local,
      local: true,
    };
    appendRouterLog(body, payload.routerIntent, {
      event: 'local_answer',
      provider: payload.provider,
      model: payload.model,
      latencyMs: 0,
      attemptedRoutes: [],
    });
    cacheSet(key, payload);
    if (wantStream) return flushOneShot(payload, false);
    return sendJson(res, 200, payload);
  }

  // mode:data — 답변 생성 전에 실데이터 근거를 먼저 확보 (실패해도 실패 블록으로 정직 주입).
  let dataEvidence = null;
  try {
    dataEvidence = await buildDataEvidence(body);
  } catch (e) {
    dataEvidence = { error: String((e && e.message) || e) };
  }

  const messages = [
    {
      role: 'system',
      content: coachSystemPrompt(String(body.mode || '').toLowerCase()),
    },
    { role: 'user', content: buildAiPrompt(body, dataEvidence) },
  ];

  const evidenceSummary = dataEvidence
    ? { sql: dataEvidence.sql || null, rowCount: dataEvidence.rowCount ?? null, generated: !!dataEvidence.generated, error: dataEvidence.error || null }
    : null;

  // D2(2026-07-14, 감사 F20): 브라우저가 떠나면(탭 닫기·새 질문으로 교체) 업스트림 생성을
  // 중단한다 — 아무도 안 읽는 답변에 GPU를 태우지 않는다. 정상 완료 후의 close는 무해(no-op).
  // 주의: req.on('close')는 요청 본문 소비 후엔 조기 종료를 못 잡는 Node 버전이 있다(실측) —
  // 연결 종료를 항상 알리는 res.on('close') + writableEnded 판별이 정본.
  const clientAbort = new AbortController();
  res.on('close', () => {
    if (!res.writableEnded) clientAbort.abort();
  });

  try {
    let streamMetaSent = false;
    // S1: help 경로만 per-mode 상한. generate-set(AI_GENERATE_MAX_TOKENS)·office·code/translate는
    // 각자 예산 유지 — 여기만 바꿔 격리한다.
    const routed = await callRoutedAi(messages, maxTokensFor(body.mode), 0.25, {
      body,
      purpose: 'help',
      signal: clientAbort.signal,
      // 로컬 Ollama 승자의 정제 토큰이 도착하는 즉시 meta→delta로 흘린다. 원격 승자는
      // onToken이 불리지 않으므로 아래 flushOneShot 경로로 떨어진다(논스트림 one-shot).
      onToken: wantStream
        ? (text, route) => {
            if (!streamMetaSent) {
              streamMetaSent = true;
              writeEvent({
                event: 'meta',
                provider: route.provider,
                providerLabel: route.providerLabel || null,
                model: route.model,
                route: route.kind,
                routerIntent: route.intent || null,
                attemptedRoutes: [],
                dataEvidence: evidenceSummary,
                local: false,
                cached: false,
              });
            }
            writeEvent({ event: 'delta', text });
          }
        : undefined,
    });
    const payload = {
      provider: routed.provider,
      providerLabel: routed.providerLabel,
      model: routed.model,
      route: routed.route,
      routerIntent: routed.routerIntent,
      attemptedRoutes: routed.attempted,
      answer: routed.answer || '응답 본문이 비어 있습니다.',
      dataEvidence: evidenceSummary,
      latencyMs: Number.isFinite(routed.latencyMs) ? routed.latencyMs : null,
      ttftMs: Number.isFinite(routed.ttftMs) ? routed.ttftMs : null,
      streamed: !!routed.streamed,
    };
    appendAiAnswerLog(body, payload);
    cacheSet(key, payload);
    if (wantStream) {
      if (streamMetaSent) {
        // delta 조각의 연결값은 trim 차이가 있을 수 있다 — 클라이언트는 done.answer로 최종 교체.
        writeEvent({
          event: 'done',
          answer: payload.answer,
          latencyMs: payload.latencyMs,
          ttftMs: payload.ttftMs,
          streamed: true,
          cached: false,
          attemptedRoutes: payload.attemptedRoutes,
          upstreamError: null,
        });
        res.end();
        return;
      }
      return flushOneShot(payload, false);
    }
    sendJson(res, 200, payload);
  } catch (e) {
    if (streamHeadersSent) {
      // 스트림이 이미 시작됨 — 다른 모델 출력과의 접합(폴백) 금지. 부분 답변은 캐시하지 않고
      // error 이벤트로 정직하게 종료한다 (HTTP 상태는 이미 200 고정).
      try {
        writeEvent({ event: 'error', error: e.message || String(e), partial: true });
        res.end();
      } catch (writeErr) { /* 소켓이 이미 죽었으면 조용히 종료 */ }
      return;
    }
    const fallback = localAiHelp({ ...body, mode: 'debug' }) || localAiHelp({ ...body, mode: 'concept' });
    const isAuthFallback = e.fallback === true;
    if (fallback) {
      // 실데이터 근거는 이미 확보됐으면 모델 실패와 무관하게 보존해 반환한다 (조회 결과가 곧 답의 일부).
      const evidenceNote = dataEvidence && dataEvidence.rows
        ? `\n\n[실데이터 조회 결과 — 모델 응답 실패와 무관하게 유효]\nSQL: ${dataEvidence.sql}\n${dataEvidence.columns.join(' | ')}\n${dataEvidence.rows.map((r) => r.join(' | ')).join('\n')}`
        : '';
      return sendJson(res, 200, {
        provider: 'local',
        model: 'free-local-template',
        answer: `${fallback}${evidenceNote}\n\n참고: ${AI_PROVIDER_LABEL} ${isAuthFallback ? '인증 오류로' : '호출 실패로'} 로컬 힌트로 대신 답했습니다.`,
        local: true,
        upstreamError: e.message || String(e),
        dataEvidence: dataEvidence
          ? { sql: dataEvidence.sql || null, rowCount: dataEvidence.rowCount ?? null, generated: !!dataEvidence.generated, error: dataEvidence.error || null }
          : null,
      });
    }
    // 답변 모델이 전부 죽어도 실데이터 근거가 있으면 그것이 곧 답이다 — 버리지 않는다.
    if (dataEvidence && dataEvidence.rows) {
      return sendJson(res, 200, {
        provider: 'local',
        model: 'data-evidence-only',
        answer: [
          `[실데이터 — 방금 조회 (읽기 전용, ${dataEvidence.rowCount}행)]`,
          `SQL: ${dataEvidence.sql}`,
          dataEvidence.columns.join(' | '),
          ...dataEvidence.rows.map((row) => row.join(' | ')),
          '',
          '참고: 코치 모델 응답은 실패했지만 조회 결과는 유효합니다.',
        ].join('\n'),
        local: true,
        upstreamError: e.message || String(e),
        dataEvidence: { sql: dataEvidence.sql, rowCount: dataEvidence.rowCount, generated: !!dataEvidence.generated, error: null },
      });
    }
    sendJson(res, e.statusCode || 502, { error: e.message || `${AI_PROVIDER_LABEL} API 요청 실패` });
  }
}

async function serveAiRoutePreview(req, res) {
  if (req.method !== 'POST') {
    res.writeHead(405, { 'Content-Type': TYPES['.json'], Allow: 'POST' });
    res.end(JSON.stringify({ error: 'method not allowed' }));
    return;
  }

  let body;
  try {
    body = await readRequestJson(req, AI_REQUEST_MAX_BYTES);
  } catch (e) {
    return sendJson(res, e.statusCode || 400, { error: e.message || 'request parse failed' });
  }

  const purpose = body.purpose === 'generate-set' ? 'generate-set' : 'help';
  const localTemplateAvailable = !!localAiHelp(body);
  const candidates = await aiRouteCandidates(body, purpose);
  const first = candidates[0] || null;
  const routerIntent = first ? first.intent : classifyAiIntent(body, purpose, localTemplateAvailable);
  appendRouterLog(body, routerIntent, {
    event: 'preview',
    provider: localTemplateAvailable ? 'local' : first && first.provider,
    model: localTemplateAvailable ? 'free-local-template' : first && first.model,
    latencyMs: 0,
    attemptedRoutes: candidates.map((item) => `${item.kind}:${item.model}`),
  });
  sendJson(res, 200, {
    localTemplateAvailable,
    provider: localTemplateAvailable ? 'local' : first && first.provider,
    model: localTemplateAvailable ? 'free-local-template' : first && first.model,
    route: localTemplateAvailable ? 'local' : first && first.kind,
    routerIntent,
    attemptedRoutes: candidates.map((item) => `${item.kind}:${item.model}`),
  });
}

// ── 학습 진도 저장(기기 간 공유) ────────────────────────────────────────────
// progress.js(브라우저)의 pst-progress-v1 / pst-activity-v1 사본을 호스트가 보관한다.
function readProgressStore() {
  try {
    if (!fs.existsSync(PROGRESS_STORE)) return { progress: {}, activity: {} };
    const data = readJson(PROGRESS_STORE);
    return {
      progress: data && typeof data.progress === 'object' && data.progress ? data.progress : {},
      activity: data && typeof data.activity === 'object' && data.activity ? data.activity : {},
    };
  } catch (e) {
    return { progress: {}, activity: {} };
  }
}

function writeProgressStore(store) {
  try {
    const payload = {
      progress: store.progress || {},
      activity: store.activity || {},
      updatedAt: new Date().toISOString(),
    };
    fs.writeFileSync(PROGRESS_STORE, JSON.stringify(payload) + '\n', 'utf-8');
    return true;
  } catch (e) {
    return false;
  }
}

// 진도 항목 병합: attempts가 많은 쪽을 통째로 채택(streak/due/status 정합 유지), tie면 lastAttempt
// 늦은 쪽. revealed는 어느 쪽이든 true면 true(단조 증가). 삭제는 전파하지 않음 — 로컬 reset은 로컬만.
function mergeProgressEntries(base, incoming) {
  const out = { ...(base || {}) };
  for (const key of Object.keys(incoming || {})) {
    const be = incoming[key];
    const ae = out[key];
    if (!ae) {
      out[key] = be;
      continue;
    }
    const aAtt = Number(ae.attempts || 0);
    const bAtt = Number(be.attempts || 0);
    let winner;
    if (bAtt > aAtt) winner = be;
    else if (aAtt > bAtt) winner = ae;
    else winner = String(be.lastAttempt || '') > String(ae.lastAttempt || '') ? be : ae;
    out[key] = ae.revealed || be.revealed ? { ...winner, revealed: true } : winner;
  }
  return out;
}

// 활동일수(날짜→횟수) 병합: 날짜별 max. 재동기화로 중복 합산되지 않도록 sum이 아니라 max.
function mergeActivityMaps(base, incoming) {
  const out = { ...(base || {}) };
  for (const day of Object.keys(incoming || {})) {
    out[day] = Math.max(Number(out[day] || 0), Number(incoming[day] || 0));
  }
  return out;
}

// 해커톤 탭 프로젝트 카드 → 로컬 projects/<name>/README.md 열람 (Hub 카드 클릭 무반응 수정, 2026-07-16).
// name은 슬러그 문자만 허용 — 경로 탈출 차단. 마크다운 원문을 그대로 반환하고 렌더링은 클라이언트 몫.
function serveProjectReadme(req, res) {
  if (req.method !== 'GET') {
    res.writeHead(405, { 'Content-Type': TYPES['.json'], Allow: 'GET' });
    return res.end(JSON.stringify({ error: 'method not allowed' }));
  }
  const name = String(new URL(req.url, 'http://localhost').searchParams.get('name') || '');
  if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(name)) {
    return sendJson(res, 400, { error: 'invalid project name' });
  }
  const file = path.join(ROOT, 'projects', name, 'README.md');
  let markdown;
  try {
    markdown = fs.readFileSync(file, 'utf-8');
  } catch {
    return sendJson(res, 404, { error: `projects/${name}/README.md not found` });
  }
  return sendJson(res, 200, { name, path: `projects/${name}/README.md`, markdown });
}

async function serveProgress(req, res) {
  if (req.method === 'GET') {
    const store = readProgressStore();
    return sendJson(res, 200, { progress: store.progress, activity: store.activity });
  }
  if (req.method !== 'POST') {
    res.writeHead(405, { 'Content-Type': TYPES['.json'], Allow: 'GET, POST' });
    res.end(JSON.stringify({ error: 'method not allowed' }));
    return;
  }
  let body;
  try {
    body = await readRequestJson(req, PROGRESS_MAX_BYTES);
  } catch (e) {
    return sendJson(res, e.statusCode || 400, { error: e.message || 'request parse failed' });
  }
  const current = readProgressStore();
  const merged = {
    progress: mergeProgressEntries(current.progress, body && body.progress),
    activity: mergeActivityMaps(current.activity, body && body.activity),
  };
  if (!writeProgressStore(merged)) return sendJson(res, 500, { error: 'progress 저장 실패' });
  return sendJson(res, 200, { progress: merged.progress, activity: merged.activity });
}

// ── Office 도구: 코딩·번역·이미지 ───────────────────────────────────────────
// 코딩/번역은 텍스트 도구 — 무료 로컬(Ollama) 우선, 실패 시 원격 NIM 챗으로 폴백.
// coach 경로(/api/ai/help)와 달리 검색 컨텍스트 주입 없이(번역 오염 방지) 깔끔한 도구 출력을 낸다.
async function callOfficeText(messages, maxTokens, temperature, context = {}) {
  const body = context.body || {};
  const purpose = context.purpose || 'help';
  const safe = sanitizeMessages(messages, process.env);
  const ollama = await getOllamaStatus();
  const steps = [];
  // 스트리밍(2026-07-14, help P1 패턴 확장 — 감사 D1): context.onToken이 있으면 로컬 Ollama
  // 승자의 정제 토큰을 그대로 흘린다. 원격은 논스트림(one-shot) — 호출부가 처리.
  // 접합 금지: 로컬이 토큰을 이미 내보낸 뒤 실패하면 원격 폴백으로 넘어가지 않고 던진다.
  let streamStarted = false;
  if (ollama.available) {
    const model = context.localModel || pickOllamaModel(ollama, body, purpose, null) || AI_OLLAMA_MODEL;
    steps.push(async () => {
      const startedAt = Date.now();
      let ttftMs = null;
      const answer = await callOllamaAi(safe, maxTokens, temperature, model, {
        signal: context.signal, // D2: 클라이언트 이탈 시 생성 중단
        ...(context.onToken ? {
          onDelta: (text) => {
            streamStarted = true;
            context.onToken(text, { provider: 'ollama', providerLabel: 'Ollama local', model, kind: 'local' });
          },
          onFirstToken: () => { ttftMs = Date.now() - startedAt; },
        } : {}),
      });
      return {
        answer,
        model,
        provider: 'ollama',
        providerLabel: 'Ollama local',
        streamed: streamStarted,
        ttftMs,
        latencyMs: Date.now() - startedAt,
      };
    });
  }
  if (getAiApiKey()) {
    steps.push(async () => {
      const startedAt = Date.now();
      const answer = await callAi(safe, maxTokens, temperature);
      return {
        answer,
        model: AI_MODEL,
        provider: AI_PROVIDER,
        providerLabel: AI_PROVIDER_LABEL,
        streamed: false,
        ttftMs: null,
        latencyMs: Date.now() - startedAt,
      };
    });
  }
  if (!steps.length) {
    const err = new Error('사용 가능한 AI가 없습니다. Ollama를 실행하거나 .env에 원격 API 키를 설정하세요.');
    err.statusCode = 503;
    throw err;
  }
  const errors = [];
  for (const step of steps) {
    try {
      return await step();
    } catch (e) {
      if (streamStarted) {
        // 스트림 시작 후 실패 — 다른 모델 출력과 접합하면 안 된다. 호출부가 error 이벤트로 종료.
        e.streamedPartial = true;
        throw e;
      }
      errors.push(e.message || String(e));
    }
  }
  const err = new Error(`모든 AI 경로 실패: ${errors.join(' | ')}`);
  err.statusCode = 502;
  throw err;
}

// code/translate 공용 옵트인 NDJSON 스트리밍 래퍼 (help의 P1 계약과 동일:
// meta→delta→done/error, 첫 토큰 전 무바이트라 논스트림·오류 경로는 기존 JSON 그대로).
// buildDone(result)로 도구별 done 필드(answer/translation)를 맞춘다.
async function serveOfficeTextStreaming(req, res, body, messages, maxTokens, temperature, context, buildPayload) {
  const wantStream = body.stream === true;
  // D2: 클라이언트 이탈 시 업스트림 생성 중단 (help와 동일 — res.on('close')가 정본, 위 주석 참조).
  const clientAbort = new AbortController();
  res.on('close', () => {
    if (!res.writableEnded) clientAbort.abort();
  });
  let headersSent = false;
  let metaSent = false;
  const writeEvent = (obj) => {
    if (!headersSent) {
      headersSent = true;
      res.writeHead(200, {
        'Content-Type': 'application/x-ndjson; charset=utf-8',
        'Cache-Control': 'no-cache',
        'X-Accel-Buffering': 'no',
      });
    }
    res.write(`${JSON.stringify(obj)}\n`);
  };
  try {
    const result = await callOfficeText(messages, maxTokens, temperature, {
      ...context,
      signal: clientAbort.signal,
      onToken: wantStream
        ? (text, route) => {
            if (!metaSent) {
              metaSent = true;
              writeEvent({ event: 'meta', provider: route.provider, providerLabel: route.providerLabel || null, model: route.model, cached: false });
            }
            writeEvent({ event: 'delta', text });
          }
        : undefined,
    });
    const payload = buildPayload(result);
    if (wantStream) {
      if (!metaSent) {
        // 원격(논스트림) 승자 — one-shot flush.
        writeEvent({ event: 'meta', provider: result.provider, providerLabel: result.providerLabel || null, model: result.model, cached: false });
        if (payload.answer) writeEvent({ event: 'delta', text: payload.answer });
      }
      writeEvent({
        event: 'done',
        answer: payload.answer || '',
        latencyMs: Number.isFinite(result.latencyMs) ? result.latencyMs : null,
        ttftMs: Number.isFinite(result.ttftMs) ? result.ttftMs : null,
        streamed: !!result.streamed,
      });
      res.end();
      return;
    }
    sendJson(res, 200, payload);
  } catch (e) {
    if (headersSent) {
      try {
        writeEvent({ event: 'error', error: e.message || String(e), partial: true });
        res.end();
      } catch (writeErr) { /* 소켓이 죽었으면 조용히 종료 */ }
      return;
    }
    sendJson(res, e.statusCode || 502, { error: e.message || String(e) });
  }
}

const CODE_SYSTEM_PROMPT = [
  '당신은 데이터/소프트웨어 코딩 도우미입니다. 요청에 맞는 동작하는 코드를 작성합니다.',
  '- 요청한 언어로 작성하고, 코드는 마크다운 코드펜스(```lang)로 감쌉니다.',
  '- 코드 앞뒤 설명은 아주 짧게(1~3줄)만. 장황한 설명 금지.',
  '- 실행 가능하고 관용적인 코드. 불필요한 의존성은 피합니다.',
  '- 설명은 한국어로, 코드·식별자는 그대로 둡니다.',
].join('\n');

async function serveAiCode(req, res) {
  if (req.method !== 'POST') {
    res.writeHead(405, { 'Content-Type': TYPES['.json'], Allow: 'POST' });
    res.end(JSON.stringify({ error: 'method not allowed' }));
    return;
  }
  let body;
  try {
    body = await readRequestJson(req, AI_REQUEST_MAX_BYTES);
  } catch (e) {
    return sendJson(res, e.statusCode || 400, { error: e.message || 'request parse failed' });
  }
  const request = String(body.request || '').trim();
  if (!request) return sendJson(res, 400, { error: '코딩 요청 내용이 필요합니다.' });
  const lang = String(body.lang || '').trim().slice(0, 40);
  const user = lang ? `언어: ${lang}\n\n요청:\n${request}` : `요청:\n${request}`;
  const messages = [
    { role: 'system', content: CODE_SYSTEM_PROMPT },
    { role: 'user', content: user },
  ];
  // 옵트인 스트리밍 (body.stream===true) — help P1 계약과 동일한 meta→delta→done/error.
  return serveOfficeTextStreaming(
    req,
    res,
    body,
    messages,
    AI_CODE_MAX_TOKENS,
    0.2,
    { body: { request, mode: 'code', lang }, purpose: 'code' },
    (out) => ({ ok: true, answer: out.answer, model: out.model, provider: out.providerLabel })
  );
}

const TRANSLATE_LANG_LABELS = {
  ko: '한국어',
  de: '독일어(Deutsch)',
  en: '영어(English)',
  ja: '일본어(日本語)',
  zh: '중국어(中文)',
  fr: '프랑스어(Français)',
  es: '스페인어(Español)',
};

async function serveAiTranslate(req, res) {
  if (req.method !== 'POST') {
    res.writeHead(405, { 'Content-Type': TYPES['.json'], Allow: 'POST' });
    res.end(JSON.stringify({ error: 'method not allowed' }));
    return;
  }
  let body;
  try {
    body = await readRequestJson(req, AI_REQUEST_MAX_BYTES);
  } catch (e) {
    return sendJson(res, e.statusCode || 400, { error: e.message || 'request parse failed' });
  }
  const text = String(body.text || '').trim();
  if (!text) return sendJson(res, 400, { error: '번역할 텍스트가 필요합니다.' });
  const toKey = String(body.to || 'ko').trim();
  const to = TRANSLATE_LANG_LABELS[toKey] || toKey;
  const fromKey = String(body.from || '').trim();
  const fromLabel = TRANSLATE_LANG_LABELS[fromKey] || fromKey;
  const system = [
    `당신은 정확한 번역기입니다. 사용자가 준 텍스트를 ${to}로 번역합니다.`,
    '- 번역문만 출력합니다. 설명·주석·감싸는 따옴표 없이.',
    '- 원문의 서식/줄바꿈/마크다운을 최대한 보존합니다.',
    '- 고유명사·코드·식별자는 번역하지 않고 그대로 둡니다.',
  ].join('\n');
  const user = fromLabel ? `${fromLabel} → ${to} 번역:\n\n${text}` : `${to}로 번역:\n\n${text}`;
  const messages = [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ];
  // 옵트인 스트리밍 (body.stream===true) — done.answer가 번역 정본 (JSON 계약은 translation 유지).
  return serveOfficeTextStreaming(
    req,
    res,
    body,
    messages,
    AI_TRANSLATE_MAX_TOKENS,
    0.1,
    { body: { request: text, mode: 'translation' }, purpose: 'translate' },
    (out) => ({ ok: true, translation: out.answer, answer: out.answer, model: out.model, provider: out.providerLabel })
  );
}

async function serveAiImage(req, res) {
  if (req.method !== 'POST') {
    res.writeHead(405, { 'Content-Type': TYPES['.json'], Allow: 'POST' });
    res.end(JSON.stringify({ error: 'method not allowed' }));
    return;
  }
  let body;
  try {
    body = await readRequestJson(req, AI_REQUEST_MAX_BYTES);
  } catch (e) {
    return sendJson(res, e.statusCode || 400, { error: e.message || 'request parse failed' });
  }
  const prompt = String(body.prompt || body.request || '').trim();
  if (!prompt) return sendJson(res, 400, { error: '생성할 이미지 설명(prompt)이 필요합니다.' });
  const apiKey = getAiApiKey();
  if (!apiKey) {
    return sendJson(res, 503, {
      error: '이미지 생성엔 NVIDIA API 키가 필요합니다. .env에 AI_API_KEY(또는 NVIDIA_API_KEY) + AI_ALLOW_REMOTE=1 설정 후 서버를 다시 시작하세요.',
    });
  }
  try {
    const { generateImage } = require('./scripts/lib/nim-image');
    const out = await generateImage({
      apiKey,
      baseUrl: AI_IMAGE_BASE_URL,
      model: AI_IMAGE_MODEL,
      prompt,
      width: body.width,
      height: body.height,
      steps: body.steps,
      seed: body.seed,
      cfgScale: body.cfg_scale,
      timeoutMs: AI_IMAGE_TIMEOUT_MS,
    });
    return sendJson(res, 200, {
      ok: true,
      image: out.dataUri,
      model: out.model,
      seed: out.seed,
      provider: 'NVIDIA NIM',
    });
  } catch (e) {
    return sendJson(res, e.statusCode || 502, { error: e.message || String(e) });
  }
}

async function serveAiRouterFeedback(req, res) {
  if (req.method !== 'POST') {
    res.writeHead(405, { 'Content-Type': TYPES['.json'], Allow: 'POST' });
    res.end(JSON.stringify({ error: 'method not allowed' }));
    return;
  }

  let body;
  try {
    body = await readRequestJson(req, 16 * 1024);
  } catch (e) {
    return sendJson(res, e.statusCode || 400, { error: e.message || 'request parse failed' });
  }

  const ok = appendRouterFeedback(body || {});
  if (!ok) return sendJson(res, 500, { error: 'router feedback 저장 실패' });
  sendJson(res, 200, { ok: true });
}

async function serveGenerateSet(req, res) {
  if (req.method !== 'POST') {
    res.writeHead(405, { 'Content-Type': TYPES['.json'], Allow: 'POST' });
    res.end(JSON.stringify({ error: 'method not allowed' }));
    return;
  }

  let body;
  try {
    body = await readRequestJson(req, AI_REQUEST_MAX_BYTES);
  } catch (e) {
    return sendJson(res, e.statusCode || 400, { error: e.message || 'request parse failed' });
  }

  const lang = SET_LANGS.has(body.lang) ? body.lang : '';
  if (!lang) return sendJson(res, 400, { error: 'lang은 sql, postgres, python, r 중 하나여야 합니다.' });
  if (!String(body.topic || '').trim()) return sendJson(res, 400, { error: '주제/JD를 입력하세요.' });

  const messages = [
    {
      role: 'system',
      content:
        '당신은 데이터 학습 트레이너용 문제세트 생성기입니다. 반드시 유효한 JSON 객체만 출력합니다. 설명, Markdown, 코드블록을 출력하지 않습니다.',
    },
    { role: 'user', content: buildProblemSetPrompt({ ...body, lang }) },
  ];

  const streamId = String(body.streamId || '').trim();
  const reportProgress = streamId
    ? (payload) => sendGenerateSetEvent(streamId, 'progress', payload)
    : null;

  if (reportProgress) {
    reportProgress({ stage: 'started', percent: 5, message: '문제 생성 요청을 접수했습니다.' });
  }

  try {
    const routed = await callRoutedAi(messages, AI_GENERATE_MAX_TOKENS, 0.2, {
      body: { ...body, mode: 'generate-set' },
      purpose: 'generate-set',
      onProgress: reportProgress,
    });
    const set = parseJsonFromText(routed.answer);
    normalizeGeneratedSet(set);
    validateGeneratedSet(set, lang);
    const entry = saveGeneratedSet(set, lang);
    if (reportProgress) {
      reportProgress({ stage: 'done', percent: 100, message: '문제 생성이 완료되었습니다.' });
    }
    sendJson(res, 200, {
      provider: routed.provider,
      providerLabel: routed.providerLabel,
      model: routed.model,
      route: routed.route,
      routerIntent: routed.routerIntent,
      attemptedRoutes: routed.attempted,
      set: entry,
    });
  } catch (e) {
    if (reportProgress) {
      reportProgress({ stage: 'failure', percent: 100, message: e.message || '문제세트 생성 실패' });
    }
    sendJson(res, e.statusCode || 422, { error: e.message || '문제세트 생성 실패' });
  } finally {
    if (streamId) closeGenerateSetEventStream(streamId);
  }
}

function serveGenerateSetEvents(req, res) {
  if (req.method !== 'GET') {
    res.writeHead(405, { 'Content-Type': TYPES['.json'], Allow: 'GET' });
    res.end(JSON.stringify({ error: 'GET 전용 엔드포인트입니다.' }));
    return;
  }

  const url = new URL(req.url, 'http://localhost');
  const streamId = String(url.searchParams.get('id') || '').trim();
  if (!streamId) {
    res.writeHead(400, { 'Content-Type': TYPES['.json'] });
    res.end(JSON.stringify({ error: 'stream id가 필요합니다.' }));
    return;
  }

  if (GENERATE_SET_SSE_STREAMS.has(streamId)) {
    closeGenerateSetEventStream(streamId);
  }

  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'Access-Control-Allow-Origin': '*',
  });
  res.write('retry: 10000\n\n');
  res.write(': connected\n\n');

  const stream = { res, req };
  GENERATE_SET_SSE_STREAMS.set(streamId, stream);

  req.on('close', () => {
    closeGenerateSetEventStream(streamId);
  });
}

// Serves a specific file from dist-web/ (React build output) with the same path-traversal
// guard as serveStatic(). Used both for the fixed HTML-shell routes (/, /hub) and
// for the shared /assets/* directory Vite's multi-page build emits its hashed bundles into.
function serveDistWeb(res, relPath) {
  const base = path.resolve(DIST_WEB);
  const file = path.resolve(DIST_WEB, '.' + relPath);
  if (file !== base && !file.startsWith(base + path.sep)) {
    return send(res, 403, 'forbidden');
  }
  fs.readFile(file, (err, data) => {
    if (err) return send(res, 404, 'not found: ' + relPath);
    send(res, 200, data, TYPES[path.extname(file)] || 'application/octet-stream');
  });
}

function serveStatic(res, pathname) {
  // 디렉터리 요청(/chacha/ 등)은 그 폴더의 index.html로 — '/'도 이 규칙에 포함된다.
  const rel = pathname.endsWith('/') ? pathname + 'index.html' : pathname;
  const base = path.resolve(PUBLIC);
  const file = path.resolve(PUBLIC, '.' + rel);
  if (file !== base && !file.startsWith(base + path.sep)) {
    return send(res, 403, 'forbidden');
  }
  fs.readFile(file, (err, data) => {
    if (err && err.code === 'EISDIR') {
      // /chacha처럼 슬래시 없이 온 디렉터리 요청은 /chacha/로 보내 index.html 규칙을 태운다.
      res.writeHead(301, { Location: rel + '/' });
      return res.end();
    }
    if (err) return send(res, 404, 'not found: ' + rel);
    send(res, 200, data, TYPES[path.extname(file)] || 'application/octet-stream');
  });
}

// ── Chacha Trainer(디자인판, public/chacha/) 배선 ─────────────────────────────
// 디자인 앱은 ../problems/ 상대경로로 리포 문제 라이브러리를 직접 읽는다.
// /api/set/:id는 id 기반이라 파일 경로 fetch를 못 받으므로 여기서 읽기 전용으로 서빙.
// GET + .json 한정, PROBLEMS 밖 경로는 거부 (serveSet과 같은 sep 가드).
function servePublicProblem(req, res, pathname) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return send(res, 405, JSON.stringify({ error: 'GET only' }), TYPES['.json']);
  }
  const rel = pathname.slice('/problems/'.length);
  if (!rel || !rel.endsWith('.json')) {
    return send(res, 404, JSON.stringify({ error: 'not found' }), TYPES['.json']);
  }
  const file = path.resolve(PROBLEMS, rel);
  if (!file.startsWith(path.resolve(PROBLEMS) + path.sep)) {
    return send(res, 400, JSON.stringify({ error: 'invalid path' }), TYPES['.json']);
  }
  fs.readFile(file, (err, data) => {
    if (err) return send(res, 404, JSON.stringify({ error: 'not found: ' + rel }), TYPES['.json']);
    send(res, 200, data, TYPES['.json']);
  });
}

// 디자인 앱은 Ollama API 형태(GET {url}/api/version, POST {url}/api/chat)를 기대한다.
// 브라우저가 11434를 직접 치면 CORS(OLLAMA_ORIGINS) 설정이 필요하므로 서버가 중계한다.
// 요청 모델이 미설치면 .env 기본 모델로 대체하고(디자인 기본값 qwen2.5-coder:3b 미설치 대비),
// thinking 모델의 <think> 출력은 사용자 노출 전에 제거한다.
const OLLAMA_PROXY_CHAT_TIMEOUT_MS = Math.max(AI_OLLAMA_TIMEOUT_MS, 180000);

function resolveInstalledModel(models, name) {
  if (!name) return '';
  if (models.includes(name)) return name;
  if (models.includes(`${name}:latest`)) return `${name}:latest`;
  return '';
}

async function serveOllamaVersion(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return send(res, 405, JSON.stringify({ error: 'GET only' }), TYPES['.json']);
  }
  try {
    const upstream = await fetchWithTimeout(`${AI_OLLAMA_BASE_URL}/api/version`, {}, 2500);
    const raw = await upstream.text();
    return send(res, upstream.ok ? 200 : 502, raw || '{}', TYPES['.json']);
  } catch (e) {
    return send(res, 502, JSON.stringify({ error: 'Ollama 연결 실패' }), TYPES['.json']);
  }
}

async function serveOllamaChat(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return send(res, 405, JSON.stringify({ error: 'POST only' }), TYPES['.json']);
  }
  let body;
  try {
    body = await readRequestJson(req, AI_REQUEST_MAX_BYTES);
  } catch (e) {
    return send(res, e.statusCode || 400, JSON.stringify({ error: e.message }), TYPES['.json']);
  }
  // JSON.parse는 null/숫자/문자열/배열도 통과시킨다 — body.messages 접근 전에 객체로 강제
  // (null 바디로 unhandled rejection → 프로세스 다운되는 실측 결함의 수정)
  if (!body || typeof body !== 'object' || Array.isArray(body)) body = {};
  const messages = Array.isArray(body.messages) ? body.messages : [];
  if (!messages.length) {
    return send(res, 400, JSON.stringify({ error: 'messages가 필요합니다.' }), TYPES['.json']);
  }
  try {
    const status = await getOllamaStatus();
    if (!status.available) {
      return send(res, 503, JSON.stringify({ error: `Ollama 연결 불가: ${status.error || 'unknown'}` }), TYPES['.json']);
    }
    const model =
      resolveInstalledModel(status.models, String(body.model || '')) ||
      resolveInstalledModel(status.models, AI_OLLAMA_MODEL) ||
      resolveInstalledModel(status.models, AI_OLLAMA_STRONG_MODEL) ||
      resolveInstalledModel(status.models, AI_LLAMA_MODEL) ||
      status.models[0];
    if (!model) {
      return send(res, 503, JSON.stringify({ error: 'Ollama에 설치된 모델이 없습니다.' }), TYPES['.json']);
    }
    const wantStream = body.stream === true;
    // 요청 본문은 공용 빌더로 구성 — keep_alive(cold start 방지)·think:false를 callOllamaAi와
    // 같은 규칙으로 맞춘다. 클라이언트가 준 options는 빌더가 병합한다.
    const { ollamaChatRequestBody } = require('./scripts/lib/chacha-ollama');
    const upstream = await fetchWithTimeout(
      `${AI_OLLAMA_BASE_URL}/api/chat`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          ollamaChatRequestBody({
            model,
            messages: sanitizeMessages(messages, process.env),
            stream: wantStream,
            think: false,
            keepAlive: AI_OLLAMA_KEEP_ALIVE,
            options: body.options && typeof body.options === 'object' ? body.options : {},
          })
        ),
      },
      OLLAMA_PROXY_CHAT_TIMEOUT_MS
    );

    // 스트리밍 경로: 업스트림 NDJSON을 <think> 정제만 하고 그대로 클라이언트로 흘려보낸다.
    // 첫 토큰이 즉시 도착해 체감 지연이 크게 준다. body.stream !== true면 아래 단발 JSON 경로로
    // 떨어져 기존 클라이언트(app.js 등)는 회귀 없음.
    if (wantStream) {
      if (!upstream.ok || !upstream.body) {
        const errRaw = await upstream.text().catch(() => '');
        let msg = `Ollama API 오류: ${upstream.status}`;
        try { msg = (JSON.parse(errRaw) || {}).error || msg; } catch (e) { /* raw 무시 */ }
        return send(res, upstream.status >= 500 ? 502 : upstream.status, JSON.stringify({ error: msg }), TYPES['.json']);
      }
      const { makeThinkFilter } = require('./scripts/lib/chacha-ollama');
      const filter = makeThinkFilter();
      res.writeHead(200, {
        'Content-Type': 'application/x-ndjson; charset=utf-8',
        'Cache-Control': 'no-cache',
        'X-Accel-Buffering': 'no',
      });
      const streamDecoder = new TextDecoder();
      let ndBuffer = '';
      try {
        for await (const chunk of upstream.body) {
          ndBuffer += streamDecoder.decode(chunk, { stream: true });
          let nl;
          while ((nl = ndBuffer.indexOf('\n')) >= 0) {
            const line = ndBuffer.slice(0, nl).trim();
            ndBuffer = ndBuffer.slice(nl + 1);
            if (!line) continue;
            let obj;
            try { obj = JSON.parse(line); } catch (e) { continue; }
            if (obj.message && typeof obj.message.content === 'string') {
              obj.message.content = filter.feed(obj.message.content);
            }
            res.write(JSON.stringify(obj) + '\n');
          }
        }
        const tail = filter.flush();
        if (tail) res.write(JSON.stringify({ model, message: { role: 'assistant', content: tail } }) + '\n');
        res.end();
      } catch (e) {
        try { res.write(JSON.stringify({ error: `stream aborted: ${e.message || e}` }) + '\n'); } catch (_) { /* 이미 닫힘 */ }
        res.end();
      }
      return;
    }

    const raw = await upstream.text();
    let data = {};
    try {
      data = raw ? JSON.parse(raw) : {};
    } catch (e) {
      data = {};
    }
    if (!upstream.ok) {
      const message = (data.error && String(data.error)) || `Ollama API 오류: ${upstream.status}`;
      return send(res, upstream.status >= 500 ? 502 : upstream.status, JSON.stringify({ error: message }), TYPES['.json']);
    }
    const { stripThinking } = require('./scripts/lib/chacha-ollama');
    const content = stripThinking(
      (data.message && typeof data.message.content === 'string' && data.message.content) ||
        (typeof data.response === 'string' && data.response) ||
        ''
    );
    return send(
      res,
      200,
      JSON.stringify({ model, message: { role: 'assistant', content }, done: true }),
      TYPES['.json']
    );
  } catch (e) {
    const timeout = e && e.name === 'AbortError';
    return send(
      res,
      timeout ? 504 : 502,
      JSON.stringify({ error: timeout ? 'Ollama 응답 시간 초과' : `Ollama 프록시 오류: ${e.message || e}` }),
      TYPES['.json']
    );
  }
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  let p;
  try {
    p = decodeURIComponent(url.pathname);
  } catch (e) {
    // '/chacha/%' 같은 잘못된 %인코딩이 URIError로 프로세스를 죽이던 기존 결함 방지
    return send(res, 400, JSON.stringify({ error: 'malformed path' }), TYPES['.json']);
  }

  if (p === '/api/manifest') {
    try {
      return send(res, 200, fs.readFileSync(path.join(PROBLEMS, 'manifest.json')), TYPES['.json']);
    } catch (e) {
      return send(res, 500, JSON.stringify({ error: 'manifest 읽기 실패' }), TYPES['.json']);
    }
  }
  if (p.startsWith('/api/set/')) {
    return serveSet(res, p.slice('/api/set/'.length));
  }
  if (p === '/api/index') {
    return serveIndex(res);
  }
  if (p === '/api/ai/status') {
    return serveAiStatus(res);
  }
  if (p === '/api/ai/skills') {
    return serveAiSkills(res);
  }
  if (p === '/api/ai/route-preview') {
    serveAiRoutePreview(req, res);
    return;
  }
  if (p === '/api/ai/router-feedback') {
    serveAiRouterFeedback(req, res);
    return;
  }
  if (p === '/api/ai/help') {
    serveAiHelp(req, res);
    return;
  }
  if (p === '/api/ai/research') {
    serveAiResearch(req, res);
    return;
  }
  if (p === '/api/ai/critic') {
    serveAiCritic(req, res);
    return;
  }
  if (p === '/api/ai/data') {
    serveAiData(req, res);
    return;
  }
  if (p === '/api/ai/office') {
    serveAiOffice(req, res);
    return;
  }
  if (p === '/api/ai/office/file') {
    serveAiOfficeFile(req, res);
    return;
  }
  if (p === '/api/ai/office/build') {
    serveAiOfficeBuild(req, res);
    return;
  }
  if (p === '/api/ai/office/example') {
    serveAiOfficeExample(req, res);
    return;
  }
  if (p === '/api/ai/office/extract') {
    serveAiOfficeExtract(req, res);
    return;
  }
  if (p === '/api/ai/office/files') {
    serveAiOfficeFiles(req, res);
    return;
  }
  if (p === '/api/ai/office/preview') {
    serveAiOfficePreview(req, res);
    return;
  }
  if (p === '/api/ai/office/compose/convert') {
    serveAiOfficeConvert(req, res);
    return;
  }
  if (p === '/api/ai/office/translate-spec') {
    serveAiOfficeTranslateSpec(req, res);
    return;
  }
  if (p === '/api/ai/generate-set-events') {
    serveGenerateSetEvents(req, res);
    return;
  }
  if (p === '/api/ai/generate-set') {
    serveGenerateSet(req, res);
    return;
  }
  if (p === '/api/ai/code') {
    serveAiCode(req, res);
    return;
  }
  if (p === '/api/ai/translate') {
    serveAiTranslate(req, res);
    return;
  }
  if (p === '/api/ai/image') {
    serveAiImage(req, res);
    return;
  }
  if (p === '/api/progress') {
    serveProgress(req, res);
    return;
  }
  if (p === '/api/project-readme') {
    serveProjectReadme(req, res);
    return;
  }
  if (p.startsWith('/api/')) {
    return send(res, 404, JSON.stringify({ error: 'unknown api' }), TYPES['.json']);
  }
  if (p === '/ollama/api/version') {
    serveOllamaVersion(req, res);
    return;
  }
  if (p === '/ollama/api/chat') {
    serveOllamaChat(req, res);
    return;
  }
  if (p.startsWith('/problems/')) {
    return servePublicProblem(req, res, p);
  }
  // ── React/Vite migration cutover (Phase 6) ─────────────────────────────────
  // Narrow routes to the new build for the trainer/hub HTML shells + their shared hashed
  // asset directory. Chacha no longer has its own app/route (folded into the Hub as
  // sections) — /chacha and /chacha/ redirect there. Deeper chacha paths (/chacha/data/*,
  // /chacha/problems/*, /chacha/office/*) intentionally fall through unchanged to
  // serveStatic below, since the Hub's folded-in sections still read those static files
  // straight from public/chacha/.
  if (p.startsWith('/assets/')) {
    return serveDistWeb(res, p);
  }
  if (p === '/' || p === '/index.html') {
    return serveDistWeb(res, '/index.html');
  }
  if (p === '/hub' || p === '/hub.html') {
    return serveDistWeb(res, '/hub/index.html');
  }
  if (p === '/chacha' || p === '/chacha/') {
    res.writeHead(301, { Location: '/hub' });
    return res.end();
  }
  return serveStatic(res, p);
});

server.listen(PORT, () => {
  console.log(`▶ Übung macht den Meister  http://localhost:${PORT}`);
});
