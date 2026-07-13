'use strict';

// trace-sft — .agents/skills/chacha-process/traces.md(append-only 세션 사고 트레이스)의
// 큐레이션 완료 블록을 행동 SFT 레코드로 결정적 변환한다 (원격콜 0, 창작 0 — 원문 재배치만).
//
// 게이트: 세션 블록에 신형식 필수 필드 3종(모델·해결·검증·코딩·→chacha 교육)이 모두 있고,
// 각 값에 ⚠️가 없고, →chacha 교육 값 길이 ≥ 20인 세션만 변환 대상이다. 기존 세션(A~L)에는
// 이 3필드가 없으므로 현재는 0건 산출이 정상이다 — 그것이 게이트가 작동한다는 증거다.
// (exemplar-sft.js와 동일한 {messages:[system,user,assistant], meta} 형태를 따른다.)

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const TRACES_REL_PATH = path.join('.agents', 'skills', 'chacha-process', 'traces.md');

// 신형식 필수 필드 3종 라벨 (세션 블록 레벨 — 단위 블록 안에 있어도 인정)
const SESSION_FIELD_LABELS = {
  model: '모델',
  solveVerifyCode: '해결·검증·코딩',
};

// 교육 필드는 세 표기가 공존한다 (→Chacha 교육 · →chacha 교육 · 교육(→chacha)) —
// CLAUDE.md 규율 3·traces.md 템플릿·실제 세션 블록이 각기 다른 표기를 써서 전부 수용한다.
const TEACH_LABEL_SOURCE = '(?:→[Cc]hacha\\s*교육|교육\\s*\\(→chacha\\))';

// 단위 블록(### ...) 필드 라벨
const UNIT_FIELD_LABELS = {
  situation: '상황',
  thought: '사고',
  action: '행동',
  result: '결과',
  lesson: '교훈',
};

function sha1(text) {
  return crypto.createHash('sha1').update(text).digest('hex').slice(0, 12);
}

function clip(text, max) {
  const s = String(text || '').trim();
  return s.length <= max ? s : `${s.slice(0, max)}…`;
}

