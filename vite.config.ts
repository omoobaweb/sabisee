import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['sabisee-mark.svg'],
      manifest: {
        name: 'SabiSee AI Reader',
        short_name: 'SabiSee',
        description: 'Accessible voice-first reading assistant',
        theme_color: '#08152f',
        background_color: '#08152f',
        display: 'standalone',
        start_url: '/',
        icons: [{ src: '/sabisee-mark.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' }]
      },
      workbox: { globPatterns: ['**/*.{js,css,html,svg,png,woff2}'] }
    })
  ]
})