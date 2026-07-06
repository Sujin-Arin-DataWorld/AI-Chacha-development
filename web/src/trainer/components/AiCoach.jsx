import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { AI_DEFAULT_QUESTIONS, aiModeDefs } from '../data/aiCoach.js'

async function fetchAiStatus() {
  const r = await fetch('/api/ai/status')
  return r.json()
}

// Ported from app.js's Chacha AI coach block (bindAiCoach/askAi/refreshAiStatus/
// sendAiFeedback). Mode chips pick a preset question, "Ask" posts to /api/ai/help with the
// full problem context, feedback posts to /api/ai/router-feedback for router learning.
export function AiCoach({ s, p, progressKey, currentCode, recentOutputText, onExplainRequest }) {
  const { data: status } = useQuery({ queryKey: ['ai-status'], queryFn: fetchAiStatus, staleTime: 60_000 })
  const [mode, setMode] = useState('hint')
  const [question, setQuestion] = useState('')
  const [busy, setBusy] = useState(false)
  const [answer, setAnswer] = useState({ kind: 'muted', text: '준비 중…' })
  const [showFeedback, setShowFeedback] = useState(false)
  const [feedbackNote, setFeedbackNote] = useState('')
  const lastAiRef = useRef(null)
  const attemptCounts = useRef({})

  useEffect(() => {
    // Reset per-problem transient state when the problem changes.
    setAnswer({ kind: 'muted', text: '준비 중…' })
    setShowFeedback(false)
    setQuestion('')
    setMode('hint')
  }, [progressKey])

  useEffect(() => {
    if (!status) return
    if (!status.enabled) {
      setAnswer({ kind: 'warn', text: 'API 키 없음 (무료 힌트만 가능). 서버에 AI_API_KEY 또는 provider별 API 키를 설정하세요.' })
    } else if (status.router?.ollama?.available) {
      setAnswer({ kind: 'muted', text: 'AI 라우터 모드입니다. 로컬 힌트와 Ollama를 먼저 쓰고, 필요한 경우 설정된 원격 모델로 넘깁니다.' })
    } else {
      const prefix = status.freeFirst ? '무료 로컬 힌트/캐시를 먼저 쓰고, 필요할 때만 원격 모델을 호출합니다. ' : ''
      setAnswer({ kind: 'muted', text: `${prefix}현재 문제와 작성 중인 코드 맥락으로 질문할 수 있습니다.` })
    }
  }, [status])

  const enabled = !!status?.enabled
  const ollamaOn = !!status?.router?.ollama?.available
  const statusLabel = !status
    ? '확인 중'
    : enabled && status.upstreamEnabled === false && ollamaOn
      ? `준비됨 · ${status.router.ollama.model || 'qwen2.5-coder:3b'} (로컬)`
      : enabled && status.upstreamEnabled === false
        ? '무료 로컬 힌트'
        : enabled
          ? `준비됨 · ${status.model}`
          : 'API 키 없음 (무료 힌트만 가능)'

  async function askAi(useMode) {
    if (busy || !enabled) return
    const activeMode = useMode || mode
    const q = question.trim() || AI_DEFAULT_QUESTIONS[activeMode] || AI_DEFAULT_QUESTIONS.hint
    const countKey = `${progressKey}::${activeMode}`
    const attemptCount = (attemptCounts.current[countKey] || 0) + 1
    attemptCounts.current[countKey] = attemptCount
    setBusy(true)
    setShowFeedback(false)
    setAnswer({ kind: 'muted', text: '요청 중…' })
    try {
      const r = await fetch('/api/ai/help', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: activeMode,
          question: q,
          attemptCount,
          problem: {
            setTitle: s.title,
            lang: s.lang,
            level: p.level,
            problemId: p.id,
            prompt: p.prompt,
            deTerms: Array.isArray(p.de_terms) ? p.de_terms.join('\n') : p.de_terms || '',
            dePhrase: p.de_phrase || '',
            schemaNote: s.schema_note || '',
            starter: p.starter || '',
            hints: (p.hints || []).join('\n'),
            explanation: p.explanation || '',
            referenceSolution: p.solution_sql || '',
            graderSummary: p.grader ? JSON.stringify(p.grader) : '',
            currentCode: currentCode || '',
            recentOutput: recentOutputText || '',
          },
        }),
      })
      const data = await r.json()
      if (!r.ok) throw new Error(data.error || 'AI 요청 실패')
      const text = data.upstreamError ? `${data.answer}\n\n(원격 API 오류, 로컬 힌트로 대체됨)` : data.answer || '응답이 비어 있습니다.'
      setAnswer({ kind: 'ok', text })
      lastAiRef.current = { question: q, provider: data.provider || 'local', model: data.model || '', routerIntent: data.routerIntent || null }
      setShowFeedback(true)
    } catch (e) {
      setAnswer({ kind: 'warn', text: (e.message || String(e)) + ' — 다시 시도해 주세요.' })
    } finally {
      setBusy(false)
    }
  }

  async function sendFeedback(helpful) {
    if (!lastAiRef.current) return
    try {
      const r = await fetch('/api/ai/router-feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...lastAiRef.current, helpful, rating: helpful ? 4 : 2, reason: '' }),
      })
      if (!r.ok) throw new Error('저장 실패')
      setFeedbackNote('피드백 감사합니다. 라우터 학습에 반영됩니다.')
    } catch {
      setFeedbackNote('피드백 저장에 실패했습니다.')
    }
  }

  function pickMode(m) {
    setMode(m)
    if (!question.trim()) setQuestion(AI_DEFAULT_QUESTIONS[m] || '')
    askAi(m)
  }

  // Exposed for the EXPLAIN teach-this-plan button in ProblemView.
  useEffect(() => {
    if (onExplainRequest) onExplainRequest.current = () => pickMode('explain')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [progressKey])

  return (
    <details className="help-box ai-help-box" open>
      <summary>
        <span>Chacha AI 코치</span>
        <span className={`ai-status ${enabled ? 'ready' : 'warn'}`}>{statusLabel}</span>
      </summary>
      <div className="help-body ai-body">
        <div className="ai-presets" role="group" aria-label="AI 도움 유형">
          {aiModeDefs(s.lang).map((m) => (
            <button
              key={m.mode}
              type="button"
              className={`ai-chip ${mode === m.mode ? 'active' : ''}`}
              disabled={busy || !enabled}
              onClick={() => pickMode(m.mode)}
            >
              {m.label}
            </button>
          ))}
        </div>
        <textarea
          className="ai-question"
          rows={3}
          placeholder="지금 막힌 점을 적어주세요"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
        />
        <div className="ai-actions">
          <button type="button" className="btn" disabled={busy || !enabled} onClick={() => askAi()}>
            Chacha에게 묻기
          </button>
        </div>
        <div className={`ai-answer ${answer.kind}`}>{answer.text}</div>
        {showFeedback && (
          <div className="ai-feedback">
            <span className="muted">이 답변이 도움됐나요?</span>
            <button type="button" className="btn ai-fb" onClick={() => sendFeedback(true)}>
              👍 도움됨
            </button>
            <button type="button" className="btn ai-fb" onClick={() => sendFeedback(false)}>
              👎 아쉬움
            </button>
            <span className="muted">{feedbackNote}</span>
          </div>
        )}
      </div>
    </details>
  )
}
