import { useProgress } from '../../shared/useProgress.js'

export function TopBar({ onSidebarToggle, theme }) {
  const progress = useProgress()
  const solved = progress.solvedKeys().length
  const streak = progress.streak()

  return (
    <header className="topbar">
      <div className="topbar-left">
        <button className="sidebar-toggle" onClick={onSidebarToggle}>
          ☰
        </button>
        <h1 className="topbar-title">Chacha Learning Platform</h1>
      </div>

      <div className="topbar-right">
        <div className="topbar-stats">
          <div className="stat-item">
            <span className="stat-label">완료된 문제</span>
            <span className="stat-value">{solved}</span>
          </div>
          <div className="stat-item">
            <span className="stat-label">연속 학습일</span>
            <span className="stat-value">{streak}</span>
          </div>
        </div>
        <div className="topbar-user">
          <div className="user-avatar">👤</div>
        </div>
      </div>
    </header>
  )
}
