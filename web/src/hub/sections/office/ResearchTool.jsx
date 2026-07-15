import { useState } from 'react'

import { ErrorBanner, PreviewFrame, postJson, withDownloadName } from './shared.jsx'

// 🔎 리서치 — /api/ai/research 배선 (감사 R6: 완성 파이프라인인데 UI가 없었다).
// 분해→수집(로컬 코퍼스+화이트리스트 fetch)→인용 합성. 원격 키 없으면 서버가 503으로
// 정직하게 실패한다 — 그 메시지를 그대로 보여준다. 리포트는 [L#]/[W#] 각주 링크로 렌더.

export function ResearchTool() {
  const [question, setQuestion] = useState('')
  const [urls, setUrls] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [report, setReport] = useState(null) // 서버 결과 { reportKo, sources, honesty, logs… }
  const [previewHtml, setPreviewHtml] = useState(null)
  const [doc, setDoc] = useState(null) // 변환+빌드 결과

  async function run() {
    if (busy || !question.trim()) return
    setBusy(true)
    setError(null)
    setReport(null)
    setPreviewHtml(null)
    setDoc(null)
    try {
      const urlList = urls.split(/\s+/).map((u) => u.trim()).filter(Boolean)
      const data = await postJson('/api/ai/research', { question: question.trim(), urls: urlList })
      setReport(data)
      try {
        const pv = await postJson('/api/ai/office/compose/convert', { from: 'research', to: 'preview', report: data })
        setPreviewHtml(pv.previewHtml || null)
      } catch {
        setPreviewHtml(null) // 미리보기 실패해도 원문 리포트는 보여준다
      }
    } catch (e) {
      setError(e.message || String(e))
    } finally {
      setBusy(false)
    }
  }

  async function toDocument(to) {
    if (!report || busy) return
    setBusy(true)
    setError(null)
    setDoc(null)
    try {
      const conv = await postJson('/api/ai/office/compose/convert', { from: 'research', to, report })
      const built = await postJson('/api/ai/office/build', { type: conv.docType, spec: conv.spec })
      setDoc({ ...built, spec: conv.spec, warnings: [...(conv.warnings || []), ...(built.warnings || [])] })
    } catch (e) {
      setError(e.message || String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <h2 style={{ marginTop: 0 }}>🔎 리서치</h2>
      <div className="muted" style={{ fontSize: 12, marginBottom: 8 }}>
        질문을 분해해 로컬 코퍼스와 화이트리스트 웹에서 수집하고, 출처 인용([L#]/[W#])이 붙은 보고서를 합성합니다.
      </div>
      <div className="chacha-office-form">
        <label>
          <div className="muted" style={{ marginBottom: 4 }}>질문</div>
          <textarea
            placeholder="예: 독일 지자체 오픈데이터 라이선스 현황을 정리해줘"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
          />
        </label>
        <label>
          <div className="muted" style={{ marginBottom: 4 }}>참고 URL (선택 — 공백/줄바꿈 구분, 화이트리스트만 수집됨)</div>
          <textarea style={{ minHeight: 40 }} placeholder="https://…" value={urls} onChange={(e) => setUrls(e.target.value)} />
        </label>
        <button className="btn primary" disabled={busy || !question.trim()} onClick={run} style={{ alignSelf: 'flex-start' }}>
          {busy ? '리서치 중… (수집·합성)' : '리서치 실행'}
        </button>
      </div>
      <ErrorBanner error={error} />
      {report && (
        <div style={{ marginTop: 12 }}>
          <div className="result-banner pass">
            ✓ 리서치 완료 — 소스 {Array.isArray(report.sources) ? report.sources.length : 0}개
          </div>
          {report.honesty && <div className="muted" style={{ fontSize: 11, marginTop: 4 }}>ℹ {report.honesty}</div>}
          <div className="office-actions" style={{ marginTop: 8 }}>
            <button className="btn primary" onClick={() => toDocument('docx')} disabled={busy}>
              📄 Word 보고서로
            </button>
            <button className="btn" onClick={() => toDocument('pptx')} disabled={busy}>
              📊 발표 슬라이드로
            </button>
          </div>
          {doc && doc.downloadUrl && (
            <div style={{ marginTop: 8 }}>
              <div className="result-banner pass">✓ 문서 생성 — <code>{doc.outputPath}</code></div>
              {(doc.warnings || []).length > 0 && (
                <div className="office-warn">{doc.warnings.map((w, i) => <div key={i}>⚠ {w}</div>)}</div>
              )}
              <div className="office-actions" style={{ marginTop: 6 }}>
                <a className="btn primary" href={withDownloadName(doc.downloadUrl, doc.spec && doc.spec.title, doc.outputPath)} download>
                  ⇩ 다운로드
                </a>
              </div>
              {doc.previewHtml && (
                <div className="office-preview-wrap">
                  <PreviewFrame html={doc.previewHtml} />
                </div>
              )}
            </div>
          )}
          <div className="office-preview-wrap" style={{ marginTop: 10 }}>
            <div className="muted" style={{ fontSize: 10, letterSpacing: '.1em', marginBottom: 6 }}>BERICHT · 보고서 (인용은 각주 링크)</div>
            {previewHtml ? (
              <PreviewFrame html={previewHtml} tall />
            ) : (
              <pre className="office-excerpt" style={{ maxHeight: 420 }}>{report.reportKo || '(본문 없음)'}</pre>
            )}
          </div>
          {Array.isArray(report.sources) && report.sources.length > 0 && (
            <details style={{ marginTop: 8 }}>
              <summary className="muted" style={{ cursor: 'pointer', fontSize: 12 }}>출처 {report.sources.length}개</summary>
              <ul style={{ margin: '6px 0 0 16px', padding: 0, fontSize: 12 }}>
                {report.sources.map((s, i) => (
                  <li key={i}>
                    <code>{s.id}</code> · {s.kind} · {s.ref}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {Array.isArray(report.logs) && report.logs.length > 0 && (
            <details style={{ marginTop: 6 }}>
              <summary className="muted" style={{ cursor: 'pointer', fontSize: 12 }}>수집 로그</summary>
              <pre className="office-excerpt">{report.logs.join('\n')}</pre>
            </details>
          )}
        </div>
      )}
    </>
  )
}
