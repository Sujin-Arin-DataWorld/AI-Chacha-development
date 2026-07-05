// 원격 무료 티어 레이트리밋 안전판 (NVIDIA NIM 40 RPM · Groq TPM 등 공용).
//
// 배경(실측): 노트북 라운드2 증류가 Groq TPM 한도로 43섹션 중 12개에서 중단됐고,
// NVIDIA NIM 재발급 키는 40 RPM 한도다. 재시도만으로는 한도 자체를 계속 때리므로
// ① 호출 간 최소 간격으로 429를 예방하고 ② 그래도 429가 오면 지수 백오프로 견딘다.
//
// 사용: pacedCallWithRetry(() => callChat(config, messages, options))
// 간격은 AI_REMOTE_MIN_INTERVAL_MS (기본 1600ms ≈ 분당 ~37콜 < 40 RPM).
'use strict';

const DEFAULT_MIN_INTERVAL_MS = 1600;

function minIntervalMs(env = process.env) {
  const raw = Number(env.AI_REMOTE_MIN_INTERVAL_MS);
  if (Number.isFinite(raw) && raw >= 0) return raw;
  return DEFAULT_MIN_INTERVAL_MS;
}

// 순수 함수 — 마지막 호출 시각·현재 시각으로 부족한 대기 시간을 계산한다.
function waitBeforeNextCall(lastCallAt, now, intervalMs) {
  if (!lastCallAt) return 0;
  const elapsed = now - lastCallAt;
  return elapsed >= intervalMs ? 0 : intervalMs - elapsed;
}

function isRateLimitMessage(message) {
  // ResourceExhausted / "request limit reached"는 NIM 공용 워커의 동시 처리 한도(혼잡)다 —
  // 2026-07-05 v2 합성 실측: "ResourceExhausted: Worker local total request limit reached (33/32)".
  // 크레딧 고갈(403)과 다르고, 분 단위 백오프가 맞는 부류라 레이트리밋으로 분류한다.
  return /429|rate.?limit|too many requests|quota|resource.?exhausted|request limit reached/i.test(String(message || ''));
}

// 백오프 계획: 429는 15s→30s→60s (한도 창이 분 단위라 짧은 재시도는 낭비),
// 그 외 일시 오류는 기존 파이프라인 값 유지(2s→4s).
function backoffDelayMs(message, attempt) {
  if (isRateLimitMessage(message)) return Math.min(15000 * 2 ** attempt, 60000);
  return attempt === 0 ? 2000 : 4000;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function createPacer(options = {}) {
  const interval = options.intervalMs == null ? minIntervalMs() : options.intervalMs;
  let lastCallAt = 0;
  return async function pace() {
    const wait = waitBeforeNextCall(lastCallAt, Date.now(), interval);
    if (wait > 0) await sleep(wait);
    lastCallAt = Date.now();
  };
}

// 프로세스 전역 공유 페이서 — 한 스크립트 안의 모든 원격 호출이 같은 간격을 지킨다.
const sharedPace = createPacer();

// 페이싱 + 재시도 통합 래퍼.
// 일반 오류는 retries회(기본 2), 429는 별도로 rateLimitRetries회(기본 3, 15s→30s→60s).
async function pacedCallWithRetry(fn, options = {}) {
  const retries = options.retries == null ? 2 : options.retries;
  const rateLimitRetries = options.rateLimitRetries == null ? 3 : options.rateLimitRetries;
  const onWait = typeof options.onWait === 'function' ? options.onWait : null;
  let lastError = null;
  let rateLimitHits = 0;
  let otherFailures = 0;
  for (;;) {
    try {
      await sharedPace();
      return await fn();
    } catch (e) {
      lastError = e;
      const msg = String((e && e.message) || e);
      if (isRateLimitMessage(msg)) {
        if (rateLimitHits >= rateLimitRetries) break;
        const delay = backoffDelayMs(msg, rateLimitHits);
        rateLimitHits += 1;
        if (onWait) onWait({ kind: 'rate-limit', attempt: rateLimitHits, delayMs: delay, message: msg });
        await sleep(delay);
      } else {
        if (otherFailures >= retries) break;
        const delay = backoffDelayMs(msg, otherFailures);
        otherFailures += 1;
        if (onWait) onWait({ kind: 'error', attempt: otherFailures, delayMs: delay, message: msg });
        await sleep(delay);
      }
    }
  }
  throw lastError;
}

module.exports = {
  DEFAULT_MIN_INTERVAL_MS,
  backoffDelayMs,
  createPacer,
  isRateLimitMessage,
  minIntervalMs,
  pacedCallWithRetry,
  waitBeforeNextCall,
};
