import { useState } from 'react'
import { Reveal } from '../../shared/motion.jsx'

import { ComposeTool } from './office/ComposeTool.jsx'
import { CodeTool } from './office/CodeTool.jsx'
import { DataTool } from './office/DataTool.jsx'
import { DocTool } from './office/DocTool.jsx'
import { FileLibrary } from './office/FileLibrary.jsx'
import { ImageTool } from './office/ImageTool.jsx'
import { ResearchTool } from './office/ResearchTool.jsx'
import { TranslateTool } from './office/TranslateTool.jsx'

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
      {tool === 'compose' && <ComposeTool />}
      {tool === 'research' && <ResearchTool />}
      {tool === 'code' && <CodeTool />}
      {tool === 'translate' && <TranslateTool />}
      {tool === 'data' && <DataTool />}
      {tool === 'files' && <FileLibrary />}
      {tool === 'image' && <ImageTool />}
    </Reveal>
  )
}
