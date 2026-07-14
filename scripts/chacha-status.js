#!/usr/bin/env node
'use strict';

// STATUS.md 자동 생성 — "새 세션이 파일 1개로 전체 상태를 파악"하는 진입점.
// 측정 가능한 사실만 자동으로 채우고(추정 금지), '다음 할 일/최근 결정'은
// MANUAL 마커 사이를 보존한다. 실행: npm run chacha:status

const fs = require('node:fs');
const path = require('node:path');
const { execSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const STATUS_FILE = path.join(ROOT, 'STATUS.md');
const MANUAL_START = '<!-- MANUAL:START (이 블록은 자동 생성이 보존한다 — 세션이 직접 갱신) -->';
const MANUAL_END = '<!-- MANUAL:END -->';

function git(cmd) {
  try {
    return execSync(`git ${cmd}`, { cwd: ROOT, encoding: 'utf-8' }).trim();
  } catch (e) {
    return '';
  }
}

function readJson(rel) {
  try {
    return JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf-8'));
  } catch (e) {
    return null;
  }
}

function exists(rel) {
  return fs.existsSync(path.join(ROOT, rel));
}

function countJsonl(rel) {
  try {
    return fs.readFileSync(path.join(ROOT, rel), 'utf-8').split('\n').filter((l) => l.trim()).length;
  } catch (e) {
    return null;
  }
}

function preservedManual() {
  try {
    const current = fs.readFileSync(STATUS_FILE, 'utf-8');
    const start = current.indexOf(MANUAL_START);
    const end = current.indexOf(MANUAL_END);
    if (start >= 0 && end > start) return current.slice(start + MANUAL_START.length, end).trim();
  } catch (e) { /* 첫 생성 */ }
  return [
    '### 다음 할 일 (우선순위순)',
    '1. **노트북: 라운드2 재증류** — `npm run chacha:learn:round2:distill`(75~90분, 끊기면 같은 명령 재실행=성공분 캐시 재사용) → `npm run chacha:learn:round2:finish` → 산출물(knowledge/·logs/) 커밋·푸시',
    '2. Colab QLoRA 파인튜닝 (별도 세션, docs/chacha-finetune.md)',
    '3. corpus 시드 4종 공식 URL 교체 — 윈도우에서 `chacha:corpus add <URL>` (컨테이너는 네트워크 차단)',
    '4. PR #2 머지 판단 (사용자)',
    '',
    '### 상시 루틴',
    '- 주간: `npm run chacha:self-update` (오프라인 — exemplar·인덱스·피드백 통계·트리거 판정)',
    '- 월간: 재학습 사이클 (docs/chacha-self-learning.md — 트리거: 실사용 긍정 피드백 30건+)',
    '',
    '### 최근 결정 (겹치는 판단 방지용)',
    '- Groq 폴백 제거(사용자 지시) — 원격은 NIM 단일 경로, teacher 교체는 .env 3변수로',
    '- 교차 심판은 Gemini judge 권장 (AI_JUDGE_* 3변수, .env.example 예시)',
    '- 증류 규칙은 한국어 유지 (영어화 제안 기각 — 페르소나가 최종 제품이므로)',
    '- NVIDIA 40 = 크레딧 아니라 RPM 한도 (오판 정정 기록: traces.md 세션 C)',
  ].join('\n');
}

function main() {
  const branch = git('rev-parse --abbrev-ref HEAD') || '?';
  const head = git('log -1 --format="%h %s"') || '?';
  const recent = git('log --oneline -6') || '(git 이력 없음)';
  const syncLine = git('status -sb').split('\n')[0] || '';

  const fixtures = readJson('eval/fable_behavior_fixtures.json');
  const ragEval = readJson('eval/chacha_rag_eval.json');
  const routerEval = readJson('eval/chacha_router_eval.json');
  const hints = readJson('knowledge/local_hints.json');
  const exemplars = readJson('knowledge/exemplars.json');
  const skillsLock = readJson('skills-lock.json');
  const distillStore = readJson('session/fable-learning/distill-sections.json');

  const personaTargets = ['coach', 'coding', 'office', 'design', 'research'];
  const personaDone = personaTargets.filter((t) => exists(`knowledge/${t}_persona_fable.json`)).length;
  const personaLine = personaTargets
    .map((t) => `${t} ${exists(`knowledge/${t}_persona_fable.json`) ? '✅' : '❌'}`)
    .join(' · ');

  let corpusFiles = [];
  try {
    corpusFiles = fs.readdirSync(path.join(ROOT, 'corpus')).filter((f) => f.endsWith('.md'));
  } catch (e) { /* corpus 없음 */ }
  const seedCount = corpusFiles.filter((f) => f.startsWith('seed-')).length;

  const pipelineLog = countJsonl('logs/learning_pipeline.jsonl');
  let lastRun = '(기록 없음)';
  try {
    const lines = fs.readFileSync(path.join(ROOT, 'logs/learning_pipeline.jsonl'), 'utf-8').split('\n').filter((l) => l.trim());
    const last = JSON.parse(lines[lines.length - 1]);
    lastRun = `${last.runId} — 마지막 이벤트 ${last.ts} [${last.stage}] ${last.messageKo}`;
  } catch (e) { /* 없음 */ }

  const ggufs = (() => {
    try { return fs.readdirSync(path.join(ROOT, 'finetune')).filter((f) => f.endsWith('.gguf')); } catch (e) { return []; }
  })();

  // 실행기록 표(docs/chacha-finetune.md)의 데이터 행 수 — GGUF는 .gitignore라 리포에 없으므로
  // "학습 실행 여부"는 .gguf 유무가 아니라 이 표로 판정한다 (CLAUDE.md 규율 8, 2026-07-07).
  const execRuns = (() => {
    try {
      const md = fs.readFileSync(path.join(ROOT, 'docs/chacha-finetune.md'), 'utf-8');
      // QLoRA 실행기록 표 헤더는 줄머리 "## 실행 기록 ..." 하나뿐. 본문 인용(문장 속 "## 실행 기록")과
      // 섞이지 않도록 줄머리 앵커로 잡고 그 뒤(EOF까지)만 센다 — 다른 표(증류 라운드·TRACK)를 오집계 방지.
      const hm = md.match(/\n## 실행 기록[^\n]*\n([\s\S]*)$/);
      const sec = hm ? hm[1] : '';
      return sec.split('\n').filter((l) => {
        const t = l.trim();
        if (!t.startsWith('|')) return false;               // 표 행만
        if (/^\|[\s|:-]+\|?$/.test(t)) return false;        // 구분선(---)
        if (t.includes('날짜') && t.includes('트랙')) return false; // 헤더
        if (t.includes('아직 없음')) return false;          // placeholder
        return true;
      }).length;
    } catch (e) { return 0; }
  })();
  const ftStatus = ggufs.length
    ? `GGUF ${ggufs.join(', ')}`
    : (execRuns > 0
      ? `학습 실행 ${execRuns}건 기록됨 (finetune.md 실행기록) — GGUF는 로컬/레지스트리(git 제외). 배포 상태는 표의 '판정' 열 참조`
      : '학습 실행 기록 없음 (finetune.md 실행기록 표 비어있음)');

  // R7(2026-07-14): 커밋 경로 eval/results/<runId>.json의 최신 평가를 모델 현황에 반영 —
  // 요약 로그 한 줄이 아니라 fixture별 세부 점수가 리포에 남는 첫 경로.
  const latestEval = (() => {
    try {
      const dir = path.join(ROOT, 'eval', 'results');
      const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json'));
      if (!files.length) return null;
      const rows = files.map((f) => ({ f, data: JSON.parse(fs.readFileSync(path.join(dir, f), 'utf-8')) }));
      rows.sort((a, b) => String(a.data.savedAt || '').localeCompare(String(b.data.savedAt || '')));
      const last = rows[rows.length - 1];
      const byModel = {};
      for (const row of last.data.rows || []) {
        if (!row.judge || row.judge.avg == null || row.carriedForward) continue;
        (byModel[row.model] = byModel[row.model] || []).push(row.judge.avg);
      }
      const summary = Object.entries(byModel)
        .map(([m, avgs]) => `${m} ${(avgs.reduce((s, v) => s + v, 0) / avgs.length).toFixed(2)}(n=${avgs.length})`)
        .join(' · ');
      const judgeModel = (() => {
        const r = (last.data.rows || []).find((row) => row.judge && row.judge.judgeModel);
        return r ? r.judge.judgeModel : '?';
      })();
      return summary ? `${last.data.runId}: ${summary} · judge=${judgeModel} (eval/results/)` : null;
    } catch (e) { return null; }
  })();

  const auto = `# Chacha 프로젝트 현재 상태

> **이 파일이 진입점이다.** 새 세션(클로드 앱·VS Code·컨테이너·노트북 어디서든)은 이 파일을
> 먼저 읽으면 전체 상태를 파악한다. 자동 생성: \`npm run chacha:status\` — 아래 수치는 전부
> 생성 시점의 실측이다. 클로드 앱(저장소 접근 없음)에서는 이 파일 내용을 붙여넣으면 된다.

- 생성: ${new Date().toISOString()} · 브랜치 \`${branch}\` · HEAD \`${head}\`
- 동기화: \`${syncLine}\`

## 최근 커밋

\`\`\`
${recent}
\`\`\`

## 모델 현황 (파이프라인 등록 7종 — 상세: docs/fable-learning-plan.md)

| 모델 | 역할 | 상태 근거 (이 저장소에서 측정 가능한 것만) |
|---|---|---|
| Nemotron 550B (원격 NIM, 40RPM) | teacher·복잡 작업 | 요청 시 페르소나 주입 (server.js) — 키는 .env (저장소 밖) |
| chacha-qwen-fable / llama-fable (3B) | 라운드1 완료판 | coach 페르소나 내장 (라운드1: 4.13 / 3.08점) |
| chacha-qwen35-fable / llama8-fable (9B/8B) | 신세대 주력 | 노트북 Ollama에 존재 (traces 세션 D 실측) — 라운드2 페르소나 ${personaDone}/${personaTargets.length} (아래 줄 실측) |
| chacha-*-fable-**ft** (QLoRA판) | 진짜 파인튜닝 | ${ftStatus} |

- 페르소나 파일 (라운드2 산출물): ${personaLine}
- 학습 파이프라인 마지막 런: ${lastRun}${latestEval ? `\n- 최근 평가(fixture별 세부는 eval/results/): ${latestEval}` : ''}
- 증류 캐시: ${distillStore && distillStore.sections ? `${Object.keys(distillStore.sections).length}개 섹션 저장됨 (재실행 시 재사용)` : '없음 (이 머신에서 증류 실행 이력 없음)'}

## 자산 수치 (실측)

| 자산 | 수치 |
|---|---|
| 행동 픽스처 | ${fixtures && fixtures.fixtures ? fixtures.fixtures.length : '?'}개 (eval/fable_behavior_fixtures.json) |
| RAG 평가 케이스 | ${Array.isArray(ragEval) ? ragEval.length : '?'}개 · 라우터 평가 ${Array.isArray(routerEval) ? routerEval.length : (routerEval && routerEval.cases ? routerEval.cases.length : '?')}개 |
| 로컬 힌트 | ${hints ? Object.keys(hints).length : '?'}개 · exemplar ${exemplars && exemplars.count ? exemplars.count : '?'}건 |
| corpus 문서 | ${corpusFiles.length}개 (공식 PDF 추출 ${corpusFiles.length - seedCount} + 시드 ${seedCount} — 시드는 공식 URL 교체 대상) |
| 설치 스킬 | ${skillsLock && skillsLock.skills ? (Array.isArray(skillsLock.skills) ? skillsLock.skills.length : Object.keys(skillsLock.skills).length) : '?'}개 (skills-lock.json) |
| 파이프라인 로그 | ${pipelineLog == null ? '없음' : `${pipelineLog}행`} (logs/learning_pipeline.jsonl) |

## 문서 지도 (필요할 때만 따라가기)

- **파이프라인 지도(명령·스크립트·파일·"학습 여부")**: docs/chacha-pipeline-map.md — "지금 하는 게 학습이야 데이터셋이야?" 혼동 방지
- **라운드 3 정본**: docs/chacha-round3-plan.md (3a 첫 QLoRA → 3b 루프 확장 — 순서 고정)
- 실행 절차: docs/chacha-windows-runbook.md (재증류는 4.5·5절, 라운드3은 5.5절)
- **자가 개선 루프 (구독 제로 운영)**: docs/chacha-self-learning.md — 주간 \`chacha:self-update\` · 월간 재학습
- 학습 계획·이력: docs/fable-learning-plan.md · 파인튜닝: docs/chacha-finetune.md
- 결정 기록: docs/chacha-fable-import-plan.md · NvidiaSkill: docs/nvidia-skill-teaching.md
- 실데이터 조회(read-only): \`chacha:data\` — 런북 9절 (AI_DATA_DB로 켬)
- 작업 방식: .agents/skills/chacha-process/ (SKILL.md 색인, traces.md 세션 기록)
- 세션 공통 규칙: CLAUDE.md

`;

  const manual = preservedManual();
  const out = `${auto}${MANUAL_START}\n${manual}\n${MANUAL_END}\n`;
  fs.writeFileSync(STATUS_FILE, out, 'utf-8');
  console.log(`STATUS.md 갱신 완료 (${out.length}자) — 수동 블록은 보존됨`);
}

main();
