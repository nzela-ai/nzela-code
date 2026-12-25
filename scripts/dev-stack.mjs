import { spawn } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  ensureProjectSecretKey,
  ensureTideDaemonRunning,
} from './auth-broker.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, '..')

const secretKey = ensureProjectSecretKey(root, 'tidecode-dev')
const { stop: stopDaemon } = await ensureTideDaemonRunning(root, { supervise: true })

const viteBin = path.join(root, 'node_modules', '.bin', 'vite')
const vite = spawn(viteBin, ['--port', '5173'], {
  cwd: root,
  env: {
    ...process.env,
    TIDE_RUNTIME_INTERNAL_URL: 'http://127.0.0.1:18920/v1',
    TIDE_PROJECT_SECRET_KEY: secretKey,
    VITE_TIDE_BASE_URL: 'http://127.0.0.1:18920/v1',
    VITE_TIDE_AGENT: 'tidecode',
    VITE_TIDE_WORKDIR: process.env.TIDE_DEFAULT_WORKDIR || root,
  },
  stdio: 'inherit',
})

console.log('\n==================================================')
console.log('Nzela Code ready at: http://localhost:5173')
console.log('TideRT /v1 daemon ready at: http://127.0.0.1:18920/v1')
console.log('==================================================\n')

const shutdown = () => {
  vite.kill('SIGTERM')
  stopDaemon()
  process.exit(0)
}
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
