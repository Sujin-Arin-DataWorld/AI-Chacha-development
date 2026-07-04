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

  // stream: true 로 호출한다. 비스트리밍은 전체 응답이 끝나야 헤더가 오는데,
  // Node fetch(undici)의 헤더 타임아웃(~300초)이 먼저 끊어버린다. 스트리밍은 헤더가
  // 즉시 오고 토큰이 흐르는 동안 idle 타임아웃에 걸리지 않아 느린 8GB Mac에서도 안전하다.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        messages,
        stream: true,
        keep_alive: keepAlive,
        options: modelOptions,
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      const raw = await res.text();
      let msg = raw;
      try {
        msg = (JSON.parse(raw) || {}).error || raw;
      } catch (e) { /* raw 그대로 사용 */ }
      const err = new Error(String(msg || `Ollama API 오류: ${res.status}`));
      err.statusCode = res.status >= 500 ? 502 : res.status;
      throw err;
    }
    const decoder = new TextDecoder();
    let buffer = '';
    let content = '';
    for await (const chunk of res.body) {
      buffer += decoder.decode(chunk, { stream: true });
      let newline;
      while ((newline = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, newline).trim();
        buffer = buffer.slice(newline + 1);
        if (!line) continue;
        let data;
        try {
          data = JSON.parse(line);
        } catch (e) {
          continue;
        }
        if (data.error) throw new Error(String(data.error));
        if (data.message && typeof data.message.content === 'string') content += data.message.content;
        else if (typeof data.response === 'string') content += data.response;
      }
    }
    return content;
  } catch (e) {
    if (e && e.name === 'AbortError') {
      throw new Error(`Ollama 응답 시간 초과 (${timeoutMs}ms, model=${model})`);
    }
    if (e && e.statusCode) throw e;
    if (e && /Ollama/.test(String(e.message))) throw e;
    throw new Error(`Ollama 서버(${baseUrl}) 호출 실패: ${e.message || e}`);
  } finally {
    clearTimeout(timer);
  }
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
