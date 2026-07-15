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

// thinking 모델(qwen3.5 등) 출력 정리 — 닫힌 <think>…</think> 블록은 제거하고,
// 안 닫힌 블록(토큰 한도 잘림)은 가시 답변이 없는 것이므로 빈 문자열을 반환해
// 상위가 실패로 처리하게 한다. 비-thinking 모델 출력에는 무해(매칭 없음).
// 배경: 라운드2에서 qwen3.5:9b가 250토큰 예산을 생각으로 소진 → 일괄 1점 오판정.
function stripThinking(text) {
  let s = String(text || '');
  s = s.replace(/<think>[\s\S]*?<\/think>/gi, '');
  const openIdx = s.search(/<think>/i);
  if (openIdx >= 0) s = s.slice(0, openIdx); // 안 닫힌 think 시작 이후는 전부 생각 — 버린다
  return s.trim();
}

// 스트리밍 버전 stripThinking. 토큰이 조각조각 도착하고 <think>/</think> 태그가 청크
// 경계에 걸칠 수 있으므로, 현재 think 구간 여부와 '부분 태그 후보' 꼬리를 상태로 유지한다.
// feed(chunk)는 지금 안전하게 방출 가능한 정제 텍스트만 돌려주고 태그 접두일 수 있는 꼬리는
// 다음 호출로 보류한다. flush()는 스트림 끝에서 남은 꼬리를 처리한다(think 구간이면 버림).
function makeThinkFilter() {
  const OPEN = '<think>';
  const CLOSE = '</think>';
  let inThink = false;
  let pending = '';
  // tail의 접미사가 tag의 접두사와 일치하는 최대 길이 — 아직 완결 안 된 태그 후보 길이.
  function partialLen(tail, tag) {
    const max = Math.min(tail.length, tag.length - 1);
    for (let k = max; k > 0; k -= 1) {
      if (tail.slice(tail.length - k) === tag.slice(0, k)) return k;
    }
    return 0;
  }
  function feed(chunk) {
    const s = pending + String(chunk == null ? '' : chunk);
    pending = '';
    let out = '';
    let i = 0;
    while (i < s.length) {
      if (!inThink) {
        const open = s.indexOf(OPEN, i);
        if (open < 0) {
          const tail = s.slice(i);
          const keep = partialLen(tail, OPEN);
          out += tail.slice(0, tail.length - keep);
          pending = tail.slice(tail.length - keep);
          return out;
        }
        out += s.slice(i, open);
        i = open + OPEN.length;
        inThink = true;
      } else {
        const close = s.indexOf(CLOSE, i);
        if (close < 0) {
          const tail = s.slice(i);
          pending = tail.slice(tail.length - partialLen(tail, CLOSE)); // think 구간이라 방출 안 함
          return out;
        }
        i = close + CLOSE.length;
        inThink = false;
      }
    }
    return out;
  }
  function flush() {
    const out = inThink ? '' : pending;
    pending = '';
    return out;
  }
  return { feed, flush };
}

// Ollama /api/chat 요청 본문의 단일 원천. keep_alive·think·num_predict·num_ctx·클라이언트
// options 병합을 한 곳에서 구성해, 서버의 내부 호출(callOllamaAi)과 스트리밍 프록시
// (serveOllamaChat)가 항상 같은 규칙을 쓰게 한다. keep_alive 기본은 호출자가 정한다
// (미지정 시 '5m' — Ollama 기본과 동일).
function ollamaChatRequestBody(opts = {}) {
  const body = {
    model: opts.model,
    messages: opts.messages,
    stream: opts.stream !== false, // 기본 스트리밍
    keep_alive: opts.keepAlive == null ? '5m' : opts.keepAlive,
  };
  const modelOptions = {};
  if (opts.temperature != null) modelOptions.temperature = Number(opts.temperature);
  if (Number.isFinite(Number(opts.maxTokens))) modelOptions.num_predict = Number(opts.maxTokens);
  // 8GB Mac에서는 KV 캐시 메모리를 줄이기 위해 num_ctx 축소가 필요할 수 있다.
  // null/0은 무시(Number(null)=0의 오설정 방지 — num_ctx=0은 유효 의도가 아니다).
  if (opts.numCtx != null && Number(opts.numCtx) > 0) modelOptions.num_ctx = Number(opts.numCtx);
  // 클라이언트(디자인 프론트)가 넘긴 raw options 병합 — 프록시 경로용.
  if (opts.options && typeof opts.options === 'object') Object.assign(modelOptions, opts.options);
  body.options = modelOptions;
  // thinking 모델 비활성화 (qwen3.5 등). 명시적으로 false일 때만 필드를 보낸다 —
  // think 파라미터를 모르는 구버전 Ollama는 이 필드를 무시한다.
  if (opts.think === false) body.think = false;
  return body;
}

