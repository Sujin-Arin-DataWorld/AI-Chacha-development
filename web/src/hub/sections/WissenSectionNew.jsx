import './wissen-section.css'

export function WissenSectionNew({ lang = 'ko' }) {
  const translations = {
    ko: {
      title: '🧠 Chacha 상태',
      subtitle: 'AI 코치 성능 대시보드',
      desc: 'Chacha의 학습 진도와 능력을 한눈에 확인하세요.',
      stats: '통계',
      capabilities: '능력',
      knowledge: '지식',
      learningRate: '학습률',
      accuracy: '정확도',
      responseTime: '응답 시간',
      domains: '학습 영역',
    },
    de: {
      title: '🧠 Chacha Status',
      subtitle: 'AI-Trainer-Leistungs-Dashboard',
      desc: 'Sehen Sie den Lernfortschritt und die Fähigkeiten von Chacha auf einen Blick.',
      stats: 'Statistiken',
      capabilities: 'Fähigkeiten',
      knowledge: 'Wissen',
      learningRate: 'Lernrate',
      accuracy: 'Genauigkeit',
      responseTime: 'Antwortzeit',
      domains: 'Lernbereiche',
    },
  }

  const t = translations[lang] || translations.ko

  return (
    <div className="wissen-section">
      {/* Hero */}
      <div className="section-hero wissen-hero">
        <div className="hero-badge">AI Metrics</div>
        <h1>{t.title}</h1>
        <p className="hero-subtitle">{t.subtitle}</p>
        <p className="hero-desc">{t.desc}</p>
      </div>

      {/* Stats Grid */}
      <div className="stats-grid">
        <StatCard label={t.learningRate} value="94.2%" trend="↑ 2.3%" color="success" />
        <StatCard label={t.accuracy} value="87.6%" trend="↑ 1.5%" color="primary" />
        <StatCard label={t.responseTime} value="1.2s" trend="↓ 0.3s" color="warning" />
        <StatCard label="학습 세션" value="127" trend="↑ 12" color="info" />
      </div>

      {/* Knowledge Areas */}
      <div className="knowledge-section">
        <h2>{t.domains}</h2>
        <div className="knowledge-grid">
          <KnowledgeArea
            title="프로그래밍"
            mastery={92}
            skills={['Python', 'SQL', 'JavaScript']}
          />
          <KnowledgeArea
            title="독일어"
            mastery={88}
            skills={['C1 문법', 'Ausklammerung', '회화']}
          />
          <KnowledgeArea
            title="데이터"
            mastery={85}
            skills={['분석', '시각화', 'SQL']}
          />
          <KnowledgeArea
            title="웹 개발"
            mastery={80}
            skills={['Frontend', 'Backend', 'Design']}
          />
        </div>
      </div>

      {/* Capabilities */}
      <div className="capabilities-section">
        <h2>{t.capabilities}</h2>
        <div className="capabilities-grid">
          <CapabilityCard
            icon="💬"
            title="자연어 대화"
            desc="질문에 정확하고 자세한 답변 제공"
            level="Expert"
          />
          <CapabilityCard
            icon="📝"
            title="코드 리뷰"
            desc="코드 품질 분석 및 개선 제안"
            level="Advanced"
          />
          <CapabilityCard
            icon="🎯"
            title="맞춤형 피드백"
            desc="학습자 수준에 맞는 개인화 지도"
            level="Expert"
          />
          <CapabilityCard
            icon="📊"
            title="진도 추적"
            desc="학습 진도 모니터링 및 분석"
            level="Advanced"
          />
          <CapabilityCard
            icon="🔍"
            title="오류 진단"
            desc="코드 오류 원인 파악 및 해결"
            level="Expert"
          />
          <CapabilityCard
            icon="📚"
            title="개념 설명"
            desc="복잡한 개념을 쉽게 설명"
            level="Advanced"
          />
        </div>
      </div>

      {/* Model Info */}
      <div className="model-info">
        <h2>모델 정보</h2>
        <div className="info-cards">
          <InfoCard label="기본 모델" value="Qwen3-8B + QLoRA FT" />
          <InfoCard label="데이터셋" value="V9 (1,828 예제)" />
          <InfoCard label="학습 완료" value="2026-07-15" />
          <InfoCard label="평가 점수" value="4.8/5.0" />
        </div>
      </div>
    </div>
  )
}

function StatCard({ label, value, trend, color }) {
  const colorClass = `stat-${color}`
  return (
    <div className={`stat-card ${colorClass}`}>
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      <div className="stat-trend">{trend}</div>
    </div>
  )
}

function KnowledgeArea({ title, mastery, skills }) {
  return (
    <div className="knowledge-area">
      <div className="area-header">
        <h3>{title}</h3>
        <span className="mastery-badge">{mastery}%</span>
      </div>
      <div className="mastery-bar">
        <div className="mastery-fill" style={{ width: `${mastery}%` }}></div>
      </div>
      <div className="skills-list">
        {skills.map((skill, i) => (
          <span key={i} className="skill-tag">
            {skill}
          </span>
        ))}
      </div>
    </div>
  )
}

function CapabilityCard({ icon, title, desc, level }) {
  return (
    <div className="capability-card">
      <div className="cap-icon">{icon}</div>
      <h3>{title}</h3>
      <p>{desc}</p>
      <div className="cap-level">{level}</div>
    </div>
  )
}

function InfoCard({ label, value }) {
  return (
    <div className="info-card">
      <span className="info-label">{label}</span>
      <span className="info-value">{value}</span>
    </div>
  )
}
