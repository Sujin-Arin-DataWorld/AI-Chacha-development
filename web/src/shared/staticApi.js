// 서버(server.js) 없이 정적 사이트(GitHub Pages 등)로 열 때의 /api 대체.
// `npm run web:static`이 VITE_STATIC_SITE=1로 빌드하면서 manifest·index·세트 JSON을
// static-api/ 아래에 미리 써 둔다. 여기서는 fetch를 감싸 읽기 전용 API 3종을 그 파일로
// 돌리고, 나머지 /api·/ollama 호출(AI 코치·세트 생성·서버 동기화)은 즉시 503으로 끝낸다 —
// 각 호출부는 이미 실패를 조용히 처리하므로(localStorage 저장은 그대로) 화면이 멈추지 않는다.
export const STATIC_SITE = import.meta.env.VITE_STATIC_SITE === '1'

const BASE = import.meta.env.BASE_URL || '/'

function mapPath(path) {
  if (path === '/api/manifest') return BASE + 'static-api/manifest.json'
  if (path === '/api/index') return BASE + 'static-api/index.json'
  if (path.startsWith('/api/set/')) {
    const id = decodeURIComponent(path.slice('/api/set/'.length))
    if (!/^[A-Za-z0-9._-]+$/.test(id)) return null
    return BASE + 'static-api/set/' + id + '.json'
  }
  return null
}

export function installStaticApi() {
  if (!STATIC_SITE || typeof window === 'undefined' || window.__chachaStaticApi) return
  window.__chachaStaticApi = true
  const realFetch = window.fetch.bind(window)
  window.fetch = (input, init) => {
    const url = typeof input === 'string' ? input : input && input.url
    if (typeof url === 'string' && url.startsWith('/')) {
      const path = url.split('?')[0]
      const mapped = mapPath(path)
      if (mapped) return realFetch(mapped, init)
      if (path.startsWith('/api/') || path.startsWith('/ollama/')) {
        const body = JSON.stringify({ error: '서버 없이 실행 중 — 이 기능은 로컬 서버(npm start)에서만 동작합니다.' })
        return Promise.resolve(new Response(body, { status: 503, headers: { 'Content-Type': 'application/json' } }))
      }
    }
    return realFetch(input, init)
  }
}

// 진입점에서 가장 먼저 import되면(모듈 평가 순서) 다른 모듈의 첫 fetch보다 앞서 설치된다.
installStaticApi()
