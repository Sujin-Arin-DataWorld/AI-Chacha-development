import { Suspense, useRef, useState, useEffect } from 'react'
import { useProblemRunner } from '../../shared/runners/runnerRegistry.js'
import { isSqlLike, sqlErrorHelp, pythonErrorHelp, germanAssistFor } from '../data/aiCoach.js'
import { CodeEditor } from './CodeEditor.jsx'
import { SchemaPanel } from './SchemaPanel.jsx'
import { HintArea } from './HintArea.jsx'
import { GatedHelp } from './GatedHelp.jsx'
import { AiCoach } from './AiCoach.jsx'
import { EngineLoadingSpinner } from './EngineLoadingSpinner.jsx'
import { Banner, SqlTable, SqlErrorHelp, CaseRows } from './OutputParts.jsx'
import { MiniMarkdown } from '../../shared/MiniMarkdown.jsx'

const LANG_LABEL = { sql: 'SQL', postgres: 'PG', python: 'PYTHON', r: 'R', german: 'DE' }

// 문제의 개념 설명 카드 — 문제 탭 밀집도를 낮추기 위해 이론 탭에서도 재사용한다(중복 방지).
export function ConceptCard({ p }) {
  if (!p?.concept || !(p.concept.name || p.concept.summary || p.concept.example)) return null
  return (
    <div className="concept-card">
      {p.concept.name && <div className="concept-name">📚 {p.concept.name}</div>}
      {p.concept.summary && <div className="concept-summary">{p.concept.summary}</div>}
      {p.concept.example && <pre className="concept-example">{p.concept.example}</pre>}
    </div>
  )
}

// Ported from app.js's renderProblemView() + onRun()/onGrade()/onExplain(). The WASM engine
// is loaded via a Suspense boundary (useProblemRunner -> useSuspenseQuery), keyed by
// language so switching between e.g. a SQL and a Python problem remounts the boundary
// cleanly rather than trying to conditionally skip hook calls (see runnerRegistry.js).
export function ProblemView({ s, p, progressKey, initialCode, dayTheme, onCodeChange, hintsRevealed, onRevealNext, progress, hideConcept }) {
  return (
    <Suspense key={s.lang} fallback={<EngineLoadingSpinner lang={s.lang} />}>
      <ProblemViewInner
        s={s}
        p={p}
        progressKey={progressKey}
        initialCode={initialCode}
        dayTheme={dayTheme}
        onCodeChange={onCodeChange}
        hintsRevealed={hintsRevealed}
        onRevealNext={onRevealNext}
        progress={progress}
        hideConcept={hideConcept}
      />
    </Suspense>
  )
}

