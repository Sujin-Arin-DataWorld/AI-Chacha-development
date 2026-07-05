// 진행추적 · 간격반복(spaced repetition) — localStorage 영속. app.js 가 사용.
// 트레이너 채점 결과(통과/불일치)를 기록하고, 실패·통과한 문제를 +1/+3/+7일 간격으로
// 다시 풀도록 "복습 due" 를 계산한다. 3회 복습 통과 후 졸업(archived).
// 새로고침해도 유지(인메모리 state.solved 의 한계 보완).
const Progress = (() => {
  'use strict';

  const KEY = 'pst-progress-v1';
  const ACTIVITY_KEY = 'pst-activity-v1';
  const DAY_MS = 86400000;
  const INTERVALS = [1, 3, 7]; // 통과 streak 1·2·3 후 다음 복습까지 일수

  function load() {
    try {
      return JSON.parse(localStorage.getItem(KEY)) || {};
    } catch (e) {
      return {};
    }
  }
  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(db));
    } catch (e) {
      /* localStorage 불가(시크릿 모드 등) — 메모리로만 동작 */
    }
  }
  let db = load();

  // 일별 활동 로그: { "YYYY-MM-DD": <그날 시도 횟수> }. db(진행 기록)와 완전히 분리된
  // 별도 키에 보관 — solvedKeys()/stats() 등이 db 를 문제키 맵으로 순회하므로 메타 데이터를
  // 절대 db 에 섞지 않는다.
  function loadActivity() {
    try {
      return JSON.parse(localStorage.getItem(ACTIVITY_KEY)) || {};
    } catch (e) {
      return {};
    }
  }
  function saveActivity() {
    try {
      localStorage.setItem(ACTIVITY_KEY, JSON.stringify(activity));
    } catch (e) {
      /* localStorage 불가 — 메모리로만 동작 */
    }
  }
  let activity = loadActivity();

  // app 이 manifest 로드 후 설정. manifest 에서 사라진(이름 변경/삭제) 세트의 진행 키는
  // due 집계에서 제외 → 뱃지 카운트와 복습 큐가 어긋나지 않게 한다(데이터는 보존, 표시만 제외).
  let knownSets = null;
  function setKnownSets(ids) {
    knownSets = ids ? new Set(ids) : null;
  }
  const setIdOf = (key) => {
    const i = key.indexOf('::');
    return i < 0 ? key : key.slice(0, i);
  };

  // 로컬(브라우저) 날짜 기준 "YYYY-MM-DD". toISOString()은 UTC 기준이라 음수 UTC
  // 오프셋 지역(예: 미주)에서 로컬 자정~UTC 자정 사이 하루가 밀리는 문제가 있어 사용하지 않는다.
  function localDateStr(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }
  const todayStr = () => localDateStr(new Date());
  const addDays = (n) => localDateStr(new Date(Date.now() + n * DAY_MS));

  function get(key) {
    return db[key] || null;
  }

  // 채점 결과 기록. passed=true(통과)/false(불일치). 다음 복습일(due)을 갱신해 반환.
  function record(key, passed) {
    const day = todayStr();
    activity[day] = (activity[day] || 0) + 1;
    saveActivity();
    const e =
      db[key] ||
      { attempts: 0, passes: 0, fails: 0, streak: 0, firstTry: null, lastAttempt: null, due: null, status: 'new' };
    e.attempts += 1;
    e.lastAttempt = new Date().toISOString();
    if (e.firstTry === null) e.firstTry = !!passed; // 첫 시도 통과 여부(첫시도 통과율 측정용)
    if (passed) {
      e.passes += 1;
      e.streak += 1;
      if (e.streak > INTERVALS.length) {
        e.status = 'archived'; // +1·+3·+7 세 번 복습 통과 → 졸업
        e.due = null;
      } else {
        e.status = 'review';
        e.due = addDays(INTERVALS[e.streak - 1]);
      }
    } else {
      e.fails += 1;
      e.streak = 0; // 연속 통과 끊김
      e.status = 'review';
      e.due = addDays(INTERVALS[0]); // 실패 → 내일 다시
    }
    db[key] = e;
    save();
    return e;
  }

  // 정답 공개 기록 — 문제 엔트리에 revealed 플래그. 풀이(passes)와 별개로 유지해
  // 첫시도 통과율 등 기존 지표를 오염시키지 않는다.
  function markRevealed(key) {
    const e =
      db[key] ||
      { attempts: 0, passes: 0, fails: 0, streak: 0, firstTry: null, lastAttempt: null, due: null, status: 'new' };
    e.revealed = true;
    db[key] = e;
    save();
    return e;
  }
  const isRevealed = (key) => !!db[key] && !!db[key].revealed;

  const isSolved = (key) => !!db[key] && db[key].passes > 0;
  const isArchived = (key) => !!db[key] && db[key].status === 'archived';
  function isDue(key) {
    const e = db[key];
    if (!e || !e.due || e.status === 'archived') return false;
    if (knownSets && !knownSets.has(setIdOf(key))) return false; // manifest에서 사라진 세트
    return e.due <= todayStr();
  }

  const dueKeys = () => Object.keys(db).filter(isDue);
  const dueCount = () => dueKeys().length;
  const solvedKeys = () => Object.keys(db).filter((k) => db[k].passes > 0);

  function stats() {
    const ks = Object.keys(db);
    return {
      attempted: ks.length,
      firstTryPass: ks.filter((k) => db[k].firstTry === true).length,
      archived: ks.filter((k) => db[k].status === 'archived').length,
      due: dueCount(),
    };
  }

  function reset() {
    db = {};
    save();
  }

  // 일별 활동 로그 맵 반환: { "YYYY-MM-DD": count }.
  function getActivity() {
    return activity;
  }

  // 오늘(또는 오늘 활동이 없으면 어제)에서 뒤로 연속 활동일 수를 센다.
  // 오늘 활동이 없어도 어제까지 연속이 있었다면 당일 중에는 streak 이 0으로 떨어지지 않는다.
  function streak() {
    let cursor = new Date();
    const todayKey = todayStr();
    if (!activity[todayKey]) {
      cursor = new Date(Date.now() - DAY_MS); // 오늘 활동 없음 → 어제를 종점으로
    }
    let count = 0;
    while (true) {
      const key = localDateStr(cursor);
      if (!activity[key]) break;
      count += 1;
      cursor = new Date(cursor.getTime() - DAY_MS);
    }
    return count;
  }

  // 역대 최장 연속 활동일 수(선택 기능).
  function longestStreak() {
    const days = Object.keys(activity)
      .filter((k) => activity[k] > 0)
      .sort();
    if (!days.length) return 0;
    let longest = 1;
    let run = 1;
    for (let i = 1; i < days.length; i++) {
      const prev = new Date(days[i - 1] + 'T00:00:00Z').getTime();
      const cur = new Date(days[i] + 'T00:00:00Z').getTime();
      if (cur - prev === DAY_MS) {
        run += 1;
      } else {
        run = 1;
      }
      if (run > longest) longest = run;
    }
    return longest;
  }

  return {
    record,
    get,
    isSolved,
    isArchived,
    markRevealed,
    isRevealed,
    isDue,
    dueKeys,
    dueCount,
    solvedKeys,
    stats,
    reset,
    setKnownSets,
    activity: getActivity,
    streak,
    longestStreak,
  };
})();
