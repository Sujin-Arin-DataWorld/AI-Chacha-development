import { useSyncExternalStore, useCallback, useMemo } from 'react'
import * as Progress from './progress.js'

// Subscribes React components to the Progress module (localStorage-backed, shared with
// legacy pages and other apps via the 'storage' event during the migration overlap window).
export function useProgress() {
  const subscribe = useCallback((onStoreChange) => Progress.subscribe(onStoreChange), [])
  // getSnapshot must change identity whenever the store changes, or useSyncExternalStore
  // bails out and never re-renders — Progress bumps an internal version counter on every
  // write (including cross-tab 'storage' events), so we snapshot that instead of the
  // (permanently stable-by-reference) module object itself.
  const getSnapshot = useCallback(() => Progress.getVersion(), [])
  useSyncExternalStore(subscribe, getSnapshot, getSnapshot)

  return useMemo(
    () => ({
      record: Progress.record,
      get: Progress.get,
      isSolved: Progress.isSolved,
      isArchived: Progress.isArchived,
      isRevealed: Progress.isRevealed,
      markRevealed: Progress.markRevealed,
      isDue: Progress.isDue,
      dueKeys: Progress.dueKeys,
      dueCount: Progress.dueCount,
      solvedKeys: Progress.solvedKeys,
      stats: Progress.stats,
      reset: Progress.reset,
      exportData: Progress.exportData,
      importData: Progress.importData,
      setKnownSets: Progress.setKnownSets,
      activity: Progress.getActivity,
      streak: Progress.streak,
      longestStreak: Progress.longestStreak,
    }),
    [],
  )
}
