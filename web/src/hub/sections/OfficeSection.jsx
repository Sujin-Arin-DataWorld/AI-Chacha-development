import { useSyncExternalStore, useCallback, lazy, Suspense } from 'react'
import { Reveal } from '../../shared/motion.jsx'

// Lazy load tools to avoid rendering all at once (performance fix)
const ComposeTool = lazy(() => import('./office/ComposeTool.jsx').then(m => ({ default: m.ComposeTool })))
const CodeTool = lazy(() => import('./office/CodeTool.jsx').then(m => ({ default: m.CodeTool })))
const DataTool = lazy(() => import('./office/DataTool.jsx').then(m => ({ default: m.DataTool })))
const DocTool = lazy(() => import('./office/DocTool.jsx').then(m => ({ default: m.DocTool })))
const FileLibrary = lazy(() => import('./office/FileLibrary.jsx').then(m => ({ default: m.FileLibrary })))
const ImageTool = lazy(() => import('./office/ImageTool.jsx').then(m => ({ default: m.ImageTool })))
const ResearchTool = lazy(() => import('./office/ResearchTool.jsx').then(m => ({ default: m.ResearchTool })))
const TranslateTool = lazy(() => import('./office/TranslateTool.jsx').then(m => ({ default: m.TranslateTool })))

// Chacha Office — 도구 컨테이너. 각 도구는 web/src/hub/sections/office/ 아래 파일로 분리
// (2026-07-14 상용화 개편: 리서치·데이터·보관함·자동완성 컴포저 신설 — 감사 R6 배선).
// - 문서: /api/ai/office (스펙→결정적 빌더→미리보기·다운로드)
// - 자동완성: 소스(추출·리서치·SQL·요청)→문서→번역 체인 (클라이언트 오케스트레이션)
// - 코딩/번역: 로컬 우선→원격 NIM · 크리틱/문서 번역 배선
// - 리서치/데이터: 완성돼 있던 서버 기능의 첫 UI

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

// URL hash-based tool state (persists across page reloads, like main hub tab)
function getToolFromHash() {
  const m = location.hash.match(/office-tool=([^&]+)/)
  return m ? decodeURIComponent(m[1]) : 'doc'
}

function setOfficeToolInHash(next) {
  const hash = location.hash.slice(1)
  const params = new URLSearchParams(hash)
  params.set('office-tool', next)
  location.hash = params.toString()
}

export function OfficeTab() {
  const subscribe = useCallback((onChange) => {
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
  }, [])
  const tool = useSyncExternalStore(subscribe, getToolFromHash, () => 'doc')

  function setTool(next) {
    setOfficeToolInHash(next)
  }

  return (
    <Reveal as="div" className="chacha-card">
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
        {TOOLS.map((t) => (
          <button key={t.key} className={`btn ${tool === t.key ? 'primary' : ''}`} onClick={() => setTool(t.key)}>
            {t.icon} {t.label}
          </button>
        ))}
      </div>
      <Suspense fallback={<div style={{ padding: '20px', textAlign: 'center' }}>로딩 중…</div>}>
        {tool === 'doc' && <DocTool />}
        {tool === 'compose' && <ComposeTool />}
        {tool === 'research' && <ResearchTool />}
        {tool === 'code' && <CodeTool />}
        {tool === 'translate' && <TranslateTool />}
        {tool === 'data' && <DataTool />}
        {tool === 'files' && <FileLibrary />}
        {tool === 'image' && <ImageTool />}
      </Suspense>
    </Reveal>
  )
}
