import { Reveal, StaggerGroup, fadeInUp } from '../../shared/motion.jsx'
import { motion } from 'framer-motion'
import {
  ROADMAP_STAGES,
  SOFT_LOCK_PCT,
  progressByLevel,
  setsOfStage,
  stageProgress,
  recommendNext,
  shortSetTitle,
  buildHeatmapCols,
} from '../data/meisterweg.js'

function Heatmap({ progress }) {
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

function Roadmap({ manifest, index, progress, onSelectSet }) {
  const anyStaged = ((manifest && manifest.sets) || []).some((s) => s.stage != null)
  if (!anyStaged) return null
  let prevPct = 100
  const cardData = ROADMAP_STAGES.map((st) => {
    const sets = setsOfStage(manifest, st.stage)
      .slice()
      .sort((a, b) => (a.order || 99) - (b.order || 99))
    const prog = stageProgress(manifest, index, progress, st.stage)
    const done = !st.external && prog.total > 0 && prog.solved === prog.total
    const locked = prevPct < SOFT_LOCK_PCT
    if (!st.external) prevPct = prog.pct
    return { st, sets, prog, done, locked }
  })
  const rec = recommendNext(manifest, index, progress)

  return (
    <div className="rm-wrap">
      <div className="rm-title">🗺️ PostgreSQL Meisterweg — 기초 → 중급 → 고급 → 실무 → 엔지니어링</div>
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
                로컬 프로젝트 <code>projects/postgres-advanced/</code> — 실행법은 <code>RUN.md</code> ⑥. 브라우저 밖, 진짜
                PostgreSQL 16으로 마무리합니다.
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

// Ported from app.js's renderHome() — the Meisterweg landing dashboard: overall progress,
// today's metrics, per-level bars, a nudge message, roadmap, and the activity heatmap.
export function Home({ manifest, index, progress, onSelectSet, onOpenTodaySession }) {
  const st = progress.stats()
  const { solved, totals } = progressByLevel(index, progress)
  const solvedTotal = Object.values(solved).reduce((a, b) => a + b, 0)
  const allTotal = totals.all || 0
  const overallPct = allTotal ? Math.round((solvedTotal / allTotal) * 100) : 0
  const ftRate = st.attempted ? Math.round((st.firstTryPass / st.attempted) * 100) : 0

  const levelDefs = [
    { lvl: '기초', de: 'Lehrling', sub: '견습 · 기초', color: 'var(--l1)' },
    { lvl: '심화', de: 'Geselle', sub: '직인 · 심화', color: 'var(--l2)' },
    { lvl: '현업', de: 'Meister', sub: '장인 · 현업', color: 'var(--l3)' },
  ]
  const nextLevel = levelDefs.find(({ lvl }) => (solved[lvl] || 0) < (totals[lvl] || 0))
  const remain = nextLevel ? (totals[nextLevel.lvl] || 0) - (solved[nextLevel.lvl] || 0) : 0
  const nudgeMsg = nextLevel
    ? st.due
      ? `오늘 복습 ${st.due}건을 먼저 처리하고, ${nextLevel.de}(${nextLevel.lvl}) 단계까지 ${remain}문제 남았습니다.`
      : `오늘 복습 없음. ${nextLevel.de}(${nextLevel.lvl}) 단계까지 ${remain}문제 남았습니다.`
    : `오늘 복습 ${st.due}건. 모든 레벨을 완료했습니다 — 복습으로 실력을 유지하세요.`

  return (
    <div className="mw-home">
      <Reveal className="mw-header">
        <div>
          <h1>Meisterweg · 통계청 분석가 마스터리</h1>
          <div className="mw-sub">
            {allTotal}문제 중 {solvedTotal} 완료
          </div>
        </div>
        <div className="mw-header-right">
          <span className="mw-pct">{overallPct}%</span>
        </div>
      </Reveal>
      <div className="mw-progress-track">
        <span className="mw-progress-fill" style={{ width: `${overallPct}%` }} />
      </div>

      <StaggerGroup className="mw-metrics" once>
        {[
          { val: st.due, label: '오늘 복습' },
          { val: `${progress.streak()}일`, label: '연속' },
          { val: `${progress.longestStreak()}일`, label: '최장 연속' },
          { val: `${ftRate}%`, label: '첫시도 통과율' },
          { val: st.archived, label: '마스터(졸업)' },
        ].map((m) => (
          <motion.div className="mw-metric" variants={fadeInUp} key={m.label}>
            <div className="mw-metric-val">{m.val}</div>
            <div className="mw-metric-label">{m.label}</div>
          </motion.div>
        ))}
      </StaggerGroup>

      <div className="mw-levels">
        {levelDefs.map(({ lvl, de, sub, color }) => {
          const t = totals[lvl] || 0
          const sv = solved[lvl] || 0
          const w = t ? Math.round((sv / t) * 100) : 0
          return (
            <div className="mw-level-row" key={lvl}>
              <div className="mw-level-top">
                <div className="mw-level-name">
                  <span className="mw-level-dot" style={{ background: color }} />
                  <span>
                    <div className="mw-level-title">{de}</div>
                    <div className="mw-level-sub">{sub}</div>
                  </span>
                </div>
                <div className="mw-level-count">
                  {sv} / {t}
                </div>
              </div>
              <div className="mw-level-track">
                <span className="mw-level-fill" style={{ width: `${w}%`, background: color }} />
              </div>
            </div>
          )
        })}
      </div>

      <div className="mw-nudge">🧭 오늘의 한 걸음 — {nudgeMsg}</div>

      <button className="mw-session-btn" onClick={onOpenTodaySession}>
        🎯 오늘의 세션 시작
      </button>

      <Roadmap manifest={manifest} index={index} progress={progress} onSelectSet={onSelectSet} />

      <Heatmap progress={progress} />
    </div>
  )
}
