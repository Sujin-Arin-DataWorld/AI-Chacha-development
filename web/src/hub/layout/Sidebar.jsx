import { useState } from 'react'

const TOOLS = [
  { key: 'doc', icon: '📄', label: { ko: '문서', de: 'Dokument' } },
  { key: 'compose', icon: '🧩', label: { ko: '자동완성', de: 'Verfassen' } },
  { key: 'research', icon: '🔎', label: { ko: '리서치', de: 'Recherche' } },
  { key: 'code', icon: '💻', label: { ko: '코딩', de: 'Code' } },
  { key: 'translate', icon: '🌐', label: { ko: '번역', de: 'Übersetzen' } },
  { key: 'data', icon: '🗄', label: { ko: '데이터', de: 'Daten' } },
  { key: 'files', icon: '📁', label: { ko: '보관함', de: 'Dateien' } },
  { key: 'image', icon: '🎨', label: { ko: '이미지', de: 'Bild' } },
]

export function Sidebar({ open, onToggle, lang, setLang }) {
  const [officeExpanded, setOfficeExpanded] = useState(false)

  const labels = {
    ko: {
      home: '홈', roadmap: '로드맵', german: '독일어 C1', hackathon: '해커톤',
      wissen: 'Chacha 상태', office: 'Office', study: '학습 추적',
      learning: '학습', content: '콘텐츠', tools: '도구', system: '시스템'
    },
    de: {
      home: 'Start', roadmap: 'Roadmap', german: 'Deutsch C1', hackathon: 'Hackathon',
      wissen: 'Wissen', office: 'Office', study: 'Lernfortschritt',
      learning: 'Lernen', content: 'Inhalte', tools: 'Tools', system: 'System'
    },
  }
  const t = labels[lang] || labels.ko

  const isOfficeActive = location.hash.includes('tab=office')

  return (
    <aside className={`sidebar ${open ? 'open' : 'closed'}`}>
      <div className="sidebar-header">
        <div className="logo">🎓 Chacha</div>
        <button className="toggle-btn" onClick={onToggle}>
          {open ? '✕' : '☰'}
        </button>
      </div>

      <nav className="sidebar-nav">
        {/* Learning Group */}
        <h3 className="nav-title">{open ? t.learning : ''}</h3>
        <NavGroup items={[
          { key: 'home', icon: '🏠', label: t.home },
          { key: 'study', icon: '📊', label: t.study },
          { key: 'roadmap', icon: '🗺️', label: t.roadmap },
        ]} lang={lang} />

        {/* Content Group */}
        <h3 className="nav-title" style={{ marginTop: '1.5rem' }}>{open ? t.content : ''}</h3>
        <NavGroup items={[
          { key: 'german', icon: '🇩🇪', label: t.german },
          { key: 'hackathon', icon: '🏆', label: t.hackathon },
        ]} lang={lang} />

        {/* Tools Group with Office expansion */}
        <h3 className="nav-title" style={{ marginTop: '1.5rem' }}>{open ? t.tools : ''}</h3>
        <div className="nav-group">
          <button
            className={`nav-item expandable ${isOfficeActive ? 'active' : ''}`}
            onClick={() => setOfficeExpanded(!officeExpanded)}
            aria-expanded={officeExpanded}
          >
            <span className="nav-icon">📄</span>
            {open && (
              <>
                <span className="nav-label">Office</span>
                <span className="nav-chevron">{officeExpanded ? '▾' : '▸'}</span>
              </>
            )}
          </button>
          {officeExpanded && open && (
            <div className="nav-subitems">
              {TOOLS.map((tool) => (
                <a
                  key={tool.key}
                  href={`#tab=office&tool=${tool.key}`}
                  className={`nav-subitem ${location.hash.includes(`tool=${tool.key}`) ? 'active' : ''}`}
                >
                  <span className="nav-icon">{tool.icon}</span>
                  <span className="nav-label">{tool.label[lang] || tool.label.ko}</span>
                </a>
              ))}
            </div>
          )}
        </div>

        {/* System Group */}
        <h3 className="nav-title" style={{ marginTop: '1.5rem' }}>{open ? t.system : ''}</h3>
        <NavGroup items={[
          { key: 'wissen', icon: '🧠', label: t.wissen },
        ]} lang={lang} />
      </nav>

      <div className="sidebar-footer">
        <div className="lang-switch">
          {open && (
            <>
              <button className={`lang-btn ${lang === 'ko' ? 'active' : ''}`} onClick={() => setLang('ko')}>
                한국어
              </button>
              <button className={`lang-btn ${lang === 'de' ? 'active' : ''}`} onClick={() => setLang('de')}>
                Deutsch
              </button>
            </>
          )}
        </div>
      </div>
    </aside>
  )
}

function NavGroup({ items, lang }) {
  return (
    <div className="nav-group">
      {items.map((item) => (
        <a
          key={item.key}
          href={`#tab=${item.key}`}
          className={`nav-item ${location.hash.includes(`tab=${item.key}`) ? 'active' : ''}`}
        >
          <span className="nav-icon">{item.icon}</span>
          <span className="nav-label">{item.label}</span>
        </a>
      ))}
    </div>
  )
}

const ICON_MAP = {
  home: '🏠',
  study: '📊',
  roadmap: '🗺️',
  german: '🇩🇪',
  hackathon: '🏆',
  wissen: '🧠',
  office: '📄',
}
