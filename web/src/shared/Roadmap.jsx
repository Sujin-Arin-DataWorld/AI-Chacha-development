import { useState } from 'react'
import {
  ROADMAP_TRACKS,
  trackOf,
  SOFT_LOCK_PCT,
  setsOfStage,
  stageProgress,
  recommendNext,
  shortSetTitle,
  buildHeatmapCols,
} from './meisterweg.js'

// Shared Meisterweg roadmap + activity heatmap — used by both the trainer's internal home
// view and the redesigned Hub (which is now the site's main motivation/plan/roadmap page).
export function Heatmap({ progress }) {
  const cols = buildHeatmapCols(progress.activity())
  return (
    <div className="mw-heatmap-wrap">
      <div className="mw-heatmap-title">최근 16주 활동</div>
      <div className="mw-heatmap">
        {cols.map((col, ci) => (
          <div className="mw-hm-col" key={ci}>
            {col.map((c) =>
              c.future ? (
                <span className="mw-hm-cell lvl-future" key={c.key} />
              ) : (
                <span className={`mw-hm-cell lvl${c.lvl}`} title={`${c.key} · ${c.count}회`} key={c.key} />
              ),
            )}
          </div>
        ))}
      </div>
    </div>
  )
}

export function Roadmap({ manifest, index, progress, onSelectSet, defaultTrack = 'python' }) {
  const [track, setTrack] = useState(defaultTrack)
  if (!manifest || !index || !progress) return null
  const staged = ((manifest && manifest.sets) || []).filter((s) => s.stage != null)
  if (!staged.length) return null
  const available = Object.values(ROADMAP_TRACKS).filter((t) => staged.some((s) => trackOf(s) === t.key))
  const cur = available.find((t) => t.key === track) || available[0]
  let prevPct = 100
  const cardData = cur.stages.map((st) => {
    const sets = setsOfStage(manifest, st.stage, cur.key)
      .slice()
      .sort((a, b) => (a.order || 99) - (b.order || 99))
    const prog = stageProgress(manifest, index, progress, st.stage, cur.key)
    const done = !st.external && prog.total > 0 && prog.solved === prog.total
    const locked = prevPct < SOFT_LOCK_PCT
    if (!st.external) prevPct = prog.pct
    return { st, sets, prog, done, locked }
  })
  const rec = recommendNext(manifest, index, progress, cur.key)

  return (
    <div className="rm-wrap">
      {available.length > 1 && (
        <div className="rm-tabs" role="tablist">
          {available.map((t) => (
            <button
              type="button"
              role="tab"
              aria-selected={t.key === cur.key}
              className={`rm-tab ${t.key === cur.key ? 'active' : ''}`}
              key={t.key}
              onClick={() => setTrack(t.key)}
            >
              {t.label}
            </button>
          ))}
        </div>
      )}
      <div className="rm-title">{cur.title}</div>
      {rec ? (
        <button type="button" className="rm-next" onClick={() => onSelectSet(rec.setId)}>
          👉 추천 다음: <strong>{shortSetTitle(rec.setTitle)}</strong> · {rec.pid}({rec.level}) 이어서 풀기
        </button>
      ) : (
        <div className="rm-next-done">🎉 로드맵의 모든 문제를 풀었습니다 — 실무 시나리오와 PG16 프로젝트로 실력을 유지하세요.</div>
      )}
      <div className="rm-grid">
        {cardData.map(({ st, sets, prog, done, locked }) => (
          <div className={`rm-card ${locked ? 'locked' : ''} ${done ? 'done' : ''}`} key={st.stage}>
            <div className="rm-head">
              <span className="rm-icon">{st.icon}</span>
              <span className="rm-name">{st.name}</span>
              {done && <span className="rm-badge">✓ 완료</span>}
            </div>
            <div className="rm-desc">{st.desc}</div>
            {st.external ? (
              <div className="rm-external">
                {st.externalNote ? (
                  <>
                    로컬 프로젝트 <code>{st.externalNote}</code> — 실행법은 <code>{st.externalNote}{st.externalRun}</code>. 브라우저 밖에서
                    진짜 도구로 마무리합니다.
                  </>
                ) : (
                  <>
                    로컬 프로젝트 <code>projects/postgres-advanced/</code> — 실행법은 <code>RUN.md</code> ⑥. 브라우저 밖, 진짜
                    PostgreSQL 16으로 마무리합니다.
                  </>
                )}
              </div>
            ) : (
              <>
                <div className="rm-sets">
                  {sets.length ? (
                    sets.map((s) => (
                      <button type="button" className="rm-set" key={s.id} onClick={() => onSelectSet(s.id)}>
                        {shortSetTitle(s.title)}
                      </button>
                    ))
                  ) : (
                    <span className="muted">세트 준비 중</span>
                  )}
                </div>
                <div className="rm-prog">
                  <span className="rm-prog-fill" style={{ width: `${prog.pct}%` }} />
                </div>
                <div className="rm-count">
                  {prog.solved} / {prog.total} · {prog.pct}%
                </div>
              </>
            )}
            {locked && (
              <div className="rm-lock">
                🔒 이전 단계 {SOFT_LOCK_PCT}% 권장 (지금 {prevPct}%) — 그래도 열 수 있어요
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
