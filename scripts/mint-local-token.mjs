import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, '..')
const tidedBin =
  process.env.TIDED_BIN || path.join(root, '.tide-bin', 'tided')
const configPath =
  process.env.TIDE_CONFIG || path.join(root, 'runtime.dev.yaml')
const runtimeUrl = (
  process.env.TIDE_RUNTIME_URL || 'http://127.0.0.1:18920'
).replace(/\/$/, '')
const userId = process.env.TIDE_USER || 'local-dev'

let secretKey = process.env.TIDE_API_KEY || ''
if (!secretKey) {
  const out = execFileSync(
    tidedBin,
    ['-config', configPath, 'key', 'create', '--agent', 'tidecode', '--name', 'tidecode-local'],
    {
      cwd: root,
      env: { ...process.env, TIDE_PROJECT_ROOT: root },
      encoding: 'utf8',
    },
  )
  secretKey = out.split(/\r?\n/)[0].trim()
}

const res = await fetch(
  `${runtimeUrl}/v1/users/${encodeURIComponent(userId)}/token`,
  {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${secretKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      ttl: 86400,
      allow_workdir: true,
    }),
  },
)

if (!res.ok) {
  console.error(`Failed to mint client token (${res.status}): ${await res.text()}`)
  process.exit(1)
}

const minted = await res.json()
console.log(JSON.stringify({ runtimeUrl: `${runtimeUrl}/v1`, token: minted.token, expires_at: minted.expires_at }, null, 2))
