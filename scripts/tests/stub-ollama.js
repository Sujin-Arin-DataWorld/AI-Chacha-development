#!/usr/bin/env node
'use strict';

// 가짜 Ollama + 원격(OpenAI 호환) 스텁 — 실모델 없는 컨테이너에서 /api/ai/help 스트리밍·
// 폴백·TTFT 경로를 실측 검증하기 위한 재검증 자산 (2026-07-14, help 스트리밍 도입과 짝).
//
// 실행:  STUB_MODE=ok node scripts/tests/stub-ollama.js [포트]
// 서버 연결:  AI_OLLAMA_BASE_URL=http://127.0.0.1:<포트> node server.js
// 원격 스텁까지: AI_API_KEY=dummy AI_BASE_URL=http://127.0.0.1:<포트> (같은 프로세스가 겸용)
//
// STUB_MODE (Ollama /api/chat에만 적용 — /chat/completions 원격 흉내는 항상 성공):
//   ok        : 조각 4개를 ~40ms 간격 NDJSON으로 방출 후 done
//   think     : <think>…</think> 태그를 청크 경계에 걸쳐 방출 (스트림 필터 검증)
//   slow-ttft : 첫 조각 전 800ms 대기 (TTFT 계측 검증)
//   fail-early: 즉시 500 (첫 토큰 전 실패 → 폴백 경로 검증)
//   fail-mid  : 조각 2개 방출 후 소켓 파괴 (스트림 중 실패 → error 이벤트 검증)
//   slow-mid  : 조각 2개 방출 후 STUB_STALL_MS(기본 3000ms) 정지 후 재개 (P3 idle 타임아웃 검증
//               — idle을 정지보다 짧게 주면 끊기고, 길게 주면 완주해야 한다)
//   never-first: 첫 토큰을 STUB_STALL_MS 동안 안 낸다 (D4 헤지 검증 — 원격이 먼저 이겨야 한다)

const http = require('node:http');

const MODE = process.env.STUB_MODE || 'ok';
const PORT = Number(process.argv[2] || process.env.STUB_PORT || 41999);

const CHUNKS = {
  ok: ['GROUP BY는 ', '행을 묶어 ', '집계함수와 함께 ', '요약하는 절입니다.'],
  // 태그가 청크 경계에 걸리는 최악 케이스 — makeThinkFilter의 pending 꼬리 처리 검증.
  think: ['<thi', 'nk>비밀 생각 유출 금지</th', 'ink>정제된 ', '답변만 보여야 합니다.'],
  'slow-ttft': ['늦게 시작했지만 ', '정상 완료되는 ', '답변입니다.'],
  'fail-mid': ['여기까지는 ', '나갔는데'],
  'slow-mid': ['앞부분은 빠르게 ', '나가고 ', '한참 멈췄다가 ', '마저 끝냅니다.'],
  'never-first': ['이 답은 헤지가 이기면 ', '클라이언트에 보이면 안 됩니다.'],
};

const STALL_MS = Number(process.env.STUB_STALL_MS || 3000);

function sendNdjsonChunks(res, pieces, { firstDelayMs = 0, gapMs = 40, thenDestroy = false } = {}) {
  res.writeHead(200, { 'Content-Type': 'application/x-ndjson' });
  let i = 0;
  const writeNext = () => {
    if (i < pieces.length) {
      res.write(`${JSON.stringify({ message: { role: 'assistant', content: pieces[i] } })}\n`);
      i += 1;
      setTimeout(writeNext, gapMs);
      return;
    }
    if (thenDestroy) {
      res.destroy();
      return;
    }
    res.write(`${JSON.stringify({ done: true })}\n`);
    res.end();
  };
  setTimeout(writeNext, firstDelayMs);
}

function readBody(req, cb) {
  let raw = '';
  req.on('data', (chunk) => { raw += chunk; });
  req.on('end', () => cb(raw));
}

const server = http.createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/api/tags') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ models: [{ name: 'qwen2.5-coder:3b' }, { name: 'llama3.2:3b' }] }));
    return;
  }
  if (req.method === 'POST' && req.url === '/api/chat') {
    readBody(req, () => {
      if (MODE === 'fail-early') {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'stub fail-early' }));
        return;
      }
      if (MODE === 'fail-mid') {
        sendNdjsonChunks(res, CHUNKS['fail-mid'], { thenDestroy: true });
        return;
      }
      if (MODE === 'slow-ttft') {
        sendNdjsonChunks(res, CHUNKS['slow-ttft'], { firstDelayMs: 800 });
        return;
      }
      if (MODE === 'slow-mid') {
        // 조각 2개 정상 방출 → STALL_MS 정지 → 나머지 방출 (수동 시퀀스 — gap 옵션으론 표현 불가)
        res.writeHead(200, { 'Content-Type': 'application/x-ndjson' });
        const pieces = CHUNKS['slow-mid'];
        const emit = (i) => res.write(`${JSON.stringify({ message: { role: 'assistant', content: pieces[i] } })}\n`);
        emit(0);
        setTimeout(() => emit(1), 40);
        setTimeout(() => {
          emit(2);
          emit(3);
          res.write(`${JSON.stringify({ done: true })}\n`);
          res.end();
        }, 40 + STALL_MS);
        return;
      }
      if (MODE === 'never-first') {
        sendNdjsonChunks(res, CHUNKS['never-first'], { firstDelayMs: STALL_MS });
        return;
      }
      sendNdjsonChunks(res, CHUNKS[MODE] || CHUNKS.ok);
    });
    return;
  }
  // 원격 NIM 흉내 (OpenAI 호환) — callAi가 치는 경로. 모드와 무관하게 항상 성공.
  if (req.method === 'POST' && req.url.endsWith('/chat/completions')) {
    readBody(req, () => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: '원격 스텁 답변입니다.' } }] }));
    });
    return;
  }
  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: `stub: unknown ${req.method} ${req.url}` }));
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`stub-ollama listening on 127.0.0.1:${PORT} (mode=${MODE})`);
});
