export function Header({ lang, setLang, theme, toggleTheme, t }) {
  return (
    <header className="top">
      <div className="logo">
        🧭 <span>{t.title}</span> <small>{t.sub}</small>
      </div>
      <div className="spacer" />
      <a className="btn" href="/">
        {t.toTrainer}
      </a>
      <div className="seg">
        <button className={lang === 'ko' ? 'on' : ''} onClick={() => setLang('ko')}>
          한국어
        </button>
        <button className={lang === 'de' ? 'on' : ''} onClick={() => setLang('de')}>
          Deutsch
        </button>
      </div>
      <button className="btn" onClick={toggleTheme}>
        {theme === 'dark' ? '☀️' : '🌙'}
      </button>
    </header>
  )
}
