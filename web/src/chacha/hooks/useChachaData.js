import { useQuery } from '@tanstack/react-query'

async function fetchJson(url) {
  const r = await fetch(url)
  if (!r.ok) throw new Error(`fetch failed: ${url}`)
  return r.json()
}

// config.json/hackathon.json/manifest.json are static data files, still served by
// server.js's serveStatic() from public/chacha/* (kept in place per the migration plan —
// only the chacha HTML shell moved to a Vite/React entry).
export function useChachaConfig() {
  return useQuery({ queryKey: ['chacha-config'], queryFn: () => fetchJson('/chacha/data/config.json'), staleTime: Infinity })
}

export function useHackathonData() {
  return useQuery({ queryKey: ['chacha-hackathon'], queryFn: () => fetchJson('/chacha/data/hackathon.json'), staleTime: Infinity })
}

export function useChachaManifest() {
  return useQuery({ queryKey: ['chacha-manifest'], queryFn: () => fetchJson('/chacha/problems/manifest.json') })
}

export function useChachaSet(file) {
  return useQuery({
    queryKey: ['chacha-set', file],
    queryFn: () => fetchJson(`/chacha/${file}`),
    enabled: !!file,
  })
}

export function useAiStatus() {
  return useQuery({ queryKey: ['ai-status'], queryFn: () => fetchJson('/api/ai/status'), staleTime: 60_000 })
}

export function useAiSkills() {
  return useQuery({ queryKey: ['ai-skills'], queryFn: () => fetchJson('/api/ai/skills'), staleTime: 60_000 })
}