// options.onFirstToken(tsMs): 첫 비어있지 않은 content 조각 도착 시 1회 호출 (TTFT 계측 원천).
// options.onDelta(cleanText): 있으면 makeThinkFilter로 정제된 조각을 도착 즉시 방출 —
// 반환값(전체 정제 문자열)은 그대로이므로 스트리밍은 순수 부수효과다.
async function callOllamaChat(baseUrl, messages, options = {}) {
  const model = options.model;
  if (!model) throw new Error('callOllamaChat: model 옵션이 필요합니다.');
  const maxTokens = Number.isFinite(Number(options.maxTokens)) ? Number(options.maxTokens) : 700;
  const temperature = options.temperature == null ? 0.25 : Number(options.temperature);
  const timeoutMs = Math.max(5000, Number(options.timeoutMs) || 60000);
  // P3 2단 타임아웃 (2026-07-14, 감사 F14·F21): 절대 60s 하나로는 "정상 진행 중인 스트림"도
  // 끊는다. 첫 토큰 전에는 기존 timeoutMs를 유지하고(무응답 판정), 토큰이 흐르기 시작하면
  // 청크 간 idle 간격(idleTimeoutMs)으로 전환 + 폭주 방지 총상한(totalTimeoutMs)만 둔다.
  // 둘 다 옵션 — 미지정이면 기존 동작(절대 timeoutMs) 그대로라 기존 호출부 무회귀.
  const idleTimeoutMs = Number(options.idleTimeoutMs) > 0 ? Math.max(1000, Number(options.idleTimeoutMs)) : 0;
  const totalTimeoutMs = Number(options.totalTimeoutMs) > 0 ? Math.max(timeoutMs, Number(options.totalTimeoutMs)) : 0;
  const onDelta = typeof options.onDelta === 'function' ? options.onDelta : null;
  const onFirstToken = typeof options.onFirstToken === 'function' ? options.onFirstToken : null;
  const deltaFilter = onDelta ? makeThinkFilter() : null;
  let firstTokenAt = 0;

  // stream: true 로 호출한다. 비스트리밍은 전체 응답이 끝나야 헤더가 오는데,
  // Node fetch(undici)의 헤더 타임아웃(~300초)이 먼저 끊어버린다. 스트리밍은 헤더가
  // 즉시 오고 토큰이 흐르는 동안 idle 타임아웃에 걸리지 않아 느린 8GB Mac에서도 안전하다.
  const controller = new AbortController();
  let abortReason = `Ollama 응답 시간 초과 (${timeoutMs}ms, model=${model})`;
  let timer = setTimeout(() => controller.abort(), timeoutMs);
  const rearmIdle = () => {
    if (!idleTimeoutMs) return; // 2단 미사용 — 기존 절대 타임아웃 유지
    clearTimeout(timer);
    abortReason = `Ollama 스트림 idle 초과 (${idleTimeoutMs}ms 동안 토큰 없음, model=${model})`;
    timer = setTimeout(() => controller.abort(), idleTimeoutMs);
  };
  const totalTimer = totalTimeoutMs
    ? setTimeout(() => {
      abortReason = `Ollama 총 시간 상한 초과 (${totalTimeoutMs}ms, model=${model})`;
      controller.abort();
    }, totalTimeoutMs)
    : null;
  // D2 외부 중단 전파: 호출자(예: 브라우저 이탈을 감지한 서버)가 signal로 생성 자체를 끊는다.
  const externalSignal = options.signal && typeof options.signal.addEventListener === 'function' ? options.signal : null;
  const onExternalAbort = () => {
    abortReason = '호출자가 중단함 (클라이언트 이탈 등)';
    controller.abort();
  };
  if (externalSignal) {
    if (externalSignal.aborted) onExternalAbort();
    else externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }
  try {
    const requestBody = ollamaChatRequestBody({
      model,
      messages,
      stream: true,
      temperature,
      maxTokens,
      keepAlive: options.keepAlive,
      numCtx: options.numCtx,
      think: options.think,
    });
    const res = await fetch(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(requestBody),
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
        // 신버전 Ollama는 생각을 message.thinking으로 분리해 보낸다 — content에 합치지 않는다.
        let piece = '';
        if (data.message && typeof data.message.content === 'string') piece = data.message.content;
        else if (typeof data.response === 'string') piece = data.response;
        if (piece) {
          content += piece;
          if (!firstTokenAt) {
            firstTokenAt = Date.now();
            if (onFirstToken) try { onFirstToken(firstTokenAt); } catch (e) { /* 계측은 응답을 못 깨뜨린다 */ }
          }
          rearmIdle(); // 토큰이 흐르는 동안엔 idle 간격으로만 판정 (P3)
          if (deltaFilter) {
            const clean = deltaFilter.feed(piece);
            if (clean) try { onDelta(clean); } catch (e) { /* 소비자 오류가 수집을 못 깨뜨린다 */ }
          }
        }
      }
    }
    if (deltaFilter) {
      const rest = deltaFilter.flush();
      if (rest) try { onDelta(rest); } catch (e) { /* 위와 동일 */ }
    }
    // 구버전/일부 모델은 생각을 content 안에 <think>로 내보낸다 — 항상 정리해서 반환.
    return stripThinking(content);
  } catch (e) {
    if (e && e.name === 'AbortError') {
      const err = new Error(abortReason);
      err.aborted = true;
      err.externalAbort = externalSignal ? externalSignal.aborted : false;
      throw err;
    }
    if (e && e.statusCode) throw e;
    if (e && /Ollama/.test(String(e.message))) throw e;
    throw new Error(`Ollama 서버(${baseUrl}) 호출 실패: ${e.message || e}`);
  } finally {
    clearTimeout(timer);
    if (totalTimer) clearTimeout(totalTimer);
    if (externalSignal) externalSignal.removeEventListener('abort', onExternalAbort);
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
  makeThinkFilter,
  ollamaAvailable,
  ollamaBaseUrl,
  ollamaChatRequestBody,
  stripThinking,
  unloadOllamaModel,
};
