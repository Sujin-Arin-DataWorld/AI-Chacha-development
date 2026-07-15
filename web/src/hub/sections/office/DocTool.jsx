import { useEffect, useRef, useState } from 'react'

import {
  CopyButton, DOC_TYPES, ErrorBanner, OFFICE_HIST_KEY, PreviewFrame,
  loadOfficeHistory, postJson, validateOfficeSpec, withDownloadName,
} from './shared.jsx'

// 📄 문서 생성 — 요청→스펙→미리보기→다운로드 + 스펙 에디터 + PDF 추출 업로드.
// 2026-07-14 상용화: 추출 결과 미리보기(표·텍스트)와 "Excel로 변환", 에디터 라이브 미리보기,
// pdf 실파일 inline 미리보기가 추가됐다. 생성 로직/히스토리는 기존과 동일.

export function DocTool() {
  const [type, setType] = useState('')
  const [request, setRequest] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState(null) // { previewHtml, downloadUrl, specDownloadUrl, outputPath, warnings, docType, promptUsed, spec }
  const [error, setError] = useState(null)
  const [specText, setSpecText] = useState('')
  const [showPrompt, setShowPrompt] = useState(false)
  const [history, setHistory] = useState(loadOfficeHistory)
  const [editorPreview, setEditorPreview] = useState(null)
  const [showFilePreview, setShowFilePreview] = useState(false)

  // PDF 업로드(추출) 상태 — office-pdf-extract 스킬을 HTTP로 노출한 /api/ai/office/extract
  const [extractBusy, setExtractBusy] = useState(false)
  const [extract, setExtract] = useState(null)
  const [extractError, setExtractError] = useState(null)
  const [extractXlsx, setExtractXlsx] = useState(null) // 변환 결과 { spec, previewHtml } → 빌드 결과 병합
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
    setShowFilePreview(false)
    try {
      const data = await postJson('/api/ai/office', { request: request.trim(), type: type || null })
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
    setShowFilePreview(false)
    try {
      const data = await postJson('/api/ai/office/build', { type: usedType || null, spec: specObj })
      setResult({ ...data, spec: data.spec || specObj })
      setEditorPreview(null)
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

  function parseEditor() {
    let spec
    try {
      spec = JSON.parse(specText)
    } catch {
      setError('JSON ✗ — Syntaxfehler im Editor')
      return null
    }
    const t = editorType(spec)
    const errs = validateOfficeSpec(t, spec)
    if (errs.length) {
      setError('Spec: ' + errs.join(' | '))
      return null
    }
    setError(null)
    return { spec, t }
  }

  function buildFromEditor() {
    if (busy) return
    const parsed = parseEditor()
    if (!parsed) return
    buildSpec(parsed.spec, parsed.t, `(Editor) ${String(parsed.spec.title || '').slice(0, 60)}`)
  }

  // 라이브 미리보기 — 파일을 만들지 않고 스펙만 렌더 (/api/ai/office/preview).
  async function previewFromEditor() {
    if (busy) return
    const parsed = parseEditor()
    if (!parsed) return
    try {
      const data = await postJson('/api/ai/office/preview', { type: parsed.t, spec: parsed.spec })
      setEditorPreview(data.previewHtml || '')
    } catch (e) {
      setError(e.message || String(e))
    }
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
    setExtractXlsx(null)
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
      const data = await postJson('/api/ai/office/extract', { filename: f.name, dataBase64 })
      setExtract(data)
    } catch (err) {
      setExtractError(err.message || String(err))
    } finally {
      setExtractBusy(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  // 추출 표 → Excel: 결정적 변환(모델콜 0) → 미리보기 → 즉시 빌드까지.
  async function extractToExcel() {
    if (!extract || !extract.qaPath || extractBusy) return
    setExtractBusy(true)
    setExtractError(null)
    try {
      const conv = await postJson('/api/ai/office/compose/convert', {
        from: 'extract',
        to: 'xlsx',
        qaPath: extract.qaPath,
        options: { title: `${String(extract.filename || 'PDF').replace(/\.pdf$/i, '')} 추출 표` },
      })
      const built = await postJson('/api/ai/office/build', { type: 'xlsx', spec: conv.spec })
      setExtractXlsx({ ...built, spec: conv.spec, warnings: [...(conv.warnings || []), ...(built.warnings || [])] })
    } catch (err) {
      setExtractError(err.message || String(err))
    } finally {
      setExtractBusy(false)
    }
  }

  const canBeispiel = ['docx', 'xlsx', 'pptx', 'pdf', 'design'].indexOf(type) >= 0
  const inlineFileUrl = result && result.downloadUrl && /\.(pdf|html)$/i.test(String(result.outputPath || ''))
    ? `${result.downloadUrl}&inline=1`
    : null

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

      <ErrorBanner error={error} />

      {result && result.downloadUrl && (
        <div className="office-result">
          <div className="result-banner pass">
            ✓ 생성 완료 — <code>{result.outputPath}</code>
          </div>
          <div className="office-actions" style={{ marginTop: 10 }}>
            <a className="btn primary" href={withDownloadName(result.downloadUrl, result.spec && result.spec.title, result.outputPath)} download>
              ⇩ 파일 다운로드
            </a>
            {result.specDownloadUrl && (
              <a className="btn" href={result.specDownloadUrl} download>
                ⇩ Spec (JSON)
              </a>
            )}
            {inlineFileUrl && (
              <button className="btn" onClick={() => setShowFilePreview((v) => !v)}>
                {showFilePreview ? '📄 실파일 미리보기 닫기' : '📄 실파일 미리보기'}
              </button>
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

          {showFilePreview && inlineFileUrl && (
            <div className="office-preview-wrap">
              <div className="muted" style={{ fontSize: 10, letterSpacing: '.1em', marginBottom: 6 }}>
                DATEI · 실파일 (브라우저 렌더)
              </div>
              <PreviewFrame src={inlineFileUrl} title="office-file-preview" tall />
            </div>
          )}

          {result.previewHtml && (
            <div className="office-preview-wrap">
              <div className="muted" style={{ fontSize: 10, letterSpacing: '.1em', marginBottom: 6 }}>
                VORSCHAU · 미리보기 <span style={{ color: 'var(--accent)' }}>{String(result.docType || '').toUpperCase()}</span>
              </div>
              <PreviewFrame html={result.previewHtml} />
            </div>
          )}

          <details className="office-editor-box">
            <summary>SPEC · EDITIERBAR — 모델 산출물 검수·수정</summary>
            <textarea className="office-spec" value={specText} onChange={(e) => setSpecText(e.target.value)} spellCheck={false} />
            <div className="office-actions">
              <button className="btn" onClick={parseEditor} disabled={busy}>
                ✓ Prüfen (검증)
              </button>
              <button className="btn" onClick={previewFromEditor} disabled={busy} title="파일 생성 없이 렌더만">
                👁 미리보기
              </button>
              <button className="btn primary" onClick={buildFromEditor} disabled={busy}>
                ▶ Bauen · 빌드
              </button>
            </div>
            {editorPreview != null && (
              <div className="office-preview-wrap">
                <div className="muted" style={{ fontSize: 10, letterSpacing: '.1em', marginBottom: 6 }}>EDITOR-VORSCHAU (파일 미생성)</div>
                <PreviewFrame html={editorPreview} />
              </div>
            )}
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
          PDF를 올리면 Chacha가 텍스트·표를 추출하고 자가 검증(QA)합니다. 표는 Excel로 바로 변환할 수 있습니다.
        </div>
        <input ref={fileRef} type="file" accept="application/pdf,.pdf" onChange={onPickFile} disabled={extractBusy} />
        {extractBusy && <div className="muted" style={{ marginTop: 8 }}>처리 중… (스캔 PDF는 시간이 걸립니다)</div>}
        <ErrorBanner error={extractError} />
        {extract && (
          <div style={{ marginTop: 8 }}>
            <div className="result-banner pass">
              ✓ 추출 완료 — {extract.pages_extracted}쪽 · 텍스트 {extract.text?.chars ?? 0}자 · 표 {extract.tables?.count ?? 0}개 · 분류 {extract.triage?.classification || '?'}
            </div>
            <div className="office-actions" style={{ marginTop: 8 }}>
              {extract.qaPath && (extract.preview?.tableCount ?? 0) > 0 && (
                <button className="btn primary" onClick={extractToExcel} disabled={extractBusy}>
                  ▦ 표를 Excel로 변환 ({extract.preview.tableCount}개)
                </button>
              )}
              {extract.qaDownloadUrl && (
                <a className="btn" href={extract.qaDownloadUrl} download>
                  ⇩ QA JSON
                </a>
              )}
            </div>
            {extract.preview?.textExcerpt && (
              <details style={{ marginTop: 8 }}>
                <summary className="muted" style={{ cursor: 'pointer', fontSize: 12 }}>추출 텍스트 발췌</summary>
                <pre className="office-excerpt">{extract.preview.textExcerpt}</pre>
              </details>
            )}
            {extract.preview?.tablesPreviewHtml && (
              <div className="office-preview-wrap">
                <div className="muted" style={{ fontSize: 10, letterSpacing: '.1em', margin: '8px 0 6px' }}>추출 표 미리보기</div>
                <PreviewFrame html={extract.preview.tablesPreviewHtml} />
              </div>
            )}
            {extractXlsx && extractXlsx.downloadUrl && (
              <div style={{ marginTop: 8 }}>
                <div className="result-banner pass">✓ Excel 생성 — <code>{extractXlsx.outputPath}</code></div>
                {(extractXlsx.warnings || []).length > 0 && (
                  <div className="office-warn">{extractXlsx.warnings.map((w, i) => <div key={i}>⚠ {w}</div>)}</div>
                )}
                <div className="office-actions" style={{ marginTop: 6 }}>
                  <a className="btn primary" href={withDownloadName(extractXlsx.downloadUrl, extractXlsx.spec && extractXlsx.spec.title, extractXlsx.outputPath)} download>
                    ⇩ Excel 다운로드
                  </a>
                </div>
                {extractXlsx.previewHtml && (
                  <div className="office-preview-wrap">
                    <PreviewFrame html={extractXlsx.previewHtml} />
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </>
  )
}

export { CopyButton }
