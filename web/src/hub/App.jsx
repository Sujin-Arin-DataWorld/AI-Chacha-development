import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useProgress } from '../shared/useProgress.js'
import { useIndex } from '../trainer/hooks/useApi.js'
import { Roadmap } from '../shared/Roadmap.jsx'
import { ChachaWidget } from '../shared/ChachaWidget.jsx'
import { useHubTab } from './hooks/useHubTab.js'
import { T, CATS, categoryOf } from './data.js'
import { Header } from './Header.jsx'
import { HeroProgress } from './HeroProgress.jsx'
import { StudyPlan } from './StudyPlan.jsx'
import { CategoryNav } from './CategoryNav.jsx'
import { CategorySection } from './CategorySection.jsx'
import { HackathonCard } from './HackathonCard.jsx'
import { HackathonTab } from './sections/HackathonSection.jsx'
import { WissenTab } from './sections/WissenSection.jsx'
import { OfficeTab } from './sections/OfficeSection.jsx'
import { GermanTab } from './sections/GermanSection.jsx'
import './hub.css'

async function fetchManifest() {
  const r = await fetch('/api/manifest')
  if (!r.ok) throw new Error(`manifest fetch failed: ${r.status}`)
  return r.json()
}

const TABS = [
  { key: 'home', icon: '🏠', label: { ko: '홈', de: 'Start' } },
  { key: 'roadmap', icon: '🗺️', label: { ko: '로드맵', de: 'Roadmap' } },
  { key: 'german', icon: '🇩🇪', label: { ko: '독일어 C1', de: 'Deutsch C1' } },
  { key: 'hackathon', icon: '🏆', label: { ko: '해커톤', de: 'Hackathon' } },
  { key: 'wissen', icon: '🧠', label: { ko: 'Chacha 상태', de: 'Wissen' } },
  { key: 'office', icon: '📄', label: { ko: 'Office', de: 'Office' } },
]

function HubTabBar({ tab, setTab, lang }) {
  return (
    <nav className="hub-tabbar">
      {TABS.map((tb) => (
        <button key={tb.key} className={`hub-tab ${tab === tb.key ? 'active' : ''}`} onClick={() => setTab(tb.key)}>
          {tb.icon} {tb.label[lang] || tb.label.ko}
        </button>
      ))}
    </nav>
  )
}

export function App() {
  const [lang, setLangState] = useState(() => localStorage.getItem('hub-lang') || 'ko')
  const [theme, setThemeState] = useState(() => localStorage.getItem('hub-theme') || 'light')
  const progress = useProgress()
  const { tab, setTab } = useHubTab()

  const { data: manifest, isLoading, isError } = useQuery({
    queryKey: ['manifest'],
    queryFn: fetchManifest,
  })
  const { data: index } = useIndex()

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

  function goToSet(id) {
    location.href = `/#set=${encodeURIComponent(id)}`
  }

  return (
    <div className="hub" data-theme={theme}>
      <div className="wrap">
        <Header lang={lang} setLang={setLang} theme={theme} toggleTheme={toggleTheme} t={t} />
        <HubTabBar tab={tab} setTab={setTab} lang={lang} />

        {tab === 'home' && (
          <>
            <HeroProgress t={t} overallPct={overallPct} doneCount={doneCount} totalCount={totalCount} />
            <StudyPlan progress={progress} t={t} />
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
              {!isLoading &&
                !isError &&
                categorized.map(({ c, items }) => (
                  <CategorySection
                    key={c.key}
                    c={c}
                    items={items}
                    lang={lang}
                    t={t}
                    solvedFor={solvedFor}
                    index={index}
                    progress={progress}
                  />
                ))}
            </div>
            <div className="foot">{t.foot}</div>
          </>
        )}

        {tab === 'roadmap' && (
          <section className="cat">
            <div className="cat-head">
              <span className="cat-dot" style={{ background: 'var(--accent)' }} />
              <h2>🗺️ 전체 로드맵 · Meisterweg</h2>
            </div>
            <p className="cat-sub">위 카테고리별 진도가 모여 만드는 하나의 전체 여정입니다.</p>
            <Roadmap manifest={manifest} index={index} progress={progress} onSelectSet={goToSet} />
          </section>
        )}

        {tab === 'hackathon' && (
          <section className="cat">
            <div className="cat-head">
              <span className="cat-dot" style={{ background: 'var(--hack)' }} />
              <h2>🏆 {lang === 'ko' ? '해커톤' : 'Hackathon'}</h2>
            </div>
            <HackathonTab />
            <HackathonCard lang={lang} />
          </section>
        )}

        {tab === 'wissen' && (
          <section className="cat">
            <div className="cat-head">
              <span className="cat-dot" style={{ background: 'var(--accent)' }} />
              <h2>🧠 {lang === 'ko' ? 'Chacha AI 상태' : 'Wissen'}</h2>
            </div>
            <WissenTab />
          </section>
        )}

        {tab === 'german' && (
          <section className="cat">
            <div className="cat-head">
              <span className="cat-dot" style={{ background: 'var(--deutsch)' }} />
              <h2>🇩🇪 {lang === 'ko' ? '독일어 C1' : 'Deutsch C1'}</h2>
            </div>
            <GermanTab lang={lang} />
          </section>
        )}

        {tab === 'office' && (
          <section className="cat">
            <div className="cat-head">
              <span className="cat-dot" style={{ background: 'var(--accent)' }} />
              <h2>📄 Office</h2>
            </div>
            <OfficeTab />
          </section>
        )}
      </div>
      <ChachaWidget />
    </div>
  )
}
