import { useState, useCallback } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Layout } from './layout/Layout.jsx'
import { Dashboard } from './pages/Dashboard.jsx'
import { useHubTab } from './hooks/useHubTab.js'
import { HackathonTab } from './sections/HackathonSection.jsx'
import { WissenTab } from './sections/WissenSection.jsx'
import { OfficeTab } from './sections/OfficeSection.jsx'
import { GermanTab } from './sections/GermanSection.jsx'
import { Roadmap } from '../shared/Roadmap.jsx'
import { ChachaWidget } from '../shared/ChachaWidget.jsx'

async function fetchManifest() {
  const r = await fetch('/api/manifest')
  if (!r.ok) throw new Error(`manifest fetch failed: ${r.status}`)
  return r.json()
}

export function AppNew() {
  const [lang, setLangState] = useState(() => localStorage.getItem('hub-lang') || 'ko')
  const [theme] = useState(() => localStorage.getItem('hub-theme') || 'light')
  const { tab, setTab } = useHubTab()

  function setLang(next) {
    setLangState(next)
    localStorage.setItem('hub-lang', next)
  }

  const { data: manifest } = useQuery({
    queryKey: ['manifest'],
    queryFn: fetchManifest,
  })

  const renderContent = () => {
    switch (tab) {
      case 'home':
        return <Dashboard lang={lang} />
      case 'study':
        return <StudyTracking lang={lang} />
      case 'roadmap':
        return <Roadmap />
      case 'german':
        return <GermanTab lang={lang} />
      case 'hackathon':
        return <HackathonTab lang={lang} />
      case 'wissen':
        return <WissenTab lang={lang} />
      case 'office':
        return <OfficeTab lang={lang} />
      default:
        return <Dashboard lang={lang} />
    }
  }

  return (
    <Layout lang={lang} setLang={setLang} theme={theme}>
      <div style={{ display: 'flex', gap: '2rem' }}>
        <div style={{ flex: 1 }}>{renderContent()}</div>
        <div style={{ width: '350px' }}>
          <ChachaWidget />
        </div>
      </div>
    </Layout>
  )
}

function StudyTracking({ lang }) {
  const translations = {
    ko: { title: '학습 추적', noData: '데이터 없음' },
    de: { title: 'Lernfortschritt', noData: 'Keine Daten' },
  }
  const t = translations[lang] || translations.ko

  return (
    <div className="card">
      <h2>{t.title}</h2>
      <p>{t.noData}</p>
    </div>
  )
}
