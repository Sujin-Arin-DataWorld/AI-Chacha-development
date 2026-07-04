'use strict';

const { spawnSync } = require('node:child_process');

function ollamaBaseUrl(env = process.env) {
  return String(env.AI_OLLAMA_BASE_URL || 'http://127.0.0.1:11434').replace(/\/+$/, '');
}

async function ollamaAvailable(baseUrl = ollamaBaseUrl()) {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    const res = await fetch(`${baseUrl}/api/tags`, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return { available: false, models: [] };
    const data = await res.json();
    const models = Array.isArray(data.models) ? data.models.map((m) => String(m.name || '')) : [];
    return { available: true, models };
  } catch (e) {
    return { available: false, models: [] };
  }
}

async function callOllamaChat(baseUrl, messages, options = {}) {
  const model = options.model;
  if (!model) throw new Error('callOllamaChat: model 옵션이 필요합니다.');
  const maxTokens = Number.isFinite(Number(options.maxTokens)) ? Number(options.maxTokens) : 700;
  const temperature = options.temperature == null ? 0.25 : Number(options.temperature);
  const timeoutMs = Math.max(5000, Number(options.timeoutMs) || 60000);
  // keep_alive 0 → 응답 직후 모델 언로드 (8GB RAM에서 3b 모델 2개 동시 상주 방지)
  const keepAlive = options.keepAlive == null ? '5m' : options.keepAlive;
  const modelOptions = { temperature, num_predict: maxTokens };
  // 8GB Mac에서는 KV 캐시 메모리를 줄이기 위해 num_ctx 축소가 필요할 수 있다.
  if (Number.isFinite(Number(options.numCtx))) modelOptions.num_ctx = Number(options.numCtx);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let res;
  try {
    res = await fetch(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        messages,
        stream: false,
        keep_alive: keepAlive,
        options: modelOptions,
      }),
      signal: controller.signal,
    });
  } catch (e) {
    clearTimeout(timer);
    if (e && e.name === 'AbortError') {
      throw new Error(`Ollama 응답 시간 초과 (${timeoutMs}ms, model=${model})`);
    }
    throw new Error(`Ollama 서버(${baseUrl})에 연결할 수 없습니다: ${e.message || e}`);
  }
  clearTimeout(timer);

  const raw = await res.text();
  let data = {};
  try {
    data = raw ? JSON.parse(raw) : {};
  } catch (e) {
    data = { raw };
  }
  if (!res.ok) {
    const msg = (data && data.error) || raw || `Ollama API 오류: ${res.status}`;
    const err = new Error(String(msg));
    err.statusCode = res.status >= 500 ? 502 : res.status;
    throw err;
  }
  if (data.message && typeof data.message.content === 'string') return data.message.content;
  if (typeof data.response === 'string') return data.response;
  return '';
}

async function unloadOllamaModel(baseUrl, model) {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    // /api/generate에 keep_alive: 0 + 빈 prompt → 즉시 언로드 (Ollama 공식 방법)
    await fetch(`${baseUrl}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, keep_alive: 0 }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    return true;
  } catch (e) {
    return false;
  }
}

function createOllamaModel(name, modelfilePath) {
  const result = spawnSync('ollama', ['create', name, '-f', modelfilePath], {
    encoding: 'utf-8',
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: 180000,
  });
  return {
    ok: result.status === 0,
    stdout: String(result.stdout || '').trim(),
    stderr: String(result.stderr || result.error || '').trim(),
  };
}

module.exports = {
  callOllamaChat,
  createOllamaModel,
  ollamaAvailable,
  ollamaBaseUrl,
  unloadOllamaModel,
};
