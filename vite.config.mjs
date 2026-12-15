import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))

// VITE_STATIC_SITE=1 → 서버 없이 여는 정적 사이트 빌드(scripts/build-static.js가 호출).
// 상대 경로(base './')라 GitHub Pages 하위 경로·아무 정적 호스트에서도 열린다. 허브는 AI·오피스 등
// 서버 API에 기대므로 정적 빌드에는 트레이너만 넣는다.
const STATIC = process.env.VITE_STATIC_SITE === '1'

export default defineConfig({
  root: 'web',
  base: STATIC ? './' : '/',
  plugins: [react()],
  build: {
    outDir: STATIC ? '../dist-static' : '../dist-web',
    emptyOutDir: true,
    rollupOptions: {
      input: STATIC
        ? { trainer: resolve(__dirname, 'web/index.html') }
        : {
            trainer: resolve(__dirname, 'web/index.html'),
            hub: resolve(__dirname, 'web/hub/index.html'),
          },
    },
  },
  server: {
    proxy: {
      '/api': 'http://localhost:3000',
      '/ollama': 'http://localhost:3000',
      '/problems': 'http://localhost:3000',
      // Chacha no longer has its own app — its Office/Hackathon/Wissen sections are folded
      // into the Hub, which still reads their static data straight from public/chacha/*.
      '/chacha/data': 'http://localhost:3000',
      '/chacha/office': 'http://localhost:3000',
      '/chacha/problems': 'http://localhost:3000',
    },
  },
})
