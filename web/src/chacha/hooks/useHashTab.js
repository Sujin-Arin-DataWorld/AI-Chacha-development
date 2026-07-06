import { useSyncExternalStore, useCallback } from 'react'

// Mirrors public/chacha/index.html's `st.tab` state machine (goHub/goTrainer/...), now
// real hash routing (#tab=trainer) instead of the x-dc DSL's in-memory tab state — same
// reasoning as the trainer's useHashRoute: no server.js SPA-fallback exists, so hash-based
// navigation avoids needing one.
function getTabFromHash() {
  const m = location.hash.match(/tab=([^&]+)/)
  return m ? decodeURIComponent(m[1]) : 'hub'
}

export function useHashTab(defaultTab = 'hub') {
  const subscribe = useCallback((onChange) => {
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
  }, [])
  const tab = useSyncExternalStore(subscribe, getTabFromHash, () => defaultTab)

  function setTab(next) {
    location.hash = 'tab=' + encodeURIComponent(next)
  }

  return { tab, setTab }
}
