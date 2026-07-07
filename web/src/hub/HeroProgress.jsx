export function HeroProgress({ t, overallPct, doneCount, totalCount }) {
  return (
    <div className="hero">
      <h1>{t.heroT}</h1>
      <p>{t.heroP}</p>
      <div className="bar">
        <span style={{ width: `${overallPct}%` }} />
      </div>
      <div className="meta">
        <span>
          {overallPct}% · {doneCount}/{totalCount} {t.problems}
        </span>
        <span>{t.saved}</span>
      </div>
    </div>
  )
}
