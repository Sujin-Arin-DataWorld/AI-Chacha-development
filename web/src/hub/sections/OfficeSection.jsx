import { useEffect, useRef, useState } from 'react'
import { Reveal } from '../../shared/motion.jsx'

// Office 도구 모음: 문서 생성(기존) + NVIDIA 기반 코딩 생성 / 번역 / 이미지 생성.
// - 문서: 기존 /api/ai/office (로컬 파이프라인 → 실제 파일)
// - 코딩/번역: /api/ai/code · /api/ai/translate (무료 로컬 모델 우선, 실패 시 원격 NIM 챗)
// - 이미지: /api/ai/image (NVIDIA NIM flux.1-schnell, artifacts[0].base64 → data URI)
// 서브탭으로 전환. 각 도구는 fragment를 반환하고, 카드 래핑은 OfficeTab 컨테이너가 담당.

const TOOLS = [
  { key: 'doc', icon: '📄', label: '문서' },
  { key: 'code', icon: '💻', label: '코딩' },
  { key: 'translate', icon: '🌐', label: '번역' },
  { key: 'image', icon: '🎨', label: '이미지' },
]

const DOC_TYPES = [
  { value: '', label: '자동 감지' },
  { value: 'docx', label: 'Word 문서' },
  { value: 'xlsx', label: 'Excel 표' },
  { value: 'pptx', label: 'PowerPoint 슬라이드' },
  { value: 'pdf', label: 'PDF 문서' },
  { value: 'design', label: '디자인 One-Pager' },
]

const OFFICE_HIST_KEY = 'chacha-office-history-v1'

// public/chacha officeValidate 이식 — 브라우저에서 빌드 전 빠른 구조 검증.
function validateOfficeSpec(type, spec) {
  const e = []
  if (!spec || typeof spec !== 'object') return ['Spec ist kein Objekt']
  if (!spec.title) e.push('title: fehlt')
  if (type === 'docx') {
    if (!Array.isArray(spec.sections) || !spec.sections.length) e.push('sections: leer')
  } else if (type === 'xlsx') {
    const sh = spec.sheets
    if (!Array.isArray(sh) || !sh.length) e.push('sheets: leer')
    else
      sh.forEach((s, i) => {
        if (!(s.columns || []).length && !(s.rows || []).length) e.push(`sheets[${i}]: keine Daten`)
        ;(s.formulas || []).forEach((f, j) => {
          if (!String(f.formula || '').startsWith('=')) e.push(`sheets[${i}].formulas[${j}]: muss mit = beginnen`)
        })
      })
  } else if (type === 'pptx') {
    const sl = spec.slides
    if (!Array.isArray(sl) || !sl.length) e.push('slides: leer')
    else sl.forEach((s, i) => { if (['title', 'bullets', 'two-col', 'table'].indexOf(s.layout) < 0) e.push(`slides[${i}].layout: ungültig`) })
  } else if (type === 'design') {
    const bl = spec.blocks
    if (!Array.isArray(bl) || !bl.length) e.push('blocks: leer')
    else bl.forEach((b, i) => { if (['hero', 'stats', 'bars', 'table', 'text'].indexOf(b.kind) < 0) e.push(`blocks[${i}].kind: ungültig`) })
  }
  return e.slice(0, 5)
}

function loadOfficeHistory() {
  try {
    const raw = JSON.parse(localStorage.getItem(OFFICE_HIST_KEY))
    return Array.isArray(raw) ? raw : []
  } catch {
    return []
  }
}

const LANGS = [
  { value: 'ko', label: '한국어' },
  { value: 'de', label: 'Deutsch' },
  { value: 'en', label: 'English' },
  { value: 'ja', label: '日本語' },
  { value: 'zh', label: '中文' },
  { value: 'fr', label: 'Français' },
  { value: 'es', label: 'Español' },
]

const IMAGE_SIZES = [
  { value: '1024x1024', label: '정사각형 1024²' },
  { value: '1344x768', label: '가로 1344×768' },
  { value: '768x1344', label: '세로 768×1344' },
]

function CopyButton({ text }) {
  const [done, setDone] = useState(false)
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setDone(true)
      setTimeout(() => setDone(false), 1500)
    } catch (e) {
      /* clipboard unavailable (insecure context 등) */
    }
  }
  return (
    <button className="btn" onClick={copy} style={{ marginTop: 8 }}>
      {done ? '복사됨 ✓' : '복사'}
    </button>
  )
}

