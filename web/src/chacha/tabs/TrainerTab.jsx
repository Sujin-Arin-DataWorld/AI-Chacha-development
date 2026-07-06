import { useEffect, useMemo, useState } from 'react'
import { useProgress } from '../../shared/useProgress.js'
import { ProblemView } from '../../trainer/components/ProblemView.jsx'
import { useChachaManifest, useChachaSet } from '../hooks/useChachaData.js'
import { adaptChachaSet } from '../adaptSet.js'

// Ported (condensed) from public/chacha/index.html's TRAINER tab. Reuses the same
// CodeEditor/runner-hook/ProblemView plumbing built for the main trainer (Phase 4), but
// points its manifest/set fetches at chacha's own 7-set library
// (public/chacha/problems/*), never the top-level ~40-set one.
export function TrainerTab({ initialSetId }) {
  const { data: manifest } = useChachaManifest()
  const [setId, setSetId] = useState(initialSetId || null)
  const [pIndex, setPIndex] = useState(0)
  const [code, setCode] = useState({})
  const [hintsRevealed, setHintsRevealed] = useState({})
  const progress = useProgress()

  const sets = (manifest?.sets || []).filter((s) => !s.planned)
  const activeMeta = sets.find((s) => s.id === setId) || sets[0]
  const { data: rawSet } = useChachaSet(activeMeta?.file)
  const set = useMemo(() => (rawSet ? adaptChachaSet(rawSet, 'ko') : null), [rawSet])

  useEffect(() => {
    if (!setId && activeMeta) setSetId(activeMeta.id)
  }, [activeMeta, setId])
  useEffect(() => {
    setPIndex(0)
  }, [setId])

  const p = set?.problems?.[pIndex]
  const progressKey = set && p ? `chacha::${setId}::${p.id}` : null

  return (
    <div className="chacha-trainer-layout">
      <div className="chacha-trainer-list">
        {sets.map((s) => (
          <button key={s.id} className={s.id === setId ? 'active' : ''} onClick={() => setSetId(s.id)}>
            {s.id}
          </button>
        ))}
      </div>
      <div>
        {set && (
          <div className="chacha-card" style={{ marginBottom: 12 }}>
            <h3>{set.title || setId}</h3>
            <div className="chacha-trainer-list" style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
              {(set.problems || []).map((pr, i) => (
                <button key={pr.id} className={i === pIndex ? 'active' : ''} onClick={() => setPIndex(i)}>
                  {pr.id}
                </button>
              ))}
            </div>
          </div>
        )}
        {set && p && progressKey && (
          <ProblemView
            s={set}
            p={p}
            progressKey={progressKey}
            initialCode={code[progressKey] ?? p.starter ?? ''}
            dayTheme={document.documentElement.dataset.theme === 'day'}
            onCodeChange={(key, val) => setCode((c) => ({ ...c, [key]: val }))}
            hintsRevealed={hintsRevealed[progressKey] || 0}
            onRevealNext={() => setHintsRevealed((h) => ({ ...h, [progressKey]: (h[progressKey] || 0) + 1 }))}
            progress={progress}
          />
        )}
      </div>
    </div>
  )
}