function ProblemViewInner({ s, p, progressKey, initialCode, dayTheme, onCodeChange, hintsRevealed, onRevealNext, progress, hideConcept }) {
  const runner = useProblemRunner(s.lang)
  const editorRef = useRef(null)
  const isGerman = s.lang === 'german'
  // german(어학) 답안은 코드가 아니라 한 문장 — CodeMirror 대신 일반 textarea state로 관리한다.
  const [germanAnswer, setGermanAnswer] = useState(initialCode || '')
  const [output, setOutput] = useState(null)
  const [outputText, setOutputText] = useState('')
  const [busy, setBusy] = useState(false)
  const [solvedLocally, setSolvedLocally] = useState(false)
  const explainRequestRef = useRef(null)

  useEffect(() => {
    setOutput(null)
    setOutputText('')
    setSolvedLocally(false)
    if (isGerman) setGermanAnswer(initialCode || '')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [progressKey])

  function currentCode() {
    if (isGerman) return germanAnswer
    return editorRef.current?.getValue() ?? initialCode
  }

  async function onRun() {
    if (busy) return
    setBusy(true)
    const code = currentCode()
    try {
      if (isSqlLike(s.lang)) {
        setOutput(<Banner kind="info">실행 중…</Banner>)
        const r = await runner.run.mutateAsync({ seed: s.seed_sql, query: code })
        if (!r.ok) {
          setOutputText(`SQL 오류: ${r.error}`)
          setOutput(
            <>
              <Banner kind="err">⚠ SQL 오류</Banner>
              <pre className="errbox">{r.error}</pre>
              <SqlErrorHelp tips={sqlErrorHelp(r.error, code)} />
            </>,
          )
        } else {
          setOutputText('실행 결과 (채점 아님)')
          setOutput(
            <>
              <Banner kind="info">실행 결과 (채점 아님)</Banner>
              <SqlTable result={r.result} />
            </>,
          )
        }
      } else {
        const r = await runner.run.mutateAsync({ userCode: code, setup: (p.grader && p.grader.setup) || '' })
        if (!r.ok) {
          setOutputText(`실행 오류: ${r.error}`)
          setOutput(
            <>
              <Banner kind="err">⚠ 실행 오류</Banner>
              <SqlErrorHelp title="💡 이 오류는 이런 뜻이에요" tips={pythonErrorHelp(r.error, code)} />
              <pre className="errbox">{r.error}</pre>
            </>,
          )
        } else {
          const out = r.stdout && r.stdout.length ? r.stdout : '(stdout 출력 없음 — print()로 디버깅 가능)'
          setOutputText(out)
          setOutput(
            <>
              <Banner kind="info">실행 완료 (채점 아님)</Banner>
              <pre className="stdout">{out}</pre>
            </>,
          )
        }
      }
    } catch (e) {
      setOutput(
        <>
          <Banner kind="err">⚠ 오류</Banner>
          <pre className="errbox">{e.message || String(e)}</pre>
        </>,
      )
    } finally {
      setBusy(false)
    }
  }

  async function onGrade() {
    if (busy) return
    setBusy(true)
    const code = currentCode()
    try {
      if (isGerman) {
        // text_cases — 결정적 텍스트 비교. fail 시 수락 대안 전체를 공개한다:
        // 미등재 정답은 fail로 보이므로 "채점하는 척"이 되지 않게 정직하게 안내한다.
        const r = await runner.grade.mutateAsync({ userCode: code, grader: p.grader })
        if (r.error) {
          setOutput(
            <>
              <Banner kind="err">⚠ 채점 불가 — 문제 데이터 오류</Banner>
              <pre className="errbox">{r.error}</pre>
            </>,
          )
        } else if (r.ok) {
          progress.record(progressKey, true)
          setSolvedLocally(true)
          setOutput(
            <Banner kind="pass">✓ 통과! 정답과 일치합니다. 아래 📖 해설이 열렸습니다.</Banner>,
          )
        } else {
          progress.record(progressKey, false)
          setOutput(
            <>
              <Banner kind="fail">✗ 등재된 정답과 불일치</Banner>
              <div className="cmp-col">
                <h4>수락되는 답</h4>
                <ul className="german-alts">
                  {(r.expectedAlts || []).map((alt) => (
                    <li key={alt}>
                      <code>{alt}</code>
                    </li>
                  ))}
                </ul>
                <div className="muted" style={{ fontSize: 12 }}>
                  채점은 등재된 대안과의 결정적 비교입니다 — 문법적으로 맞는 다른 표현이 거부됐다고 생각되면,
                  그 표현이 실제로 맞는지 AI 코치에게 물어보고 세트에 대안 추가를 제안해 주세요.
                </div>
              </div>
            </>,
          )
        }
        return
      }
      if (isSqlLike(s.lang)) {
        setOutput(<Banner kind="info">채점 중…</Banner>)
        const r = await runner.grade.mutateAsync({
          seed: s.seed_sql,
          userQuery: code,
          solutionQuery: p.solution_sql,
          orderMatters: !!(p.grader && p.grader.order_matters),
        })
        if (r.reason === 'error') {
          setOutput(
            <>
              <Banner kind="err">⚠ 쿼리 오류 — 먼저 실행이 되도록 고치세요</Banner>
              <pre className="errbox">{r.error}</pre>
              <SqlErrorHelp tips={sqlErrorHelp(r.error, code)} />
            </>,
          )
        } else if (r.reason === 'solution-error') {
          setOutput(
            <>
              <Banner kind="err">⚠ 문제 데이터 오류(정답 쿼리 실패) — 세트 점검 필요</Banner>
              <pre className="errbox">{r.error}</pre>
            </>,
          )
        } else if (r.ok) {
          progress.record(progressKey, true)
          setSolvedLocally(true)
          setOutput(
            <>
              <Banner kind="pass">✓ 통과! 결과가 기대값과 일치합니다. 아래 📖 해설이 열렸습니다.</Banner>
              <SqlTable result={r.got} />
            </>,
          )
        } else {
          progress.record(progressKey, false)
          setOutput(
            <>
              <Banner kind="fail">✗ 불일치 — 내 결과와 기대 결과를 비교해 보세요</Banner>
              <div className="cmp-grid">
                <div className="cmp-col">
                  <h4>내 결과</h4>
                  <SqlTable result={r.got} />
                </div>
                <div className="cmp-col">
                  <h4>기대 결과</h4>
                  <SqlTable result={r.want} />
                </div>
              </div>
            </>,
          )
        }
      } else {
        const r = await runner.grade.mutateAsync({ userCode: code, grader: p.grader })
        if (r.error) {
          setOutput(
            <>
              <Banner kind="err">⚠ 코드 오류 — 함수 정의를 확인하세요</Banner>
              <SqlErrorHelp title="💡 이 오류는 이런 뜻이에요" tips={pythonErrorHelp(r.error, code)} />
              <pre className="errbox">{r.error}</pre>
            </>,
          )
        } else {
          const cases = r.cases || []
          if (r.ok) {
            progress.record(progressKey, true)
            setSolvedLocally(true)
            setOutput(
              <>
                <Banner kind="pass">✓ 통과! {cases.length}개 케이스 모두 일치. 아래 📖 해설이 열렸습니다.</Banner>
                <CaseRows cases={cases} />
              </>,
            )
          } else {
            progress.record(progressKey, false)
            setOutput(
              <>
                <Banner kind="fail">✗ 일부 케이스 불일치</Banner>
                <CaseRows cases={cases} />
              </>,
            )
          }
        }
      }
    } catch (e) {
      setOutput(
        <>
          <Banner kind="err">⚠ 오류</Banner>
          <pre className="errbox">{e.message || String(e)}</pre>
        </>,
      )
    } finally {
      setBusy(false)
    }
  }

  async function onExplain() {
    if (busy || s.lang !== 'postgres') return
    const code = currentCode().trim().replace(/;+\s*$/, '')
    if (!code) {
      setOutput(<Banner kind="info">실행계획을 보려면 먼저 쿼리를 작성하세요.</Banner>)
      return
    }
    setBusy(true)
    try {
      setOutput(<Banner kind="info">EXPLAIN 실행 중…</Banner>)
      const r = await runner.run.mutateAsync({ seed: s.seed_sql, query: 'EXPLAIN ' + code })
      if (!r.ok) {
        setOutput(
          <>
            <Banner kind="err">⚠ EXPLAIN 실패 — 쿼리가 먼저 실행 가능해야 합니다</Banner>
            <pre className="errbox">{r.error}</pre>
            <SqlErrorHelp tips={sqlErrorHelp(r.error, code)} />
          </>,
        )
      } else {
        const planText = ((r.result && r.result.values) || []).map((row) => row.join(' ')).join('\n')
        setOutputText(planText)
        setOutput(
          <>
            <Banner kind="info">실행계획 (EXPLAIN — 계획만, 실제 실행 아님)</Banner>
            <pre className="stdout">{planText || '(계획 없음)'}</pre>
            <div className="reveal-row">
              <button type="button" className="btn tiny" onClick={() => explainRequestRef.current?.()}>
                🧑‍🏫 이 계획을 한국어로 해설
              </button>
            </div>
          </>,
        )
      }
    } catch (e) {
      setOutput(
        <>
          <Banner kind="err">⚠ 오류</Banner>
          <pre className="errbox">{e.message || String(e)}</pre>
        </>,
      )
    } finally {
      setBusy(false)
    }
  }

  const deAssist = germanAssistFor(p, s)

  return (
    <div className="problem-card">
      <div className="problem-head">
        <span className={`badge level-${p.level}`}>{p.level}</span>
        <span className="qid">
          {p.id} · {LANG_LABEL[s.lang] || s.lang}
        </span>
      </div>

      {!hideConcept && <ConceptCard p={p} />}

      <MiniMarkdown className="problem-prompt" text={p.prompt} />

      {s.lang === 'python' && (s.stage === 0 || /^py-0[0-2]/.test(s.id || '')) && <BeginnerGuide />}

      {(deAssist.terms.length > 0 || deAssist.phrase) && (
        <details className="de-assist">
          <summary>DE 용어 · 핵심 표현</summary>
          {deAssist.terms.length > 0 && (
            <div className="de-terms">
              {deAssist.terms.map((t) => (
                <span key={t}>{t}</span>
              ))}
            </div>
          )}
          {deAssist.phrase && <div className="de-phrase">{deAssist.phrase}</div>}
        </details>
      )}

      {!isGerman && <SchemaPanel s={s} runner={runner} />}

      {isGerman ? (
        <textarea
          className="german-answer"
          value={germanAnswer}
          placeholder="독일어 답안을 여기에 쓰세요 — 문제의 시작 어구를 지키세요."
          rows={3}
          onChange={(e) => {
            setGermanAnswer(e.target.value)
            onCodeChange(progressKey, e.target.value)
          }}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') onGrade()
          }}
        />
      ) : (
        <CodeEditor
          ref={editorRef}
          problemKey={progressKey}
          initialValue={initialCode}
          lang={s.lang}
          dayTheme={dayTheme}
          onChange={(code) => onCodeChange(progressKey, code)}
          onRun={onRun}
          onGrade={onGrade}
        />
      )}

      <div className="toolbar">
        <button className="btn primary" disabled={busy} onClick={onGrade} title="⌘/Ctrl+Enter">
          ✓ 채점 <span className="key-hint">⌘/Ctrl+Enter</span>
        </button>
        {!isGerman && (
          <button className="btn" disabled={busy} onClick={onRun} title="Shift+Enter">
            ▶ 실행 <span className="key-hint">Shift+Enter</span>
          </button>
        )}
        {s.lang === 'postgres' && (
          <button className="btn" disabled={busy} onClick={onExplain} title="EXPLAIN — 내 쿼리의 실행계획 보기 (실제 실행 아님)">
            🔍 실행계획
          </button>
        )}
        <button
          className="btn ghost"
          onClick={() => {
            if (isGerman) setGermanAnswer(p.starter || '')
            else editorRef.current?.resetTo(p.starter || '')
            setOutput(null)
            setOutputText('')
          }}
        >
          ↺ 초기화
        </button>
      </div>

      <div className="output">{output}</div>

      <div className="help">
        <AiCoach
          s={s}
          p={p}
          progressKey={progressKey}
          currentCode={currentCode()}
          recentOutputText={outputText}
          onExplainRequest={explainRequestRef}
        />
        <HintArea p={p} revealedCount={hintsRevealed} onRevealNext={onRevealNext} />
        <GatedHelp p={p} progress={progress} progressKey={progressKey} solvedLocally={solvedLocally} />
      </div>
    </div>
  )
}


