import { useState } from 'react'

// Chacha Office 공용 조각 — 도구 파일들이 공유하는 상수·헬퍼·소형 컴포넌트.
// (2026-07-14 상용화 개편에서 OfficeSection.jsx 666줄을 도구별 파일로 분할하며 추출)

export const DOC_TYPES = [
  { value: '', label: '자동 감지' },
  { value: 'docx', label: 'Word 문서' },
  { value: 'xlsx', label: 'Excel 표' },
  { value: 'pptx', label: 'PowerPoint 슬라이드' },
  { value: 'pdf', label: 'PDF 문서' },
  { value: 'design', label: '디자인 One-Pager' },
]

export const LANGS = [
  { value: 'ko', label: '한국어' },
  { value: 'de', label: 'Deutsch' },
  { value: 'en', label: 'English' },
  { value: 'ja', label: '日本語' },
  { value: 'zh', label: '中文' },
  { value: 'fr', label: 'Français' },
  { value: 'es', label: 'Español' },
]

export const IMAGE_SIZES = [
  { value: '1024x1024', label: '정사각형 1024²' },
  { value: '1344x768', label: '가로 1344×768' },
  { value: '768x1344', label: '세로 768×1344' },
]

export const OFFICE_HIST_KEY = 'chacha-office-history-v1'

export function loadOfficeHistory() {
  try {
    const raw = JSON.parse(localStorage.getItem(OFFICE_HIST_KEY))
    return Array.isArray(raw) ? raw : []
  } catch {
    return []
  }
}

// public/chacha officeValidate 이식 — 브라우저에서 빌드 전 빠른 구조 검증.
// (pdf 분기는 2026-07-14 추가 — 서버 validateSpec과 동일한 사각지대였다)
export function validateOfficeSpec(type, spec) {
  const e = []
  if (!spec || typeof spec !== 'object') return ['Spec ist kein Objekt']
  if (!spec.title) e.push('title: fehlt')
  if (type === 'docx' || type === 'pdf') {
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

// 표준 POST JSON — 실패 시 서버 error/errors를 그대로 살려 Error로 던진다 (정직 원칙).
export async function postJson(url, body) {
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  let data = null
  try { data = await r.json() } catch { /* 비JSON 응답 */ }
  if (!r.ok) {
    const detail = data && (data.error || '') + (data.errors ? ' — ' + data.errors.join(' | ') : '')
    const err = new Error(detail || `HTTP ${r.status}`)
    err.status = r.status
    err.data = data
    throw err
  }
  return data
}

// 다운로드명: 스펙 title → 파일명 슬러그 (서버 file 핸들러의 name= 규칙과 동일한 문자 집합).
export function downloadName(title, ext) {
  const safe = String(title || '').replace(/[^\w가-힣 .()\-]+/g, '-').trim().slice(0, 60)
  return safe ? `${safe}${ext}` : ''
}

export function withDownloadName(url, title, outputPath) {
  if (!url) return url
  const ext = String(outputPath || '').match(/\.[^.]+$/)
  const name = ext ? downloadName(title, ext[0]) : ''
  return name ? `${url}&name=${encodeURIComponent(name)}` : url
}

export function fmtBytes(n) {
  if (!Number.isFinite(n)) return '?'
  if (n < 1024) return `${n}B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)}KB`
  return `${(n / 1024 / 1024).toFixed(1)}MB`
}

export function fmtTime(ms) {
  try {
    return new Date(ms).toLocaleString('ko-KR', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
  } catch {
    return ''
  }
}

export function CopyButton({ text }) {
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

export function ErrorBanner({ error }) {
  if (!error) return null
  return (
    <div className="result-banner err" style={{ marginTop: 12 }}>
      ⚠ {String(error)}
    </div>
  )
}

// srcDoc(스펙 미리보기 HTML) 또는 src(inline 파일 URL — pdf 실파일 등) 하나를 렌더.
export function PreviewFrame({ html, src, title = 'office-preview', tall = false }) {
  if (!html && !src) return null
  const cls = tall ? 'office-preview office-preview-tall' : 'office-preview'
  if (src) return <iframe title={title} className={cls} src={src} />
  return <iframe title={title} className={cls} srcDoc={html} sandbox="" />
}
