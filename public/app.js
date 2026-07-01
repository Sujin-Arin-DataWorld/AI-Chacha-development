// UI 컨트롤러: 세트/문제 로드 → 에디터 → 실행(Run) → 채점(Grade) → 힌트/해설/FAQ.
(() => {
  'use strict';

  const LEVEL_ORDER = ['기초', '심화', '현업'];
  const LANG_LABEL = { sql: 'SQL', postgres: 'PG', python: 'PYTHON', r: 'R' };
  const langLabel = (l) => LANG_LABEL[l] || String(l).toUpperCase();
  const isSqlLike = (l) => l === 'sql' || l === 'postgres';

  const state = {
    manifest: null,
    set: null, // 현재 문제세트(JSON)
    setId: null,
    pIndex: -1, // 현재 문제 인덱스
    cm: null, // CodeMirror 인스턴스
    code: {}, // key -> 유저가 작성 중인 코드 캐시
    solved: new Set(), // "setId::problemId"
    setCache: {}, // id -> 세트 JSON (복습 큐가 여러 세트를 끌어오기 위함)
    listGen: 0, // #problem-list 렌더 세대 토큰(비동기 복습큐 스테일 렌더 방지)
    reviewOnly: false, // '복습 대상만 보기' 필터: 현재 세트에서 due 문제만 표시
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
    list.querySelectorAll('.review-q').forEach((el) => {
      el.addEventListener('click', async () => {
        const sid = el.dataset.sid;
        const idx = Number(el.dataset.idx);
        if (state.setId === sid && state.set) renderProblemList();
        else await selectSet(sid);
        selectProblem(idx);
      });
    });
    const back = $('review-back');
    if (back) {
      back.addEventListener('click', () => {
        if (state.set) renderProblemList();
        else list.innerHTML = '<div class="muted">왼쪽에서 세트를 고르세요.</div>';
      });
    }
  }

  // ---- 초기 로드 ----
  async function loadManifest() {
    try {
      const r = await fetch('/api/manifest');
      state.manifest = await r.json();
      Progress.setKnownSets((state.manifest.sets || []).map((s) => s.id));
      renderSets();
      renderReviewBar(); // manifest 반영해 뱃지(known-sets 필터) 갱신
    } catch (e) {
      $('sets').innerHTML = `<div class="muted">manifest 로드 실패: ${escapeHtml(e.message || e)}</div>`;
    }
  }

  function renderSets() {
    const sets = (state.manifest && state.manifest.sets) || [];
    if (!sets.length) {
      $('sets').innerHTML = '<div class="muted">등록된 세트가 없습니다.</div>';
      return;
    }
    $('sets').innerHTML = sets
      .map(
        (s) => `
      <button class="set-btn" data-id="${escapeHtml(s.id)}">
        <span class="lang-tag ${s.lang}">${langLabel(s.lang)}</span>
        <span class="set-title">${escapeHtml(s.title)}</span>
      </button>`
      )
      .join('');
    $('sets').querySelectorAll('.set-btn').forEach((btn) => {
      btn.addEventListener('click', () => selectSet(btn.dataset.id));
    });
  }

  async function selectSet(id) {
    if (state.setId === id && state.set) return;
    state.listGen++; // 진행 중인 복습큐 렌더를 무효화
    $('sets')
      .querySelectorAll('.set-btn')
      .forEach((b) => b.classList.toggle('active', b.dataset.id === id));
    $('problem-list').innerHTML = '<div class="muted">불러오는 중…</div>';
    try {
      const data = await fetchSet(id);
      state.set = data;
      state.setId = id;
      state.pIndex = -1;
      renderSetInfo();
      renderProblemList();
      if (data.problems && data.problems.length) selectProblem(0);
    } catch (e) {
      $('problem-list').innerHTML = `<div class="muted">세트 로드 실패: ${escapeHtml(e.message || e)}</div>`;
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
    $('set-info').innerHTML = `
      <div class="set-info-card">
        <h2>${escapeHtml(s.title)} <span class="lang-tag ${s.lang}">${langLabel(s.lang)}</span></h2>
        ${schema}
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
      .forEach((it) => it.classList.toggle('active', Number(it.dataset.idx) === state.pIndex));
  }

  function selectProblem(idx) {
    state.pIndex = idx;
    highlightActiveProblem();
    renderProblemView();
  }

  function renderProblemView() {
    const s = state.set;
    const p = s.problems[state.pIndex];
    const lang = s.lang;
    const cached = state.code[keyOf(p)];
    const initial = cached != null ? cached : p.starter || '';

    const hints = (p.hints || [])
      .map((h, i) => `<div class="hint-item"><strong>힌트 ${i + 1}.</strong> ${escapeHtml(h)}</div>`)
      .join('');
    const faq = (p.faq || [])
      .map(
        (f) =>
          `<div class="faq-q">Q. ${escapeHtml(f.q)}</div><div class="faq-a">A. ${escapeHtml(f.a)}</div>`
      )
      .join('');

    const schemaReminder =
      lang === 'sql' && s.schema_note
        ? `<details class="help-box"><summary>📋 스키마</summary><div class="help-body schema-box" style="margin:0">${escapeHtml(s.schema_note)}</div></details>`
        : '';

    $('problem-view').innerHTML = `
      <div class="problem-card">
        <div class="problem-head">
          <span class="badge level-${p.level}">${p.level}</span>
          <span class="qid">${escapeHtml(p.id)} · ${langLabel(lang)}</span>
        </div>
        <div class="problem-prompt">${escapeHtml(p.prompt)}</div>
        <div class="editor-wrap"><textarea id="editor"></textarea></div>
        <div class="toolbar">
          <button class="btn primary" id="btn-grade">✓ 채점</button>
          <button class="btn" id="btn-run">▶ 실행</button>
          <button class="btn ghost" id="btn-reset">↺ 초기화</button>
        </div>
        <div class="output" id="output"></div>
        <div class="help">
          ${schemaReminder}
          ${hints ? `<details class="help-box"><summary>💡 힌트 (${p.hints.length})</summary><div class="help-body"><div class="spoiler-note">스스로 먼저 시도해 보세요.</div>${hints}</div></details>` : ''}
          ${p.explanation ? `<details class="help-box"><summary>📖 해설</summary><div class="help-body">${escapeHtml(p.explanation)}</div></details>` : ''}
          ${faq ? `<details class="help-box"><summary>❓ 예상 Q&A (${p.faq.length})</summary><div class="help-body">${faq}</div></details>` : ''}
        </div>
      </div>`;

    // 에디터 마운트
    const mode =
      lang === 'sql' ? 'text/x-sql' : lang === 'postgres' ? 'text/x-pgsql' : lang === 'r' ? 'r' : 'python';
    state.cm = CodeMirror.fromTextArea($('editor'), {
      mode,
      theme: 'material-darker',
      lineNumbers: true,
      indentUnit: lang === 'python' ? 4 : 2,
      tabSize: lang === 'python' ? 4 : 2,
      viewportMargin: Infinity,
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
  }

  // ---- 출력 헬퍼 ----
  function banner(kind, html) {
    const cls = { pass: 'pass', fail: 'fail', err: 'err', info: 'info' }[kind] || 'info';
    return `<div class="result-banner ${cls}">${html}</div>`;
  }
  function setOutput(html) {
    $('output').innerHTML = html;
  }
  function busy(on) {
    ['btn-run', 'btn-grade'].forEach((id) => {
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
          setOutput(banner('err', '⚠ SQL 오류') + `<pre class="errbox">${escapeHtml(r.error)}</pre>`);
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
          setOutput(banner('err', '⚠ 쿼리 오류 — 먼저 실행이 되도록 고치세요') + `<pre class="errbox">${escapeHtml(r.error)}</pre>`);
        } else if (r.reason === 'solution-error') {
          setOutput(banner('err', '⚠ 문제 데이터 오류(정답 쿼리 실패) — 세트 점검 필요') + `<pre class="errbox">${escapeHtml(r.error)}</pre>`);
        } else if (r.ok) {
          markSolved(p);
          setOutput(banner('pass', '✓ 통과! 결과가 기대값과 일치합니다.') + sqlTable(r.got));
        } else {
          Progress.record(keyOf(p), false);
          refreshProgressUI();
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
            setOutput(banner('pass', `✓ 통과! ${cases.length}개 케이스 모두 일치.`) + rows);
          } else {
            Progress.record(keyOf(p), false);
            refreshProgressUI();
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
  renderReviewBar();
  loadManifest();
})();
