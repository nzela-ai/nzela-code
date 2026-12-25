import path from 'node:path'
import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

// @ts-expect-error -- standalone zero-dependency ESM broker shared with start-prod.mjs
import { createAuthBrokerMiddleware } from './scripts/auth-broker.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const host = process.env.TAURI_DEV_HOST

function tideAuthBrokerPlugin(): Plugin {
  const middleware = createAuthBrokerMiddleware(__dirname)
  return {
    name: 'tidecode-auth-broker',
    configureServer(server) {
      server.middlewares.use('/api/auth', middleware)
    },
    configurePreviewServer(server) {
      server.middlewares.use('/api/auth', middleware)
    },
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), tideAuthBrokerPlugin()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  clearScreen: false,
  server: {
    port: 5173,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: 'ws',
          host,
          port: 1421,
        }
      : undefined,
    watch: {
      ignored: ['**/src-tauri/**', '**/.tide-data/**', '**/.tide-bin/**'],
    },
  },
  envPrefix: ['VITE_', 'TAURI_ENV_*'],
  build: {
    target:
      process.env.TAURI_ENV_PLATFORM === 'windows' ? 'chrome105' : 'safari15',
    minify: !process.env.TAURI_ENV_DEBUG ? 'esbuild' : false,
    sourcemap: Boolean(process.env.TAURI_ENV_DEBUG),
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined
          if (
            id.includes('/node_modules/react/') ||
            id.includes('/node_modules/react-dom/') ||
            id.includes('/node_modules/scheduler/') ||
            id.includes('/node_modules/@base-ui/')
          ) {
            return 'vendor-ui'
          }
          if (
            id.includes('/node_modules/motion/') ||
            id.includes('/node_modules/framer-motion/') ||
            id.includes('/node_modules/motion-dom/') ||
            id.includes('/node_modules/motion-utils/')
          ) {
            return 'vendor-motion'
          }
          if (id.includes('/node_modules/@codemirror/')) {
            return 'vendor-codemirror'
          }
          if (id.includes('/node_modules/@xterm/')) {
            return 'vendor-xterm'
          }
          if (id.includes('/node_modules/@lezer/')) {
            return 'vendor-syntax'
          }
          if (id.includes('/node_modules/lucide-react/')) {
            return 'vendor-icons'
          }
          return undefined
        },
      },
    },
  },
})
