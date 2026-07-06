import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useProgress } from '../shared/useProgress.js'
import { T, CATS, categoryOf } from './data.js'
import { Header } from './Header.jsx'
import { HeroProgress } from './HeroProgress.jsx'
import { CategoryNav } from './CategoryNav.jsx'
import { CategorySection } from './CategorySection.jsx'
import { HackathonCard } from './HackathonCard.jsx'
import './hub.css'

async function fetchManifest() {
  const r = await fetch('/api/manifest')
  if (!r.ok) throw new Error(`manifest fetch failed: ${r.status}`)
  return r.json()
}

export function App() {
  const [lang, setLangState] = useState(() => localStorage.getItem('hub-lang') || 'ko')
  const [theme, setThemeState] = useState(() => localStorage.getItem('hub-theme') || 'light')
  const progress = useProgress()

  const { data: manifest, isLoading, isError } = useQuery({
    queryKey: ['manifest'],
    queryFn: fetchManifest,
  })

  function setLang(next) {
    setLangState(next)
    localStorage.setItem('hub-lang', next)
  }
  function toggleTheme() {
    const next = theme === 'dark' ? 'light' : 'dark'
    setThemeState(next)
    localStorage.setItem('hub-theme', next)
  }

  const t = T[lang]
  const sets = (manifest && manifest.sets) || []

  // Mirrors legacy hub.html's solvedForSet(db,id): count of progress keys "id::..." with passes>0.
  const solvedFor = useMemo(() => {
    const solved = progress.solvedKeys()
    return (id) => {
      const prefix = `${id}::`
      let n = 0
      for (const k of solved) if (k.indexOf(prefix) === 0) n += 1
      return n
    }
  }, [progress])

  const { doneCount, totalCount } = useMemo(() => {
    let tot = 0
    let done = 0
    for (const s of sets) {
      tot += s.count || 0
      done += Math.min(solvedFor(s.id), s.count || 0)
    }
    return { doneCount: done, totalCount: tot }
  }, [sets, solvedFor])
  const overallPct = totalCount ? Math.round((doneCount / totalCount) * 100) : 0

  const categorized = useMemo(
    () =>
      CATS.map((c) => ({
        c,
        items: sets
          .filter((s) => categoryOf(s) === c.key)
          .slice()
          .sort((a, b) => {
            const sa = a.stage != null ? a.stage : 99
            const sb = b.stage != null ? b.stage : 99
            if (sa !== sb) return sa - sb
            const oa = a.order != null ? a.order : 999
            const ob = b.order != null ? b.order : 999
            return oa - ob
          }),
      })),
    [sets],
  )

  return (
    <div className="hub" data-theme={theme}>
      <div className="wrap">
        <Header lang={lang} setLang={setLang} theme={theme} toggleTheme={toggleTheme} t={t} />
        <HeroProgress t={t} overallPct={overallPct} doneCount={doneCount} totalCount={totalCount} />
        <CategoryNav lang={lang} />
        <div id="cats">
          {isLoading && <div className="loading">불러오는 중… / Lädt…</div>}
          {isError && (
            <div className="loading">
              manifest 로드 실패 — <code>node server.js</code> 로 실행 후 <code>/hub</code> 로 여세요.
              <br />
              Bitte über <code>node server.js</code> starten.
            </div>
          )}
          {!isLoading && !isError && (
            <>
              {categorized.map(({ c, items }) => (
                <CategorySection key={c.key} c={c} items={items} lang={lang} t={t} solvedFor={solvedFor} />
              ))}
              <HackathonCard lang={lang} />
            </>
          )}
        </div>
        <div className="foot">{t.foot}</div>
      </div>
    </div>
  )
}
