import { useSyncExternalStore, useCallback } from 'react'

// Top-level tab state for the Hub (home/categories vs roadmap vs hackathon vs wissen vs
// office), hash-based like the trainer's set routing — no server.js change needed.
function getTabFromHash() {
  const m = location.hash.match(/tab=([^&]+)/)
  return m ? decodeURIComponent(m[1]) : 'home'
}

export function useHubTab() {
  const subscribe = useCallback((onChange) => {
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
  }, [])
  const tab = useSyncExternalStore(subscribe, getTabFromHash, () => 'home')

  function setTab(next) {
    location.hash = 'tab=' + encodeURIComponent(next)
  }

  return { tab, setTab }
}
