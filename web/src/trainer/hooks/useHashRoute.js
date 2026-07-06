import { useSyncExternalStore, useCallback } from 'react'

// Ported from app.js's `location.hash` parsing (`/set=([^&]+)/`) + hashchange listener.
// Kept as hash-based routing on purpose: server.js's serveStatic() has no SPA-fallback for
// unknown paths (unknown paths 404), so path-based routing would need a server.js change —
// hash routing preserves today's bookmarkable #set=... links with zero risk to that.
function getSetIdFromHash() {
  const m = location.hash.match(/set=([^&]+)/)
  return m ? decodeURIComponent(m[1]) : null
}

export function useHashRoute() {
  const subscribe = useCallback((onChange) => {
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
  }, [])
  const setId = useSyncExternalStore(subscribe, getSetIdFromHash, () => null)

  function navigate(id) {
    location.hash = 'set=' + encodeURIComponent(id)
  }

  return { setId, navigate }
}
