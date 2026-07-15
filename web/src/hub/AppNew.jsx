import { useState, useCallback } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Layout } from './layout/Layout.jsx'
import { Dashboard } from './pages/Dashboard.jsx'
import { StudyPlanNew } from './StudyPlanNew.jsx'
import { useHubTab } from './hooks/useHubTab.js'
import { HackathonSectionNew } from './sections/HackathonSectionNew.jsx'
import { WissenSectionNew } from './sections/WissenSectionNew.jsx'
import { OfficeSectionNew } from './sections/OfficeSectionNew.jsx'
import { GermanSectionNew } from './sections/GermanSectionNew.jsx'
import { Roadmap } from '../shared/Roadmap.jsx'
import { ChachaWidget } from '../shared/ChachaWidget.jsx'
import { useProgress } from '../shared/useProgress.js'

async function fetchManifest() {
  const r = await fetch('/api/manifest')
  if (!r.ok) throw new Error(`manifest fetch failed: ${r.status}`)
  return r.json()
}

export function AppNew() {
  const [lang, setLangState] = useState(() => localStorage.getItem('hub-lang') || 'ko')
  const [theme] = useState(() => localStorage.getItem('hub-theme') || 'light')
  const { tab, setTab } = useHubTab()
  const progress = useProgress()

  function setLang(next) {
    setLangState(next)
    localStorage.setItem('hub-lang', next)
  }

  const { data: manifest, isLoading: isLoadingManifest } = useQuery({
    queryKey: ['manifest'],
    queryFn: fetchManifest,
    staleTime: 5 * 60 * 1000,
  })

  const renderContent = useCallback(() => {
    switch (tab) {
      case 'home':
        return <Dashboard lang={lang} />
      case 'study':
        return <StudyPlanNew lang={lang} />
      case 'roadmap':
        return <Roadmap />
      case 'german':
        return <GermanSectionNew lang={lang} />
      case 'hackathon':
        return <HackathonSectionNew lang={lang} />
      case 'wissen':
        return <WissenSectionNew lang={lang} />
      case 'office':
        return <OfficeSectionNew lang={lang} />
      default:
        return <Dashboard lang={lang} />
    }
  }, [tab, lang])

  if (isLoadingManifest) {
    return (
      <Layout lang={lang} setLang={setLang} theme={theme}>
        <div style={{ padding: '2rem', textAlign: 'center', color: '#6b7280' }}>
          로딩 중...
        </div>
      </Layout>
    )
  }

  return (
    <Layout lang={lang} setLang={setLang} theme={theme}>
      <div style={{ display: 'flex', gap: '2rem', maxWidth: '1800px', margin: '0 auto' }}>
        <div style={{ flex: 1, minWidth: 0 }}>{renderContent()}</div>
        <aside
          style={{
            width: '340px',
            flexShrink: 0,
            maxHeight: 'calc(100vh - 100px)',
            overflowY: 'auto',
          }}
        >
          <ChachaWidget />
        </aside>
      </div>
    </Layout>
  )
}