function DocTool() {
  const [type, setType] = useState('')
  const [request, setRequest] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState(null) // { previewHtml, downloadUrl, specDownloadUrl, outputPath, warnings, docType, promptUsed, spec }
  const [error, setError] = useState(null)
  const [specText, setSpecText] = useState('')
  const [showPrompt, setShowPrompt] = useState(false)
  const [history, setHistory] = useState(loadOfficeHistory)

  // PDF 업로드(추출) 상태 — office-pdf-extract 스킬을 HTTP로 노출한 /api/ai/office/extract
  const [extractBusy, setExtractBusy] = useState(false)
  const [extract, setExtract] = useState(null)
  const [extractError, setExtractError] = useState(null)
  const fileRef = useRef(null)

  useEffect(() => {
    localStorage.setItem(OFFICE_HIST_KEY, JSON.stringify(history.slice(0, 10)))
  }, [history])

  function pushHistory(entry) {
    setHistory((h) => [entry, ...h.filter((x) => JSON.stringify(x.spec) !== JSON.stringify(entry.spec))].slice(0, 10))
  }

  async function submit() {
    if (busy || !request.trim()) return
    setBusy(true)
    setError(null)
    setResult(null)
    try {
      const r = await fetch('/api/ai/office', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ request: request.trim(), type: type || null }),
      })
      const data = await r.json()
      if (!r.ok) throw new Error(data.error || (data.errors ? data.errors.join(' | ') : '문서 생성 실패'))
      setResult(data)
      if (data.spec) {
        setSpecText(JSON.stringify(data.spec, null, 2))
        pushHistory({ request: request.trim(), type: data.docType || type, spec: data.spec, ts: Date.now() })
      }
    } catch (e) {
      setError(e.message || String(e))
    } finally {
      setBusy(false)
    }
  }

  async function buildSpec(specObj, usedType, label) {
    setBusy(true)
    setError(null)
    try {
      const r = await fetch('/api/ai/office/build', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: usedType || null, spec: specObj }),
      })
      const data = await r.json()
      if (!r.ok) throw new Error((data.error || '빌드 실패') + (data.errors ? ' — ' + data.errors.join(' | ') : ''))
      setResult(data)
      if (label) pushHistory({ request: label, type: data.docType || usedType, spec: specObj, ts: Date.now() })
    } catch (e) {
      setError(e.message || String(e))
    } finally {
      setBusy(false)
    }
  }

  function editorType(spec) {
    return ['docx', 'xlsx', 'pptx', 'pdf', 'design'].indexOf(spec && spec.type) >= 0 ? spec.type : result?.docType || type || 'docx'
  }

  function buildFromEditor() {
    if (busy) return
    let spec
    try {
      spec = JSON.parse(specText)
    } catch {
      setError('JSON ✗ — Syntaxfehler im Editor')
      return
    }
    const t = editorType(spec)
    const errs = validateOfficeSpec(t, spec)
    if (errs.length) return setError('Spec: ' + errs.join(' | '))
    buildSpec(spec, t, `(Editor) ${String(spec.title || '').slice(0, 60)}`)
  }

  function validateEditor() {
    let spec
    try {
      spec = JSON.parse(specText)
    } catch {
      return setError('JSON ✗ — Syntaxfehler')
    }
    const errs = validateOfficeSpec(editorType(spec), spec)
    setError(errs.length ? 'Spec: ' + errs.join(' | ') : null)
  }

  async function buildExample() {
    if (busy) return
    const t = ['docx', 'xlsx', 'pptx', 'pdf', 'design'].indexOf(type) >= 0 ? type : 'docx'
    setBusy(true)
    setError(null)
    try {
      const r = await fetch(`/api/ai/office/example?type=${t}`)
      const data = await r.json()
      if (!r.ok) throw new Error(data.error || '예시 로드 실패')
      setSpecText(JSON.stringify(data.spec, null, 2))
      await buildSpec(data.spec, t, `(Beispiel: ${t})`)
    } catch (e) {
      setError(e.message || String(e))
      setBusy(false)
    }
  }

  function rebuildFromHistory(h) {
    setType(h.type || '')
    setSpecText(JSON.stringify(h.spec, null, 2))
    buildSpec(h.spec, h.type, h.request)
  }

  function downloadSpec(spec, title) {
    const blob = new Blob([JSON.stringify(spec, null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = (String(title || 'spec').replace(/[^\w가-힣.-]+/g, '-') || 'spec') + '.spec.json'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 2000)
  }

  async function onPickFile(e) {
    const f = e.target.files && e.target.files[0]
    if (!f) return
    setExtractError(null)
    setExtract(null)
    if (!/\.pdf$/i.test(f.name)) {
      setExtractError('PDF 파일만 지원합니다.')
      if (fileRef.current) fileRef.current.value = ''
      return
    }
    setExtractBusy(true)
    try {
      const dataBase64 = await new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result).split(',')[1] || '')
        reader.onerror = () => reject(new Error('파일 읽기 실패'))
        reader.readAsDataURL(f)
      })
      const r = await fetch('/api/ai/office/extract', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filename: f.name, dataBase64 }),
      })
      const data = await r.json()
      if (!r.ok) throw new Error(data.error || (data.errors ? data.errors.join(' | ') : '추출 실패'))
      setExtract(data)
    } catch (err) {
      setExtractError(err.message || String(err))
    } finally {
      setExtractBusy(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const canBeispiel = ['docx', 'xlsx', 'pptx', 'pdf', 'design'].indexOf(type) >= 0

  return (
    <>
      <h2 style={{ marginTop: 0 }}>📄 문서 생성</h2>
      <div className="chacha-office-form">
        <label>
          <div className="muted" style={{ marginBottom: 4 }}>문서 유형</div>
          <select value={type} onChange={(e) => setType(e.target.value)}>
            {DOC_TYPES.map((t) => (
              <option value={t.value} key={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          <div className="muted" style={{ marginBottom: 4 }}>요청 내용</div>
          <textarea
            placeholder="예: 3월 프로젝트 진행 보고서 만들어줘"
            value={request}
            onChange={(e) => setRequest(e.target.value)}
          />
        </label>
        <div className="office-actions">
          <button className="btn primary" disabled={busy || !request.trim()} onClick={submit}>
            {busy ? '생성 중…' : '생성'}
          </button>
          <button className="btn" disabled={busy || !canBeispiel} onClick={buildExample} title="모델 없이 번들 예시 스펙으로 빌드">
            ▦ Beispiel bauen (예시)
          </button>
        </div>
        <div className="muted" style={{ fontSize: 11 }}>모델은 JSON 스펙만 — 파일은 결정적 빌더가 만듭니다.</div>
      </div>

      {error && (
        <div className="result-banner err" style={{ marginTop: 12 }}>
          ⚠ {error}
        </div>
      )}

      {result && result.downloadUrl && (
        <div className="office-result">
          <div className="result-banner pass">
            ✓ 생성 완료 — <code>{result.outputPath}</code>
          </div>
          <div className="office-actions" style={{ marginTop: 10 }}>
            <a className="btn primary" href={result.downloadUrl} download>
              ⇩ 파일 다운로드
            </a>
            {result.specDownloadUrl && (
              <a className="btn" href={result.specDownloadUrl} download>
                ⇩ Spec (JSON)
              </a>
            )}
            {result.promptUsed && (
              <button className="btn" onClick={() => setShowPrompt((v) => !v)}>
                ⌗ Prompt
              </button>
            )}
          </div>

          {(result.warnings || []).length > 0 && (
            <div className="office-warn">
              {result.warnings.map((w, i) => (
                <div key={i}>⚠ {w}</div>
              ))}
            </div>
          )}

          {showPrompt && result.promptUsed && <pre className="office-prompt">{result.promptUsed}</pre>}

          {result.previewHtml && (
            <div className="office-preview-wrap">
              <div className="muted" style={{ fontSize: 10, letterSpacing: '.1em', marginBottom: 6 }}>
                VORSCHAU · 미리보기 <span style={{ color: 'var(--accent)' }}>{String(result.docType || '').toUpperCase()}</span>
              </div>
              <iframe title="office-preview" className="office-preview" srcDoc={result.previewHtml} sandbox="" />
            </div>
          )}

          <details className="office-editor-box">
            <summary>SPEC · EDITIERBAR — 모델 산출물 검수·수정</summary>
            <textarea className="office-spec" value={specText} onChange={(e) => setSpecText(e.target.value)} spellCheck={false} />
            <div className="office-actions">
              <button className="btn" onClick={validateEditor} disabled={busy}>
                ✓ Prüfen (검증)
              </button>
              <button className="btn primary" onClick={buildFromEditor} disabled={busy}>
                ▶ Bauen · 빌드
              </button>
            </div>
          </details>
        </div>
      )}

      {history.length > 0 && (
        <div className="office-history">
          <div className="muted" style={{ fontSize: 10, letterSpacing: '.1em', marginBottom: 8 }}>
            VERLAUF · 히스토리 (요청·스펙 쌍 저장)
          </div>
          {history.map((h, i) => (
            <div key={i} className="office-hist-row">
              <span className="office-hist-tag">{String(h.type || '?').toUpperCase()}</span>
              <span className="office-hist-req">{h.request}</span>
              <button className="office-hist-btn" onClick={() => rebuildFromHistory(h)} disabled={busy}>
                ▶ bauen
              </button>
              <button className="office-hist-btn" onClick={() => downloadSpec(h.spec, h.request)}>
                ⇩ Spec
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="office-upload">
        <h3 style={{ margin: '0 0 6px', fontSize: 14 }}>📎 PDF 업로드 — 자료 추출·검증</h3>
        <div className="muted" style={{ fontSize: 11, marginBottom: 8 }}>
          PDF를 올리면 Chacha가 텍스트·표를 추출하고 자가 검증(QA)합니다.
        </div>
        <input ref={fileRef} type="file" accept="application/pdf,.pdf" onChange={onPickFile} disabled={extractBusy} />
        {extractBusy && <div className="muted" style={{ marginTop: 8 }}>추출 중… (스캔 PDF는 시간이 걸립니다)</div>}
        {extractError && (
          <div className="result-banner err" style={{ marginTop: 8 }}>
            ⚠ {extractError}
          </div>
        )}
        {extract && (
          <div className="result-banner pass" style={{ marginTop: 8 }}>
            ✓ 추출 완료 — {extract.pages_extracted}쪽 · 텍스트 {extract.text?.chars ?? 0}자 · 표 {extract.tables?.count ?? 0}개 · 분류 {extract.triage?.classification || '?'}
          </div>
        )}
      </div>
    </>
  )
}

function CodeTool() {
  const [lang, setLang] = useState('python')
  const [request, setRequest] = useState('')
  const [busy, setBusy] = useState(false)
  const [answer, setAnswer] = useState('')
  const [meta, setMeta] = useState(null)
  const [error, setError] = useState(null)

  async function submit() {
    if (busy || !request.trim()) return
    setBusy(true)
    setError(null)
    setAnswer('')
    setMeta(null)
    try {
      const r = await fetch('/api/ai/code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ request: request.trim(), lang: lang.trim() || null }),
      })
      const data = await r.json()
      if (!r.ok) throw new Error(data.error || '코드 생성 실패')
      setAnswer(data.answer || '')
      setMeta({ model: data.model, provider: data.provider })
    } catch (e) {
      setError(e.message || String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <h2 style={{ marginTop: 0 }}>💻 코딩 생성</h2>
      <div className="chacha-office-form">
        <label>
          <div className="muted" style={{ marginBottom: 4 }}>언어</div>
          <input value={lang} onChange={(e) => setLang(e.target.value)} placeholder="python, sql, r, javascript…" />
        </label>
        <label>
          <div className="muted" style={{ marginBottom: 4 }}>요청 내용</div>
          <textarea
            placeholder="예: CSV를 읽어 결측치를 채우고 월별 평균을 구하는 pandas 코드"
            value={request}
            onChange={(e) => setRequest(e.target.value)}
          />
        </label>
        <button className="btn primary" disabled={busy || !request.trim()} onClick={submit} style={{ alignSelf: 'flex-start' }}>
          {busy ? '생성 중…' : '코드 생성'}
        </button>
      </div>
      {error && (
        <div className="result-banner err" style={{ marginTop: 12 }}>
          ⚠ {error}
        </div>
      )}
      {answer && (
        <div style={{ marginTop: 12 }}>
          <pre
            style={{
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-word',
              background: '#1e1e1e',
              color: '#e6e6e6',
              padding: 12,
              borderRadius: 8,
              overflowX: 'auto',
              maxHeight: 480,
            }}
          >
            {answer}
          </pre>
          {meta && (
            <div className="muted" style={{ fontSize: 12 }}>
              {meta.provider || ''} · {meta.model || ''}
            </div>
          )}
          <CopyButton text={answer} />
        </div>
      )}
    </>
  )
}

function TranslateTool() {
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('de')
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [out, setOut] = useState('')
  const [error, setError] = useState(null)

  async function submit() {
    if (busy || !text.trim()) return
    setBusy(true)
    setError(null)
    setOut('')
    try {
      const r = await fetch('/api/ai/translate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: text.trim(), to, from: from || null }),
      })
      const data = await r.json()
      if (!r.ok) throw new Error(data.error || '번역 실패')
      setOut(data.translation || '')
    } catch (e) {
      setError(e.message || String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <h2 style={{ marginTop: 0 }}>🌐 번역</h2>
      <div className="chacha-office-form">
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <label style={{ flex: 1, minWidth: 120 }}>
            <div className="muted" style={{ marginBottom: 4 }}>원본 언어(선택)</div>
            <select value={from} onChange={(e) => setFrom(e.target.value)}>
              <option value="">자동 감지</option>
              {LANGS.map((l) => (
                <option value={l.value} key={l.value}>
                  {l.label}
                </option>
              ))}
            </select>
          </label>
          <label style={{ flex: 1, minWidth: 120 }}>
            <div className="muted" style={{ marginBottom: 4 }}>번역할 언어</div>
            <select value={to} onChange={(e) => setTo(e.target.value)}>
              {LANGS.map((l) => (
                <option value={l.value} key={l.value}>
                  {l.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label>
          <div className="muted" style={{ marginBottom: 4 }}>텍스트</div>
          <textarea placeholder="번역할 문장을 입력하세요" value={text} onChange={(e) => setText(e.target.value)} />
        </label>
        <button className="btn primary" disabled={busy || !text.trim()} onClick={submit} style={{ alignSelf: 'flex-start' }}>
          {busy ? '번역 중…' : '번역'}
        </button>
      </div>
      {error && (
        <div className="result-banner err" style={{ marginTop: 12 }}>
          ⚠ {error}
        </div>
      )}
      {out && (
        <div style={{ marginTop: 12 }}>
          <div style={{ whiteSpace: 'pre-wrap', background: 'rgba(127,127,127,0.08)', padding: 12, borderRadius: 8 }}>{out}</div>
          <CopyButton text={out} />
        </div>
      )}
    </>
  )
}

function ImageTool() {
  const [prompt, setPrompt] = useState('')
  const [size, setSize] = useState('1024x1024')
  const [busy, setBusy] = useState(false)
  const [image, setImage] = useState('')
  const [meta, setMeta] = useState(null)
  const [error, setError] = useState(null)

  async function submit() {
    if (busy || !prompt.trim()) return
    const [w, h] = size.split('x').map(Number)
    setBusy(true)
    setError(null)
    setImage('')
    setMeta(null)
    try {
      const r = await fetch('/api/ai/image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: prompt.trim(), width: w, height: h }),
      })
      const data = await r.json()
      if (!r.ok) throw new Error(data.error || '이미지 생성 실패')
      setImage(data.image || '')
      setMeta({ model: data.model, provider: data.provider })
    } catch (e) {
      setError(e.message || String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <h2 style={{ marginTop: 0 }}>🎨 이미지 생성</h2>
      <div className="muted" style={{ fontSize: 12, marginBottom: 8 }}>
        NVIDIA NIM · flux.1-schnell (무료 크레딧 소모)
      </div>
      <div className="chacha-office-form">
        <label>
          <div className="muted" style={{ marginBottom: 4 }}>이미지 설명 (영어 권장)</div>
          <textarea
            placeholder="예: a cozy coffee shop interior, warm cinematic lighting"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
          />
        </label>
        <label>
          <div className="muted" style={{ marginBottom: 4 }}>크기</div>
          <select value={size} onChange={(e) => setSize(e.target.value)}>
            {IMAGE_SIZES.map((s) => (
              <option value={s.value} key={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        <button className="btn primary" disabled={busy || !prompt.trim()} onClick={submit} style={{ alignSelf: 'flex-start' }}>
          {busy ? '생성 중… (십수 초)' : '이미지 생성'}
        </button>
      </div>
      {error && (
        <div className="result-banner err" style={{ marginTop: 12 }}>
          ⚠ {error}
        </div>
      )}
      {image && (
        <div style={{ marginTop: 12 }}>
          <img src={image} alt="생성된 이미지" style={{ maxWidth: '100%', borderRadius: 8, display: 'block' }} />
          {meta && (
            <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
              {meta.provider || ''} · {meta.model || ''}
            </div>
          )}
          <a className="btn" href={image} download="chacha-image.png" style={{ marginTop: 8, display: 'inline-block' }}>
            다운로드
          </a>
        </div>
      )}
    </>
  )
}

export function OfficeTab() {
  const [tool, setTool] = useState('doc')
  return (
    <Reveal as="div" className="chacha-card">
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
        {TOOLS.map((t) => (
          <button key={t.key} className={`btn ${tool === t.key ? 'primary' : ''}`} onClick={() => setTool(t.key)}>
            {t.icon} {t.label}
          </button>
        ))}
      </div>
      {tool === 'doc' && <DocTool />}
      {tool === 'code' && <CodeTool />}
      {tool === 'translate' && <TranslateTool />}
      {tool === 'image' && <ImageTool />}
    </Reveal>
  )
}
