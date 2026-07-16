import { lazy, Suspense, useCallback } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useSyncExternalStore } from 'react'
import { useProgress } from '../../shared/useProgress.js'
import './office-section.css'
import './chacha-tools.css'

const ComposeTool = lazy(async () => {
  const m = await import('./office/ComposeTool.jsx')
  return { default: m.ComposeTool }
})
const CodeTool = lazy(async () => {
  const m = await import('./office/CodeTool.jsx')
  return { default: m.CodeTool }
})
const DataTool = lazy(async () => {
  const m = await import('./office/DataTool.jsx')
  return { default: m.DataTool }
})
const DocTool = lazy(async () => {
  const m = await import('./office/DocTool.jsx')
  return { default: m.DocTool }
})
const FileLibrary = lazy(async () => {
  const m = await import('./office/FileLibrary.jsx')
  return { default: m.FileLibrary }
})
const ImageTool = lazy(async () => {
  const m = await import('./office/ImageTool.jsx')
  return { default: m.ImageTool }
})
const ResearchTool = lazy(async () => {
  const m = await import('./office/ResearchTool.jsx')
  return { default: m.ResearchTool }
})
const TranslateTool = lazy(async () => {
  const m = await import('./office/TranslateTool.jsx')
  return { default: m.TranslateTool }
})

const TOOLS = [
  { key: 'doc', icon: '📄', label: '문서' },
  { key: 'compose', icon: '🧩', label: '자동완성' },
  { key: 'research', icon: '🔎', label: '리서치' },
  { key: 'code', icon: '💻', label: '코딩' },
  { key: 'translate', icon: '🌐', label: '번역' },
  { key: 'data', icon: '🗄', label: '데이터' },
  { key: 'files', icon: '📁', label: '보관함' },
  { key: 'image', icon: '🎨', label: '이미지' },
]

async function fetchManifest() {
  const r = await fetch('/api/manifest')
  if (!r.ok) throw new Error(`manifest fetch failed: ${r.status}`)
  return r.json()
}

function getOfficeToolFromHash() {
  const m = location.hash.match(/tool=([^&]+)/)
  return m ? decodeURIComponent(m[1]) : 'doc'
}

export function OfficeSectionNew({ lang = 'ko' }) {
  const progress = useProgress()
  const { data: manifest } = useQuery({
    queryKey: ['manifest'],
    queryFn: fetchManifest,
    staleTime: 5 * 60 * 1000,
  })

  const subscribe = useCallback((onChange) => {
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
  }, [])
  const tool = useSyncExternalStore(subscribe, getOfficeToolFromHash, () => 'doc')

  const selectTool = useCallback((key) => {
    location.hash = 'tab=office&tool=' + encodeURIComponent(key)
  }, [])

  const translations = {
    ko: {
      title: '🖥️ Chacha Office',
      subtitle: '문서 · 코드 · 데이터 · 리서치 · 번역',
      desc: '8가지 도구로 실무를 마스터하세요.',
    },
    de: {
      title: '🖥️ Chacha Office',
      subtitle: 'Dokumente · Code · Daten · Recherche · Übersetzung',
      desc: 'Beherrschen Sie die Praxis mit 8 Tools.',
    },
  }

  const t = translations[lang] || translations.ko

  return (
    <div className="office-section">
      <div className="section-hero office-hero">
        <div className="hero-badge">8 Tools</div>
        <h1>{t.title}</h1>
        <p className="hero-subtitle">{t.subtitle}</p>
        <p className="hero-desc">{t.desc}</p>
      </div>

      <div className="office-shell">
        <aside className="office-rail">
          {TOOLS.map((t) => (
            <button
              key={t.key}
              className={`office-rail-item ${tool === t.key ? 'active' : ''}`}
              onClick={() => selectTool(t.key)}
            >
              <span className="office-rail-icon">{t.icon}</span>
              <span className="office-rail-label">{t.label}</span>
            </button>
          ))}
        </aside>

        <div className="office-tool-panel chacha-tools">
          <Suspense fallback={<div className="loading">로딩 중…</div>}>
            {tool === 'doc' && <DocTool />}
            {tool === 'compose' && <ComposeTool />}
            {tool === 'research' && <ResearchTool />}
            {tool === 'code' && <CodeTool />}
            {tool === 'translate' && <TranslateTool />}
            {tool === 'data' && <DataTool />}
            {tool === 'files' && <FileLibrary />}
            {tool === 'image' && <ImageTool />}
          </Suspense>
        </div>
      </div>

    </div>
  )
}
