import './hackathon-section.css'

export function HackathonSectionNew({ lang = 'ko' }) {
  const translations = {
    ko: {
      title: '🏆 Hackathon & Projects',
      subtitle: '실제 프로젝트로 배우기',
      desc: '팀 프로젝트와 해커톤에서 실무 기술을 연습하세요.',
      featured: '추천 프로젝트',
      challenges: '챌린지',
      resources: '리소스',
    },
    de: {
      title: '🏆 Hackathon & Projekte',
      subtitle: 'Lernen durch echte Projekte',
      desc: 'Üben Sie praktische Fähigkeiten in Teamprojekten und Hackathons.',
      featured: 'Empfohlene Projekte',
      challenges: 'Herausforderungen',
      resources: 'Ressourcen',
    },
  }

  const t = translations[lang] || translations.ko

  const projects = [
    {
      id: 1,
      title: 'MapLibre 대시보드',
      desc: '지도 데이터 시각화',
      difficulty: '중급',
      team: '2-4명',
      icon: '🗺️',
    },
    {
      id: 2,
      title: 'Python 데이터 분석',
      desc: '실제 데이터셋 분석',
      difficulty: '중급+',
      team: '1-3명',
      icon: '📊',
    },
    {
      id: 3,
      title: 'SQL 최적화',
      desc: '복잡한 쿼리 설계',
      difficulty: '고급',
      team: '2-3명',
      icon: '🗄️',
    },
  ]

  return (
    <div className="hackathon-section">
      {/* Hero */}
      <div className="section-hero hackathon-hero">
        <div className="hero-badge">Live Projects</div>
        <h1>{t.title}</h1>
        <p className="hero-subtitle">{t.subtitle}</p>
        <p className="hero-desc">{t.desc}</p>
      </div>

      {/* Featured Projects */}
      <div className="featured-section">
        <h2>{t.featured}</h2>
        <div className="projects-grid">
          {projects.map((project) => (
            <ProjectCard key={project.id} project={project} />
          ))}
        </div>
      </div>

      {/* Challenges */}
      <div className="challenges-section">
        <h2>{t.challenges}</h2>
        <div className="challenges-list">
          <ChallengeItem rank="1" title="데이터 분석 챌린지" users="124명 참여" />
          <ChallengeItem rank="2" title="지도 시각화 경쟁" users="89명 참여" />
          <ChallengeItem rank="3" title="SQL 성능 최적화" users="67명 참여" />
        </div>
      </div>

      {/* Resources */}
      <div className="resources-section">
        <h2>{t.resources}</h2>
        <div className="resources-grid">
          <ResourceCard icon="📖" title="문서" desc="공식 가이드 & 튜토리얼" />
          <ResourceCard icon="💬" title="커뮤니티" desc="질문하고 답변 받기" />
          <ResourceCard icon="🎥" title="영상" desc="스텝 바이 스텝 강의" />
          <ResourceCard icon="🔗" title="API" desc="사용할 수 있는 API 목록" />
        </div>
      </div>
    </div>
  )
}

function ProjectCard({ project }) {
  return (
    <div className="project-card">
      <div className="project-icon">{project.icon}</div>
      <h3>{project.title}</h3>
      <p className="project-desc">{project.desc}</p>
      <div className="project-meta">
        <span className="difficulty">{project.difficulty}</span>
        <span className="team">{project.team}</span>
      </div>
      <button className="project-btn">참여하기 →</button>
    </div>
  )
}

function ChallengeItem({ rank, title, users }) {
  return (
    <div className="challenge-item">
      <div className="challenge-rank">#{rank}</div>
      <div className="challenge-info">
        <h4>{title}</h4>
        <p>{users}</p>
      </div>
      <button className="challenge-btn">참여</button>
    </div>
  )
}

function ResourceCard({ icon, title, desc }) {
  return (
    <div className="resource-card">
      <div className="resource-icon">{icon}</div>
      <h4>{title}</h4>
      <p>{desc}</p>
    </div>
  )
}
