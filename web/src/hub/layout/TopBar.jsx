export function TopBar({ onSidebarToggle, theme }) {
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
            <span className="stat-value">0</span>
          </div>
          <div className="stat-item">
            <span className="stat-label">총 학습 시간</span>
            <span className="stat-value">0h</span>
          </div>
        </div>
        <div className="topbar-user">
          <div className="user-avatar">👤</div>
        </div>
      </div>
    </header>
  )
}
