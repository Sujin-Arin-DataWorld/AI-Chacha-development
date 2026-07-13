import { useRef, useState } from 'react'
import { Reveal, StaggerGroup, fadeInUp } from '../../shared/motion.jsx'
import { motion } from 'framer-motion'
import { useAiStatus, useAiSkills } from '../hooks/useChachaData.js'
import { useProgress } from '../../shared/useProgress.js'

// 진행 백업: 내보내기(파일 다운로드) · 가져오기(파일 업로드로 복원) · 초기화.
// public/chacha 의 export/importProgress 가 React 허브로 오면서 사라졌던 파일-업로드 기능을 복원한다.
function ProgressBackup() {
  const progress = useProgress()
  const [note, setNote] = useState(null)
  const fileRef = useRef(null)

  function exportFile() {
    const data = progress.exportData()
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = 'chacha-progress.json'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 2000)
    setNote({ kind: 'pass', text: '진행상황을 내려받았어요 ⇩' })
  }

  function onPickFile(e) {
    const f = e.target.files && e.target.files[0]
    if (!f) return
    const reader = new FileReader()
    reader.onload = () => {
      let data
      try {
        data = JSON.parse(String(reader.result || ''))
      } catch {
        setNote({ kind: 'err', text: '잘못된 파일 · JSON 파싱 실패' })
        if (fileRef.current) fileRef.current.value = ''
        return
      }
      if (!window.confirm('이 백업으로 진행상황을 복원할까요? (기존보다 앞선 항목만 채웁니다)')) {
        if (fileRef.current) fileRef.current.value = ''
        return
      }
      const res = progress.importData(data)
      setNote(res.ok ? { kind: 'pass', text: `복원 완료 ✓ · 항목 ${res.keys}개` } : { kind: 'err', text: '복원 실패 · ' + (res.error || '') })
      if (fileRef.current) fileRef.current.value = ''
    }
    reader.onerror = () => setNote({ kind: 'err', text: '파일 읽기 실패' })
    reader.readAsText(f)
  }

  function resetProgress() {
    if (!window.confirm('정말 모든 진행상황을 초기화할까요?')) return
    progress.reset()
    setNote({ kind: 'pass', text: '초기화됨' })
  }

  return (
    <Reveal as="div" className="chacha-card">
      <h3>💾 진행 백업 · Fortschritt sichern</h3>
      <div className="muted" style={{ fontSize: 12, marginBottom: 10 }}>
        브라우저 캐시를 지우거나 다른 노트북으로 옮겨도 파일만 있으면 되돌아옵니다.
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <button className="btn primary" onClick={exportFile}>⇩ 내보내기</button>
        <button className="btn" onClick={() => fileRef.current?.click()}>⇧ 가져오기 (파일)</button>
        <input ref={fileRef} type="file" accept=".json,application/json" onChange={onPickFile} style={{ display: 'none' }} />
        <button className="btn" onClick={resetProgress}>↺ 초기화</button>
      </div>
      {note && (
        <div className={`result-banner ${note.kind}`} style={{ marginTop: 10 }}>
          {note.kind === 'pass' ? '✓ ' : '⚠ '}
          {note.text}
        </div>
      )}
    </Reveal>
  )
}

// Ported from public/chacha/index.html's WISSEN (knowledge) tab — surfaces the AI
// router/skills status from the existing /api/ai/status and /api/ai/skills endpoints.
export function WissenTab() {
  const { data: status } = useAiStatus()
  const { data: skills } = useAiSkills()
  const skillList = Array.isArray(skills) ? skills : skills?.skills || []

  return (
    <div>
      <Reveal as="div" className="chacha-card">
        <h2>🧠 Wissen — Chacha AI 상태</h2>
        {status ? (
          <div style={{ fontSize: 13, lineHeight: 1.8 }}>
            <div>
              활성화: <strong>{status.enabled ? '예' : '아니오'}</strong>
            </div>
            {status.model && <div>기본 모델: {status.model}</div>}
            {status.router?.ollama && (
              <div>
                Ollama: {status.router.ollama.available ? '연결됨' : '연결 안 됨'}
                {status.router.ollama.model ? ` · ${status.router.ollama.model}` : ''}
              </div>
            )}
          </div>
        ) : (
          <div className="muted">불러오는 중…</div>
        )}
      </Reveal>

      <Reveal as="div" className="chacha-card">
        <h3>🛠️ 스킬 라우팅</h3>
        <StaggerGroup>
          {skillList.length ? (
            skillList.map((s, i) => (
              <motion.div variants={fadeInUp} key={s.name || s.id || i} style={{ fontSize: 13, padding: '5px 0', borderTop: i ? '1px dashed var(--border)' : 'none' }}>
                <strong>{s.name || s.id}</strong>
                {s.description ? ` — ${s.description}` : ''}
              </motion.div>
            ))
          ) : (
            <div className="muted">스킬 정보 없음</div>
          )}
        </StaggerGroup>
      </Reveal>

      <ProgressBackup />
    </div>
  )
}