// 완전 초보용 "푸는 순서" 안내 — ⓪ 문법 단계 Python 세트에서만, 접어 둘 수 있게(localStorage 기억).
function BeginnerGuide() {
  const KEY = 'chacha.beginnerGuide.closed'
  const [closed, setClosed] = useState(() => {
    try { return localStorage.getItem(KEY) === '1' } catch { return false }
  })
  const toggle = (v) => {
    setClosed(v)
    try { localStorage.setItem(KEY, v ? '1' : '0') } catch { /* 저장 불가 환경 */ }
  }
  if (closed) {
    return (
      <button type="button" className="beginner-guide-reopen" onClick={() => toggle(false)}>
        🧭 푸는 순서 다시 보기
      </button>
    )
  }
  return (
    <div className="beginner-guide" role="note">
      <div className="bg-head">
        <span>🧭 처음이라면 이 순서로</span>
        <button type="button" className="bg-close" onClick={() => toggle(true)} aria-label="안내 접기">접기</button>
      </div>
      <ol>
        <li><b>문제 읽기</b> — 맨 앞 [① 예측] [② 빈칸] [③ 고치기] 표시가 할 일을 알려 줘요.</li>
        <li><b>코드 칸 고치기</b> — <code>...</code> 나 <code>___</code> 자리만 바꾸면 돼요. <code>def solve</code> 줄은 그대로 두세요.</li>
        <li><b>▶ 실행</b>으로 <code>print()</code> 결과를 먼저 확인 — 채점 횟수에 들어가지 않아요.</li>
        <li><b>✓ 채점</b> — 틀리면 빨간 칸의 "내 결과 / 기대값"을 비교하고, 💡 풀이를 읽어 보세요.</li>
      </ol>
      <div className="bg-foot">막히면 아래 <b>힌트</b> → 2번 틀리면 <b>정답 보기</b>가 열려요. 오류 메시지는 맨 아래 줄부터 읽어요.</div>
    </div>
  )
}
