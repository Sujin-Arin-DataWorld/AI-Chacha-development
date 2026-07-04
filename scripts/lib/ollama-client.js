'use strict';

// ollama-client — 로컬 Ollama 공용 클라이언트 (server.js callOllamaAi/parseJsonFromText 포팅).
// server.js 대비 의도적 변경 2가지:
// - num_ctx 4096 명시: Ollama 기본 2048이라 프롬프트가 조용히 잘려 JSON 출력이 깨진다.
// - 기본 타임아웃 120초: 8GB M2에서 모델 콜드 로드가 60초를 넘을 수 있다.

const DEFAULT_BASE_URL = process.env.AI_OLLAMA_BASE_URL || 'http://127.0.0.1:11434';

function fetchWithTimeout(url, options, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  return fetch(url, { ...options, signal: controller.signal }).finally(() => clearTimeout(timer));
}

async function callOllama({
  baseUrl = DEFAULT_BASE_URL,
  model,
  messages,
  maxTokens = 1800,
  temperature = 0.2,
  numCtx = 4096,
  timeoutMs = 120000,
  format = null, // 'json'이면 Ollama 제약 디코딩으로 문법 유효한 JSON만 생성
}) {
  const body = {
    model,
    messages,
    stream: false,
    options: {
      temperature,
      num_predict: maxTokens,
      num_ctx: numCtx,
    },
  };
  if (format) body.format = format;
  const res = await fetchWithTimeout(
    `${baseUrl}/api/chat`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
    timeoutMs
  );
  const raw = await res.text();
  let data = {};
  try {
    data = raw ? JSON.parse(raw) : {};
  } catch (e) {
    data = { raw };
  }
  if (!res.ok) {
    const err = new Error((data.error && String(data.error)) || raw || `Ollama API 오류: ${res.status}`);
    err.statusCode = res.status >= 500 ? 502 : res.status;
    throw err;
  }
  const content =
    (data.message && typeof data.message.content === 'string' && data.message.content) ||
    (typeof data.response === 'string' && data.response) ||
    '';
  return content.trim();
}

function extractJson(text) {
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
  throw new Error('모델 응답에서 JSON 객체를 찾지 못했습니다.');
}

async function ollamaAvailable(baseUrl = DEFAULT_BASE_URL) {
  try {
    const res = await fetchWithTimeout(`${baseUrl}/api/tags`, {}, 2500);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const models = Array.isArray(data.models)
      ? data.models.map((m) => String(m.name || m.model || '')).filter(Boolean)
      : [];
    return { available: true, models };
  } catch (e) {
    return { available: false, models: [], error: e && e.name === 'AbortError' ? 'timeout' : String(e.message || e) };
  }
}

module.exports = { callOllama, extractJson, ollamaAvailable, fetchWithTimeout, DEFAULT_BASE_URL };
