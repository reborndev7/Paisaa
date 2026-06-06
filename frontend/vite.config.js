import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    // Local dev proxy keeps cookies on the same origin so auth works without
    // any cross-site cookie shenanigans. In production the frontend lives on
    // Vercel and the BFF on Railway — VITE_BFF_URL points the client at the
    // BFF directly and the BFF emits SameSite=None; Secure cookies.
    proxy: {
      '/api': { target: 'http://localhost:3001', changeOrigin: true },
    },
  },
  build: {
    sourcemap: true,
    chunkSizeWarningLimit: 1200,
  },
})
