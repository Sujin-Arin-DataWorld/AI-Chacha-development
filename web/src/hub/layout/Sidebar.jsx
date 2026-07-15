import { TABS } from '../data.js'

export function Sidebar({ open, onToggle, lang, setLang }) {
  const labels = {
    ko: { home: '홈', roadmap: '로드맵', german: '독일어 C1', hackathon: '해커톤', wissen: 'Chacha 상태', office: 'Office', study: '학습 추적' },
    de: { home: 'Start', roadmap: 'Roadmap', german: 'Deutsch C1', hackathon: 'Hackathon', wissen: 'Wissen', office: 'Office', study: 'Lernfortschritt' },
  }
  const t = labels[lang] || labels.ko

  return (
    <aside className={`sidebar ${open ? 'open' : 'closed'}`}>
      <div className="sidebar-header">
        <div className="logo">🎓 Chacha</div>
        <button className="toggle-btn" onClick={onToggle}>
          {open ? '✕' : '☰'}
        </button>
      </div>

      <nav className="sidebar-nav">
        <h3 className="nav-title">{open ? 'Navigation' : ''}</h3>
        {['home', 'study', 'roadmap', 'german', 'hackathon', 'wissen', 'office'].map((key) => (
          <a key={key} href={`#${key}`} className={`nav-item ${location.hash.includes(key) ? 'active' : ''}`}>
            <span className="nav-icon">{ICON_MAP[key]}</span>
            {open && <span className="nav-label">{t[key]}</span>}
          </a>
        ))}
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

const ICON_MAP = {
  home: '🏠',
  study: '📊',
  roadmap: '🗺️',
  german: '🇩🇪',
  hackathon: '🏆',
  wissen: '🧠',
  office: '📄',
}
