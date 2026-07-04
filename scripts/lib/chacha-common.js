'use strict';

const fs = require('node:fs');
const path = require('node:path');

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

function clip(value, max) {
  const text = String(value || '').trim();
  if (text.length <= max) return text;
  return text.slice(0, max) + '\n...[truncated]';
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function readJsonIfExists(file, fallback = null) {
  try {
    if (!fs.existsSync(file)) return fallback;
    return JSON.parse(fs.readFileSync(file, 'utf-8'));
  } catch (e) {
    return fallback;
  }
}

function providerApiKey(provider) {
  const key = String(provider || '').toLowerCase();
  if (key === 'zai' || key === 'z.ai' || key === 'glm') return process.env.ZAI_API_KEY || '';
  if (key === 'kimi' || key === 'moonshot') return process.env.MOONSHOT_API_KEY || process.env.KIMI_API_KEY || '';
  if (key === 'kimi-code') return process.env.KIMI_API_KEY || process.env.MOONSHOT_API_KEY || '';
  if (key === 'openai') return process.env.OPENAI_API_KEY || '';
  if (key === 'deepseek') return process.env.DEEPSEEK_API_KEY || '';
  if (key === 'openrouter') return process.env.OPENROUTER_API_KEY || '';
  if (key === 'groq') return process.env.GROQ_API_KEY || '';
  return '';
}

// 원격 2차(페일오버) 설정 — NIM 무료 티어 한도/장애 시 우회로.
// AI_FALLBACK_PROVIDER=groq + GROQ_API_KEY가 있을 때만 활성. 없으면 null (폴백 없음이 기본).
// 정직 노트: Groq 무료 티어도 한도가 있다 — 이중화지 무제한이 아니다.
const FALLBACK_DEFAULTS = {
  groq: { baseUrl: 'https://api.groq.com/openai/v1', model: 'llama-3.3-70b-versatile', label: 'Groq (폴백)' },
  openrouter: { baseUrl: 'https://openrouter.ai/api/v1', model: '', label: 'OpenRouter (폴백)' },
};

function getFallbackAiConfig(root) {
  if (root) loadEnvFile(path.join(root, '.env'));
  const provider = String(process.env.AI_FALLBACK_PROVIDER || '').toLowerCase();
  if (!provider) return null;
  const apiKey = process.env.AI_FALLBACK_API_KEY || providerApiKey(provider);
  if (!apiKey) return null;
  const defaults = FALLBACK_DEFAULTS[provider] || {};
  const baseUrl = String(process.env.AI_FALLBACK_BASE_URL || defaults.baseUrl || '').replace(/\/+$/, '');
  const model = process.env.AI_FALLBACK_MODEL || defaults.model || '';
  if (!baseUrl || !model) return null;
  return {
    provider,
    providerLabel: process.env.AI_FALLBACK_LABEL || defaults.label || `${provider} (폴백)`,
    baseUrl,
    model,
    apiKey,
    coachName: process.env.AI_COACH_NAME || 'Chacha',
    profile: process.env.AI_PROFILE || 'wiesbaden-open-data-coach',
    deAssist: String(process.env.AI_DE_ASSIST || 'compact').toLowerCase(),
  };
}

function getAiConfig(root, overrides = {}) {
  loadEnvFile(path.join(root, '.env'));
  const provider = overrides.provider || process.env.AI_PROVIDER || 'nvidia';
  const providerLabel =
    overrides.providerLabel ||
    process.env.AI_PROVIDER_LABEL ||
    (provider === 'nvidia' ? 'NVIDIA NIM' : 'OpenAI-compatible');
  const baseUrl = String(
    overrides.baseUrl ||
      process.env.AI_BASE_URL ||
      process.env.NVIDIA_BASE_URL ||
      'https://integrate.api.nvidia.com/v1'
  ).replace(/\/+$/, '');
  const model =
    overrides.model ||
    process.env.AI_MODEL ||
    process.env.NVIDIA_MODEL ||
    'nvidia/nemotron-3-ultra-550b-a55b';
  const apiKey =
    overrides.apiKey ||
    process.env.AI_API_KEY ||
    providerApiKey(provider) ||
    process.env.NVIDIA_API_KEY ||
    process.env.NIM_API_KEY ||
    '';
  const coachName = process.env.AI_COACH_NAME || 'Chacha';
  const profile = process.env.AI_PROFILE || 'wiesbaden-open-data-coach';
  const deAssist = String(process.env.AI_DE_ASSIST || 'compact').toLowerCase();
  return { provider, providerLabel, baseUrl, model, apiKey, coachName, profile, deAssist };
}

function extractChatContent(data) {
  const choice = data && data.choices && data.choices[0];
  if (!choice) return '';
  if (choice.message && typeof choice.message.content === 'string') return choice.message.content;
  if (typeof choice.text === 'string') return choice.text;
  return '';
}

async function callChat(config, messages, options = {}) {
  if (!config.apiKey) {
    throw new Error('AI_API_KEY 또는 provider별 API 키가 없습니다. .env에 키를 넣어 주세요.');
  }
  const maxTokens = Number(options.maxTokens || process.env.AI_REPORT_MAX_TOKENS || 2500);
  const temperature = Number(options.temperature == null ? 0.25 : options.temperature);
  const upstream = await fetch(`${config.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: options.model || config.model,
      messages,
      temperature,
      max_tokens: Number.isFinite(maxTokens) ? maxTokens : 2500,
      stream: false,
    }),
  });
  const raw = await upstream.text();
  let data = {};
  try {
    data = raw ? JSON.parse(raw) : {};
  } catch (e) {
    data = { raw };
  }
  if (!upstream.ok) {
    const msg =
      (data.error && (data.error.message || data.error)) ||
      data.message ||
      raw ||
      `${config.providerLabel} API 오류: ${upstream.status}`;
    throw new Error(String(msg));
  }
  return extractChatContent(data).trim();
}

function timestampForFile(date = new Date()) {
  return date.toISOString().replace(/[:.]/g, '-');
}

module.exports = {
  callChat,
  clip,
  ensureDir,
  getAiConfig,
  getFallbackAiConfig,
  loadEnvFile,
  providerApiKey,
  readJsonIfExists,
  timestampForFile,
};
