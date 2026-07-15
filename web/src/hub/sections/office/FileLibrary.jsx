import { useEffect, useState } from 'react'

import { ErrorBanner, PreviewFrame, fmtBytes, fmtTime, withDownloadName } from './shared.jsx'

// 📁 보관함 — out/office 생성 파일 목록 (/api/ai/office/files). 다운로드는 스펙 title 기반
// 이름으로, pdf/html/json은 inline 미리보기를 지원한다.

const KIND_ICON = { docx: '📄', xlsx: '▦', pptx: '📊', pdf: '🧾', html: '🎨', spec: '⚙️', qa: '🔍', other: '·' }

export function FileLibrary() {
  const [files, setFiles] = useState(null)
  const [total, setTotal] = useState(0)
  const [error, setError] = useState(null)
  const [preview, setPreview] = useState(null) // { name, url }

  async function load() {
    setError(null)
    try {
      const r = await fetch('/api/ai/office/files?limit=100')
      const data = await r.json()
      if (!r.ok) throw new Error(data.error || '목록 실패')
      setFiles(data.files || [])
      setTotal(data.total || 0)
    } catch (e) {
      setError(e.message || String(e))
      setFiles([])
    }
  }

  useEffect(() => { load() }, [])

  return (
    <>
      <h2 style={{ marginTop: 0 }}>📁 보관함</h2>
      <div className="muted" style={{ fontSize: 12, marginBottom: 8 }}>
        이 서버(out/office)에서 생성된 문서들입니다. 서버를 옮기면 함께 이동하지 않습니다 — 중요한 파일은 다운로드해 보관하세요.
      </div>
      <div className="office-actions" style={{ marginBottom: 8 }}>
        <button className="btn" onClick={load}>↻ 새로고침</button>
      </div>
      <ErrorBanner error={error} />
      {files && files.length === 0 && <div className="muted">아직 생성된 파일이 없습니다 — 문서 탭에서 만들어 보세요.</div>}
      {files && files.length > 0 && (
        <div style={{ overflowX: 'auto' }}>
          <table className="office-data-table">
            <thead>
              <tr><th></th><th>이름</th><th>크기</th><th>수정</th><th></th></tr>
            </thead>
            <tbody>
              {files.map((f, i) => (
                <tr key={i}>
                  <td>{KIND_ICON[f.kind] || '·'}</td>
                  <td>
                    <div>{f.title || f.name}</div>
                    {f.title && <div className="muted" style={{ fontSize: 10 }}>{f.relPath}</div>}
                  </td>
                  <td className="muted">{fmtBytes(f.size)}</td>
                  <td className="muted">{fmtTime(f.mtimeMs)}</td>
                  <td>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {f.downloadUrl && (
                        <a className="office-hist-btn" href={withDownloadName(f.downloadUrl, f.title, f.name)} download>
                          ⇩
                        </a>
                      )}
                      {f.inlineUrl && (
                        <button className="office-hist-btn" onClick={() => setPreview(preview && preview.url === f.inlineUrl ? null : { name: f.name, url: f.inlineUrl })}>
                          👁
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {total > files.length && <div className="muted" style={{ fontSize: 11, marginTop: 4 }}>전체 {total}개 중 {files.length}개 표시</div>}
        </div>
      )}
      {preview && (
        <div className="office-preview-wrap" style={{ marginTop: 10 }}>
          <div className="muted" style={{ fontSize: 10, letterSpacing: '.1em', marginBottom: 6 }}>{preview.name}</div>
          <PreviewFrame src={preview.url} title="library-preview" tall />
        </div>
      )}
    </>
  )
}
