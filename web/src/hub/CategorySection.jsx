import { Reveal, StaggerGroup } from '../shared/motion.jsx'
import { categoryLevelProgress } from '../shared/meisterweg.js'
import { SetCard } from './SetCard.jsx'

const LEVEL_DEFS = [
  { lvl: '기초', var: '--l1' },
  { lvl: '심화', var: '--l2' },
  { lvl: '현업', var: '--l3' },
]

// Per-category 기초/심화/현업 progress bars — feeds from the same {index, progress} the
// overall Meisterweg roadmap uses (categoryLevelProgress), so a category's breakdown here
// and the unified roadmap below never disagree about what's "solved".
function CategoryLevelBars({ index, progress, items }) {
  if (!index) return null
  const { solved, totals } = categoryLevelProgress(
    index,
    progress,
    items.map((s) => s.id),
  )
  if (!totals.all) return null
  return (
    <div className="cat-levels">
      {LEVEL_DEFS.map(({ lvl, var: cssVar }) => {
        const t = totals[lvl] || 0
        if (!t) return null
        const sv = solved[lvl] || 0
        const pct = Math.round((sv / t) * 100)
        return (
          <div className="cat-level-bar" key={lvl}>
            <span>{lvl}</span>
            <span className="track">
              <span className="fill" style={{ width: `${pct}%`, background: `var(${cssVar})` }} />
            </span>
            <span>
              {sv}/{t}
            </span>
          </div>
        )
      })}
    </div>
  )
}

export function CategorySection({ c, items, lang, t, solvedFor, index, progress }) {
  if (!items.length) return null
  return (
    <Reveal as="section" className="cat" id={`cat-${c.key}`}>
      <div className="cat-head">
        <span className="cat-dot" style={{ background: `var(${c.var})` }} />
        <h2>
          {c.icon} {c.name[lang]}
        </h2>
        <span className="n">
          {items.length} {t.sets}
        </span>
      </div>
      <p className="cat-sub">{c.sub[lang]}</p>
      <div className="chips">
        {c.chips.map((x) => (
          <span className="chip" key={x}>
            {x}
          </span>
        ))}
      </div>
      <CategoryLevelBars index={index} progress={progress} items={items} />
      <StaggerGroup className="grid" once>
        {items.map((s) => (
          <SetCard key={s.id} s={s} solved={solvedFor(s.id)} t={t} />
        ))}
      </StaggerGroup>
    </Reveal>
  )
}
