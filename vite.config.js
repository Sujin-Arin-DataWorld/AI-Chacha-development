import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'node:path'

export default defineConfig({
  root: 'web',
  plugins: [react()],
  build: {
    outDir: '../dist-web',
    emptyOutDir: true,
    rollupOptions: {
      input: {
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
