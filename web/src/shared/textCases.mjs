// text_cases 채점기 — 독일어(어학) 문제의 결정적 텍스트 비교 (2026-07-15, german 트랙과 짝).
// 원칙: 코드 실행 없음·의존성 0·브라우저(germanRunner)와 Node(problems-verify)가 같은 파일을 쓴다.
// 대소문자는 **보존이 기본** — 독일어 명사 대문자(Nominalisierung 채점)가 유의미하다.
// 정답의 무한 변형은 채점 불가이므로, 출제 규칙이 시작 어구를 고정해 유한성을 보장한다
// (예: "Beginnen Sie mit »Wegen …«"). 미등재 대안은 fail로 보인다 — UI가 대안 전체를 공개하고
// "다른 표현이 맞다고 생각하면 세트에 대안 추가"를 안내한다 (채점하는 척 금지 원칙).

// 타이포그래피 문자를 ASCII로 통일 — 학습자가 어느 키보드/IME로 입력해도 같은 답이 되게 한다.
const QUOTE_RE = /[„“”«»‚‘’‹›]/g;
const DASH_RE = /[–—]/g;
const NBSP_RE = /[  ]/g;

export function normalizeText(text, options = {}) {
  let out = String(text == null ? '' : text).normalize('NFC');
  out = out.replace(QUOTE_RE, '"').replace(DASH_RE, '-').replace(NBSP_RE, ' ');
  out = out.replace(/\s+/g, ' ').trim();
  if (options.stripFinalPunct) out = out.replace(/[.!?]+$/, '').trim();
  if (options.caseInsensitive) out = out.toLowerCase();
  return out;
}

// grader: { type: 'text_cases', answers: [정답, 대안...], normalize?: {stripFinalPunct, caseInsensitive} }
// 반환: { ok, matched: 매치된 원본 정답|null, expectedAlts: 정답 원본 배열, error?: 구조 오류 }
export function gradeTextCases(userText, grader) {
  const answers = (grader && Array.isArray(grader.answers) ? grader.answers : []).filter(
    (a) => typeof a === 'string' && a.trim(),
  );
  if (!answers.length) return { ok: false, matched: null, expectedAlts: [], error: 'answers 비어 있음' };
  const opts = (grader && grader.normalize) || {};
  const user = normalizeText(userText, opts);
  if (!user) return { ok: false, matched: null, expectedAlts: answers };
  for (const answer of answers) {
    if (normalizeText(answer, opts) === user) return { ok: true, matched: answer, expectedAlts: answers };
  }
  return { ok: false, matched: null, expectedAlts: answers };
}
