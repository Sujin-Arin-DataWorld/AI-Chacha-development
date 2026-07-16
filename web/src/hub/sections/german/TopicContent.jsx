import { useState } from 'react'

// 🇩🇪 학습주제 전용 패널 — 개념 → 헷갈리는 포인트 → 예문 → 연습문제(자가확인).
// germanTopics.js의 정적 콘텐츠를 렌더. 연습문제 정답은 문제별 토글로 공개한다.

function Exercise({ ex, index }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="topic-exercise">
      <div className="topic-ex-prompt">
        <span className="topic-ex-num">Q{index + 1}</span>
        {ex.prompt}
      </div>
      {ex.hint && <div className="topic-ex-hint">💡 {ex.hint}</div>}
      <button className="btn topic-ex-toggle" onClick={() => setOpen((o) => !o)}>
        {open ? '정답 숨기기' : '정답 보기'}
      </button>
      {open && <div className="topic-answer">{ex.answer}</div>}
    </div>
  )
}

export function TopicContent({ topic, onClose, onAskTutor }) {
  if (!topic) return null
  return (
    <div className="topic-content">
      <div className="topic-content-head">
        <div>
          <h2 style={{ margin: 0 }}>
            {topic.icon} {topic.title}
          </h2>
          {topic.subtitle && <div className="muted" style={{ fontSize: 13, marginTop: 2 }}>{topic.subtitle}</div>}
        </div>
        {onClose && (
          <button className="btn" onClick={onClose} aria-label="닫기">
            ← 도구로
          </button>
        )}
      </div>

      <section className="topic-section">
        <h3>📖 개념</h3>
        <p className="topic-concept">{topic.concept}</p>
      </section>

      {topic.pitfalls?.length > 0 && (
        <section className="topic-section">
          <h3>⚠️ 헷갈리는 포인트</h3>
          {topic.pitfalls.map((p, i) => (
            <div key={i} className="topic-pitfall">
              <div className="topic-pitfall-point">{p.point}</div>
              <div className="topic-pitfall-detail">{p.detail}</div>
            </div>
          ))}
        </section>
      )}

      {topic.examples?.length > 0 && (
        <section className="topic-section">
          <h3>💬 예문</h3>
          <div className="topic-examples">
            {topic.examples.map((ex, i) => (
              <div key={i} className="topic-example">
                <div className="topic-example-de">{ex.de}</div>
                <div className="topic-example-ko">{ex.ko}</div>
              </div>
            ))}
          </div>
        </section>
      )}

      {topic.exercises?.length > 0 && (
        <section className="topic-section">
          <h3>✍️ 연습문제</h3>
          <div className="muted" style={{ fontSize: 12, marginBottom: 8 }}>
            직접 풀어본 뒤 정답을 확인하세요.
          </div>
          {topic.exercises.map((ex, i) => (
            <Exercise key={i} ex={ex} index={i} />
          ))}
        </section>
      )}

      {onAskTutor && (
        <div className="office-actions" style={{ marginTop: 16 }}>
          <button className="btn primary" onClick={() => onAskTutor(`${topic.title.replace(/\s*\(.*\)\s*/, '')}을(를) C1 수준으로 예문과 함께 더 설명해줘`)}>
            💬 이 주제로 튜터에게 질문
          </button>
        </div>
      )}
    </div>
  )
}
