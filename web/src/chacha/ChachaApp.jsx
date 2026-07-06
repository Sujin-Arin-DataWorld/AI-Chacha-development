import { useState } from 'react'
import { useHashTab } from './hooks/useHashTab.js'
import { HubTab } from './tabs/HubTab.jsx'
import { TrainerTab } from './tabs/TrainerTab.jsx'
import { OverviewTab } from './tabs/OverviewTab.jsx'
import { RoadmapTab } from './tabs/RoadmapTab.jsx'
import { HackathonTab } from './tabs/HackathonTab.jsx'
import { WissenTab } from './tabs/WissenTab.jsx'
import { OfficeTab } from './tabs/OfficeTab.jsx'
import '../shared/theme.css'
import './chacha.css'

const TABS = [
  { key: 'hub', label: 'Hub', icon: '🧭' },
  { key: 'trainer', label: 'Trainer', icon: '🧪' },
  { key: 'overview', label: 'Übersicht', icon: '📊' },
  { key: 'roadmap', label: 'Roadmap', icon: '🗺️' },
  { key: 'hackathon', label: 'Hackathon', icon: '🏆' },
  { key: 'wissen', label: 'Wissen', icon: '🧠' },
  { key: 'office', label: 'Office', icon: '📄' },
]

// Ported (per user's full-scope decision) from public/chacha/index.html's tab-bar shell —
// same 7 tabs (Hub/Trainer/Übersicht/Roadmap/Hackathon/Wissen/Office), now real React
// components instead of the Claude-Design x-dc DSL. chacha-design/ and the legacy
// public/chacha/index.html served as the pixel/behavior reference, not code to port.
export function ChachaApp() {
  const { tab, setTab } = useHashTab('hub')
  const [trainerSetId, setTrainerSetId] = useState(null)

  function openTrainerSet(id) {
    setTrainerSetId(id)
    setTab('trainer')
  }

  return (
    <div className="chacha-app">
      <div className="chacha-topbar">
        <span className="brand">💜 Chacha</span>
        <div className="chacha-tabbar">
          {TABS.map((t) => (
            <button key={t.key} className={`chacha-tab ${tab === t.key ? 'active' : ''}`} onClick={() => setTab(t.key)}>
              {t.icon} {t.label}
            </button>
          ))}
        </div>
      </div>
      <div className="chacha-content">
        {tab === 'hub' && <HubTab onOpenTrainerSet={openTrainerSet} />}
        {tab === 'trainer' && <TrainerTab initialSetId={trainerSetId} />}
        {tab === 'overview' && <OverviewTab />}
        {tab === 'roadmap' && <RoadmapTab />}
        {tab === 'hackathon' && <HackathonTab />}
        {tab === 'wissen' && <WissenTab />}
        {tab === 'office' && <OfficeTab />}
      </div>
    </div>
  )
}
