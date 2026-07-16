import { useState, useCallback, useEffect } from 'react'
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
import { useIndex } from '../trainer/hooks/useApi.js'
import '../shared/roadmap-light.css'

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
  const { data: index } = useIndex()

  function setLang(next) {
    setLangState(next)
    localStorage.setItem('hub-lang', next)
  }

  const { data: manifest } = useQuery({
    queryKey: ['manifest'],
    queryFn: fetchManifest,
    staleTime: 5 * 60 * 1000,
    retry: 1,
  })

  useEffect(() => {
    if (manifest?.sets) {
      progress.setKnownSets(manifest.sets.map(s => s.id))
    }
  }, [manifest, progress])

  const renderContent = useCallback(() => {
    switch (tab) {
      case 'home':
        return <Dashboard lang={lang} setTab={setTab} />
      case 'study':
        return <StudyPlanNew lang={lang} />
      case 'roadmap':
        return (
          <Roadmap
            manifest={manifest}
            index={index}
            progress={progress}
            onSelectSet={(id) => { location.href = '/#set=' + encodeURIComponent(id) }}
          />
        )
      case 'german':
        return <GermanSectionNew lang={lang} />
      case 'hackathon':
        return <HackathonSectionNew lang={lang} />
      case 'wissen':
        return <WissenSectionNew lang={lang} />
      case 'office':
        return <OfficeSectionNew lang={lang} />
      default:
        return <Dashboard lang={lang} setTab={setTab} />
    }
  }, [tab, lang, manifest, index, progress, setTab])

  return (
    <Layout lang={lang} setLang={setLang} theme={theme}>
      <div style={{ maxWidth: '1800px', margin: '0 auto' }}>{renderContent()}</div>
      <ChachaWidget />
    </Layout>
  )
}
