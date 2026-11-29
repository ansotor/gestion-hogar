import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

// En desarrollo (npm run dev) las llamadas a /api se reenvían a PostgREST.
// En producción las reenvía nginx (ver nginx.conf) o Tailscale.
const API_LOCAL = process.env.API_LOCAL || 'http://localhost:3000'
const ARCHIVOS_LOCAL = process.env.ARCHIVOS_LOCAL || 'http://localhost:8090'

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icono.svg', 'icono-180.png'],
      manifest: {
        name: 'Gestión Hogar',
        short_name: 'Hogar',
        description: 'Documentos, inventario y gastos de casa.',
        lang: 'es',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#fafaf9',
        theme_color: '#0f766e',
        icons: [
          { src: '/icono-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icono-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icono-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Los datos nunca se guardan en caché: siempre se piden a la API.
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api/, /^\/archivos/],
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
      },
    }),
  ],
  server: {
    host: true,
    proxy: {
      '/api': { target: API_LOCAL, changeOrigin: true, rewrite: (p) => p.replace(/^\/api/, '') },
      '/archivos': { target: ARCHIVOS_LOCAL, changeOrigin: true },
    },
  },
})
