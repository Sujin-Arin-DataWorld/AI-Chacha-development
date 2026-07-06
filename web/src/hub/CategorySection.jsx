import { Reveal, StaggerGroup } from '../shared/motion.jsx'
import { SetCard } from './SetCard.jsx'

export function CategorySection({ c, items, lang, t, solvedFor }) {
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
      <StaggerGroup className="grid" once>
        {items.map((s) => (
          <SetCard key={s.id} s={s} solved={solvedFor(s.id)} t={t} />
        ))}
      </StaggerGroup>
    </Reveal>
  )
}
