import { useState } from 'react'
import './study-plan.css'

export function StudyPlanNew({ lang = 'ko' }) {
  const [expandedWeek, setExpandedWeek] = useState(null)

  const translations = {
    ko: {
      title: '📅 학습 계획',
      overview: '전체 진도',
      thisWeek: '이번 주',
      nextWeek: '다음 주',
      completed: '완료',
      inProgress: '진행 중',
      pending: '예정',
      difficulty: '난이도',
      estimatedTime: '예상 시간',
    },
    de: {
      title: '📅 Lernplan',
      overview: 'Gesamtfortschritt',
      thisWeek: 'Diese Woche',
      nextWeek: 'Nächste Woche',
      completed: 'Abgeschlossen',
      inProgress: 'Im Gange',
      pending: 'Anstehend',
      difficulty: 'Schwierigkeit',
      estimatedTime: 'Geschätzte Zeit',
    },
  }

  const t = translations[lang] || translations.ko

  const weeklyPlan = [
    {
      week: 1,
      title: t.thisWeek,
      tasks: [
        {
          id: 1,
          title: 'Python 기초',
          status: 'completed',
          difficulty: '기초',
          time: '2h',
          progress: 100,
        },
        {
          id: 2,
          title: 'SQL WHERE 절',
          status: 'inProgress',
          difficulty: '기초',
          time: '1.5h',
          progress: 60,
        },
        {
          id: 3,
          title: '독일어 Ausklammerung',
          status: 'inProgress',
          difficulty: '고급',
          time: '2.5h',
          progress: 40,
        },
      ],
    },
    {
      week: 2,
      title: t.nextWeek,
      tasks: [
        {
          id: 4,
          title: 'MapLibre 기초',
          status: 'pending',
          difficulty: '중급',
          time: '3h',
          progress: 0,
        },
        {
          id: 5,
          title: 'Pandas 데이터 처리',
          status: 'pending',
          difficulty: '중급',
          time: '2h',
          progress: 0,
        },
        {
          id: 6,
          title: '독일어 회화 연습',
          status: 'pending',
          difficulty: '중급',
          time: '1.5h',
          progress: 0,
        },
      ],
    },
  ]

  const stats = {
    weeklyGoal: 10,
    weeklyCompleted: 2,
    totalPlanned: 150,
    totalCompleted: 45,
  }

  return (
    <div className="study-plan">
      {/* Overview */}
      <div className="plan-overview">
        <h2>{t.overview}</h2>
        <div className="overview-grid">
          <OverviewCard label="주간 목표" value={`${stats.weeklyCompleted}/${stats.weeklyGoal}`} />
          <OverviewCard label="총 계획" value={`${stats.totalCompleted}/${stats.totalPlanned}`} />
          <OverviewCard label="완료율" value={`${Math.round((stats.totalCompleted / stats.totalPlanned) * 100)}%`} />
          <OverviewCard label="연속 학습" value="12일" />
        </div>
      </div>

      {/* Weekly Plan */}
      <div className="weekly-plan">
        <h2>학습 일정</h2>
        {weeklyPlan.map((week) => (
          <div key={week.week} className="week-block">
            <div
              className="week-header"
              onClick={() => setExpandedWeek(expandedWeek === week.week ? null : week.week)}
            >
              <h3>{week.title}</h3>
              <span className="week-toggle">{expandedWeek === week.week ? '▼' : '▶'}</span>
            </div>

            {expandedWeek === week.week && (
              <div className="week-tasks">
                {week.tasks.map((task) => (
                  <TaskItem key={task.id} task={task} t={t} />
                ))}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Timeline */}
      <div className="timeline-section">
        <h2>진도 타임라인</h2>
        <div className="timeline">
          <TimelineItem
            week="W1"
            completed="2/5"
            progress={40}
            color="#10b981"
          />
          <TimelineItem
            week="W2"
            completed="0/6"
            progress={0}
            color="#f59e0b"
          />
          <TimelineItem
            week="W3"
            completed="0/5"
            progress={0}
            color="#e5e7eb"
          />
          <TimelineItem
            week="W4"
            completed="0/6"
            progress={0}
            color="#e5e7eb"
          />
        </div>
      </div>

      {/* Milestones */}
      <div className="milestones-section">
        <h2>주요 마일스톤</h2>
        <div className="milestones-list">
          <Milestone
            date="2026-07-30"
            title="Python 기초 완료"
            status="completed"
          />
          <Milestone
            date="2026-08-15"
            title="SQL 중급 달성"
            status="inProgress"
          />
          <Milestone
            date="2026-09-01"
            title="독일어 C1 마스터"
            status="pending"
          />
          <Milestone
            date="2026-10-01"
            title="Hackathon 프로젝트"
            status="pending"
          />
        </div>
      </div>
    </div>
  )
}

function OverviewCard({ label, value }) {
  return (
    <div className="overview-card">
      <span className="overview-label">{label}</span>
      <span className="overview-value">{value}</span>
    </div>
  )
}

function TaskItem({ task, t }) {
  const statusConfig = {
    completed: { label: t.completed, color: '#10b981' },
    inProgress: { label: t.inProgress, color: '#3b82f6' },
    pending: { label: t.pending, color: '#9ca3af' },
  }

  const config = statusConfig[task.status] || statusConfig.pending

  return (
    <div className="task-item">
      <div className="task-info">
        <h4>{task.title}</h4>
        <div className="task-meta">
          <span className={`task-status status-${task.status}`}>{config.label}</span>
          <span className="task-difficulty">{task.difficulty}</span>
          <span className="task-time">{task.time}</span>
        </div>
      </div>

      <div className="task-progress">
        <div className="progress-bar">
          <div
            className="progress-fill"
            style={{ width: `${task.progress}%`, backgroundColor: config.color }}
          ></div>
        </div>
        <span className="progress-text">{task.progress}%</span>
      </div>
    </div>
  )
}

function TimelineItem({ week, completed, progress, color }) {
  return (
    <div className="timeline-item">
      <div className="timeline-week">{week}</div>
      <div className="timeline-bar">
        <div className="timeline-fill" style={{ width: `${progress}%`, backgroundColor: color }}></div>
      </div>
      <div className="timeline-info">{completed}</div>
    </div>
  )
}

function Milestone({ date, title, status }) {
  const statusColor = {
    completed: '#10b981',
    inProgress: '#3b82f6',
    pending: '#9ca3af',
  }

  return (
    <div className="milestone-item">
      <div className="milestone-dot" style={{ backgroundColor: statusColor[status] }}></div>
      <div className="milestone-content">
        <h4>{title}</h4>
        <span className="milestone-date">{new Date(date).toLocaleDateString('ko-KR')}</span>
      </div>
    </div>
  )
}
