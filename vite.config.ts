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
      workbox: {
        globPatterns: ['**/*.{js,mjs,css,html,svg,png,woff2}'],
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/cdn\.jsdelivr\.net\/npm\/tesseract\.js@6\.0\.1\/dist\//,
            handler: 'CacheFirst',
            options: {
              cacheName: 'sabisee-ocr-worker',
              cacheableResponse: { statuses: [0, 200] },
              expiration: { maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 }
            }
          },
          {
            urlPattern: /^https:\/\/cdn\.jsdelivr\.net\/npm\/tesseract\.js-core@/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'sabisee-ocr-core',
              cacheableResponse: { statuses: [0, 200] },
              expiration: { maxEntries: 20, maxAgeSeconds: 60 * 60 * 24 * 365 }
            }
          },
          {
            urlPattern: /\/assets\/.*\\.(?:wasm|mjs)$/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'sabisee-onnx-runtime-assets',
              cacheableResponse: { statuses: [0, 200] },
              expiration: { maxEntries: 8, maxAgeSeconds: 60 * 60 * 24 * 180 }
            }
          },
          {
            urlPattern: 'https://huggingface.co/onnxmodelzoo/ssd_mobilenet_v1_12-int8/resolve/main/ssd_mobilenet_v1_12-int8.onnx',
            handler: 'CacheFirst',
            options: {
              cacheName: 'sabisee-onnx-vision-model',
              cacheableResponse: { statuses: [0, 200] },
              expiration: { maxEntries: 1, maxAgeSeconds: 60 * 60 * 24 * 180 }
            }
          },
          {
            urlPattern: /^https:\/\/storage\.googleapis\.com\/tfjs-models\/savedmodel\//,
            handler: 'CacheFirst',
            options: {
              cacheName: 'sabisee-vision-model',
              cacheableResponse: { statuses: [0, 200] },
              expiration: { maxEntries: 12, maxAgeSeconds: 60 * 60 * 24 * 90 }
            }
          },
          {
            urlPattern: /^https:\/\/tessdata\.projectnaptha\.com\//,
            handler: 'CacheFirst',
            options: {
              cacheName: 'sabisee-ocr-language',
              cacheableResponse: { statuses: [0, 200] },
              expiration: { maxEntries: 5, maxAgeSeconds: 60 * 60 * 24 * 365 }
            }
          }
        ]
      }
    })
  ]
})