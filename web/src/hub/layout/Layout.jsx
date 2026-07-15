import { useState } from 'react'
import { Sidebar } from './Sidebar.jsx'
import { TopBar } from './TopBar.jsx'
import './layout.css'

export function Layout({ children, lang, setLang, theme = 'light' }) {
  const [sidebarOpen, setSidebarOpen] = useState(true)

  return (
    <div className="layout-container" data-theme={theme}>
      <Sidebar open={sidebarOpen} onToggle={() => setSidebarOpen(!sidebarOpen)} lang={lang} setLang={setLang} />
      <div className="layout-main">
        <TopBar onSidebarToggle={() => setSidebarOpen(!sidebarOpen)} theme={theme} />
        <main className="layout-content">{children}</main>
      </div>
    </div>
  )
}
