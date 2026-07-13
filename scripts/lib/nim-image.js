'use strict';
// NVIDIA NIM 텍스트→이미지 (기본 flux.1-schnell, 무료 tier).
// 계약: POST https://ai.api.nvidia.com/v1/genai/<publisher>/<model>  (챗과 "다른 호스트"지만
//   같은 nvapi-... 키·같은 무료 크레딧 풀 — 챗은 integrate.api.nvidia.com/v1/chat/completions).
// 요청: {prompt, mode:"base", cfg_scale, width, height, seed, steps, samples}
// 응답: artifacts[0].base64 (PNG base64). 다중 소스 대조로 검증(2026-07-13), 라이브 스모크로 확정.
// flux.1-schnell은 guidance-distilled few-step 모델: steps 1~4, cfg_scale 0 권장.

const DEFAULT_IMAGE_BASE_URL = 'https://ai.api.nvidia.com/v1/genai';
const DEFAULT_IMAGE_MODEL = 'black-forest-labs/flux.1-schnell';
// 모델카드가 지원하는 이산 해상도. 벗어나면 안전 기본값 1024²로.
const ALLOWED_SIZES = new Set([
  '1024x1024', '768x1344', '1344x768', '896x1152', '1152x896', '832x1216', '1216x832',
]);

function clampSteps(n) {
  const v = Number(n);
  return Number.isFinite(v) ? Math.max(1, Math.min(4, Math.round(v))) : 4;
}

function normalizeSize(width, height) {
  const w = Number(width) || 1024;
  const h = Number(height) || 1024;
  return ALLOWED_SIZES.has(`${w}x${h}`) ? { width: w, height: h } : { width: 1024, height: 1024 };
}

function buildImageRequest(opts = {}) {
  const baseUrl = (opts.baseUrl || DEFAULT_IMAGE_BASE_URL).replace(/\/+$/, '');
  const model = opts.model || DEFAULT_IMAGE_MODEL;
  const size = normalizeSize(opts.width, opts.height);
  const body = {
    prompt: String(opts.prompt || '').slice(0, 2000),
    mode: 'base',
    cfg_scale: Number.isFinite(Number(opts.cfgScale)) ? Number(opts.cfgScale) : 0,
    width: size.width,
    height: size.height,
    seed: Number.isFinite(Number(opts.seed)) ? Number(opts.seed) : 0,
    steps: clampSteps(opts.steps),
    samples: 1,
  };
  return {
    url: `${baseUrl}/${model}`,
    headers: {
      Authorization: `Bearer ${opts.apiKey || ''}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body,
  };
}

// 응답에서 base64 이미지를 뽑아 data URI로. NVIDIA genai 스키마(artifacts[0].base64) 우선,
// 셀프호스트 NIM의 OpenAI 스타일(b64_json/image)도 방어적으로 받는다. 없으면 정직하게 throw.
function parseImageResponse(data) {
  const art = data && Array.isArray(data.artifacts) ? data.artifacts[0] : null;
  const b64 =
    (art && typeof art.base64 === 'string' && art.base64) ||
    (data && typeof data.image === 'string' && data.image) ||
    (data && typeof data.b64_json === 'string' && data.b64_json) ||
    '';
  if (!b64) {
    const reason = (art && art.finishReason) || (data && (data.status || data.detail)) || '응답에 이미지 없음';
    const err = new Error(`이미지가 생성되지 않았습니다 (${reason}).`);
    err.detail = data;
    throw err;
  }
  return {
    dataUri: b64.startsWith('data:') ? b64 : `data:image/png;base64,${b64}`,
    seed: art ? art.seed : undefined,
    finishReason: art ? art.finishReason : undefined,
  };
}

async function generateImage(opts = {}) {
  if (!opts.apiKey) {
    const e = new Error('NVIDIA API 키가 필요합니다.');
    e.statusCode = 503;
    throw e;
  }
  const fetchImpl = opts.fetchImpl || (typeof fetch !== 'undefined' ? fetch : null);
  if (!fetchImpl) {
    const e = new Error('fetch를 사용할 수 없습니다(Node 18+ 필요).');
    e.statusCode = 500;
    throw e;
  }
  const { url, headers, body } = buildImageRequest(opts);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs || 60000);
  let res;
  try {
    res = await fetchImpl(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (e) {
    // 타임아웃(abort): NVIDIA 이미지 엔드포인트가 응답을 안 주는 상태. 무료 키에 이미지 모델
    // 접근/용량이 없으면 깔끔한 403 대신 무한 대기가 관측됨(실측 2026-07-13). 정직하게 안내.
    if (e && (e.name === 'AbortError' || /abort/i.test(String(e.message || '')))) {
      const secs = Math.round((opts.timeoutMs || 60000) / 1000);
      const err = new Error(
        `NVIDIA 이미지 API가 ${secs}초 내에 응답하지 않았습니다. 무료 NVIDIA 키에 이미지 모델(flux 등) 접근/용량이 없을 수 있습니다 — 챗 크레딧과는 별개입니다. build.nvidia.com에서 이미지 모델 접근 여부를 확인하세요.`
      );
      err.statusCode = 504;
      throw err;
    }
    throw e;
  } finally {
    clearTimeout(timer);
  }
  const raw = await res.text();
  let data = {};
  try {
    data = raw ? JSON.parse(raw) : {};
  } catch (e) {
    data = { raw };
  }
  if (!res.ok) {
    const m =
      (data.error && (data.error.message || data.error)) ||
      data.message ||
      data.detail ||
      raw ||
      `HTTP ${res.status}`;
    const text = typeof m === 'string' ? m : JSON.stringify(m);
    const err = new Error(`NVIDIA 이미지 API ${res.status}: ${text.slice(0, 500)}`);
    // 401/403(권한·키)·402(크레딧)은 그대로 전달해 정직하게 안내(규율 10).
    err.statusCode = res.status === 401 ? 403 : res.status >= 500 ? 502 : res.status;
    throw err;
  }
  const parsed = parseImageResponse(data);
  return { ...parsed, model: opts.model || DEFAULT_IMAGE_MODEL };
}

module.exports = {
  DEFAULT_IMAGE_BASE_URL,
  DEFAULT_IMAGE_MODEL,
  ALLOWED_SIZES,
  clampSteps,
  normalizeSize,
  buildImageRequest,
  parseImageResponse,
  generateImage,
};
