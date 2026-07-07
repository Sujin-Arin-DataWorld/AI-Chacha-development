import { useQuery } from '@tanstack/react-query'

async function fetchJson(url, opts) {
  const r = await fetch(url, opts)
  const data = await r.json()
  if (!r.ok || data.error) throw new Error(data.error || `request failed: ${url}`)
  return data
}

export function useManifest() {
  return useQuery({ queryKey: ['manifest'], queryFn: () => fetchJson('/api/manifest') })
}

export function useIndex() {
  // Mirrors app.js's loadIndex(): failure falls back to null (renderMeisterwegMini/renderHome
  // substitute manifest-count totals), not an error state.
  return useQuery({
    queryKey: ['index'],
    queryFn: () => fetchJson('/api/index').catch(() => null),
    retry: false,
  })
}

const setCache = new Map()

// Mirrors app.js's fetchSet(): in-memory cache so the review queue / today session can pull
// problems from many sets without refetching each one repeatedly.
export async function fetchSet(id) {
  if (setCache.has(id)) return setCache.get(id)
  const data = await fetchJson('/api/set/' + encodeURIComponent(id))
  setCache.set(id, data)
  return data
}

export function invalidateSetCache(id) {
  setCache.delete(id)
}

export function useSet(setId) {
  return useQuery({
    queryKey: ['set', setId],
    queryFn: () => fetchSet(setId),
    enabled: !!setId,
  })
}
