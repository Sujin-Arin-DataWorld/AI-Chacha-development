'use strict';

const DEFAULT_QWEN_MODEL = 'qwen2.5-coder:3b';
const DEFAULT_LLAMA_MODEL = 'llama3.2:3b';
const DEFAULT_NVIDIA_MODEL = 'nvidia/nemotron-3-ultra-550b-a55b';

function normalize(value) {
  return String(value || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function envFlag(env, key, fallback) {
  const raw = env && Object.prototype.hasOwnProperty.call(env, key) ? env[key] : undefined;
  if (raw == null || raw === '') return fallback;
  return !/^(0|false|no|off)$/i.test(String(raw).trim());
}

function remoteProviderAllowed(provider, env = process.env) {
  if (!envFlag(env, 'AI_ALLOW_REMOTE', true)) return false;
  const name = normalize(provider || env.AI_PROVIDER || 'nvidia');
  if (/^(glm|zai|z\.ai|kimi|moonshot|kimi-code)$/.test(name)) {
    return envFlag(env, 'AI_ALLOW_PAID_PROVIDERS', false);
  }
  return true;
}

function numberFromEnv(env, key, fallback) {
  const raw = env && Object.prototype.hasOwnProperty.call(env, key) ? Number(env[key]) : NaN;
  return Number.isFinite(raw) ? raw : fallback;
}

function modelsFromEnv(env = process.env) {
  return {
    qwen: env.AI_OLLAMA_MODEL || env.OLLAMA_MODEL || DEFAULT_QWEN_MODEL,
    llama: env.AI_LLAMA_MODEL || DEFAULT_LLAMA_MODEL,
    nvidia: env.AI_MODEL || env.NVIDIA_MODEL || DEFAULT_NVIDIA_MODEL,
  };
}

function scoreText(text, rules) {
  const matchedKeywords = [];
  const score = rules.reduce((sum, rule) => {
    const [pattern, weight, keyword] = Array.isArray(rule) ? rule : [rule, 1, String(rule)];
    if (!pattern.test(text)) return sum;
    matchedKeywords.push(keyword || pattern.source);
    return sum + weight;
  }, 0);
  return { score, matchedKeywords };
}

const QWEN_RULES = [
  [/\bsql\b|select|join|group\s+by|having|where|window|rank|dense_rank|row_number|쿼리/, 2, 'sql'],
  [/\bpython\b|pandas|dataframe|groupby|merge|apply|lambda|numpy|함수|function/, 2, 'python/pandas/function'],
  [/debug|syntax|traceback|error|nameerror|keyerror|indentationerror|에러|오류|디버그|문법/, 2, 'debug/syntax/traceback'],
  [/sqlite|postgres|postgresql|mysql|etl|pandera|schema|스키마|코드|리팩토링/, 2, 'database/etl/schema/code'],
];

const LLAMA_RULES = [
  [/german|deutsch|독일어|번역|문장|표현|면접\s*표현|면접표현|satz|begriff/, 3, 'german/translation/expression'],
  [/쉽게|비유|개념만|초등학생|비전공자|풀어서|직관적으로|요약|정리/, 3, 'easy/explain/analogy/summary'],
  [/면접\s*답변|자연스럽게|말투|설명문|한국어로\s*정리|부드럽게/, 2, 'interview/natural phrasing'],
];

const NVIDIA_RULES = [
  [/genesis|wiesbaden|비스바덴|open\s*data|오픈데이터|공공데이터|govdata|dcat|ckan/, 3, 'genesis/wiesbaden/open-data'],
  [/\bpdf\b|pipeline|파이프라인|deep\s*dive|딥다이브|심화\s*적용|깊게/, 3, 'pdf/pipeline/deep-dive'],
  [/문제\s*세트|문제세트|새\s*문제|생성|report|리포트|보고서|평가\s*리포트|학습\s*리포트/, 3, 'problem-set/report'],
];

const MODEL_PROFILES = {
  local: { costScore: 0, latencyScore: 0, qualityScore: 6 },
  qwen: { costScore: 1, latencyScore: 1, qualityScore: 8 },
  llama: { costScore: 1, latencyScore: 2, qualityScore: 8 },
  nvidia: { costScore: 8, latencyScore: 5, qualityScore: 10 },
};

function providerForKind(kind) {
  if (kind === 'nvidia') return 'nvidia';
  if (kind === 'local') return 'local';
  return 'ollama';
}

function feedbackAdjustment(kind, model, learning) {
  const adjustments = (learning && (learning.adjustments || learning.providerAdjustments)) || {};
  const provider = providerForKind(kind);
  const raw =
    adjustments[model] ??
    adjustments[kind] ??
    adjustments[provider] ??
    adjustments[String(model || '').toLowerCase()] ??
    0;
  const value = Number(raw);
  if (!Number.isFinite(value)) return 0;
  return Math.max(-6, Math.min(6, value));
}

function confidenceFromScore(score, explicit = false, margin = 0) {
  if (explicit) return 0.99;
  const raw = 0.58 + Math.min(0.24, score * 0.04) + Math.min(0.13, Math.max(0, margin) * 0.03);
  return Math.max(0.55, Math.min(0.95, Number(raw.toFixed(2))));
}

function routePayload(fields) {
  return {
    provider: fields.provider,
    model: fields.model,
    reason: fields.reason,
    confidence: fields.confidence,
    allowRemote: fields.allowRemote,
    retrievalNeeded: !!fields.retrievalNeeded,
    matchedKeywords: fields.matchedKeywords || [],
    scores: fields.scores || {},
    costScore: fields.costScore,
    latencyScore: fields.latencyScore,
    qualityScore: fields.qualityScore,
    feedbackAdjustment: fields.feedbackAdjustment || 0,
    valueScore: fields.valueScore,
    candidates: fields.candidates || [],
    fallback: !!fields.fallback,
  };
}

function candidate(kind, model, intentScore, matchedKeywords, reason, learning) {
  const profile = MODEL_PROFILES[kind];
  const adjustment = feedbackAdjustment(kind, model, learning);
  const valueScore = profile.qualityScore * 2 + intentScore * 3 - profile.costScore - profile.latencyScore + adjustment;
  return {
    kind,
    provider: providerForKind(kind),
    model,
    intentScore,
    matchedKeywords,
    reason,
    costScore: profile.costScore,
    latencyScore: profile.latencyScore,
    qualityScore: profile.qualityScore,
    feedbackAdjustment: adjustment,
    valueScore,
  };
}

function routeAiRequest(input = {}) {
  const env = input.env || process.env;
  const models = { ...modelsFromEnv(env), ...(input.models || {}) };
  const providerName = normalize(input.provider || env.AI_PROVIDER || 'nvidia');
  const text = normalize(
    [
      input.text,
      input.problemId,
      input.mode,
      input.studentCode,
      input.hasAttachment ? 'has attachment pdf document' : '',
    ]
      .filter(Boolean)
      .join('\n')
  );
  const mode = normalize(input.mode);
  const allowRemote = remoteProviderAllowed(providerName, env);
  const localHintAvailable = !!input.localHintAvailable;
  const learning = input.learning || {};
  const minConfidence = numberFromEnv(env, 'AI_ROUTER_MIN_CONFIDENCE', 0.6);
  const remoteMinConfidence = numberFromEnv(env, 'AI_ROUTER_REMOTE_MIN_CONFIDENCE', 0.72);

  const explicitQwen = /\bqwen\b|큐엔|큐웬/.test(text);
  const explicitLlama = /\bllama\b|라마/.test(text);
  const explicitNvidia = /\bnvidia\b|엔비디아|nemotron|\bnim\b/.test(text);
  const explicitPaidRemote = /\bglm\b|\bkimi\b|moonshot|z\.ai|zai/.test(text);

  const qwenMatch = scoreText(text, QWEN_RULES);
  const llamaMatch = scoreText(text, LLAMA_RULES);
  const nvidiaMatch = scoreText(text, NVIDIA_RULES);
  let qwenScore = qwenMatch.score;
  let llamaScore = llamaMatch.score;
  let nvidiaScore = nvidiaMatch.score;
  const qwenKeywords = [...qwenMatch.matchedKeywords];
  const llamaKeywords = [...llamaMatch.matchedKeywords];
  const nvidiaKeywords = [...nvidiaMatch.matchedKeywords];

  if (input.hasAttachment) {
    nvidiaScore += 4;
    nvidiaKeywords.push('attachment');
  }
  if (/^(generate-set|problem-set|pdf|genesis|wiesbaden|opendata|pipeline|report)$/i.test(mode)) {
    nvidiaScore += 4;
    nvidiaKeywords.push(`mode:${mode}`);
  }
  if (/^(debug|syntax|function|dialect)$/i.test(mode)) {
    qwenScore += 3;
    qwenKeywords.push(`mode:${mode}`);
  }
  // data(실데이터 읽기 전용 조회): SQL 생성은 로컬 qwen 강점 — 원격 불필요·무료·빠름.
  if (/^data$/i.test(mode)) {
    qwenScore += 3;
    qwenKeywords.push(`mode:${mode}`);
  }
  // german 모드는 2026-07-15부터 C1 튜터 모드(아래 nvidia +8) — llama 가산 목록에서 제거.
  // (제거 시점에 mode:'german'을 쓰는 fixture 0개 실측 — 기존 라우팅 무영향.)
  if (/^(translation|interview|summary)$/i.test(mode)) {
    llamaScore += 3;
    llamaKeywords.push(`mode:${mode}`);
  }
  // 오피스 문서 생성: 단순 시트/문서/디자인 스펙은 로컬 qwen이 충분(무료·빠름),
  // 슬라이드/PDF는 레이아웃·내용 판단이 무거워 nvidia 우선. 리서치는 인용·검증 때문에 nvidia.
  if (/^office-(xlsx|docx)$|^design$|^office-design$/i.test(mode)) {
    qwenScore += 3;
    qwenKeywords.push(`mode:${mode}`);
  }
  if (/^office-(pptx|pdf)$/i.test(mode)) {
    nvidiaScore += 4;
    nvidiaKeywords.push(`mode:${mode}`);
  }
  if (/^research$/i.test(mode)) {
    nvidiaScore += 4;
    nvidiaKeywords.push(`mode:${mode}`);
  }
  // critic(코드 비평·에러 분석)과 architect(파이프라인 설계·Big-O)는 명시적 심층 모드 —
  // 질문 텍스트가 코드 키워드(qwen 우세)여도 모드 선택이 이긴다 (+8: qwen 키워드 다수를 뒤집는 크기).
  // german/schreiben(C1 튜터·첨삭): C1 품질은 로컬 3B로 부족 — NIM 우선. 독일어 질문 텍스트가
  // LLAMA_RULES에 +3~6으로 걸리므로 +8이어야 확실히 뒤집힌다. 원격 차단 시 폴백은 후보 정렬상 llama.
  if (/^(critic|architect|german|schreiben)$/i.test(mode)) {
    nvidiaScore += 8;
    nvidiaKeywords.push(`mode:${mode}`);
  }

  const candidates = [
    candidate('qwen', models.qwen, qwenScore, qwenKeywords, 'SQL/Python/code/debug/syntax/function 후보', learning),
    candidate('llama', models.llama, llamaScore, llamaKeywords, '독일어/번역/쉬운 설명/비유/요약 후보', learning),
    candidate('nvidia', models.nvidia, nvidiaScore, nvidiaKeywords, 'GENESIS/Wiesbaden/Open Data/PDF/pipeline/deep dive/report 후보', learning),
  ]
    .filter((item) => item.kind !== 'nvidia' || allowRemote)
    .sort((a, b) => b.valueScore - a.valueScore || b.intentScore - a.intentScore || a.kind.localeCompare(b.kind));

  const scores = {
    qwen: qwenScore,
    llama: llamaScore,
    nvidia: nvidiaScore,
  };

  const fromCandidate = (selected, reason, explicit = false, fallback = false) => {
    const second = candidates.find((item) => item.kind !== selected.kind) || selected;
    const confidence = confidenceFromScore(selected.intentScore, explicit, selected.valueScore - second.valueScore);
    return routePayload({
      provider: selected.provider,
      model: selected.model,
      reason,
      confidence,
      allowRemote,
      retrievalNeeded: selected.kind === 'nvidia' || (fallback && nvidiaScore > 0),
      matchedKeywords: selected.matchedKeywords,
      scores,
      costScore: selected.costScore,
      latencyScore: selected.latencyScore,
      qualityScore: selected.qualityScore,
      feedbackAdjustment: selected.feedbackAdjustment,
      valueScore: selected.valueScore,
      candidates: candidates.map((item) => ({
        provider: item.provider,
        model: item.model,
        intentScore: item.intentScore,
        costScore: item.costScore,
        latencyScore: item.latencyScore,
        qualityScore: item.qualityScore,
        feedbackAdjustment: item.feedbackAdjustment,
        valueScore: item.valueScore,
        matchedKeywords: item.matchedKeywords,
      })),
      fallback,
    });
  };

  const qwenCandidate = candidate('qwen', models.qwen, Math.max(qwenScore, 1), qwenKeywords, '', learning);
  const llamaCandidate = candidate('llama', models.llama, Math.max(llamaScore, 1), llamaKeywords, '', learning);
  const nvidiaCandidate = candidate('nvidia', models.nvidia, Math.max(nvidiaScore, 1), nvidiaKeywords, '', learning);

  if (explicitQwen) return fromCandidate(qwenCandidate, '사용자가 Qwen/큐엔을 명시했습니다.', true);
  if (explicitLlama) return fromCandidate(llamaCandidate, '사용자가 Llama/라마를 명시했습니다.', true);
  if (explicitNvidia) {
    if (allowRemote) return fromCandidate(nvidiaCandidate, '사용자가 NVIDIA/Nemotron/NIM을 명시했습니다.', true);
    return fromCandidate(qwenCandidate, 'AI_ALLOW_REMOTE=false라 NVIDIA 호출을 차단하고 로컬 Qwen으로 내립니다.', false, true);
  }
  if (explicitPaidRemote && !remoteProviderAllowed(providerName, env)) {
    return fromCandidate(qwenCandidate, 'GLM/Kimi 같은 유료 원격 provider는 명시적 env 허용 전까지 비활성화됩니다.', false, true);
  }

  if (localHintAvailable) {
    const selected = candidate('local', 'free-local-template', 10, ['local_hints'], 'local_hints', learning);
    return routePayload({
      provider: 'local',
      model: 'free-local-template',
      reason: 'local_hints가 답할 수 있어 원격 모델을 호출하지 않습니다.',
      confidence: 0.95,
      allowRemote,
      retrievalNeeded: false,
      matchedKeywords: ['local_hints'],
      scores,
      costScore: selected.costScore,
      latencyScore: selected.latencyScore,
      qualityScore: selected.qualityScore,
      valueScore: selected.valueScore,
      candidates: [],
    });
  }

  let selected = candidates[0] || qwenCandidate;
  let reason = selected.reason;
  let fallback = false;

  if (selected.kind === 'nvidia') {
    const selectedConfidence = confidenceFromScore(
      selected.intentScore,
      false,
      selected.valueScore - ((candidates[1] && candidates[1].valueScore) || 0)
    );
    if (selectedConfidence < remoteMinConfidence) {
      selected = candidates.find((item) => item.kind === 'llama') || candidates.find((item) => item.kind === 'qwen') || selected;
      reason = `NVIDIA 후보 confidence ${selectedConfidence}가 remote threshold ${remoteMinConfidence}보다 낮아 로컬 모델로 내립니다.`;
      fallback = true;
    }
  }

  const draft = fromCandidate(selected, reason, false, fallback);
  if (draft.confidence < minConfidence && selected.kind !== 'llama') {
    const llamaFallback = candidates.find((item) => item.kind === 'llama');
    if (llamaFallback) {
      return fromCandidate(
        llamaFallback,
        `라우팅 confidence ${draft.confidence}가 threshold ${minConfidence}보다 낮아 Llama 설명 모델로 재배정합니다.`,
        false,
        true
      );
    }
  }
  if (selected.kind === 'nvidia') {
    return fromCandidate(selected, 'GENESIS/Wiesbaden/Open Data/PDF/pipeline/deep dive/report 성격이라 NVIDIA를 우선합니다.', false, fallback);
  }
  if (selected.kind === 'llama') {
    return fromCandidate(selected, '독일어/번역/표현/쉬운 설명/비유/요약 성격이라 Llama를 우선합니다.', false, fallback);
  }
  if (selected.intentScore > 0) {
    return fromCandidate(selected, 'SQL/Python/code/debug/syntax/function 성격이라 Qwen을 우선합니다.', false, fallback);
  }
  return fromCandidate(qwenCandidate, '기본 무료 로컬 코딩 코치로 Qwen을 사용합니다.', false, fallback);
}

function secretValues(env = process.env) {
  return Object.entries(env || {})
    .filter(([key, value]) => /(?:KEY|TOKEN|SECRET|PASSWORD|PASS|CREDENTIAL)/i.test(key) && String(value || '').length >= 8)
    .map(([, value]) => String(value))
    .filter(Boolean);
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function redactSecrets(value, env = process.env) {
  let text = String(value || '');
  for (const secret of secretValues(env)) {
    text = text.replace(new RegExp(escapeRegExp(secret), 'g'), '[REDACTED_SECRET]');
  }
  text = text.replace(
    /\b((?:AI|NVIDIA|NIM|OPENAI|DEEPSEEK|OPENROUTER|ZAI|KIMI|MOONSHOT|API)[A-Z0-9_]*(?:API_)?KEY\s*=\s*)([^\s'"`]+)/gi,
    '$1[REDACTED_SECRET]'
  );
  text = text.replace(/\bBearer\s+[A-Za-z0-9._-]{12,}/gi, 'Bearer [REDACTED_SECRET]');
  text = text.replace(/\b(?:sk|nvapi|nim|nvidia|ghp|github_pat)_[A-Za-z0-9._-]{12,}/gi, '[REDACTED_SECRET]');
  return text;
}

function sanitizeMessages(messages, env = process.env) {
  return (messages || []).map((message) => ({
    ...message,
    content: redactSecrets(message && message.content, env),
  }));
}

module.exports = {
  DEFAULT_LLAMA_MODEL,
  DEFAULT_NVIDIA_MODEL,
  DEFAULT_QWEN_MODEL,
  redactSecrets,
  remoteProviderAllowed,
  routeAiRequest,
  sanitizeMessages,
};
