import { useEffect, useRef, useState } from 'react'

import { COMPOSER_LAST_KEY, RECIPES, SOURCES, allowedTargets, planChain } from './composerSteps.js'
import { ErrorBanner, LANGS, PreviewFrame, withDownloadName } from './shared.jsx'

// 🧩 자동완성 컴포저 — 기능을 선택하면(소스→문서→옵션) 현업용 문서가 단계별로 완성된다.
// 각 단계는 기존 엔드포인트 1콜: 진행 카드·단계별 미리보기·실패 단계만 재시도.

function loadLast() {
  try {
    const raw = JSON.parse(localStorage.getItem(COMPOSER_LAST_KEY))
    return raw && typeof raw === 'object' ? raw : null
  } catch {
    return null
  }
}

const STATUS_ICON = { wait: '○', run: '◔', ok: '✓', fail: '✗' }

export function ComposeTool() {
  const last = loadLast()
  const [source, setSource] = useState(last?.source || 'pdf')
  const [target, setTarget] = useState(last?.target || 'xlsx')
  const [translateTo, setTranslateTo] = useState(last?.translateTo || '')

  // 소스별 입력
  const [request, setRequest] = useState('')
  const [question, setQuestion] = useState('')
  const [urls, setUrls] = useState('')
  const [sql, setSql] = useState('')
  const [specText, setSpecText] = useState('')
  const [file, setFile] = useState(null)
  const fileRef = useRef(null)

  const [steps, setSteps] = useState([]) // [{key,label,status,note,preview,warnings,error,ms}]
  const [running, setRunning] = useState(false)
  const [finalState, setFinalState] = useState(null)
  const [error, setError] = useState(null)
  const [openPreview, setOpenPreview] = useState(null) // step index

  useEffect(() => {
    const targets = allowedTargets(source)
    if (!targets.some((t) => t.value === target)) setTarget(targets[0].value)
  }, [source]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    localStorage.setItem(COMPOSER_LAST_KEY, JSON.stringify({ source, target, translateTo }))
  }, [source, target, translateTo])

  function inputsReady() {
    if (source === 'prompt') return request.trim().length > 0
    if (source === 'pdf') return Boolean(file)
    if (source === 'research') return question.trim().length > 0
    if (source === 'data') return sql.trim().length > 0
    if (source === 'spec') return specText.trim().length > 0
    return true // example
  }

  async function collectInputs() {
    const inputs = { request: request.trim(), question: question.trim(), urls, sql: sql.trim(), specText }
    if (source === 'pdf' && file) {
      inputs.filename = file.name
      inputs.dataBase64 = await new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result).split(',')[1] || '')
        reader.onerror = () => reject(new Error('파일 읽기 실패'))
        reader.readAsDataURL(file)
      })
    }
    return inputs
  }

  async function run(fromIndex = 0, prevPlan = null, prevState = null) {
    if (running || !inputsReady()) return
    setRunning(true)
    setError(null)
    let plan = prevPlan
    let state = prevState ? { ...prevState } : {}
    try {
      if (!plan) {
        const inputs = await collectInputs()
        plan = planChain({ source, target, translateTo }, inputs)
        setSteps(plan.map((s) => ({ key: s.key, label: s.label, status: 'wait' })))
        setFinalState(null)
        setOpenPreview(null)
      }
      for (let i = fromIndex; i < plan.length; i += 1) {
        setSteps((prev) => prev.map((s, j) => (j === i ? { ...s, status: 'run', error: null } : (j > i ? { ...s, status: 'wait', error: null } : s))))
        const started = Date.now()
        try {
          const patch = await plan[i].run(state)
          state = { ...state, ...patch }
          setSteps((prev) => prev.map((s, j) => (j === i
            ? { ...s, status: 'ok', ms: Date.now() - started, note: patch.note, preview: patch.preview || null, warnings: patch.warnings || [] }
            : s)))
        } catch (e) {
          setSteps((prev) => prev.map((s, j) => (j === i ? { ...s, status: 'fail', ms: Date.now() - started, error: e.message || String(e) } : s)))
          // 재시도를 위해 계획·진행 상태를 보관한다 — 실패 단계부터 다시 돈다.
          setFinalState({ plan, state, failedAt: i })
          setRunning(false)
          return
        }
      }
      setFinalState({ plan, state, done: true })
    } catch (e) {
      setError(e.message || String(e))
    } finally {
      setRunning(false)
    }
  }

  function retryFailed() {
    if (!finalState || finalState.done) return
    run(finalState.failedAt, finalState.plan, finalState.state)
  }

  const built = finalState?.done ? finalState.state.built : null
  const builtSpec = finalState?.done ? finalState.state.spec : null

  return (
    <>
      <h2 style={{ marginTop: 0 }}>🧩 자동완성 — 기능을 고르면 문서가 완성됩니다</h2>
      <div className="office-actions" style={{ marginBottom: 10 }}>
        {RECIPES.map((r, i) => (
          <button
            key={i}
            className="office-hist-btn"
            onClick={() => {
              setSource(r.config.source)
              setTarget(r.config.target)
              setTranslateTo(r.config.translateTo)
            }}
          >
            {r.label}
          </button>
        ))}
      </div>

      <div className="office-compose-grid">
        <label>
          <div className="muted" style={{ marginBottom: 4 }}>① 소스</div>
          <select value={source} onChange={(e) => setSource(e.target.value)}>
            {SOURCES.map((s) => (
              <option key={s.value} value={s.value}>{s.label}</option>
            ))}
          </select>
          <div className="muted" style={{ fontSize: 10, marginTop: 3 }}>{SOURCES.find((s) => s.value === source)?.hint}</div>
        </label>
        <label>
          <div className="muted" style={{ marginBottom: 4 }}>② 산출 문서</div>
          <select value={target} onChange={(e) => setTarget(e.target.value)}>
            {allowedTargets(source).map((t) => (
              <option key={t.value} value={t.value}>{t.label}</option>
            ))}
          </select>
        </label>
        <label>
          <div className="muted" style={{ marginBottom: 4 }}>③ 번역 (선택)</div>
          <select value={translateTo} onChange={(e) => setTranslateTo(e.target.value)}>
            <option value="">번역 안 함</option>
            {LANGS.map((l) => (
              <option key={l.value} value={l.value}>{l.label}로</option>
            ))}
          </select>
        </label>
      </div>

      <div className="chacha-office-form" style={{ marginTop: 10 }}>
        {source === 'prompt' && (
          <label>
            <div className="muted" style={{ marginBottom: 4 }}>요청 내용</div>
            <textarea placeholder="예: 3월 오픈데이터 프로젝트 진행 보고서" value={request} onChange={(e) => setRequest(e.target.value)} />
          </label>
        )}
        {source === 'pdf' && (
          <label>
            <div className="muted" style={{ marginBottom: 4 }}>PDF 파일</div>
            <input ref={fileRef} type="file" accept="application/pdf,.pdf" onChange={(e) => setFile((e.target.files && e.target.files[0]) || null)} />
          </label>
        )}
        {source === 'research' && (
          <>
            <label>
              <div className="muted" style={{ marginBottom: 4 }}>리서치 질문</div>
              <textarea placeholder="예: 독일 공공데이터 메타데이터 표준 현황" value={question} onChange={(e) => setQuestion(e.target.value)} />
            </label>
            <label>
              <div className="muted" style={{ marginBottom: 4 }}>참고 URL (선택)</div>
              <textarea style={{ minHeight: 36 }} value={urls} onChange={(e) => setUrls(e.target.value)} placeholder="https://…" />
            </label>
          </>
        )}
        {source === 'data' && (
          <label>
            <div className="muted" style={{ marginBottom: 4 }}>SQL (SELECT/WITH)</div>
            <textarea value={sql} onChange={(e) => setSql(e.target.value)} placeholder="SELECT … FROM … LIMIT 100" spellCheck={false} style={{ fontFamily: 'ui-monospace, monospace' }} />
          </label>
        )}
        {source === 'spec' && (
          <label>
            <div className="muted" style={{ marginBottom: 4 }}>스펙 JSON</div>
            <textarea className="office-spec" value={specText} onChange={(e) => setSpecText(e.target.value)} spellCheck={false} placeholder='{"type":"docx","title":"…"}' />
          </label>
        )}
        <button className="btn primary" disabled={running || !inputsReady()} onClick={() => run(0, null, null)} style={{ alignSelf: 'flex-start' }}>
          {running ? '실행 중…' : '▶ 자동완성 실행'}
        </button>
      </div>

      <ErrorBanner error={error} />

      {steps.length > 0 && (
        <div className="office-chain" style={{ marginTop: 12 }}>
          {steps.map((s, i) => (
            <div key={i} className={`office-step office-step-${s.status}`}>
              <div className="office-step-head">
                <span className="office-step-dot">{STATUS_ICON[s.status] || '○'}</span>
                <span style={{ flex: 1 }}>{s.label}</span>
                {s.note && <span className="muted" style={{ fontSize: 11 }}>{s.note}</span>}
                {s.ms != null && <span className="muted" style={{ fontSize: 10 }}>{(s.ms / 1000).toFixed(1)}s</span>}
                {s.preview && (
                  <button className="office-hist-btn" onClick={() => setOpenPreview(openPreview === i ? null : i)}>
                    👁
                  </button>
                )}
              </div>
              {(s.warnings || []).length > 0 && (
                <div className="office-warn" style={{ marginTop: 4 }}>{s.warnings.map((w, j) => <div key={j}>⚠ {w}</div>)}</div>
              )}
              {s.status === 'fail' && (
                <div style={{ marginTop: 6 }}>
                  <div className="result-banner err">⚠ {s.error}</div>
                  <button className="btn" style={{ marginTop: 6 }} onClick={retryFailed} disabled={running}>
                    ↻ 이 단계부터 다시
                  </button>
                </div>
              )}
              {openPreview === i && s.preview && (
                <div className="office-preview-wrap" style={{ marginTop: 6 }}>
                  <PreviewFrame html={s.preview} />
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {built && built.downloadUrl && (
        <div style={{ marginTop: 12 }}>
          <div className="result-banner pass">
            ✓ 완성 — <code>{built.outputPath}</code> <span className="muted">(보관함에도 저장됨)</span>
          </div>
          <div className="office-actions" style={{ marginTop: 8 }}>
            <a className="btn primary" href={withDownloadName(built.downloadUrl, builtSpec && builtSpec.title, built.outputPath)} download>
              ⇩ 다운로드
            </a>
            {built.specDownloadUrl && (
              <a className="btn" href={built.specDownloadUrl} download>
                ⇩ Spec
              </a>
            )}
            {!translateTo && builtSpec && (
              <button
                className="btn"
                disabled={running}
                onClick={() => {
                  setSource('spec')
                  setSpecText(JSON.stringify(builtSpec, null, 2))
                  setTranslateTo('de')
                }}
                title="완성본을 스펙 소스로 옮겨 번역 체인을 준비"
              >
                🌐 번역본도 만들기
              </button>
            )}
          </div>
          {(finalState.state.preview || built.previewHtml) && (
            <div className="office-preview-wrap" style={{ marginTop: 8 }}>
              <PreviewFrame html={finalState.state.preview || built.previewHtml} />
            </div>
          )}
        </div>
      )}
    </>
  )
}