function escapeRegExp(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// 라벨 패턴(`- **<패턴>**:`) 뒤 값을 다음 불릿 또는 다음 헤딩(## / ###) 전까지 추출.
// 문서에 여러 번 나오면 전부 반환(등장 순서 유지) — 호출부가 첫/마지막 선택을 결정한다.
function extractFieldValuesBySource(text, labelSource) {
  const re = new RegExp(
    `-\\s*\\*\\*${labelSource}\\*\\*\\s*:([\\s\\S]*?)(?=\\n\\s*-\\s*\\*\\*|\\n#{2,3}\\s|$)`,
    'g'
  );
  const values = [];
  let m;
  while ((m = re.exec(text)) !== null) {
    values.push(m[1].trim());
  }
  return values;
}

function extractFieldValues(text, label) {
  return extractFieldValuesBySource(text, escapeRegExp(label));
}

// 마지막 등장값 (세션 블록 끝쪽 불릿 — 명세: "블록 끝쪽 불릿, 단위 블록 안에 있어도 인정")
function lastFieldValue(text, label) {
  const values = extractFieldValues(text, label);
  return values.length ? values[values.length - 1] : null;
}

function lastFieldValueBySource(text, labelSource) {
  const values = extractFieldValuesBySource(text, labelSource);
  return values.length ? values[values.length - 1] : null;
}

// traces.md 전문 → 세션 블록 배열. 세션 블록: `## <YYYY-MM-DD> · 세션 <식별자> <제목...>`
// 헤딩으로 시작, 다음 `## `(또는 EOF) 전까지. 그 안의 `### <제목>` 단위 블록도 함께 파싱.
// ``` 펜스 안을 공백으로 치환(줄바꿈 보존·길이 불변) — 인덱스를 유지한 채, 펜스 속 ##/###가
// 세션·단위 헤딩으로 오인되는 것만 막는다. traces.md 상단 템플릿 예시(```text 펜스)가 유령 세션으로
// 집계되고, 템플릿에 필드를 채우면 플레이스홀더가 학습 데이터로 유출될 수 있던 구멍의 근본 수정.
function maskFences(src) {
  return src.replace(/^```[^\n]*\n[\s\S]*?^```[ \t]*$/gm, (block) => block.replace(/[^\n]/g, ' '));
}

function parseTraceBlocks(text) {
  const src = String(text || '');
  const masked = maskFences(src);
  const headingRe = /^##[ \t]+(.+)$/gm;
  const headings = [];
  let m;
  while ((m = headingRe.exec(masked)) !== null) {
    headings.push({ title: m[1].trim(), start: m.index, bodyStart: m.index + m[0].length });
  }

  const sessions = [];
  for (let i = 0; i < headings.length; i += 1) {
    const cur = headings[i];
    const end = i + 1 < headings.length ? headings[i + 1].start : src.length;
    const body = src.slice(cur.bodyStart, end);
    const fullBlock = `${cur.title}\n${body}`;

    // 세션 헤딩의 식별자+제목: "<날짜> · 세션 <식별자 + 제목...>" 형태에서 "세션 " 뒤를 취한다.
    // 형식이 다르면 헤딩 전체를 그대로 식별자로 사용한다.
    const sessionIdMatch = cur.title.match(/세션\s*(.+)$/);
    const sessionId = sessionIdMatch ? sessionIdMatch[1].trim() : cur.title;

    // 모델은 불릿(`- **모델**:`)이 우선, 없으면 세션 헤딩 접미("— 모델: ...")에서 —
    // traces.md 템플릿이 헤딩 표기를 쓴다 (세션 N 실례).
    const headingModel = cur.title.match(/[—-]\s*모델\s*:\s*(.+)$/);
    const model =
      lastFieldValue(fullBlock, SESSION_FIELD_LABELS.model) ||
      (headingModel ? headingModel[1].trim() : null);
    const solveVerifyCode = lastFieldValue(fullBlock, SESSION_FIELD_LABELS.solveVerifyCode);
    const teachChacha = lastFieldValueBySource(fullBlock, TEACH_LABEL_SOURCE);

    // 단위 블록(### ...) 파싱 — 헤딩 탐지는 마스킹본, 내용 추출은 원문 (좌표 동일)
    const maskedBody = masked.slice(cur.bodyStart, end);
    const unitHeadingRe = /^###[ \t]+(.+)$/gm;
    const unitHeadings = [];
    let um;
    while ((um = unitHeadingRe.exec(maskedBody)) !== null) {
      unitHeadings.push({ title: um[1].trim(), start: um.index, bodyStart: um.index + um[0].length });
    }
    const units = [];
    for (let j = 0; j < unitHeadings.length; j += 1) {
      const u = unitHeadings[j];
      const uEnd = j + 1 < unitHeadings.length ? unitHeadings[j + 1].start : body.length;
      const uBody = body.slice(u.bodyStart, uEnd);
      units.push({
        title: u.title,
        situation: lastFieldValue(uBody, UNIT_FIELD_LABELS.situation),
        thought: lastFieldValue(uBody, UNIT_FIELD_LABELS.thought),
        action: lastFieldValue(uBody, UNIT_FIELD_LABELS.action),
        result: lastFieldValue(uBody, UNIT_FIELD_LABELS.result),
        // 교훈이 없으면 단위 레벨 교육(→chacha) 라인을 교훈으로 (템플릿 표기 수용)
        lesson:
          lastFieldValue(uBody, UNIT_FIELD_LABELS.lesson) ||
          lastFieldValueBySource(uBody, TEACH_LABEL_SOURCE),
      });
    }

    sessions.push({
      heading: cur.title,
      sessionId,
      model,
      solveVerifyCode,
      teachChacha,
      units,
    });
  }
  return sessions;
}

function toRecord(systemKo, user, assistant, meta) {
  return {
    messages: [
      { role: 'system', content: systemKo },
      { role: 'user', content: String(user).trim() },
      { role: 'assistant', content: String(assistant).trim() },
    ],
    meta,
  };
}

function hasWarning(...values) {
  return values.some((v) => typeof v === 'string' && v.includes('⚠️'));
}

// 적격 세션 1개 → unit 레코드 N개 + lesson 레코드 1개(있으면). 창작 없음: 고정 한국어 틀 + 원문.
function recordsForSession(session, systemKo) {
  const records = [];
  const sessionMeta = `${session.sessionId}`;

  for (const unit of session.units) {
    if (!unit.situation || unit.situation.length < 20) continue;
    if (!unit.thought || unit.thought.length < 20) continue;
    const situation = clip(unit.situation, 900);
    const assistant = unit.lesson
      ? `${unit.thought}\n\n핵심: ${unit.lesson}`
      : unit.thought;
    records.push(
      toRecord(
        systemKo,
        `작업 중 이런 상황을 만났어:\n${situation}\n어떻게 접근하는 게 맞아?`,
        assistant,
        { origin: 'trace-process', session: sessionMeta, kind: 'unit', model: session.model }
      )
    );
  }

  if (session.solveVerifyCode && session.teachChacha) {
    const solveClip = clip(session.solveVerifyCode, 700);
    records.push(
      toRecord(
        systemKo,
        `방금 이런 작업을 마쳤어: ${solveClip}\n다음에 비슷한 작업에서 지켜야 할 원칙을 정리해줘.`,
        session.teachChacha,
        { origin: 'trace-process', session: sessionMeta, kind: 'lesson', model: session.model }
      )
    );
  }

  return records;
}

// cap까지 문서 등장 순서로 취해 slice. 결정적: 세션 순서·단위 순서 = 문서 순서.
function buildTraceRecords({ rootDir, cap = 40, systemKo }) {
  const file = path.join(rootDir, TRACES_REL_PATH);
  const stats = { sessions: 0, eligible: 0, units: 0, lessons: 0, taken: 0, skippedNoFields: 0 };
  if (!fs.existsSync(file)) return { records: [], stats };

  const text = fs.readFileSync(file, 'utf-8');
  const sessions = parseTraceBlocks(text);
  stats.sessions = sessions.length;

  const allRecords = [];
  for (const session of sessions) {
    const gateOk =
      session.model &&
      session.solveVerifyCode &&
      session.teachChacha &&
      !hasWarning(session.model, session.solveVerifyCode, session.teachChacha) &&
      session.teachChacha.length >= 20;

    if (!gateOk) {
      stats.skippedNoFields += 1;
      continue;
    }
    stats.eligible += 1;

    const recs = recordsForSession(session, systemKo);
    for (const r of recs) {
      if (r.meta.kind === 'unit') stats.units += 1;
      else if (r.meta.kind === 'lesson') stats.lessons += 1;
    }
    allRecords.push(...recs);
  }

  const records = allRecords.slice(0, cap);
  stats.taken = records.length;
  return { records, stats };
}

// 페르소나 증류용 — 적격 세션의 (식별자, 교훈)만 문서 순서로 반환. buildTraceRecords와 동일 게이트.
// process-traces(whole-doc 9000자 클립)가 파일이 커지며 최신 세션 교훈을 잃는 것을 우회하기 위해,
// 전 세션의 →Chacha 교육 한 줄만 압축해 증류에 넘기는 데 쓴다 (chacha-learn-fable.js digest 분기).
function collectSessionLessons(text) {
  const sessions = parseTraceBlocks(String(text || ''));
  const out = [];
  for (const session of sessions) {
    const gateOk =
      session.model &&
      session.solveVerifyCode &&
      session.teachChacha &&
      !hasWarning(session.model, session.solveVerifyCode, session.teachChacha) &&
      session.teachChacha.length >= 20;
    if (!gateOk) continue;
    out.push({ session: session.sessionId, lesson: session.teachChacha });
  }
  return out;
}

module.exports = { buildTraceRecords, parseTraceBlocks, collectSessionLessons };
