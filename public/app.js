// UI 컨트롤러: 세트/문제 로드 → 에디터 → 실행(Run) → 채점(Grade) → 힌트/해설/FAQ.
(() => {
  'use strict';

  const LEVEL_ORDER = ['기초', '심화', '현업'];
  const DAY_MS_LOCAL = 86400000;
  const LANG_LABEL = { sql: 'SQL', postgres: 'PG', python: 'PYTHON', r: 'R' };
  const langLabel = (l) => LANG_LABEL[l] || String(l).toUpperCase();
  const isSqlLike = (l) => l === 'sql' || l === 'postgres';

  const state = {
    manifest: null,
    index: null, // /api/index 결과(레벨 집계, 정답류 필드 없음)
    set: null, // 현재 문제세트(JSON)
    setId: null,
    pIndex: -1, // 현재 문제 인덱스
    cm: null, // CodeMirror 인스턴스
    code: {}, // key -> 유저가 작성 중인 코드 캐시
    solved: new Set(), // "setId::problemId"
    setCache: {}, // id -> 세트 JSON (복습 큐가 여러 세트를 끌어오기 위함)
    listGen: 0, // #problem-list 렌더 세대 토큰(비동기 복습큐 스테일 렌더 방지)
    reviewOnly: false, // '복습 대상만 보기' 필터: 현재 세트에서 due 문제만 표시
    home: false, // 현재 #problem-view 가 Meisterweg 홈 대시보드인지
    busy: false, // 실행/채점 요청 진행 중 — 버튼 disabled와 별개로 키보드 단축키 재진입 방지용
    aiStatus: null,
    aiBusy: false,
    aiAskCounts: {},
    schemaSamples: {}, // "setId::table" -> 샘플 행 HTML 캐시 (스키마 탐색기)
    hintsRevealed: {}, // "setId::problemId" -> 공개된 힌트 수 (점진 힌트)
    lastAi: null, // 마지막 AI 답변 메타 (provider/model/routerIntent) — 라우터 피드백 전송용
    setGenBusy: false,
    setGenProgress: 0,
    setGenProgressInterval: null,
    setGenStartTime: null,
    generateSetSource: null,
  };

  // ---- 유틸 ----
  const $ = (id) => document.getElementById(id);
  function escapeHtml(s) {
    return String(s)
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;');
  }
  const keyOf = (p) => `${state.setId}::${p.id}`;

  // ---- 테마(주간/야간) ----
  const THEME_KEY = 'pst-theme';
  function initialTheme() {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      if (saved === 'day' || saved === 'night') return saved;
    } catch (e) {
      /* localStorage 불가 */
    }
    const prefersLight =
      window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches;
    return prefersLight ? 'day' : 'night';
  }
  function applyTheme(mode) {
    document.documentElement.dataset.theme = mode === 'day' ? 'day' : '';
    const btn = $('theme-toggle');
    if (btn) btn.textContent = mode === 'day' ? '☾ 야간' : '☀ 주간';
    if (state.cm) state.cm.setOption('theme', mode === 'day' ? 'default' : 'material-darker');
    try {
      localStorage.setItem(THEME_KEY, mode);
    } catch (e) {
      /* localStorage 불가 */
    }
    state.theme = mode;
  }
  function initTheme() {
    applyTheme(initialTheme());
    const btn = $('theme-toggle');
    if (btn)
      btn.addEventListener('click', () => {
        applyTheme(state.theme === 'day' ? 'night' : 'day');
      });
  }

  // ---- 세트 캐시 (복습 큐가 여러 세트의 문제를 끌어오기 위함) ----
  async function fetchSet(id) {
    if (state.setCache[id]) return state.setCache[id];
    const r = await fetch('/api/set/' + encodeURIComponent(id));
    const data = await r.json();
    if (data.error) throw new Error(data.error);
    state.setCache[id] = data;
    return data;
  }

  // ---- 복습(팔로우업) UI ----
  function renderReviewBar() {
    const st = Progress.stats();
    const ftRate = st.attempted ? Math.round((st.firstTryPass / st.attempted) * 100) : 0;
    $('review-bar').innerHTML = `
      <button id="review-open" class="review-badge ${st.due ? 'has-due' : ''}" ${st.due ? '' : 'disabled'}>
        📋 오늘 복습 <strong>${st.due}</strong>
      </button>
      <div class="review-stats">시도 ${st.attempted} · 첫시도 ${ftRate}% · 졸업 ${st.archived}</div>
      <label class="review-filter"><input type="checkbox" id="review-only" ${state.reviewOnly ? 'checked' : ''}/> 이 세트에서 복습만 보기</label>`;
    const btn = $('review-open');
    if (btn) btn.addEventListener('click', openReviewQueue);
    const chk = $('review-only');
    if (chk)
      chk.addEventListener('change', () => {
        state.reviewOnly = chk.checked;
        if (state.set) renderProblemList();
      });
  }

  function refreshProgressUI() {
    renderReviewBar();
    if (state.set) renderProblemList();
    renderMeisterwegMini();
    if (state.home) renderHome();
  }

  // ---- Meisterweg 진행뷰 (레벨별 집계) ----
  // key = "setId::problemId" → 해당 문제의 level("기초"/"심화"/"현업")을 state.index 에서 찾는다.
  // manifest에서 사라진 세트의 키는 못 찾으므로 null(자동 제외).
  function levelOfKey(key) {
    if (!state.index || !state.index.sets) return null;
    const i = key.indexOf('::');
    if (i < 0) return null;
    const sid = key.slice(0, i);
    const pid = key.slice(i + 2);
    const set = state.index.sets.find((s) => s.id === sid);
    if (!set) return null;
    const p = (set.problems || []).find((x) => x.id === pid);
    return p ? p.level : null;
  }

  function progressByLevel() {
    const solved = { 기초: 0, 심화: 0, 현업: 0 };
    Progress.solvedKeys().forEach((k) => {
      const lvl = levelOfKey(k);
      if (lvl && Object.prototype.hasOwnProperty.call(solved, lvl)) solved[lvl] += 1;
    });
    const totals = (state.index && state.index.totals) || { 기초: 0, 심화: 0, 현업: 0, all: 0 };
    return { solved, totals };
  }

  function renderMeisterwegMini() {
    const el = $('meisterweg-mini');
    if (!el) return;
    if (!state.index) {
      // 폴백: index 로드 실패 시 manifest count 합 대비 전체 solved 만 표시
      const totalCount = ((state.manifest && state.manifest.sets) || []).reduce(
        (sum, s) => sum + (s.count || 0),
        0
      );
      const solvedCount = Progress.solvedKeys().length;
      el.innerHTML = `<div class="mw-mini-head"><span>Meisterweg</span><strong>${solvedCount} / ${totalCount}</strong></div>`;
      el.onclick = renderHome;
      return;
    }
    const { solved, totals } = progressByLevel();
    const pct = totals.all ? Math.round((Object.values(solved).reduce((a, b) => a + b, 0) / totals.all) * 100) : 0;
    const rows = [
      { lvl: '기초', color: 'var(--l1)' },
      { lvl: '심화', color: 'var(--l2)' },
      { lvl: '현업', color: 'var(--l3)' },
    ]
      .map(({ lvl, color }) => {
        const t = totals[lvl] || 0;
        const s = solved[lvl] || 0;
        const w = t ? Math.round((s / t) * 100) : 0;
        return `
      <div class="mw-mini-row">
        <span class="mw-mini-label">${lvl}</span>
        <span class="mw-mini-track"><span class="mw-mini-fill" style="width:${w}%;background:${color}"></span></span>
      </div>`;
      })
      .join('');
    el.innerHTML = `
      <div class="mw-mini-head"><span>Meisterweg</span><strong>${pct}%</strong></div>
      <div class="mw-mini-bars">${rows}</div>`;
    el.onclick = renderHome;
  }

  function renderHome() {
    state.home = true;
    state.pIndex = -1;
    $('sets')
      .querySelectorAll('.set-btn')
      .forEach((b) => b.classList.remove('active'));
    $('set-info').innerHTML = '';

    const st = Progress.stats();
    const { solved, totals } = progressByLevel();
    const solvedTotal = Object.values(solved).reduce((a, b) => a + b, 0);
    const allTotal = totals.all || 0;
    const overallPct = allTotal ? Math.round((solvedTotal / allTotal) * 100) : 0;
    const ftRate = st.attempted ? Math.round((st.firstTryPass / st.attempted) * 100) : 0;

    const levelDefs = [
      { lvl: '기초', de: 'Lehrling', sub: '견습 · 기초', color: 'var(--l1)' },
      { lvl: '심화', de: 'Geselle', sub: '직인 · 심화', color: 'var(--l2)' },
      { lvl: '현업', de: 'Meister', sub: '장인 · 현업', color: 'var(--l3)' },
    ];
    const levelRows = levelDefs
      .map(({ lvl, de, sub, color }) => {
        const t = totals[lvl] || 0;
        const s = solved[lvl] || 0;
        const w = t ? Math.round((s / t) * 100) : 0;
        return `
      <div class="mw-level-row">
        <div class="mw-level-top">
          <div class="mw-level-name">
            <span class="mw-level-dot" style="background:${color}"></span>
            <span>
              <div class="mw-level-title">${escapeHtml(de)}</div>
              <div class="mw-level-sub">${escapeHtml(sub)}</div>
            </span>
          </div>
          <div class="mw-level-count">${s} / ${t}</div>
        </div>
        <div class="mw-level-track"><span class="mw-level-fill" style="width:${w}%;background:${color}"></span></div>
      </div>`;
      })
      .join('');

    // 다음 단계까지 남은 문제 수: 아직 100% 미만인 첫 레벨을 기준으로 안내
    const nextLevel = levelDefs.find(({ lvl }) => (solved[lvl] || 0) < (totals[lvl] || 0));
    const remain = nextLevel ? (totals[nextLevel.lvl] || 0) - (solved[nextLevel.lvl] || 0) : 0;
    const nudgeMsg = nextLevel
      ? (st.due
          ? `오늘 복습 ${st.due}건을 먼저 처리하고, ${escapeHtml(nextLevel.de)}(${escapeHtml(nextLevel.lvl)}) 단계까지 ${remain}문제 남았습니다.`
          : `오늘 복습 없음. ${escapeHtml(nextLevel.de)}(${escapeHtml(nextLevel.lvl)}) 단계까지 ${remain}문제 남았습니다.`)
      : `오늘 복습 ${st.due}건. 모든 레벨을 완료했습니다 — 복습으로 실력을 유지하세요.`;

    $('problem-view').innerHTML = `
      <div class="mw-home">
        <div class="mw-header">
          <div>
            <h1>Meisterweg · 통계청 분석가 마스터리</h1>
            <div class="mw-sub">${allTotal}문제 중 ${solvedTotal} 완료</div>
          </div>
          <div class="mw-header-right"><span class="mw-pct">${overallPct}%</span></div>
        </div>
        <div class="mw-progress-track"><span class="mw-progress-fill" style="width:${overallPct}%"></span></div>

        <div class="mw-metrics">
          <div class="mw-metric">
            <div class="mw-metric-val">${st.due}</div>
            <div class="mw-metric-label">오늘 복습</div>
          </div>
          <div class="mw-metric">
            <div class="mw-metric-val">${Progress.streak()}일</div>
            <div class="mw-metric-label">연속</div>
          </div>
          <div class="mw-metric">
            <div class="mw-metric-val">${Progress.longestStreak()}일</div>
            <div class="mw-metric-label">최장 연속</div>
          </div>
          <div class="mw-metric">
            <div class="mw-metric-val">${ftRate}%</div>
            <div class="mw-metric-label">첫시도 통과율</div>
          </div>
          <div class="mw-metric">
            <div class="mw-metric-val">${st.archived}</div>
            <div class="mw-metric-label">마스터(졸업)</div>
          </div>
        </div>

        <div class="mw-levels">${levelRows}</div>

        <div class="mw-nudge">🧭 오늘의 한 걸음 — ${nudgeMsg}</div>

        <button id="today-session-btn" class="mw-session-btn">🎯 오늘의 세션 시작</button>

        ${renderRoadmap()}

        <div class="mw-heatmap-wrap">
          <div class="mw-heatmap-title">최근 16주 활동</div>
          <div id="mw-heatmap" class="mw-heatmap"></div>
        </div>
      </div>`;

    const sessionBtn = $('today-session-btn');
    if (sessionBtn) sessionBtn.addEventListener('click', openTodaySession);
    document.querySelectorAll('.rm-set, .rm-next').forEach((btn) => {
      btn.addEventListener('click', () => selectSet(btn.dataset.id));
    });
    renderHeatmap();
  }

  function renderNewSetForm() {
    state.home = false;
    state.pIndex = -1;
    $('sets')
      .querySelectorAll('.set-btn')
      .forEach((b) => b.classList.remove('active'));
    $('set-info').innerHTML = '';
    $('problem-view').innerHTML = `
      <div class="problem-card new-set-card">
        <div class="problem-head">
          <span class="badge level-현업">Chacha</span>
          <span class="qid">새 문제 세트 생성</span>
        </div>
        <div class="new-set-grid">
          <label class="field">
            <span>언어</span>
            <select id="new-set-lang">
              <option value="python">Python</option>
              <option value="sql">SQL / SQLite</option>
              <option value="postgres">PostgreSQL</option>
              <option value="r">R</option>
            </select>
          </label>
          <label class="field">
            <span>문제 수</span>
            <input id="new-set-count" type="number" min="3" max="12" value="9" />
          </label>
        </div>
        <label class="field">
          <span>주제 또는 JD</span>
          <textarea id="new-set-topic" rows="8" placeholder="예: pandas 시계열 입문, Wiesbaden 오픈데이터 품질검증, 이커머스 코호트 분석 JD"></textarea>
        </label>
        <div class="toolbar">
          <button class="btn primary" id="btn-generate-set">Chacha로 생성</button>
          <button class="btn ghost" id="btn-generate-cancel">취소</button>
        </div>
        <div class="new-set-progress">
          <div class="new-set-progress-track" id="new-set-progress-track">
            <div class="new-set-progress-fill" id="new-set-progress-fill"></div>
          </div>
        </div>
        <div class="output" id="new-set-output"></div>
      </div>`;

    const topic = $('new-set-topic');
    if (topic) topic.focus();
    $('btn-generate-set').addEventListener('click', generateSetWithNvidia);
    $('btn-generate-cancel').addEventListener('click', renderHome);
  }

  function setGenerateBusy(on) {
    state.setGenBusy = on;
    ['btn-generate-set', 'btn-generate-cancel'].forEach((id) => {
      const btn = $(id);
      if (btn) btn.disabled = on;
    });
    if (on) {
      startGenerateProgress();
    } else {
      completeGenerateProgress();
    }
  }

  function setGenerateProgress(percent) {
    state.setGenProgress = percent;
    const fill = $('new-set-progress-fill');
    const track = $('new-set-progress-track');
    if (fill) fill.style.width = `${percent}%`;
    if (track) track.style.opacity = percent > 0 ? '1' : '0';
  }

  function startGenerateProgress() {
    stopGenerateProgress();
    setGenerateProgress(4);
    state.setGenProgressInterval = setInterval(() => {
      if (!state.setGenBusy) return;
      const current = state.setGenProgress;
      if (current >= 92) return;
      const step = current < 45 ? 6 : current < 75 ? 3 : 1.5;
      setGenerateProgress(Math.min(92, current + step));
    }, 450);
  }

  function stopGenerateProgress() {
    if (state.setGenProgressInterval) {
      clearInterval(state.setGenProgressInterval);
      state.setGenProgressInterval = null;
    }
  }

  function completeGenerateProgress() {
    stopGenerateProgress();
    setGenerateProgress(100);
    setTimeout(() => {
      if (!state.setGenBusy) setGenerateProgress(0);
    }, 400);
  }

  function openGenerateSetStream(streamId) {
    closeGenerateSetStream();
    const url = `/api/ai/generate-set-events?id=${encodeURIComponent(streamId)}`;
    const source = new EventSource(url);
    state.generateSetSource = source;
    state.setGenStartTime = Date.now();

    source.addEventListener('progress', (event) => {
      try {
        const payload = JSON.parse(event.data);
        if (payload && typeof payload.percent === 'number') {
          setGenerateProgress(Math.min(100, Math.max(0, payload.percent)));
        }
        if (payload && payload.stage) {
          const out = $('new-set-output');
          const elapsed = state.setGenStartTime ? Math.floor((Date.now() - state.setGenStartTime) / 1000) : 0;
          const timeoutNote = elapsed >= 30 ? `<br><span class="muted">시간이 조금 더 걸릴 수 있습니다</span>` : '';
          if (out) out.innerHTML = banner('info', escapeHtml(payload.stage) + timeoutNote);
        }
        if (payload && payload.message) {
          const out = $('new-set-output');
          const elapsed = state.setGenStartTime ? Math.floor((Date.now() - state.setGenStartTime) / 1000) : 0;
          const timeoutNote = elapsed >= 30 ? `<br><span class="muted">시간이 조금 더 걸릴 수 있습니다 (${elapsed}s)</span>` : '';
          if (out) out.innerHTML = banner('info', escapeHtml(payload.message) + timeoutNote);
        }
      } catch (e) {
        // ignore invalid JSON event payload
      }
    });

    source.addEventListener('error', () => {
      if (source.readyState === EventSource.CLOSED) {
        closeGenerateSetStream();
      }
    });
  }

  function closeGenerateSetStream() {
    if (state.generateSetSource) {
      state.generateSetSource.close();
      state.generateSetSource = null;
    }
  }

  async function generateSetWithNvidia() {
    if (state.setGenBusy) return;
    const lang = $('new-set-lang').value;
    const count = Number($('new-set-count').value || 9);
    const topic = $('new-set-topic').value.trim();
    const out = $('new-set-output');
    if (!topic) {
      out.innerHTML = banner('err', '주제 또는 JD를 입력하세요.');
      return;
    }

    const streamId = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    openGenerateSetStream(streamId);
    setGenerateBusy(true);
    out.innerHTML = banner('info', 'Chacha가 문제세트를 생성 중입니다. 아래 진행바로 상태를 확인하세요.');
    try {
      const r = await fetch('/api/ai/generate-set', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lang, count, topic, streamId }),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || '문제세트 생성 실패');

      delete state.setCache[data.set.id];
      await loadManifest();
      await selectSet(data.set.id);
    } catch (e) {
      out.innerHTML = banner('err', '생성 실패') + `<pre class="errbox">${escapeHtml(e.message || e)}</pre>`;
    } finally {
      setGenerateBusy(false);
      closeGenerateSetStream();
    }
  }

  // ---- 학습 히트맵(최근 16주 × 7일, GitHub 스타일 기여 그래프) ----
  function heatmapLevel(count) {
    if (!count) return 0;
    if (count <= 2) return 1;
    if (count <= 5) return 2;
    return 3;
  }

  // 로컬 날짜 "YYYY-MM-DD" 문자열. Progress.record()가 저장하는 activity 키와 동일 기준
  // (둘 다 로컬 달력 날짜)으로 맞춰야 UTC 음수 오프셋 지역에서 칸이 하루 밀리지 않는다.
  function localDateStr(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function renderHeatmap() {
    const el = $('mw-heatmap');
    if (!el) return;
    const activity = Progress.activity();
    const WEEKS = 16;
    const DAYS = WEEKS * 7;

    // 오늘을 포함해 뒤로 DAYS-1 일 전까지, 월요일 시작 주 단위로 정렬.
    const today = new Date();
    const todayKey = localDateStr(today);
    const todayDow = (today.getDay() + 6) % 7; // 0=월 ... 6=일
    const gridEnd = new Date(today.getTime() + (6 - todayDow) * DAY_MS_LOCAL); // 이번 주 일요일
    const gridStart = new Date(gridEnd.getTime() - (DAYS - 1) * DAY_MS_LOCAL);

    const cells = [];
    for (let i = 0; i < DAYS; i++) {
      const d = new Date(gridStart.getTime() + i * DAY_MS_LOCAL);
      const key = localDateStr(d);
      const count = activity[key] || 0;
      const lvl = heatmapLevel(count);
      const future = key > todayKey;
      cells.push({ key, count, lvl, future });
    }

    // 열(주) 단위로 그룹화 — 각 열은 월~일 7칸.
    const cols = [];
    for (let w = 0; w < WEEKS; w++) cols.push(cells.slice(w * 7, w * 7 + 7));

    el.innerHTML = cols
      .map(
        (col) =>
          `<div class="mw-hm-col">${col
            .map((c) =>
              c.future
                ? `<span class="mw-hm-cell lvl-future"></span>`
                : `<span class="mw-hm-cell lvl${c.lvl}" title="${escapeHtml(c.key)} · ${c.count}회"></span>`
            )
            .join('')}</div>`
      )
      .join('');
  }

  async function openQueueItem(item) {
    if (!item) return;
    if (!(state.setId === item.sid && state.set && !state.home)) {
      await selectSet(item.sid, { preserveProblemList: true });
    }
    selectProblem(Number(item.idx));
  }

  function bindQueueItems(list) {
    list.querySelectorAll('.review-q').forEach((el) => {
      el.addEventListener('click', () => {
        openQueueItem({
          sid: el.dataset.sid,
          idx: Number(el.dataset.idx),
        });
      });
    });
  }

  // 모든 세트에 걸친 due(복습 예정) 문제를 모아 보여주고, 클릭 시 해당 세트·문제로 점프.
  async function openReviewQueue() {
    const myGen = ++state.listGen;
    const keys = Progress.dueKeys();
    const list = $('problem-list');
    list.innerHTML = '<div class="muted">복습 큐 불러오는 중…</div>';
    const bySet = {};
    keys.forEach((k) => {
      const i = k.indexOf('::');
      if (i < 0) return;
      const sid = k.slice(0, i);
      const pid = k.slice(i + 2);
      (bySet[sid] = bySet[sid] || []).push(pid);
    });
    const items = [];
    for (const sid of Object.keys(bySet)) {
      let data;
      try {
        data = await fetchSet(sid);
      } catch (e) {
        continue; // manifest에서 사라진 세트는 건너뜀
      }
      bySet[sid].forEach((pid) => {
        const idx = (data.problems || []).findIndex((p) => p.id === pid);
        if (idx >= 0) {
          const p = data.problems[idx];
          items.push({ sid, idx, lang: data.lang, level: p.level, prompt: p.prompt });
        }
      });
    }
    if (myGen !== state.listGen) return; // 로딩 중 다른 뷰로 이동 → 스테일 렌더 방지
    if (!items.length) {
      list.innerHTML = '<div class="muted">오늘 복습할 문제가 없습니다. 🎉</div>';
      return;
    }
    list.innerHTML =
      `<div class="review-head"><span>복습 큐 (${items.length})</span><button id="review-back" class="link-btn">← 세트 보기</button></div>` +
      items
        .map(
          (it) => `
        <div class="p-item review-q" data-sid="${escapeHtml(it.sid)}" data-idx="${it.idx}">
          <span class="lang-tag ${it.lang}">${langLabel(it.lang)}</span>
          <span class="level-label level-${it.level}">${it.level}</span>
          <span class="p-title">${escapeHtml(it.prompt.slice(0, 36))}${it.prompt.length > 36 ? '…' : ''}</span>
        </div>`
        )
        .join('');
    bindQueueItems(list);
    const back = $('review-back');
    if (back) {
      back.addEventListener('click', () => {
        if (state.set) renderProblemList();
        else list.innerHTML = '<div class="muted">왼쪽에서 세트를 고르세요.</div>';
      });
    }
  }

  // ---- 오늘의 세션 추천기 ----
  // 큐 구성: (a) 복습 due 전부 + (b) 기초→심화→현업 순서로, 현재 레벨이 다 찰 때까지 미해결
  // 문제로 목표 10개까지 채움(완료율이 낮다고 상급 레벨을 기초보다 앞세우지 않는다).
  // 정답류 필드는 절대 쓰지 않음(state.index 에는 id/level 만 존재 — 서버가 이미 정답 필드 제거).
  const TODAY_SESSION_TARGET = 10;
  function buildTodaySessionKeys() {
    const dueKeys = Progress.dueKeys();
    const picked = new Set(dueKeys);
    const ordered = [...dueKeys];

    if (ordered.length < TODAY_SESSION_TARGET && state.index && state.index.sets) {
      // 기초→심화→현업 순서를 항상 존중: 완료율이 100% 미만인 가장 낮은 레벨부터 채우고,
      // 그 레벨의 미해결 문제가 소진되거나 목표치를 채운 뒤에만 다음 레벨로 넘어간다.
      // (완료율만으로 정렬하면 기초를 조금만 풀고 심화/현업을 0%로 방치했을 때
      // 미착수 상급 레벨이 기초보다 먼저 추천되는 문제가 있었다.)
      for (const lvl of LEVEL_ORDER) {
        if (ordered.length >= TODAY_SESSION_TARGET) break;
        for (const set of state.index.sets) {
          if (ordered.length >= TODAY_SESSION_TARGET) break;
          for (const p of set.problems || []) {
            if (ordered.length >= TODAY_SESSION_TARGET) break;
            if (p.level !== lvl) continue;
            const key = `${set.id}::${p.id}`;
            if (picked.has(key)) continue;
            if (Progress.isSolved(key)) continue; // 미해결만
            picked.add(key);
            ordered.push(key);
          }
        }
      }
    }
    return ordered; // due 는 전부 포함, 채워넣기는 위에서 이미 TARGET 까지만 추가됨
  }

  async function openTodaySession() {
    const myGen = ++state.listGen;
    const keys = buildTodaySessionKeys();
    const list = $('problem-list');
    list.innerHTML = '<div class="muted">오늘의 세션 구성 중…</div>';
    const bySet = {};
    keys.forEach((k) => {
      const i = k.indexOf('::');
      if (i < 0) return;
      const sid = k.slice(0, i);
      const pid = k.slice(i + 2);
      (bySet[sid] = bySet[sid] || []).push(pid);
    });
    const items = [];
    for (const sid of Object.keys(bySet)) {
      let data;
      try {
        data = await fetchSet(sid);
      } catch (e) {
        continue; // manifest에서 사라진 세트는 건너뜀
      }
      bySet[sid].forEach((pid) => {
        const idx = (data.problems || []).findIndex((p) => p.id === pid);
        if (idx >= 0) {
          const p = data.problems[idx];
          items.push({ sid, idx, lang: data.lang, level: p.level, prompt: p.prompt });
        }
      });
    }
    if (myGen !== state.listGen) return; // 로딩 중 다른 뷰로 이동 → 스테일 렌더 방지
    if (!items.length) {
      list.innerHTML = '<div class="muted">오늘 세션 없음 — 모두 완료. 🎉</div>';
      return;
    }
    list.innerHTML =
      `<div class="review-head"><span>오늘의 세션 (${items.length})</span><button id="session-back" class="link-btn">← 세트 보기</button></div>` +
      items
        .map(
          (it) => `
        <div class="p-item review-q" data-sid="${escapeHtml(it.sid)}" data-idx="${it.idx}">
          <span class="lang-tag ${it.lang}">${langLabel(it.lang)}</span>
          <span class="level-label level-${it.level}">${it.level}</span>
          <span class="p-title">${escapeHtml(it.prompt.slice(0, 36))}${it.prompt.length > 36 ? '…' : ''}</span>
        </div>`
        )
        .join('');
    bindQueueItems(list);
    const back = $('session-back');
    if (back) {
      back.addEventListener('click', () => {
        if (state.set) renderProblemList();
        else list.innerHTML = '<div class="muted">왼쪽에서 세트를 고르세요.</div>';
      });
    }
    openQueueItem(items[0]);
  }

  // ---- 초기 로드 ----
  async function loadIndex() {
    try {
      const r = await fetch('/api/index');
      state.index = await r.json();
    } catch (e) {
      state.index = null; // 폴백: renderMeisterwegMini/renderHome 이 manifest count 로 대체
    }
  }

  async function loadManifest() {
    try {
      const r = await fetch('/api/manifest');
      state.manifest = await r.json();
      // german(어학) 세트는 이 클래식 프런트에 러너가 없다 — 목록에서 제외 (React 트레이너 전용,
      // 2026-07-15). 여기서 걸러야 딥링크·로드맵·오늘의 세션까지 전부 안전하다.
      if (state.manifest && Array.isArray(state.manifest.sets)) {
        state.manifest.sets = state.manifest.sets.filter((s) => s.lang !== 'german');
      }
      Progress.setKnownSets((state.manifest.sets || []).map((s) => s.id));
      renderSets();
      renderReviewBar(); // manifest 반영해 뱃지(known-sets 필터) 갱신
      await loadIndex();
      renderMeisterwegMini();
      renderHome(); // 첫 화면은 Meisterweg 홈
      // 학습 허브(hub.html) 딥링크: #set=<id> 로 진입하면 해당 세트를 자동으로 연다
      const openFromHash = () => {
        const mm = location.hash.match(/set=([^&]+)/);
        if (!mm) return;
        const id = decodeURIComponent(mm[1]);
        if (((state.manifest && state.manifest.sets) || []).some((s) => s.id === id)) selectSet(id);
      };
      openFromHash();
      window.addEventListener('hashchange', openFromHash);
    } catch (e) {
      $('sets').innerHTML = `<div class="muted">manifest 로드 실패: ${escapeHtml(e.message || e)}</div>`;
    }
  }

  const LANG_GROUP_ORDER = ['python', 'postgres', 'sql', 'r'];

  // ---- Meisterweg 로드맵 (manifest의 stage/order 주석 기반, postgres 마스터 여정) ----
  // 5단계: ⓪기초 → ①중급(다리) → ②고급 → ③실무 → ④PG16 엔지니어링(외부 프로젝트)
  const STAGE_ICONS = ['⓪', '①', '②', '③', '④'];
  const ROADMAP_STAGES = [
    { stage: 0, icon: '⓪', name: '배우기 — PostgreSQL 기초', desc: 'SELECT·WHERE·정렬·집계·JOIN·NULL·서브쿼리 (개념 카드와 함께)' },
    { stage: 1, icon: '①', name: '다지기 — 중급 다리', desc: '다중 JOIN·CTE(WITH)·뷰·윈도우 입문·문자열/날짜 — 기초와 고급 사이' },
    { stage: 2, icon: '②', name: '풀기 — 고급 문법', desc: '윈도우 함수·재귀 CTE·JSONB·집합연산·차원모델 (PGlite 실전)' },
    { stage: 3, icon: '③', name: '적용 — 실무 시나리오', desc: 'KPI·시나리오 세트 + AI 코치 실데이터(mode:data) 미션' },
    { stage: 4, icon: '④', name: '엔지니어링 — 실 PostgreSQL 16', desc: 'EXPLAIN·인덱스·트리거·RLS·파티셔닝·동시성', external: true },
  ];
  const SOFT_LOCK_PCT = 70; // 이전 단계 권장 진도 (소프트 잠금 — 차단하지 않음)

  function setsOfStage(stage) {
    return ((state.manifest && state.manifest.sets) || []).filter((s) => s.stage === stage);
  }

  // stage 진도: state.index 기준 해당 세트들의 solved/total
  function stageProgress(stage) {
    const ids = new Set(setsOfStage(stage).map((s) => s.id));
    if (!ids.size || !state.index || !state.index.sets) return { solved: 0, total: 0, pct: 0 };
    let total = 0;
    let solved = 0;
    for (const s of state.index.sets) {
      if (!ids.has(s.id)) continue;
      for (const p of s.problems || []) {
        total += 1;
        if (Progress.isSolved(`${s.id}::${p.id}`)) solved += 1;
      }
    }
    return { solved, total, pct: total ? Math.round((solved / total) * 100) : 0 };
  }

  // 추천 다음 문제: 완료되지 않은 가장 이른 stage에서 첫 미해결 문제(order/문제순).
  function recommendNext() {
    if (!state.index || !state.index.sets) return null;
    for (const st of ROADMAP_STAGES) {
      if (st.external) continue;
      const sets = setsOfStage(st.stage).slice().sort((a, b) => (a.order || 99) - (b.order || 99));
      for (const s of sets) {
        const idx = state.index.sets.find((x) => x.id === s.id);
        if (!idx) continue;
        for (const p of idx.problems || []) {
          if (!Progress.isSolved(`${s.id}::${p.id}`)) {
            return { setId: s.id, setTitle: s.title, pid: p.id, level: p.level, stage: st };
          }
        }
      }
    }
    return null;
  }

  function renderRoadmap() {
    const anyStaged = ((state.manifest && state.manifest.sets) || []).some((s) => s.stage != null);
    if (!anyStaged) return '';
    let prevPct = 100;
    const cards = ROADMAP_STAGES.map((st) => {
      const sets = setsOfStage(st.stage).slice().sort((a, b) => (a.order || 99) - (b.order || 99));
      const prog = stageProgress(st.stage);
      const done = !st.external && prog.total > 0 && prog.solved === prog.total;
      const locked = prevPct < SOFT_LOCK_PCT;
      const lockNote = locked
        ? `<div class="rm-lock">🔒 이전 단계 ${SOFT_LOCK_PCT}% 권장 (지금 ${prevPct}%) — 그래도 열 수 있어요</div>`
        : '';
      const chips = sets
        .map(
          (s) =>
            `<button type="button" class="rm-set" data-id="${escapeHtml(s.id)}">${escapeHtml(s.title.replace(/^PostgreSQL (중급|고급) [①②③④⑤⑥]*-?/, '').replace(/^PostgreSQL /, '').replace(/^Wiesbaden 통계청 — /, ''))}</button>`
        )
        .join('');
      const body = st.external
        ? `<div class="rm-desc">${escapeHtml(st.desc)}</div>
             <div class="rm-external">로컬 프로젝트 <code>projects/postgres-advanced/</code> — 실행법은 <code>RUN.md</code> ⑥. 브라우저 밖, 진짜 PostgreSQL 16으로 마무리합니다.</div>`
        : `<div class="rm-desc">${escapeHtml(st.desc)}</div>
             <div class="rm-sets">${chips || '<span class="muted">세트 준비 중</span>'}</div>`;
      const progHtml = st.external
        ? ''
        : `<div class="rm-prog"><span class="rm-prog-fill" style="width:${prog.pct}%"></span></div>
             <div class="rm-count">${prog.solved} / ${prog.total} · ${prog.pct}%</div>`;
      if (!st.external) prevPct = prog.pct;
      const badge = done ? '<span class="rm-badge">✓ 완료</span>' : '';
      return `
        <div class="rm-card ${locked ? 'locked' : ''} ${done ? 'done' : ''}">
          <div class="rm-head"><span class="rm-icon">${st.icon}</span><span class="rm-name">${escapeHtml(st.name)}</span>${badge}</div>
          ${body}
          ${progHtml}
          ${lockNote}
        </div>`;
    }).join('');
    const rec = recommendNext();
    const recHtml = rec
      ? `<button type="button" class="rm-next" data-id="${escapeHtml(rec.setId)}">👉 추천 다음: <strong>${st_short(rec.setTitle)}</strong> · ${escapeHtml(rec.pid)}(${escapeHtml(rec.level)}) 이어서 풀기</button>`
      : '<div class="rm-next-done">🎉 로드맵의 모든 문제를 풀었습니다 — 실무 시나리오와 PG16 프로젝트로 실력을 유지하세요.</div>';
    return `
      <div class="rm-wrap">
        <div class="rm-title">🗺️ PostgreSQL Meisterweg — 기초 → 중급 → 고급 → 실무 → 엔지니어링</div>
        ${recHtml}
        <div class="rm-grid">${cards}</div>
      </div>`;
  }

  function st_short(title) {
    return escapeHtml(
      String(title)
        .replace(/^PostgreSQL (중급|고급) [①②③④⑤⑥]*-?\d*\s*/, '')
        .replace(/^PostgreSQL /, '')
        .replace(/^Wiesbaden 통계청 — /, '')
        .slice(0, 32)
    );
  }

  function renderSets() {
    const sets = (state.manifest && state.manifest.sets) || [];
    if (!sets.length) {
      $('sets').innerHTML = '<div class="muted">등록된 세트가 없습니다.</div>';
      return;
    }

    // lang 별로 그룹화. 그룹 순서: LANG_GROUP_ORDER 우선, manifest 에 존재하는 lang 만.
    // 목록에 없는 lang 은 뒤에(첫 등장 순서로) 붙인다.
    // 그룹 안에서는 로드맵 (stage, order) 우선 정렬 — 주석 없는 세트는 manifest 순서 유지.
    const byLang = {};
    sets.forEach((s, i) => {
      (byLang[s.lang] = byLang[s.lang] || []).push({ ...s, _i: i });
    });
    Object.values(byLang).forEach((items) => {
      items.sort((a, b) => {
        const sa = a.stage != null ? a.stage : 99;
        const sb = b.stage != null ? b.stage : 99;
        if (sa !== sb) return sa - sb;
        const oa = a.order != null ? a.order : 999;
        const ob = b.order != null ? b.order : 999;
        if (oa !== ob) return oa - ob;
        return a._i - b._i;
      });
    });
    const knownLangs = LANG_GROUP_ORDER.filter((l) => byLang[l]);
    const extraLangs = Object.keys(byLang).filter((l) => !LANG_GROUP_ORDER.includes(l));
    const orderedLangs = knownLangs.concat(extraLangs);

    $('sets').innerHTML = orderedLangs
      .map((lang) => {
        const items = byLang[lang];
        const btns = items
          .map(
            (s) => `
        <button class="set-btn" data-id="${escapeHtml(s.id)}" data-title="${escapeHtml(s.title.toLowerCase())}">
          <span class="lang-tag ${s.lang}">${langLabel(s.lang)}</span>
          ${s.stage != null ? `<span class="stage-tag" title="Meisterweg 단계 ${s.stage}">${STAGE_ICONS[s.stage] || s.stage}</span>` : ''}
          <span class="set-title">${escapeHtml(s.title)}</span>
        </button>`
          )
          .join('');
        return `
      <details class="set-group" open>
        <summary><span>${langLabel(lang)}</span> <span class="grp-count">${items.length}</span></summary>
        ${btns}
      </details>`;
      })
      .join('');

    $('sets').querySelectorAll('.set-btn').forEach((btn) => {
      btn.addEventListener('click', () => selectSet(btn.dataset.id));
      if (state.setId && btn.dataset.id === state.setId) btn.classList.add('active');
    });

    bindSetSearch();
  }

  function bindSetSearch() {
    const input = $('set-search');
    if (!input || input.dataset.bound) return;
    input.dataset.bound = '1';
    input.addEventListener('input', () => {
      const q = input.value.trim().toLowerCase();
      const groups = $('sets').querySelectorAll('.set-group');
      if (!q) {
        groups.forEach((g) => {
          g.classList.remove('hidden');
          g.setAttribute('open', '');
          g.querySelectorAll('.set-btn').forEach((b) => b.classList.remove('hidden'));
          const countEl = g.querySelector('.grp-count');
          if (countEl) countEl.textContent = g.querySelectorAll('.set-btn').length;
        });
        return;
      }
      groups.forEach((g) => {
        let visibleCount = 0;
        const total = g.querySelectorAll('.set-btn').length;
        g.querySelectorAll('.set-btn').forEach((b) => {
          const match = (b.dataset.title || '').includes(q);
          b.classList.toggle('hidden', !match);
          if (match) visibleCount++;
        });
        const anyVisible = visibleCount > 0;
        g.classList.toggle('hidden', !anyVisible);
        if (anyVisible) g.setAttribute('open', '');
        const countEl = g.querySelector('.grp-count');
        if (countEl) countEl.textContent = `${visibleCount}/${total}`;
      });
    });
  }

  async function selectSet(id, options = {}) {
    if (state.setId === id && state.set && !state.home) return;
    state.listGen++; // 진행 중인 복습큐 렌더를 무효화
    $('sets')
      .querySelectorAll('.set-btn')
      .forEach((b) => b.classList.toggle('active', b.dataset.id === id));
    if (!options.preserveProblemList) {
      $('problem-list').innerHTML = '<div class="muted">불러오는 중…</div>';
    }
    try {
      const data = await fetchSet(id);
      state.set = data;
      state.setId = id;
      state.pIndex = -1;
      renderSetInfo();
      if (!options.preserveProblemList) {
        renderProblemList();
        if (data.problems && data.problems.length) selectProblem(0);
      }
    } catch (e) {
      if (!options.preserveProblemList) {
        $('problem-list').innerHTML = `<div class="muted">세트 로드 실패: ${escapeHtml(e.message || e)}</div>`;
      } else {
        $('problem-view').innerHTML = `<div class="empty">세트 로드 실패: ${escapeHtml(e.message || e)}</div>`;
      }
    }
  }

  function renderSetInfo() {
    const s = state.set;
    const schema = s.schema_note
      ? `<div class="schema-box">${escapeHtml(s.schema_note)}</div>`
      : '';
    const jd = s.source
      ? `<details class="jd"><summary>JD / 출처 보기</summary><div class="jd-body">${escapeHtml(s.source)}</div></details>`
      : '';
    // 세트 수업 카드(lessons[]) — 기초 세트가 "먼저 배우고 풀기"를 담당 (첫 카드만 열어둠)
    const lessons = Array.isArray(s.lessons) && s.lessons.length
      ? `<div class="lessons">${s.lessons
          .map(
            (l, i) => `
        <details class="lesson-card"${i === 0 ? ' open' : ''}>
          <summary>📚 ${escapeHtml(l.title || `수업 ${i + 1}`)}</summary>
          <div class="lesson-body">${escapeHtml(l.body || '')}${
            l.example ? `<pre class="concept-example">${escapeHtml(l.example)}</pre>` : ''
          }</div>
        </details>`
          )
          .join('')}</div>`
      : '';
    $('set-info').innerHTML = `
      <div class="set-info-card">
        <h2>${escapeHtml(s.title)} <span class="lang-tag ${s.lang}">${langLabel(s.lang)}</span></h2>
        ${schema}
        ${lessons}
        ${jd}
      </div>`;
  }

  function renderProblemList() {
    const problems = state.set.problems || [];
    const base = problems
      .map((p, i) => ({ p, i }))
      .filter((x) => !state.reviewOnly || Progress.isDue(`${state.setId}::${x.p.id}`));
    const groups = LEVEL_ORDER.map((lvl) => ({
      lvl,
      items: base.filter((x) => x.p.level === lvl),
    })).filter((g) => g.items.length);

    if (state.reviewOnly && !base.length) {
      $('problem-list').innerHTML =
        '<div class="muted">이 세트에 오늘 복습할 문제가 없습니다.</div>';
      return;
    }

    $('problem-list').innerHTML = groups
      .map(
        (g) => `
      <div class="level-group">
        <span class="level-label level-${g.lvl}">${g.lvl}</span>
        ${g.items
          .map(({ p, i }) => {
            const k = `${state.setId}::${p.id}`;
            const due = Progress.isDue(k);
            const cls = [
              Progress.isArchived(k) ? 'archived' : Progress.isSolved(k) ? 'solved' : '',
              due ? 'due' : '',
            ]
              .filter(Boolean)
              .join(' ');
            return `
          <div class="p-item ${cls}" data-idx="${i}">
            <span class="status-dot"></span>
            <span class="p-title">${escapeHtml(p.prompt.slice(0, 42))}${p.prompt.length > 42 ? '…' : ''}</span>
            ${due ? '<span class="due-badge">복습</span>' : ''}
          </div>`;
          })
          .join('')}
      </div>`
      )
      .join('');

    $('problem-list')
      .querySelectorAll('.p-item')
      .forEach((it) => it.addEventListener('click', () => selectProblem(Number(it.dataset.idx))));
    highlightActiveProblem();
  }

  function highlightActiveProblem() {
    $('problem-list')
      .querySelectorAll('.p-item')
      .forEach((it) => {
        const sameIdx = Number(it.dataset.idx) === state.pIndex;
        const sameSet = !it.dataset.sid || it.dataset.sid === state.setId;
        it.classList.toggle('active', sameIdx && sameSet);
      });
  }

  function selectProblem(idx) {
    state.pIndex = idx;
    highlightActiveProblem();
    renderProblemView();
  }

  function renderProblemView() {
    state.home = false;
    const s = state.set;
    const p = s.problems[state.pIndex];
    const lang = s.lang;
    const cached = state.code[keyOf(p)];
    const initial = cached != null ? cached : p.starter || '';

    const aiChips = aiModeDefs(lang)
      .map(
        (m, i) =>
          `<button type="button" class="ai-chip ${i === 0 ? 'active' : ''}" data-ai-mode="${escapeHtml(m.mode)}">${escapeHtml(m.label)}</button>`
      )
      .join('');

    const deAssist = renderGermanAssist(p, s);
    const conceptCard = renderConceptCard(p.concept);
    const explainBtn =
      lang === 'postgres'
        ? `<button class="btn" id="btn-explain" title="EXPLAIN — 내 쿼리의 실행계획 보기 (실제 실행 아님)">🔍 실행계획</button>`
        : '';

    $('problem-view').innerHTML = `
      <div class="problem-card">
        <div class="problem-head">
          <span class="badge level-${p.level}">${p.level}</span>
          <span class="qid">${escapeHtml(p.id)} · ${langLabel(lang)}</span>
        </div>
        ${conceptCard}
        <div class="problem-prompt">${escapeHtml(p.prompt)}</div>
        ${deAssist}
        ${renderSchemaPanel(s)}
        <div class="editor-wrap"><textarea id="editor"></textarea></div>
        <div class="toolbar">
          <button class="btn primary" id="btn-grade" title="⌘/Ctrl+Enter">✓ 채점 <span class="key-hint">⌘/Ctrl+Enter</span></button>
          <button class="btn" id="btn-run" title="Shift+Enter">▶ 실행 <span class="key-hint">Shift+Enter</span></button>
          ${explainBtn}
          <button class="btn ghost" id="btn-reset">↺ 초기화</button>
        </div>
        <div class="output" id="output"></div>
        <div class="help">
          <details class="help-box ai-help-box" open>
            <summary><span>Chacha AI 코치</span><span id="ai-status" class="ai-status">확인 중</span></summary>
            <div class="help-body ai-body">
              <div class="ai-presets" role="group" aria-label="AI 도움 유형">
                ${aiChips}
              </div>
              <textarea id="ai-question" class="ai-question" rows="3" placeholder="지금 막힌 점을 적어주세요"></textarea>
              <div class="ai-actions">
                <button type="button" class="btn" id="btn-ai-ask">Chacha에게 묻기</button>
              </div>
              <div id="ai-answer" class="ai-answer muted">준비 중…</div>
              <div id="ai-feedback" class="ai-feedback" hidden>
                <span class="muted">이 답변이 도움됐나요?</span>
                <button type="button" class="btn ai-fb" data-fb="up">👍 도움됨</button>
                <button type="button" class="btn ai-fb" data-fb="down">👎 아쉬움</button>
                <span id="ai-feedback-note" class="muted"></span>
              </div>
            </div>
          </details>
          <div id="hint-area"></div>
          <div id="gated-help"></div>
        </div>
      </div>`;

    // 에디터 마운트
    const mode =
      lang === 'sql' ? 'text/x-sql' : lang === 'postgres' ? 'text/x-pgsql' : lang === 'r' ? 'r' : 'python';
    state.cm = CodeMirror.fromTextArea($('editor'), {
      mode,
      theme: document.documentElement.dataset.theme === 'day' ? 'default' : 'material-darker',
      lineNumbers: true,
      indentUnit: lang === 'python' ? 4 : 2,
      tabSize: lang === 'python' ? 4 : 2,
      viewportMargin: Infinity,
      extraKeys: {
        'Cmd-Enter': () => onGrade(),
        'Ctrl-Enter': () => onGrade(),
        'Shift-Enter': () => onRun(),
      },
    });
    state.cm.setValue(initial);
    state.cm.on('change', () => {
      state.code[keyOf(p)] = state.cm.getValue();
    });

    $('btn-run').addEventListener('click', onRun);
    $('btn-grade').addEventListener('click', onGrade);
    $('btn-reset').addEventListener('click', () => {
      state.cm.setValue(p.starter || '');
      $('output').innerHTML = '';
    });
    const explainEl = $('btn-explain');
    if (explainEl) explainEl.addEventListener('click', onExplain);
    bindSchemaPanel(s);
    renderHintArea(p);
    renderGatedHelp(s, p);
    bindAiCoach(s, p);
  }

  // ---- 개념 카드 (풀기 전 배움 — 기초 문제의 concept 필드) ----
  function renderConceptCard(c) {
    if (!c || typeof c !== 'object') return '';
    const name = c.name ? `<div class="concept-name">📚 ${escapeHtml(c.name)}</div>` : '';
    const summary = c.summary ? `<div class="concept-summary">${escapeHtml(c.summary)}</div>` : '';
    // concept.example 은 비문제 소재(다른 테이블·값)만 담는다 — 정답 유출 금지 규약
    const example = c.example ? `<pre class="concept-example">${escapeHtml(c.example)}</pre>` : '';
    if (!name && !summary && !example) return '';
    return `<div class="concept-card">${name}${summary}${example}</div>`;
  }

  // ---- 스키마 탐색기: seed_sql의 CREATE TABLE → 테이블·컬럼 카드 (엔진 없이 동작) ----
  function parseSeedTables(seedSql) {
    const tables = [];
    const re = /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?("?[\w]+"?)\s*\(([^;]*?)\)\s*;/gi;
    let m;
    while ((m = re.exec(String(seedSql || '')))) {
      const name = m[1].replaceAll('"', '');
      // 컬럼 정의를 최상위 콤마로만 분리 — numeric(10,2) 같은 중첩 괄호 보호
      const cols = [];
      let depth = 0;
      let cur = '';
      for (const ch of m[2]) {
        if (ch === '(') depth += 1;
        if (ch === ')') depth -= 1;
        if (ch === ',' && depth === 0) {
          cols.push(cur);
          cur = '';
        } else {
          cur += ch;
        }
      }
      if (cur.trim()) cols.push(cur);
      const parsed = cols
        .map((c) => c.trim())
        .filter((c) => c && !/^(PRIMARY|FOREIGN|UNIQUE|CHECK|CONSTRAINT)\b/i.test(c))
        .map((c) => {
          const mm = c.match(/^"?(\w+)"?\s*(.*)$/);
          if (!mm) return null;
          const type = (mm[2] || '').trim().split(/\s+/).slice(0, 2).join(' ');
          return { name: mm[1], type };
        })
        .filter(Boolean);
      tables.push({ name, cols: parsed });
    }
    return tables;
  }

  function renderSchemaPanel(s) {
    if (isSqlLike(s.lang)) {
      const tables = parseSeedTables(s.seed_sql);
      const note = s.schema_note
        ? `<div class="schema-note-line">${escapeHtml(s.schema_note)}</div>`
        : '';
      if (!tables.length) {
        return note
          ? `<div class="schema-panel"><div class="schema-panel-head">📋 테이블 구조</div>${note}</div>`
          : '';
      }
      const cards = tables
        .map(
          (t) => `
        <div class="schema-table-card">
          <div class="schema-table-head">
            <span class="schema-table-name">${escapeHtml(t.name)}</span>
            <button type="button" class="btn tiny sample-btn" data-table="${escapeHtml(t.name)}">예시 3행</button>
          </div>
          <div class="schema-cols">${t.cols
            .map(
              (c) =>
                `<span class="schema-col"><strong>${escapeHtml(c.name)}</strong>${c.type ? ` <em>${escapeHtml(c.type)}</em>` : ''}</span>`
            )
            .join('')}</div>
          <div class="sample-out" data-sample="${escapeHtml(t.name)}"></div>
        </div>`
        )
        .join('');
      return `
      <div class="schema-panel">
        <div class="schema-panel-head">📋 테이블 구조 <span class="schema-panel-sub">어떤 컬럼을 쓸지 여기서 확인 — ‘예시 3행’으로 실제 데이터를 봅니다</span></div>
        <div class="schema-tables">${cards}</div>
        ${note}
      </div>`;
    }
    // python/r: 데이터 설명(schema_note)을 항상 보이게
    return s.schema_note
      ? `<div class="schema-panel"><div class="schema-panel-head">📋 데이터 구조</div><div class="schema-note-line">${escapeHtml(s.schema_note)}</div></div>`
      : '';
  }

  function bindSchemaPanel(s) {
    if (!isSqlLike(s.lang)) return;
    document.querySelectorAll('.sample-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const table = btn.dataset.table;
        const out = document.querySelector(`.sample-out[data-sample="${CSS.escape(table)}"]`);
        if (!out) return;
        const cacheKey = `${state.setId}::${table}`;
        if (state.schemaSamples[cacheKey]) {
          // 두 번째 클릭은 토글로 동작
          out.innerHTML = out.innerHTML ? '' : state.schemaSamples[cacheKey];
          return;
        }
        out.innerHTML = '<div class="muted">불러오는 중…</div>';
        try {
          const engine = s.lang === 'postgres' ? PgRunner : SqlRunner;
          const r = await engine.runQuery(s.seed_sql, `SELECT * FROM ${table} LIMIT 3`, () => {});
          const html = r.ok
            ? sqlTable(r.result)
            : `<div class="muted">샘플 조회 실패: ${escapeHtml(r.error || '')}</div>`;
          if (r.ok) state.schemaSamples[cacheKey] = html;
          out.innerHTML = html;
        } catch (e) {
          out.innerHTML = `<div class="muted">샘플 조회 실패: ${escapeHtml(e.message || e)}</div>`;
        }
      });
    });
  }

  // ---- 점진 힌트: 한 번에 하나씩만 공개 (전체 공개는 스포일러) ----
  function renderHintArea(p) {
    const area = $('hint-area');
    if (!area) return;
    const hints = p.hints || [];
    if (!hints.length) {
      area.innerHTML = '';
      return;
    }
    const key = keyOf(p);
    const shown = Math.min(state.hintsRevealed[key] || 0, hints.length);
    const items = hints
      .slice(0, shown)
      .map((h, i) => `<div class="hint-item"><strong>힌트 ${i + 1}.</strong> ${escapeHtml(h)}</div>`)
      .join('');
    const nextBtn =
      shown < hints.length
        ? `<button type="button" class="btn tiny" id="btn-next-hint">💡 ${shown ? '다음 힌트' : '첫 힌트'} 보기 (${shown + 1}/${hints.length})</button>`
        : '';
    const note = shown
      ? ''
      : '<div class="spoiler-note">스스로 먼저 시도해 보세요. 막히면 힌트를 하나씩 여세요.</div>';
    area.innerHTML = `
      <details class="help-box"${shown ? ' open' : ''}>
        <summary>💡 힌트 (${shown}/${hints.length} 공개)</summary>
        <div class="help-body">${note}${items}${nextBtn}</div>
      </details>`;
    const btn = $('btn-next-hint');
    if (btn)
      btn.addEventListener('click', () => {
        state.hintsRevealed[key] = shown + 1;
        renderHintArea(p);
        const d = area.querySelector('details');
        if (d) d.open = true;
      });
  }

  // ---- 정답 공개 게이트 + 해설/FAQ 게이트 (풀이 성공 또는 정답 공개 후에만) ----
  const REVEAL_AFTER_FAILS = 2;
  const solutionOf = (p) => p.solution_sql || p.solution_code || '';

  function renderGatedHelp(s, p, opts = {}) {
    const area = $('gated-help');
    if (!area) return;
    const key = keyOf(p);
    const solved = Progress.isSolved(key) || state.solved.has(key);
    const revealed = Progress.isRevealed(key);
    const entry = Progress.get(key);
    const fails = (entry && entry.fails) || 0;
    const sol = solutionOf(p);
    const parts = [];

    if (sol) {
      if (solved || revealed) {
        parts.push(
          `<details class="help-box"${opts.openSolution ? ' open' : ''}><summary>🔓 정답 코드</summary><div class="help-body"><pre class="solution-code">${escapeHtml(sol)}</pre></div></details>`
        );
      } else if (fails >= REVEAL_AFTER_FAILS) {
        parts.push(
          `<div class="reveal-row"><button type="button" class="btn" id="btn-reveal">🔓 정답 보기</button><span class="muted">정답을 보면 ‘정답 봄’으로 기록됩니다 — 내일 복습에서 다시 풀어보세요.</span></div>`
        );
      } else {
        parts.push(
          `<div class="help-locked">🔒 정답 보기는 채점 ${REVEAL_AFTER_FAILS}회 실패 후 열립니다 (지금 ${fails}회). 먼저 힌트로 시도해 보세요.</div>`
        );
      }
    }

    const canSee = solved || revealed;
    const faqHtml = (p.faq || [])
      .map(
        (f) =>
          `<div class="faq-q">Q. ${escapeHtml(f.q)}</div><div class="faq-a">A. ${escapeHtml(f.a)}</div>`
      )
      .join('');
    if (canSee) {
      if (p.explanation)
        parts.push(
          `<details class="help-box" open><summary>📖 해설</summary><div class="help-body">${escapeHtml(p.explanation)}</div></details>`
        );
      if (faqHtml)
        parts.push(
          `<details class="help-box"><summary>❓ 예상 Q&A (${p.faq.length})</summary><div class="help-body">${faqHtml}</div></details>`
        );
    } else if (p.explanation || faqHtml) {
      parts.push(
        '<div class="help-locked">📖 해설·예상 Q&A는 풀이 성공 또는 정답 공개 후 열립니다.</div>'
      );
    }

    area.innerHTML = parts.join('');
    const revealBtn = $('btn-reveal');
    if (revealBtn)
      revealBtn.addEventListener('click', () => {
        Progress.markRevealed(key);
        renderGatedHelp(s, p, { openSolution: true });
      });
  }

  // ---- EXPLAIN 한글 선생님 (postgres 전용) — 계획만 조회, ANALYZE 미사용 ----
  async function onExplain() {
    if (state.busy) return;
    const s = state.set;
    const p = s.problems[state.pIndex];
    const code = state.cm.getValue().trim().replace(/;+\s*$/, '');
    if (!code) {
      setOutput(banner('info', '실행계획을 보려면 먼저 쿼리를 작성하세요.'));
      return;
    }
    busy(true);
    try {
      setOutput(banner('info', 'EXPLAIN 실행 중…'));
      const r = await PgRunner.runQuery(s.seed_sql, 'EXPLAIN ' + code, (m) => setOutput(banner('info', m)));
      if (!r.ok) {
        setOutput(
          banner('err', '⚠ EXPLAIN 실패 — 쿼리가 먼저 실행 가능해야 합니다') +
            `<pre class="errbox">${escapeHtml(r.error)}</pre>` +
            sqlErrorHelp(r.error, code)
        );
      } else {
        const planText = ((r.result && r.result.values) || []).map((row) => row.join(' ')).join('\n');
        setOutput(
          banner('info', '실행계획 (EXPLAIN — 계획만, 실제 실행 아님)') +
            `<pre class="stdout">${escapeHtml(planText || '(계획 없음)')}</pre>` +
            '<div class="reveal-row"><button type="button" class="btn tiny" id="btn-explain-teach">🧑‍🏫 이 계획을 한국어로 해설</button></div>'
        );
        const teach = $('btn-explain-teach');
        if (teach)
          teach.addEventListener('click', () => {
            const q = $('ai-question');
            if (q)
              q.value =
                '위 출력의 EXPLAIN 실행계획을 초보자에게 한국어로 해석해 주세요. 각 노드가 무슨 일을 하는지, cost와 rows가 무슨 뜻인지 알려주세요.';
            askAi(s, p, 'explain');
          });
      }
    } catch (e) {
      setOutput(banner('err', '⚠ 오류') + `<pre class="errbox">${escapeHtml(e.message || e)}</pre>`);
    } finally {
      busy(false);
    }
  }

  const GERMAN_TERM_BANK = [
    { re: /window|윈도우|row_number|rank|ntile|lag|lead/i, term: 'Fensterfunktion — 윈도우 함수', phrase: 'Ich nutze Fensterfunktionen fuer Vergleiche innerhalb einer Gruppe.' },
    { re: /join|merge|foreign|primary|외래|기본키|참조|결합/i, term: 'Tabellenverknuepfung — 테이블 조인', phrase: 'Ich verknuepfe Tabellen ueber stabile Schluessel.' },
    { re: /group by|aggregate|aggregation|집계|groupby|aggregate\(/i, term: 'Aggregation — 집계', phrase: 'Ich aggregiere die Daten auf der passenden Ebene.' },
    { re: /qualit|품질|validate|validation|pruef|prüf|gate|검증|정합성/i, term: 'Datenqualitaetssicherung — 데이터 품질 보증', phrase: 'Ich pruefe die Daten vor der Veroeffentlichung.' },
    { re: /metadata|metadaten|dcat|publisher|distribution|메타/i, term: 'Metadaten — 메타데이터', phrase: 'Ich dokumentiere Quelle, Stand und Lizenz.' },
    { re: /lizenz|license|cc by|cc0|odbl|dl-de|라이선스/i, term: 'Lizenz — 이용 허가 조건', phrase: 'Ich veroeffentliche Daten nur mit klarer Lizenz.' },
    { re: /geheim|bstatg|fallzahl|zellsperr|suppression|비밀|억제|n<3/i, term: 'Zellsperrung — 셀 억제', phrase: 'Ich schuetze kleine Fallzahlen vor Rueckrechnung.' },
    { re: /privacy|datenschutz|dsgvo|gdpr|개인정보/i, term: 'Datenschutz — 개인정보보호', phrase: 'Ich pruefe Datenschutzrisiken vor der Freigabe.' },
    { re: /api|ingest|pagination|rate limit|retry|backoff|수집|증분/i, term: 'Datenschnittstelle — 데이터 API', phrase: 'Ich sammle Daten reproduzierbar ueber eine Schnittstelle.' },
    { re: /pipeline|raw|cache|lineage|provenance|재현|출처|계보/i, term: 'Datenherkunft — 데이터 출처 추적', phrase: 'Ich halte Herkunft und Verarbeitungsschritte nachvollziehbar.' },
    { re: /clean|cleaning|정제|decimal comma|semicolon|결측|중복|타입/i, term: 'Datenbereinigung — 데이터 정제', phrase: 'Ich bereinige Formate, Fehlwerte und Duplikate.' },
    { re: /pdf|ocr|table extraction|표 추출|스캔/i, term: 'Tabellenextraktion — 표 추출', phrase: 'Ich sichere Seitenbezug und manuelle Plausibilitaetspruefung.' },
    { re: /genesis|destatis|regionalstatistik|merkmal|auspraegung|ausprägung/i, term: 'Merkmal und Auspraegung — 통계 특성과 값', phrase: 'Ich modelliere Statistikdaten mit Zeit, Raum und Merkmalen.' },
    { re: /geo|geodaten|geojson|postgis|crs|srid|좌표|공간/i, term: 'Geodaten — 공간데이터', phrase: 'Ich beachte Koordinatenreferenzsysteme und Raumbezug.' },
    { re: /maplibre|choropleth|karte|지도|시각화|dashboard|대시보드/i, term: 'Datenvisualisierung — 데이터 시각화', phrase: 'Ich waehle die Darstellung passend zur Aussage.' },
    { re: /regression|correlation|median|confidence|통계|회귀|상관|신뢰구간/i, term: 'Statistische Auswertung — 통계 분석', phrase: 'Ich trenne Beschreibung, Schaetzung und Kausalitaet.' },
  ];

  function inferGermanAssist(p, s) {
    const haystack = [s.title, s.schema_note, p.prompt, p.explanation]
      .filter(Boolean)
      .join('\n')
      .toLowerCase();
    const terms = [];
    let phrase = '';
    for (const item of GERMAN_TERM_BANK) {
      if (!item.re.test(haystack)) continue;
      if (!terms.includes(item.term)) terms.push(item.term);
      if (!phrase) phrase = item.phrase;
      if (terms.length >= 3 && phrase) break;
    }
    return { terms, phrase };
  }

  function renderGermanAssist(p, s) {
    const explicitTerms = Array.isArray(p.de_terms)
      ? p.de_terms.filter(Boolean).slice(0, 3)
      : typeof p.de_terms === 'string' && p.de_terms.trim()
        ? [p.de_terms.trim()]
        : [];
    const inferred = inferGermanAssist(p, s);
    const terms = explicitTerms.slice();
    for (const term of inferred.terms) {
      if (terms.length >= 3) break;
      if (!terms.includes(term)) terms.push(term);
    }
    const phrase = typeof p.de_phrase === 'string' && p.de_phrase.trim()
      ? p.de_phrase.trim()
      : inferred.phrase;
    if (!terms.length && !phrase) return '';
    const termList = terms.length
      ? `<div class="de-terms">${terms.map((t) => `<span>${escapeHtml(t)}</span>`).join('')}</div>`
      : '';
    const phraseHtml = phrase ? `<div class="de-phrase">${escapeHtml(phrase)}</div>` : '';
    return `
      <details class="de-assist">
        <summary>DE 용어 · 핵심 표현</summary>
        ${termList}
        ${phraseHtml}
      </details>`;
  }

  // ---- Chacha AI 코치 (OpenAI-compatible) ----
  const AI_DEFAULT_QUESTIONS = {
    hint: '다음 한 단계 힌트만 주세요.',
    debug: '내 코드에서 어디를 먼저 고쳐야 하는지 알려주세요.',
    concept: '이 문제의 핵심 개념을 쉬운 예시로 설명해 주세요.',
    syntax: '이 문제를 풀 때 알아야 하는 문법과 연산자를 설명해 주세요.',
    function: '이 문제에 필요한 함수나 메서드를 초보자에게 설명해 주세요.',
    dialect: '이 SQL을 MySQL과 비교해서 어떤 차이가 있는지 설명해 주세요.',
    opendata: '이 문제를 독일 공공데이터/Open Data 실무 관점에서 설명해 주세요.',
    pipeline: '이 문제를 데이터 파이프라인 단계로 나눠 설명해 주세요.',
    api: '이 문제를 데이터 API 수집/인제스트 실무 관점에서 설명해 주세요.',
    pdf: 'PDF에서 자료와 표를 추출한다면 어떤 절차와 함정을 봐야 하는지 설명해 주세요.',
    cleaning: '이 문제를 데이터 정제와 품질검증 관점에서 설명해 주세요.',
    wiesbaden: '이 문제를 Wiesbaden Amt/Open Data 업무 맥락과 연결해 설명해 주세요.',
    genesis: '이 문제를 GENESIS/Destatis/Regionalstatistik 데이터 구조와 연결해 설명해 주세요.',
    geo: '이 문제를 Geodaten 관점에서 설명해 주세요.',
    viz: '이 문제를 데이터 시각화 관점에서 설명해 주세요.',
    maplibre: '이 내용을 MapLibre 웹 지도 시각화와 연결해서 설명해 주세요.',
    interview: '이 접근을 데이터 직무 면접 답변처럼 정리해 주세요.',
    teach: '이 문제를 풀기 위한 개념을 제가 아무것도 모른다고 가정하고 기초부터 차근차근 가르쳐 주세요.',
    explain: '위 출력의 EXPLAIN 실행계획을 초보자에게 한국어로 해석해 주세요.',
  };

  function aiModeDefs(lang) {
    if (isSqlLike(lang)) {
      const defs = [
        { mode: 'hint', label: '힌트' },
        { mode: 'teach', label: '기초 강의' },
        { mode: 'syntax', label: 'SQL 문법' },
        { mode: 'dialect', label: 'MySQL 차이' },
        { mode: 'opendata', label: 'DE Open Data' },
        { mode: 'pipeline', label: 'Pipeline' },
        { mode: 'api', label: 'API 수집' },
        { mode: 'pdf', label: 'PDF/표' },
        { mode: 'cleaning', label: '정제' },
        { mode: 'wiesbaden', label: 'Wiesbaden' },
        { mode: 'genesis', label: 'GENESIS' },
        { mode: 'geo', label: 'Geodaten' },
        { mode: 'viz', label: '시각화' },
        { mode: 'maplibre', label: 'MapLibre' },
        { mode: 'debug', label: '오류 분석' },
        { mode: 'concept', label: '개념' },
        { mode: 'interview', label: '면접 답변' },
      ];
      if (lang === 'postgres') defs.splice(2, 0, { mode: 'explain', label: '실행계획 해설' });
      return defs;
    }
if (lang === 'python') {
      return [
        { mode: 'hint', label: '힌트' },
        { mode: 'teach', label: '기초 강의' },
        { mode: 'function', label: '함수 설명' },
        { mode: 'opendata', label: 'DE Open Data' },
        { mode: 'pipeline', label: 'Pipeline' },
        { mode: 'api', label: 'API 수집' },
        { mode: 'pdf', label: 'PDF/표' },
        { mode: 'cleaning', label: '정제' },
        { mode: 'wiesbaden', label: 'Wiesbaden' },
        { mode: 'genesis', label: 'GENESIS' },
        { mode: 'geo', label: 'Geodaten' },
        { mode: 'viz', label: '시각화' },
        { mode: 'maplibre', label: 'MapLibre' },
        { mode: 'debug', label: '오류 분석' },
        { mode: 'concept', label: '개념' },
        { mode: 'interview', label: '면접 답변' },
      ];
    }
    return [
      { mode: 'hint', label: '힌트' },
      { mode: 'teach', label: '기초 강의' },
      { mode: 'function', label: '함수 설명' },
      { mode: 'opendata', label: 'DE Open Data' },
      { mode: 'pipeline', label: 'Pipeline' },
      { mode: 'api', label: 'API 수집' },
      { mode: 'pdf', label: 'PDF/표' },
      { mode: 'cleaning', label: '정제' },
      { mode: 'wiesbaden', label: 'Wiesbaden' },
      { mode: 'genesis', label: 'GENESIS' },
      { mode: 'geo', label: 'Geodaten' },
      { mode: 'viz', label: '시각화' },
      { mode: 'maplibre', label: 'MapLibre' },
      { mode: 'debug', label: '오류 분석' },
      { mode: 'concept', label: '개념' },
      { mode: 'interview', label: '면접 답변' },
    ];
  }

  function setAiStatus(status) {
    const el = $('ai-status');
    if (!el) return;
    const enabled = status && status.enabled;
    const ollamaOn = !!(status && status.router && status.router.ollama && status.router.ollama.available);
    const ollamaModel = status && status.router && status.router.ollama && status.router.ollama.model;
    const label =
      enabled && status.upstreamEnabled === false && ollamaOn
        ? `준비됨 · ${ollamaModel || 'qwen2.5-coder:3b'} (로컬)`
        : enabled && status.upstreamEnabled === false
          ? '무료 로컬 힌트'
        : enabled
          ? `준비됨 · ${status.model}`
        : 'API 키 없음 (무료 힌트만 가능)';
    el.textContent = label;
    el.classList.toggle('ready', !!enabled);
    el.classList.toggle('warn', !enabled);
    const btn = $('btn-ai-ask');
    if (btn) btn.disabled = state.aiBusy || !enabled;
  }

  function setAiBusy(on) {
    state.aiBusy = on;
    if (on) hideAiFeedback();
    const btn = $('btn-ai-ask');
    if (btn) btn.disabled = on || !(state.aiStatus && state.aiStatus.enabled);
    document.querySelectorAll('.ai-chip').forEach((chip) => {
      chip.disabled = on || !(state.aiStatus && state.aiStatus.enabled);
    });
  }

  function showAiFeedback() {
    const box = $('ai-feedback');
    if (!box) return;
    box.hidden = false;
    const note = $('ai-feedback-note');
    if (note) note.textContent = '';
    box.querySelectorAll('.ai-fb').forEach((btn) => {
      btn.disabled = false;
    });
  }

  function hideAiFeedback() {
    const box = $('ai-feedback');
    if (box) box.hidden = true;
  }

  async function sendAiFeedback(helpful) {
    if (!state.lastAi) return;
    const box = $('ai-feedback');
    const note = $('ai-feedback-note');
    if (box) box.querySelectorAll('.ai-fb').forEach((btn) => {
      btn.disabled = true;
    });
    try {
      const r = await fetch('/api/ai/router-feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: state.lastAi.question,
          provider: state.lastAi.provider,
          model: state.lastAi.model,
          routerIntent: state.lastAi.routerIntent,
          helpful,
          rating: helpful ? 4 : 2,
          reason: '',
        }),
      });
      if (!r.ok) throw new Error('저장 실패');
      if (note) note.textContent = '피드백 감사합니다. 라우터 학습에 반영됩니다.';
    } catch (e) {
      if (note) note.textContent = '피드백 저장에 실패했습니다.';
      if (box) box.querySelectorAll('.ai-fb').forEach((btn) => {
        btn.disabled = false;
      });
    }
  }

  function setAiAnswer(kind, text) {
    const el = $('ai-answer');
    if (!el) return;
    el.className = `ai-answer ${kind || 'muted'}`;
    el.innerHTML = text;
  }

  function retryAi() {
    const chips = Array.from(document.querySelectorAll('.ai-chip'));
    const activeChip = chips.find((c) => c.classList.contains('active'));
    const mode = activeChip ? activeChip.dataset.aiMode : 'hint';
    if (state.set && state.pIndex >= 0) {
      askAi(state.set, state.set.problems[state.pIndex], mode);
    }
  }

  window.retryAi = retryAi;

  async function refreshAiStatus() {
    if (state.aiStatus) {
      setAiStatus(state.aiStatus);
      if (!state.aiStatus.enabled) {
        setAiAnswer('warn', 'API 키 없음 (무료 힌트만 가능). 서버에 AI_API_KEY 또는 provider별 API 키를 설정하세요.');
      } else if (state.aiStatus.router && state.aiStatus.router.ollama && state.aiStatus.router.ollama.available) {
        setAiAnswer('muted', 'AI 라우터 모드입니다. 로컬 힌트와 Ollama를 먼저 쓰고, 필요한 경우 설정된 원격 모델로 넘깁니다.');
      }
      return;
    }
    try {
      const r = await fetch('/api/ai/status');
      state.aiStatus = await r.json();
      setAiStatus(state.aiStatus);
      if (!state.aiStatus.enabled) {
        setAiAnswer('warn', 'API 키 없음 (무료 힌트만 가능). 서버에 AI_API_KEY 또는 provider별 API 키를 설정하세요.');
      } else if (state.aiStatus.router && state.aiStatus.router.ollama && state.aiStatus.router.ollama.available) {
        setAiAnswer('muted', 'AI 라우터 모드입니다. 로컬 힌트와 Ollama를 먼저 쓰고, 필요한 경우 설정된 원격 모델로 넘깁니다.');
      } else {
        const prefix = state.aiStatus.freeFirst ? '무료 로컬 힌트/캐시를 먼저 쓰고, 필요할 때만 원격 모델을 호출합니다. ' : '';
        setAiAnswer('muted', `${prefix}현재 문제와 작성 중인 코드 맥락으로 질문할 수 있습니다.`);
      }
    } catch (e) {
      state.aiStatus = { enabled: false, model: '' };
      setAiStatus(state.aiStatus);
      setAiAnswer('warn', 'AI 상태를 확인하지 못했습니다.');
    }
  }

  function bindAiCoach(s, p) {
    let selectedMode = 'hint';
    refreshAiStatus();

    const question = $('ai-question');
    const askBtn = $('btn-ai-ask');
    const chips = Array.from(document.querySelectorAll('.ai-chip'));

    function setMode(mode) {
      selectedMode = mode || 'hint';
      chips.forEach((chip) => chip.classList.toggle('active', chip.dataset.aiMode === selectedMode));
    }

    chips.forEach((chip) => {
      chip.addEventListener('click', () => {
        setMode(chip.dataset.aiMode);
        if (question && !question.value.trim()) question.value = AI_DEFAULT_QUESTIONS[selectedMode];
        askAi(s, p, selectedMode);
      });
    });

    if (askBtn) {
      askBtn.addEventListener('click', () => askAi(s, p, selectedMode));
    }

    document.querySelectorAll('#ai-feedback .ai-fb').forEach((btn) => {
      btn.addEventListener('click', () => sendAiFeedback(btn.dataset.fb === 'up'));
    });
  }

  async function askAi(s, p, mode) {
    if (state.aiBusy || !(state.aiStatus && state.aiStatus.enabled)) return;
    const questionEl = $('ai-question');
    const question = (questionEl && questionEl.value.trim()) || AI_DEFAULT_QUESTIONS[mode] || AI_DEFAULT_QUESTIONS.hint;
    const activeKey = keyOf(p);
    const countKey = `${activeKey}::${mode}`;
    const attemptCount = (state.aiAskCounts[countKey] || 0) + 1;
    state.aiAskCounts[countKey] = attemptCount;
    const startTime = Date.now();
    setAiBusy(true);
    setAiAnswer('muted', '요청 중…');
    let stageTimer = null;
    let stageIndex = 0;
    const stages = ['요청 중…', 'NVIDIA API 연결 중…', '답변 수신 중…'];
    stageTimer = setInterval(() => {
      if (!state.aiBusy) return;
      stageIndex = (stageIndex + 1) % stages.length;
      const elapsed = Math.floor((Date.now() - startTime) / 1000);
      let msg = stages[stageIndex];
      if (elapsed >= 30) msg += ' (시간이 조금 더 걸릴 수 있습니다)';
      setAiAnswer('muted', msg);
    }, 3000);
    const output = $('output');
    try {
      const r = await fetch('/api/ai/help', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode,
          question,
          attemptCount,
          stream: true,
          problem: {
            setTitle: s.title,
            lang: s.lang,
            level: p.level,
            problemId: p.id,
            prompt: p.prompt,
            deTerms: Array.isArray(p.de_terms) ? p.de_terms.join('\n') : p.de_terms || '',
            dePhrase: p.de_phrase || '',
            schemaNote: s.schema_note || '',
            starter: p.starter || '',
            hints: (p.hints || []).join('\n'),
            explanation: p.explanation || '',
            referenceSolution: p.solution_sql || '',
            graderSummary: p.grader ? JSON.stringify(p.grader) : '',
            currentCode: state.cm ? state.cm.getValue() : '',
            recentOutput: output ? output.innerText : '',
          },
        }),
      });
      const isStale = () => state.set && state.pIndex >= 0 && keyOf(state.set.problems[state.pIndex]) !== activeKey;
      const applyMeta = (info) => {
        state.lastAi = {
          question,
          mode,
          provider: (info && info.provider) || 'local',
          model: (info && info.model) || '',
          routerIntent: (info && info.routerIntent) || null,
        };
        showAiFeedback();
        if (state.aiStatus && info && info.model) {
          state.aiStatus.model = info.model;
          setAiStatus(state.aiStatus);
        }
      };
      const contentType = (r.headers.get('content-type') || '').toLowerCase();
      if (r.ok && contentType.includes('ndjson') && r.body) {
        // 스트리밍 경로 — 첫 토큰 도착 즉시 점진 렌더 (서버가 body.stream:true를 수락한 경우만).
        const reader = r.body.getReader();
        const decoder = new TextDecoder();
        let buf = '';
        let acc = '';
        let meta = null;
        let doneEvent = null;
        let streamError = null;
        for (;;) {
          const { value, done: readerDone } = await reader.read();
          if (readerDone) break;
          if (isStale()) {
            // 문제를 전환했다 — 이전 문제의 답이 새 문제에 렌더되지 않게 소켓을 정리하고 끝낸다.
            try { reader.cancel(); } catch (cancelErr) { /* 이미 닫혔으면 무시 */ }
            return;
          }
          buf += decoder.decode(value, { stream: true });
          let nl;
          while ((nl = buf.indexOf('\n')) >= 0) {
            const line = buf.slice(0, nl).trim();
            buf = buf.slice(nl + 1);
            if (!line) continue;
            let ev = null;
            try { ev = JSON.parse(line); } catch (parseErr) { continue; }
            if (ev.event === 'meta') {
              meta = ev;
              if (stageTimer) { clearInterval(stageTimer); stageTimer = null; }
            } else if (ev.event === 'delta') {
              acc += ev.text || '';
              if (stageTimer) { clearInterval(stageTimer); stageTimer = null; }
              setAiAnswer('ok', acc);
            } else if (ev.event === 'done') {
              doneEvent = ev;
            } else if (ev.event === 'error') {
              streamError = ev;
            }
          }
        }
        if (isStale()) return;
        if (streamError) {
          if (acc) {
            setAiAnswer('warn', acc + '\n\n(스트리밍 중 오류로 응답이 잘렸습니다: ' + (streamError.error || '알 수 없는 오류') + ')');
            return;
          }
          throw new Error(streamError.error || 'AI 요청 실패');
        }
        // delta 연결값과 정본은 trim 차이가 있을 수 있다 — done.answer가 정본.
        setAiAnswer('ok', (doneEvent && doneEvent.answer) || acc || '응답이 비어 있습니다.');
        applyMeta(meta);
        return;
      }
      // 레거시 JSON 경로 — 구버전 서버, 스트림 시작 전 실패한 폴백(로컬 힌트), 오류 응답.
      const data = await r.json();
      if (isStale()) return;
      if (!r.ok) throw new Error(data.error || 'AI 요청 실패');
      if (data.upstreamError) {
        setAiAnswer('ok', data.answer + '\n\n(원격 API 오류, 로컬 힌트로 대체됨)');
      } else {
        setAiAnswer('ok', data.answer || '응답이 비어 있습니다.');
      }
      applyMeta(data);
    } catch (e) {
      setAiAnswer('warn', (e.message || String(e)) + ' <button onclick="retryAi()">재시도</button>');
    } finally {
      setAiBusy(false);
      if (stageTimer) clearInterval(stageTimer);
    }
  }

  // ---- 출력 헬퍼 ----
  function banner(kind, html) {
    const cls = { pass: 'pass', fail: 'fail', err: 'err', info: 'info' }[kind] || 'info';
    return `<div class="result-banner ${cls}">${html}</div>`;
  }
  function setOutput(html) {
    $('output').innerHTML = html;
  }
  function sqlErrorHelp(error, query) {
    const msg = String(error || '');
    const src = String(query || '');
    const tips = [];

    if (src.includes('=>')) {
      tips.push('`=>` 는 SQL 연산자가 아닙니다. “이상”은 `>=` 로 쓰세요.');
    }
    if (src.includes('=<')) {
      tips.push('`=<` 는 SQL 연산자가 아닙니다. “이하”는 `<=` 로 쓰세요.');
    }
    if (
      /(?:near|at or near)\s+["']>["']/i.test(msg) &&
      !src.includes('=>') &&
      !src.includes('=<')
    ) {
      tips.push('`>` 주변 문법 오류입니다. 비교 연산자는 `>`, `>=`, `<`, `<=` 처럼 씁니다.');
    }
    if (/(?:near|at or near)\s+["']>=["']/i.test(msg) || /\b(?:AND|OR)\s+>=/i.test(src)) {
      tips.push('`>=` 앞에 비교할 컬럼/식이 빠졌을 수 있습니다. 예: `AND anzahl >= 0`.');
    }
    if (/(?:near|at or near)\s+["']<=["']/i.test(msg) || /\b(?:AND|OR)\s+<=/i.test(src)) {
      tips.push('`<=` 앞에 비교할 컬럼/식이 빠졌을 수 있습니다. 예: `AND anzahl <= 100`.');
    }
    if (src.includes('...')) {
      tips.push('스타터 코드의 `...` 자리는 실제 컬럼명, 조건식, 집계식으로 바꿔야 합니다.');
    }
    if (/\/\*\s*\?\?\?\s*\*\//.test(src)) {
      tips.push('`/* ??? */` placeholder가 남아 있으면 그 자리를 SQL 표현식으로 채워야 합니다.');
    }
    if (src.includes('```')) {
      tips.push('Markdown 코드블록 표시인 ``` 는 빼고 SQL만 실행하세요.');
    }

    if (!tips.length) return '';
    return `
      <div class="sql-help">
        <div class="sql-help-title">빠른 점검</div>
        <ul>${tips.map((t) => `<li>${escapeHtml(t)}</li>`).join('')}</ul>
      </div>`;
  }
  function busy(on) {
    state.busy = on;
    ['btn-run', 'btn-grade', 'btn-explain'].forEach((id) => {
      const b = $(id);
      if (b) b.disabled = on;
    });
  }

  function sqlTable(result) {
    if (!result || !result.columns || !result.columns.length) {
      return '<div class="muted">행 없음 (결과 0건 또는 컬럼 없음)</div>';
    }
    const head = result.columns.map((c) => `<th>${escapeHtml(c)}</th>`).join('');
    const body = (result.values || [])
      .map(
        (row) =>
          '<tr>' +
          row
            .map((cell) =>
              cell === null
                ? '<td class="null">NULL</td>'
                : `<td>${escapeHtml(String(cell))}</td>`
            )
            .join('') +
          '</tr>'
      )
      .join('');
    return `<div class="tbl-wrap"><table class="rs"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
  }

  function markSolved(p) {
    state.solved.add(keyOf(p));
    Progress.record(keyOf(p), true);
    refreshProgressUI();
  }

  // ---- 실행 ----
  async function onRun() {
    if (state.busy) return; // 실행/채점 진행 중 — 단축키로 재입력 무시(버튼 disabled 우회 방지)
    const s = state.set;
    const p = s.problems[state.pIndex];
    const code = state.cm.getValue();
    busy(true);
    try {
      if (isSqlLike(s.lang)) {
        const engine = s.lang === 'postgres' ? PgRunner : SqlRunner;
        setOutput(banner('info', '실행 중…'));
        const r = await engine.runQuery(s.seed_sql, code, (m) => setOutput(banner('info', m)));
        if (!r.ok) {
          setOutput(
            banner('err', '⚠ SQL 오류') +
              `<pre class="errbox">${escapeHtml(r.error)}</pre>` +
              sqlErrorHelp(r.error, code)
          );
        } else {
          setOutput(banner('info', '실행 결과 (채점 아님)') + sqlTable(r.result));
        }
      } else {
        const runner = s.lang === 'r' ? RRunner : PyRunner;
        const r = await runner.run(code, (p.grader && p.grader.setup) || '', (m) =>
          setOutput(banner('info', m))
        );
        if (!r.ok) {
          setOutput(banner('err', '⚠ 실행 오류') + `<pre class="errbox">${escapeHtml(r.error)}</pre>`);
        } else {
          const out = r.stdout && r.stdout.length ? r.stdout : '(stdout 출력 없음 — print()로 디버깅 가능)';
          setOutput(banner('info', '실행 완료 (채점 아님)') + `<pre class="stdout">${escapeHtml(out)}</pre>`);
        }
      }
    } catch (e) {
      setOutput(banner('err', '⚠ 오류') + `<pre class="errbox">${escapeHtml(e.message || e)}</pre>`);
    } finally {
      busy(false);
    }
  }

  // ---- 채점 ----
  async function onGrade() {
    if (state.busy) return; // 실행/채점 진행 중 — 단축키로 재입력 무시(버튼 disabled 우회 방지)
    const s = state.set;
    const p = s.problems[state.pIndex];
    const code = state.cm.getValue();
    busy(true);
    try {
      if (isSqlLike(s.lang)) {
        const engine = s.lang === 'postgres' ? PgRunner : SqlRunner;
        setOutput(banner('info', '채점 중…'));
        const r = await engine.grade(s.seed_sql, code, p.solution_sql, !!(p.grader && p.grader.order_matters), (m) => setOutput(banner('info', m)));
        if (r.reason === 'error') {
          setOutput(
            banner('err', '⚠ 쿼리 오류 — 먼저 실행이 되도록 고치세요') +
              `<pre class="errbox">${escapeHtml(r.error)}</pre>` +
              sqlErrorHelp(r.error, code)
          );
        } else if (r.reason === 'solution-error') {
          setOutput(banner('err', '⚠ 문제 데이터 오류(정답 쿼리 실패) — 세트 점검 필요') + `<pre class="errbox">${escapeHtml(r.error)}</pre>`);
        } else if (r.ok) {
          markSolved(p);
          renderGatedHelp(s, p); // 풀이 성공 → 해설·FAQ·정답 열림
          setOutput(banner('pass', '✓ 통과! 결과가 기대값과 일치합니다. 아래 📖 해설이 열렸습니다.') + sqlTable(r.got));
        } else {
          Progress.record(keyOf(p), false);
          refreshProgressUI();
          renderGatedHelp(s, p); // 실패 누적 → 정답 보기 버튼 게이트 갱신
          setOutput(
            banner('fail', '✗ 불일치 — 내 결과와 기대 결과를 비교해 보세요') +
              `<div class="cmp-grid">
                 <div class="cmp-col"><h4>내 결과</h4>${sqlTable(r.got)}</div>
                 <div class="cmp-col"><h4>기대 결과</h4>${sqlTable(r.want)}</div>
               </div>`
          );
        }
      } else {
        const runner = s.lang === 'r' ? RRunner : PyRunner;
        const r = await runner.grade(code, p.grader, (m) => setOutput(banner('info', m)));
        if (r.error) {
          setOutput(banner('err', '⚠ 코드 오류 — 함수 정의를 확인하세요') + `<pre class="errbox">${escapeHtml(r.error)}</pre>`);
        } else {
          const cases = r.cases || [];
          const rows = cases
            .map((c) => {
              if (c.error) {
                return `<div class="case-row fail"><div class="case-mark">✗</div><div class="case-body">
                    <div><span class="lbl">호출:</span> <code>${escapeHtml(c.call)}</code></div>
                    <div class="lbl">예외 발생:</div><pre class="errbox" style="margin:4px 0 0">${escapeHtml(c.error)}</pre>
                  </div></div>`;
              }
              return `<div class="case-row ${c.pass ? 'pass' : 'fail'}">
                  <div class="case-mark">${c.pass ? '✓' : '✗'}</div>
                  <div class="case-body">
                    <div><span class="lbl">호출:</span> <code>${escapeHtml(c.call)}</code></div>
                    <div><span class="lbl">내 결과:</span> <code>${escapeHtml(c.got)}</code></div>
                    ${c.pass ? '' : `<div><span class="lbl">기대값:</span> <code>${escapeHtml(c.want)}</code></div>`}
                  </div></div>`;
            })
            .join('');
          if (r.ok) {
            markSolved(p);
            renderGatedHelp(s, p); // 풀이 성공 → 해설·FAQ·정답 열림
            setOutput(banner('pass', `✓ 통과! ${cases.length}개 케이스 모두 일치. 아래 📖 해설이 열렸습니다.`) + rows);
          } else {
            Progress.record(keyOf(p), false);
            refreshProgressUI();
            renderGatedHelp(s, p); // 실패 누적 → 정답 보기 버튼 게이트 갱신
            setOutput(banner('fail', '✗ 일부 케이스 불일치') + rows);
          }
        }
      }
    } catch (e) {
      setOutput(banner('err', '⚠ 오류') + `<pre class="errbox">${escapeHtml(e.message || e)}</pre>`);
    } finally {
      busy(false);
    }
  }

state.solved = new Set(Progress.solvedKeys()); // 새로고침 후에도 통과 표시 복원
   initTheme();
   const brandHome = $('brand-home');
   if (brandHome) {
     brandHome.addEventListener('click', renderHome);
     brandHome.addEventListener('keydown', (e) => {
       if (e.key === 'Enter' || e.key === ' ') {
         e.preventDefault();
         renderHome();
       }
     });
   }
   const newSetOpen = $('new-set-open');
   if (newSetOpen) newSetOpen.addEventListener('click', renderNewSetForm);
   renderReviewBar();
   loadManifest();
})();
