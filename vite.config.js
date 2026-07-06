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
        chacha: resolve(__dirname, 'web/chacha/index.html'),
      },
    },
  },
  server: {
    proxy: {
      '/api': 'http://localhost:3000',
      '/ollama': 'http://localhost:3000',
      '/problems': 'http://localhost:3000',
      // chacha's own static data/office/problems assets stay served by server.js's
      // serveStatic() from public/chacha/* — only the chacha HTML shell is a Vite entry.
      '/chacha/data': 'http://localhost:3000',
      '/chacha/office': 'http://localhost:3000',
      '/chacha/problems': 'http://localhost:3000',
    },
  },
})
