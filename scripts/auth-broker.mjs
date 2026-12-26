import crypto from 'node:crypto'
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

export function readGitConfig(key) {
  try {
    return execFileSync('git', ['config', '--get', key], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
  } catch {
    return ''
  }
}

function readLocalGhCliLogin() {
  try {
    const login = execFileSync('gh', ['api', 'user', '-q', '.login'], {
      encoding: 'utf8',
      timeout: 3500,
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
    return login || ''
  } catch {
    return ''
  }
}

function readLocalGhCliToken() {
  try {
    const token = execFileSync('gh', ['auth', 'token'], {
      encoding: 'utf8',
      timeout: 3500,
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
    return token || ''
  } catch {
    return ''
  }
}

function decodeEndUserInternalId(bearerHeader) {
  const raw = String(bearerHeader || '')
    .replace(/^Bearer\s+/i, '')
    .trim()
  if (!raw.startsWith('eut_')) return ''
  const dot = raw.indexOf('.')
  if (dot <= 4) return ''
  try {
    const payloadJson = Buffer.from(raw.slice(4, dot), 'base64url').toString('utf8')
    const claims = JSON.parse(payloadJson)
    if (claims && typeof claims.u === 'string' && claims.u.trim()) {
      return `eu_${claims.u.trim()}`
    }
  } catch {
    // Ignore malformed token body
  }
  return ''
}

async function resolveVerifiedInternalUserId(runtimeBase, bearerHeader) {
  const auth = String(bearerHeader || '').trim()
  if (!auth) {
    const err = new Error('Missing Authorization header')
    err.statusCode = 401
    throw err
  }
  const meRes = await fetch(`${runtimeBase}/me`, {
    headers: { Authorization: auth, Accept: 'application/json' },
  })
  if (!meRes.ok) {
    const err = new Error('Session expired or unauthorized')
    err.statusCode = meRes.status === 401 ? 401 : 403
    throw err
  }
  const meData = await meRes.json().catch(() => ({}))
  const eutCaller = decodeEndUserInternalId(auth)
  if (eutCaller) return eutCaller
  const accountId =
    (typeof meData?.account?.id === 'string' && meData.account.id.trim()) ||
    (typeof meData?.user?.id === 'string' && meData.user.id.trim()) ||
    ''
  if (!accountId) {
    const err = new Error('Unable to resolve caller identity')
    err.statusCode = 403
    throw err
  }
  return accountId
}

export function resolveGatewayApiKey() {
  if (process.env.TIDE_LLM_API_KEY && process.env.TIDE_LLM_API_KEY.trim()) {
    return {
      apiKey: process.env.TIDE_LLM_API_KEY.trim(),
      fromDefaultGatewayFile: false,
    }
  }
  const explicitFile = process.env.TIDE_LLM_API_KEY_FILE
  if (explicitFile && fs.existsSync(explicitFile)) {
    return {
      apiKey: fs.readFileSync(explicitFile, 'utf8').trim(),
      fromDefaultGatewayFile: false,
    }
  }
  const defaultGatewayKey = path.join(os.homedir(), '.config', 'nzela', 'gateway-key')
  if (fs.existsSync(defaultGatewayKey)) {
    return {
      apiKey: fs.readFileSync(defaultGatewayKey, 'utf8').trim(),
      fromDefaultGatewayFile: true,
    }
  }
  return { apiKey: 'pending-gateway-key', fromDefaultGatewayFile: false }
}

export function ensureProjectSecretKey(rootDir, keyName = 'tidecode-local') {
  if (process.env.TIDE_PROJECT_SECRET_KEY && process.env.TIDE_PROJECT_SECRET_KEY.trim()) {
    return process.env.TIDE_PROJECT_SECRET_KEY.trim()
  }
  const dataDir = path.join(rootDir, '.tide-data')
  fs.mkdirSync(dataDir, { recursive: true })
  const cachedKeyFile = path.join(dataDir, 'dev-project-key')
  if (fs.existsSync(cachedKeyFile)) {
    const existing = fs.readFileSync(cachedKeyFile, 'utf8').trim()
    if (existing) return existing
  }
  const tidedBin =
    process.env.TIDED_BIN || path.join(rootDir, '.tide-bin', 'tided')
  const configPath =
    process.env.TIDE_CONFIG || path.join(rootDir, 'runtime.dev.yaml')
  if (!fs.existsSync(tidedBin)) {
    return ''
  }
  const keyOut = execFileSync(
    tidedBin,
    [
      '-config',
      configPath,
      'key',
      'create',
      '--agent',
      'tidecode',
      '--name',
      keyName,
      '--origin',
      'http://localhost:5173',
      '--origin',
      'http://127.0.0.1:5173',
      '--origin',
      'http://localhost:4173',
      '--origin',
      'http://127.0.0.1:4173',
      '--origin',
      'tauri://localhost',
      '--origin',
      'http://tauri.localhost',
      '--origin',
      'https://tauri.localhost',
    ],
    {
      cwd: rootDir,
      env: { ...process.env, TIDE_PROJECT_ROOT: rootDir },
      encoding: 'utf8',
    },
  )
  const minted = keyOut.split(/\r?\n/)[0].trim()
  fs.writeFileSync(cachedKeyFile, `${minted}\n`, { mode: 0o600 })
  return minted
}

export function nzelaAccountBilling() {
  const issuer = (process.env.NZELA_ISSUER_URL || '').trim().replace(/\/+$/, '')
  if (!issuer || process.env.NZELA_BILLING === 'key') return null
  return {
    issuer,
    gatewayUrl: (process.env.NZELA_GATEWAY_URL || 'https://api.nzela.dev').trim().replace(/\/+$/, ''),
    model: process.env.NZELA_MODEL || 'deepseek/deepseek-v4.1-flash',
  }
}

async function keepAccountSession({ runtimeBase, secretKey, userId, session }) {
  const stored = await fetch(
    `${runtimeBase}/users/${encodeURIComponent(userId)}/account-session`,
    {
      method: 'PUT',
      headers: { Authorization: `Bearer ${secretKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(session),
    },
  )
  if (!stored.ok) throw new Error(`TideRT kept no Nzela session (${String(stored.status)})`)
}

function writeNzelaRuntimeConfig(rootDir, baseConfigPath, billing) {
  const base = fs.readFileSync(baseConfigPath, 'utf8')
  const authOff = /\nauth:\n {2}enabled: false\n/
  const workers = /\nworkers:\n {2}embeddings:\n {4}disabled: true\n/
  if (!authOff.test(base) || !workers.test(base)) {
    throw new Error(`${baseConfigPath} no longer has the auth and workers blocks Nzela Code extends for Nzela billing`)
  }
  const q = (v) => JSON.stringify(v)
  const out = base
    .replace(
      workers,
      `\nworkers:\n  embeddings:\n    disabled: true\n  llm:\n    gateway_url: ${q(billing.gatewayUrl)}\n`,
    )
    .replace(
      authOff,
      `\nauth:\n  enabled: false\n  account_gateway_tokens: true\n  refresh_url: ${q(`${billing.issuer}/auth/v1/refresh`)}\n`,
    )
  const dir = path.join(rootDir, '.tide-data')
  fs.mkdirSync(dir, { recursive: true })
  const target = path.join(dir, 'runtime.nzela.yaml')
  fs.writeFileSync(target, out)
  return target
}

export async function ensureTideDaemonRunning(rootDir, options = {}) {
  const supervise = options.supervise !== false
  const readyUrl = (
    process.env.TIDE_RUNTIME_ORIGIN || 'http://127.0.0.1:18920'
  ).replace(/\/+$/, '')

  try {
    const probe = await fetch(`${readyUrl}/readyz`)
    if (probe.ok) {
      return { child: null, reused: true, stop: () => {} }
    }
  } catch {
    // Daemon not yet running; spawn below
  }

  const binDir = path.join(rootDir, '.tide-bin')
  const tidedBin = process.env.TIDED_BIN || path.join(binDir, 'tided')
  const billing = nzelaAccountBilling()
  const baseConfigPath = path.join(rootDir, 'runtime.dev.yaml')
  const configPath =
    process.env.TIDE_CONFIG ||
    (billing ? writeNzelaRuntimeConfig(rootDir, baseConfigPath, billing) : baseConfigPath)
  const { apiKey, fromDefaultGatewayFile } = billing
    ? { apiKey: '', fromDefaultGatewayFile: false }
    : resolveGatewayApiKey()

  const tidedEnv = {
    ...process.env,
    TIDE_PROJECT_ROOT: rootDir,
    PATH: `${binDir}:${process.env.PATH || ''}`,
    TIDE_SANDBOX: process.env.TIDE_SANDBOX || 'off',
    TIDE_EGRESS_GUARD: process.env.TIDE_EGRESS_GUARD || '0',
    TIDE_LLM_MODEL: billing ? billing.model : process.env.TIDE_LLM_MODEL || 'glm-5.3-flash',
    TIDE_LLM_API_KEY: apiKey,
    TIDE_LLM_BASE_URL: billing
      ? ''
      : process.env.TIDE_LLM_BASE_URL ||
        (fromDefaultGatewayFile
          ? 'https://api.nzela.dev/v1'
          : 'http://127.0.0.1:19999/v1'),
  }

  let stopping = false
  let currentChild = null
  let respawnTimer = null
  let backoffMs = 600

  const spawnDaemon = () => {
    const startedAt = Date.now()
    const proc = spawn(tidedBin, ['-config', configPath], {
      cwd: rootDir,
      env: tidedEnv,
      stdio: 'inherit',
    })
    currentChild = proc

    proc.on('exit', (code, sig) => {
      if (currentChild === proc) currentChild = null
      if (stopping || !supervise) return
      const uptimeMs = Date.now() - startedAt
      if (uptimeMs > 10_000) {
        backoffMs = 600
      }
      const delay = backoffMs
      backoffMs = Math.min(8000, Math.round(backoffMs * 1.8))
      console.warn(
        `[tidecode-watchdog] tided exited (code=${String(code)}, signal=${String(sig)}), auto-restarting in ${String(delay)}ms`,
      )
      respawnTimer = setTimeout(() => {
        respawnTimer = null
        if (!stopping) spawnDaemon()
      }, delay)
    })

    return proc
  }

  const stop = () => {
    stopping = true
    if (respawnTimer) {
      clearTimeout(respawnTimer)
      respawnTimer = null
    }
    if (currentChild) {
      try {
        currentChild.kill('SIGTERM')
      } catch {
        // Ignore already exited child
      }
      currentChild = null
    }
  }

  spawnDaemon()

  for (let i = 0; i < 60; i += 1) {
    try {
      const res = await fetch(`${readyUrl}/readyz`)
      if (res.ok) return { child: currentChild, reused: false, stop }
    } catch {
      // Wait for daemon bind
    }
    await new Promise((resolve) => setTimeout(resolve, 200))
  }
  stop()
  throw new Error(`tided did not become ready at ${readyUrl}/readyz`)
}

const MAX_JSON_BODY_BYTES = 2 * 1024 * 1024

function readJsonBody(req, maxBytes = MAX_JSON_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let totalBytes = 0
    let aborted = false
    req.on('data', (chunk) => {
      if (aborted) return
      const buf = Buffer.from(chunk)
      totalBytes += buf.length
      if (totalBytes > maxBytes) {
        aborted = true
        const err = new Error('Payload too large')
        err.statusCode = 413
        reject(err)
        return
      }
      chunks.push(buf)
    })
    req.on('end', () => {
      if (aborted) return
      try {
        const raw = Buffer.concat(chunks).toString('utf8').trim()
        resolve(raw ? JSON.parse(raw) : {})
      } catch (err) {
        reject(err)
      }
    })
    req.on('error', (err) => {
      if (!aborted) reject(err)
    })
  })
}

function resolveRequestOrigin(req) {
  const protoHeader = req.headers['x-forwarded-proto']
  const proto =
    typeof protoHeader === 'string' && protoHeader.trim()
      ? protoHeader.split(',')[0].trim()
      : 'http'
  const host = req.headers['x-forwarded-host'] || req.headers.host || 'localhost:5173'
  return `${proto}://${String(host)}`
}

export async function mintTideUserToken(input) {
  const allowWorkdir = process.env.TIDE_ALLOW_WORKDIR !== '0'
  const userPayload = {
    name: input.name,
    claims: {
      provider: input.provider,
      handle: input.handle,
      ...(input.avatarUrl ? { avatar_url: input.avatarUrl } : {}),
    },
  }
  if (input.email && input.email.includes('@')) {
    userPayload.email = input.email
  }

  await fetch(
    `${input.runtimeBase}/users/${encodeURIComponent(input.userId)}`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${input.secretKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(userPayload),
    },
  ).catch(() => {})

  const tokRes = await fetch(
    `${input.runtimeBase}/users/${encodeURIComponent(input.userId)}/token`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${input.secretKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ ttl: 86400, allow_workdir: allowWorkdir }),
    },
  )
  if (!tokRes.ok) {
    const detail = await tokRes.text()
    throw new Error(`TideRT token mint failed (${String(tokRes.status)}): ${detail}`)
  }
  const minted = await tokRes.json()
  return minted.token
}

const PYTHON_PTY_BRIDGE = `
import base64, fcntl, json, os, pty, signal, struct, subprocess, sys, termios, threading

cwd = sys.argv[1]
shell = sys.argv[2]
cols = max(20, int(sys.argv[3]))
rows = max(5, int(sys.argv[4]))

master_fd, slave_fd = pty.openpty()
fcntl.ioctl(master_fd, termios.TIOCSWINSZ, struct.pack("HHHH", rows, cols, 0, 0))

env = dict(os.environ)
env["TERM"] = "xterm-256color"
env["COLORTERM"] = "truecolor"

proc = subprocess.Popen(
    [shell, "-i"],
    stdin=slave_fd,
    stdout=slave_fd,
    stderr=slave_fd,
    cwd=cwd,
    env=env,
    start_new_session=True,
)
os.close(slave_fd)

out_lock = threading.Lock()
def emit(obj):
    with out_lock:
        sys.stdout.write(json.dumps(obj) + "\\n")
        sys.stdout.flush()

def reader():
    try:
        while True:
            chunk = os.read(master_fd, 8192)
            if not chunk:
                break
            emit({"type": "data", "b64": base64.b64encode(chunk).decode("ascii")})
    except OSError:
        pass
    code = proc.wait()
    emit({"type": "exit", "code": code})
    try:
        os.close(master_fd)
    except OSError:
        pass
    os._exit(0)

threading.Thread(target=reader, daemon=True).start()

for raw in sys.stdin:
    raw = raw.strip()
    if not raw:
        continue
    try:
        msg = json.loads(raw)
    except Exception:
        continue
    kind = msg.get("type")
    if kind == "input":
        data = base64.b64decode(msg.get("b64", ""))
        try:
            os.write(master_fd, data)
        except OSError:
            break
    elif kind == "resize":
        c = max(20, int(msg.get("cols", 80)))
        r = max(5, int(msg.get("rows", 24)))
        try:
            fcntl.ioctl(master_fd, termios.TIOCSWINSZ, struct.pack("HHHH", r, c, 0, 0))
            os.killpg(proc.pid, signal.SIGWINCH)
        except OSError:
            pass
    elif kind == "kill":
        try:
            os.killpg(proc.pid, signal.SIGTERM)
        except OSError:
            pass
        break

try:
    os.killpg(proc.pid, signal.SIGTERM)
except OSError:
    pass
`

const terminalSessions = new Map()
const mcpOAuthLaunches = new Map()

function destroyTerminalSession(id) {
  const session = terminalSessions.get(id)
  if (!session) return
  terminalSessions.delete(id)
  if (session.keepaliveTimer) {
    clearInterval(session.keepaliveTimer)
  }
  try {
    session.proc.stdin.write(`${JSON.stringify({ type: 'kill' })}\n`)
    session.proc.stdin.end()
  } catch {
    // Ignore closed stdin
  }
  try {
    session.proc.kill('SIGTERM')
  } catch {
    // Ignore already exited child
  }
  for (const client of session.clients) {
    try {
      client.end()
    } catch {
      // Ignore closed response
    }
  }
  session.clients.clear()
}

process.once('exit', () => {
  for (const id of [...terminalSessions.keys()]) {
    destroyTerminalSession(id)
  }
})

function isLoopbackAddress(addr) {
  if (!addr) return false
  return (
    addr === '127.0.0.1' ||
    addr === '::1' ||
    addr === '::ffff:127.0.0.1' ||
    addr.startsWith('127.')
  )
}

const nzelaPending = new Map()

function nzelaConfig() {
  const issuer = (process.env.NZELA_ISSUER_URL || '').replace(/\/+$/, '')
  const clientId = process.env.NZELA_CLIENT_ID || 'tidecode'
  return issuer ? { issuer, clientId, clientSecret: process.env.NZELA_CLIENT_SECRET || '' } : null
}

export function createAuthBrokerMiddleware(rootDir) {
  return async function authBrokerMiddleware(req, res, next) {
    const sendJson = (status, body) => {
      if (res.writableEnded) return
      res.statusCode = status
      res.setHeader('Content-Type', 'application/json; charset=utf-8')
      res.end(JSON.stringify(body))
    }

    try {
      const origin = resolveRequestOrigin(req)
      const urlObj = new URL(req.url || '/', origin)
      const pathname = urlObj.pathname
      const runtimeBase = (
        process.env.TIDE_RUNTIME_INTERNAL_URL || 'http://127.0.0.1:18920/v1'
      ).replace(/\/+$/, '')
      let secretKey = ''
      try {
        secretKey = ensureProjectSecretKey(rootDir)
      } catch {
        secretKey = ''
      }

    const redirectWithAuthPayload = (token, user) => {
      const payload = Buffer.from(JSON.stringify({ token, user })).toString('base64url')
      res.statusCode = 302
      res.setHeader('Location', `/#tide_auth=${payload}`)
      res.end()
    }

    if (req.method === 'GET' && pathname === '/providers') {
      const gitName = readGitConfig('user.name') || process.env.USER || 'developer'
      const gitEmail = readGitConfig('user.email')
      const defaultHandle =
        (process.env.USER || gitName)
          .toLowerCase()
          .replaceAll(/[^a-z0-9._-]/g, '') || 'developer'

      sendJson(200, {
        brokerAvailable: Boolean(secretKey),
        defaultIdentity: {
          handle: defaultHandle,
          name: gitName,
          email: gitEmail || undefined,
        },
        providers: {
          github: {
            oauthConfigured: Boolean(
              process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET,
            ),
          },
          gitlab: {
            oauthConfigured: Boolean(
              process.env.GITLAB_CLIENT_ID && process.env.GITLAB_CLIENT_SECRET,
            ),
          },
          google: {
            oauthConfigured: Boolean(
              process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET,
            ),
          },
          nzela: { oauthConfigured: Boolean(nzelaConfig()) },
        },
      })
      return
    }

    if (req.method === 'GET' && pathname === '/nzela/authorize') {
      const cfg = nzelaConfig()
      if (!cfg) {
        sendJson(400, { error: 'NZELA_ISSUER_URL is not configured' })
        return
      }
      const now = Date.now()
      for (const [k, v] of nzelaPending) if (v.expiresAt < now) nzelaPending.delete(k)
      const state = crypto.randomBytes(16).toString('hex')
      const verifier = crypto.randomBytes(32).toString('base64url')
      const challenge = crypto.createHash('sha256').update(verifier).digest('base64url')
      const redirectUri = `${origin}/api/auth/nzela/callback`
      nzelaPending.set(state, { verifier, redirectUri, expiresAt: now + 10 * 60 * 1000 })
      const params = new URLSearchParams({
        client_id: cfg.clientId,
        redirect_uri: redirectUri,
        response_type: 'code',
        scope: 'openid profile email',
        state,
        code_challenge: challenge,
        code_challenge_method: 'S256',
      })
      res.statusCode = 302
      res.setHeader('Location', `${cfg.issuer}/oauth/authorize?${params.toString()}`)
      res.end()
      return
    }

    if (req.method === 'GET' && pathname === '/nzela/callback') {
      const cfg = nzelaConfig()
      const code = urlObj.searchParams.get('code')
      const state = urlObj.searchParams.get('state') || ''
      const pending = nzelaPending.get(state)
      nzelaPending.delete(state)
      if (!cfg || !code || !pending || pending.expiresAt < Date.now() || !secretKey) {
        res.statusCode = 302
        res.setHeader('Location', '/?auth_error=oauth_failed')
        res.end()
        return
      }
      try {
        const form = new URLSearchParams({
          grant_type: 'authorization_code',
          code,
          code_verifier: pending.verifier,
          client_id: cfg.clientId,
          redirect_uri: pending.redirectUri,
        })
        if (cfg.clientSecret) form.set('client_secret', cfg.clientSecret)
        const tokenRes = await fetch(`${cfg.issuer}/oauth/token`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
          body: form.toString(),
        })
        const tokenData = await tokenRes.json()
        if (!tokenRes.ok || !tokenData.access_token) throw new Error('Missing Nzela access_token')
        const infoRes = await fetch(`${cfg.issuer}/oauth/userinfo`, {
          headers: { Authorization: `Bearer ${tokenData.access_token}`, Accept: 'application/json' },
        })
        const info = await infoRes.json()
        if (!infoRes.ok || !info.sub) throw new Error('Missing Nzela subject')
        const userId = `nzela_${String(info.sub).replaceAll(/[^A-Za-z0-9_-]/g, '')}`
        const email = info.email && info.email_verified !== false ? info.email : undefined
        const handle =
          (email ? email.split('@')[0] : String(info.name || 'developer'))
            .toLowerCase()
            .replaceAll(/[^a-z0-9._-]/g, '') || 'developer'
        const name = info.name || handle
        const token = await mintTideUserToken({
          runtimeBase,
          secretKey,
          userId,
          name,
          email,
          provider: 'nzela',
          handle,
          avatarUrl: info.picture || undefined,
        })
        if (tokenData.refresh_token) {
          await keepAccountSession({
            runtimeBase,
            secretKey,
            userId,
            session: { refresh_token: tokenData.refresh_token },
          })
        }
        redirectWithAuthPayload(token, {
          id: userId,
          handle,
          name,
          email,
          provider: 'nzela',
          avatarUrl: info.picture || undefined,
        })
      } catch {
        res.statusCode = 302
        res.setHeader('Location', '/?auth_error=nzela_exchange_failed')
        res.end()
      }
      return
    }

    if (req.method === 'POST' && pathname === '/nzela/sign-out') {
      const bearer = String(req.headers.authorization || '')
      try {
        const meRes = await fetch(`${runtimeBase}/me`, { headers: { Authorization: bearer } })
        if (meRes.status === 401) {
          sendJson(401, { error: 'session_expired' })
          return
        }
        const userId = (await meRes.json())?.user?.id
        if (!meRes.ok || !userId || !secretKey) throw new Error('unknown user')
        const ended = await fetch(`${runtimeBase}/users/${encodeURIComponent(userId)}/sign-out`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${secretKey}` },
        })
        if (!ended.ok) throw new Error(`sign-out refused (${String(ended.status)})`)
        sendJson(200, { signed_out: true })
      } catch {
        sendJson(502, { error: 'sign_out_failed' })
      }
      return
    }

    if (req.method === 'POST' && pathname === '/nzela/key') {
      const billing = nzelaAccountBilling()
      if (!billing || !secretKey) {
        sendJson(503, { error: 'Nzela sign-in is not available' })
        return
      }
      try {
        const body = await readJsonBody(req)
        const apiKey = String(body?.api_key || '').trim()
        if (!apiKey) {
          sendJson(400, { error: 'nzela_key_required' })
          return
        }
        const check = await fetch(`${billing.gatewayUrl}/v1/auth/key`, {
          headers: { Authorization: `Bearer ${apiKey}` },
        })
        if (check.status === 401 || check.status === 403) {
          sendJson(401, { error: 'nzela_key_refused' })
          return
        }
        const owner = (await check.json())?.data
        if (!check.ok || !owner?.user_id) throw new Error('Nzela did not say whose key this is')
        const userId = `nzela_${String(owner.user_id).replaceAll(/[^A-Za-z0-9_-]/g, '')}`
        const email = owner.email || undefined
        const handle =
          (email ? email.split('@')[0] : 'developer').toLowerCase().replaceAll(/[^a-z0-9._-]/g, '') ||
          'developer'
        const token = await mintTideUserToken({
          runtimeBase,
          secretKey,
          userId,
          name: handle,
          email,
          provider: 'nzela',
          handle,
        })
        await keepAccountSession({ runtimeBase, secretKey, userId, session: { api_key: apiKey } })
        sendJson(200, { token, user: { id: userId, handle, name: handle, email, provider: 'nzela' } })
      } catch {
        sendJson(502, { error: 'nzela_unreachable' })
      }
      return
    }

    if (req.method === 'GET' && pathname === '/github/authorize') {
      const clientId = process.env.GITHUB_CLIENT_ID
      if (!clientId) {
        sendJson(400, { error: 'GITHUB_CLIENT_ID is not configured' })
        return
      }
      const redirectUri = `${origin}/api/auth/github/callback`
      const target = `https://github.com/login/oauth/authorize?client_id=${encodeURIComponent(clientId)}&redirect_uri=${encodeURIComponent(redirectUri)}&scope=read:user%20user:email`
      res.statusCode = 302
      res.setHeader('Location', target)
      res.end()
      return
    }

    if (req.method === 'GET' && pathname === '/github/callback') {
      const code = urlObj.searchParams.get('code')
      const clientId = process.env.GITHUB_CLIENT_ID
      const clientSecret = process.env.GITHUB_CLIENT_SECRET
      if (!code || !clientId || !clientSecret || !secretKey) {
        res.statusCode = 302
        res.setHeader('Location', '/?auth_error=oauth_failed')
        res.end()
        return
      }
      try {
        const tokenExchange = await fetch('https://github.com/login/oauth/access_token', {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            client_id: clientId,
            client_secret: clientSecret,
            code,
          }),
        })
        const tokenData = await tokenExchange.json()
        if (!tokenData.access_token) throw new Error('Missing GitHub access_token')
        const ghRes = await fetch('https://api.github.com/user', {
          headers: {
            Authorization: `Bearer ${tokenData.access_token}`,
            Accept: 'application/vnd.github+json',
          },
        })
        const ghUser = await ghRes.json()
        const handle = (ghUser.login || 'developer').toLowerCase()
        const name = ghUser.name || handle
        const token = await mintTideUserToken({
          runtimeBase,
          secretKey,
          userId: handle,
          name,
          email: ghUser.email || undefined,
          provider: 'github',
          handle,
          avatarUrl: ghUser.avatar_url,
        })
        redirectWithAuthPayload(token, {
          id: handle,
          handle,
          name,
          email: ghUser.email || undefined,
          provider: 'github',
          avatarUrl: ghUser.avatar_url,
        })
      } catch {
        res.statusCode = 302
        res.setHeader('Location', '/?auth_error=github_exchange_failed')
        res.end()
      }
      return
    }

    if (req.method === 'GET' && pathname === '/gitlab/authorize') {
      const clientId = process.env.GITLAB_CLIENT_ID
      if (!clientId) {
        sendJson(400, { error: 'GITLAB_CLIENT_ID is not configured' })
        return
      }
      const gitlabBase = (process.env.GITLAB_BASE_URL || 'https://gitlab.com').replace(/\/+$/, '')
      const redirectUri = `${origin}/api/auth/gitlab/callback`
      const target = `${gitlabBase}/oauth/authorize?client_id=${encodeURIComponent(clientId)}&redirect_uri=${encodeURIComponent(redirectUri)}&response_type=code&scope=read_user`
      res.statusCode = 302
      res.setHeader('Location', target)
      res.end()
      return
    }

    if (req.method === 'GET' && pathname === '/gitlab/callback') {
      const code = urlObj.searchParams.get('code')
      const clientId = process.env.GITLAB_CLIENT_ID
      const clientSecret = process.env.GITLAB_CLIENT_SECRET
      const gitlabBase = (process.env.GITLAB_BASE_URL || 'https://gitlab.com').replace(/\/+$/, '')
      if (!code || !clientId || !clientSecret || !secretKey) {
        res.statusCode = 302
        res.setHeader('Location', '/?auth_error=oauth_failed')
        res.end()
        return
      }
      try {
        const redirectUri = `${origin}/api/auth/gitlab/callback`
        const tokenRes = await fetch(`${gitlabBase}/oauth/token`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            client_id: clientId,
            client_secret: clientSecret,
            code,
            grant_type: 'authorization_code',
            redirect_uri: redirectUri,
          }),
        })
        const tokenData = await tokenRes.json()
        if (!tokenData.access_token) throw new Error('Missing GitLab access_token')
        const glRes = await fetch(`${gitlabBase}/api/v4/user`, {
          headers: { Authorization: `Bearer ${tokenData.access_token}` },
        })
        const glUser = await glRes.json()
        const handle = (glUser.username || 'developer').toLowerCase()
        const name = glUser.name || handle
        const token = await mintTideUserToken({
          runtimeBase,
          secretKey,
          userId: handle,
          name,
          email: glUser.email || undefined,
          provider: 'gitlab',
          handle,
          avatarUrl: glUser.avatar_url,
        })
        redirectWithAuthPayload(token, {
          id: handle,
          handle,
          name,
          email: glUser.email || undefined,
          provider: 'gitlab',
          avatarUrl: glUser.avatar_url,
        })
      } catch {
        res.statusCode = 302
        res.setHeader('Location', '/?auth_error=gitlab_exchange_failed')
        res.end()
      }
      return
    }

    if (req.method === 'GET' && pathname === '/google/authorize') {
      const clientId = process.env.GOOGLE_CLIENT_ID
      if (!clientId) {
        sendJson(400, { error: 'GOOGLE_CLIENT_ID is not configured' })
        return
      }
      const redirectUri = `${origin}/api/auth/google/callback`
      const target = `https://accounts.google.com/o/oauth2/v2/auth?client_id=${encodeURIComponent(clientId)}&redirect_uri=${encodeURIComponent(redirectUri)}&response_type=code&scope=${encodeURIComponent('openid email profile')}`
      res.statusCode = 302
      res.setHeader('Location', target)
      res.end()
      return
    }

    if (req.method === 'GET' && pathname === '/google/callback') {
      const code = urlObj.searchParams.get('code')
      const clientId = process.env.GOOGLE_CLIENT_ID
      const clientSecret = process.env.GOOGLE_CLIENT_SECRET
      if (!code || !clientId || !clientSecret || !secretKey) {
        res.statusCode = 302
        res.setHeader('Location', '/?auth_error=oauth_failed')
        res.end()
        return
      }
      try {
        const redirectUri = `${origin}/api/auth/google/callback`
        const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            code,
            client_id: clientId,
            client_secret: clientSecret,
            redirect_uri: redirectUri,
            grant_type: 'authorization_code',
          }).toString(),
        })
        const tokenData = await tokenRes.json()
        if (!tokenData.access_token) throw new Error('Missing Google access_token')
        const gRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
          headers: { Authorization: `Bearer ${tokenData.access_token}` },
        })
        const gUser = await gRes.json()
        const rawHandle = (gUser.email ? String(gUser.email).split('@')[0] : gUser.sub) || 'developer'
        const handle = rawHandle.toLowerCase().replaceAll(/[^a-z0-9._-]/g, '-')
        const name = gUser.name || handle
        const token = await mintTideUserToken({
          runtimeBase,
          secretKey,
          userId: handle,
          name,
          email: gUser.email || undefined,
          provider: 'google',
          handle,
          avatarUrl: gUser.picture,
        })
        redirectWithAuthPayload(token, {
          id: handle,
          handle,
          name,
          email: gUser.email || undefined,
          provider: 'google',
          avatarUrl: gUser.picture,
        })
      } catch {
        res.statusCode = 302
        res.setHeader('Location', '/?auth_error=google_exchange_failed')
        res.end()
      }
      return
    }

    if (req.method === 'POST' && pathname === '/exchange') {
      if (!secretKey) {
        sendJson(503, { error: 'Local project secret key unavailable' })
        return
      }
      try {
        const body = await readJsonBody(req)
        const provider =
          typeof body.provider === 'string' && body.provider.trim()
            ? body.provider.trim().toLowerCase()
            : 'github'
        let handle =
          typeof body.handle === 'string' && body.handle.trim()
            ? body.handle.trim().replace(/^@+/, '')
            : 'developer'
        let name =
          typeof body.name === 'string' && body.name.trim()
            ? body.name.trim()
            : handle
        let email =
          typeof body.email === 'string' && body.email.trim()
            ? body.email.trim()
            : undefined
        let avatarUrl
        const pat =
          typeof body.accessToken === 'string' && body.accessToken.trim()
            ? body.accessToken.trim()
            : ''

        if (pat && provider === 'github') {
          const ghRes = await fetch('https://api.github.com/user', {
            headers: {
              Authorization: `Bearer ${pat}`,
              Accept: 'application/vnd.github+json',
            },
          }).catch(() => null)
          if (ghRes?.ok) {
            const ghUser = await ghRes.json()
            if (ghUser.login) handle = ghUser.login
            if (ghUser.name) name = ghUser.name
            if (ghUser.email) email = ghUser.email
            if (ghUser.avatar_url) avatarUrl = ghUser.avatar_url
          }
        } else if (pat && provider === 'gitlab') {
          const glRes = await fetch('https://gitlab.com/api/v4/user', {
            headers: { Authorization: `Bearer ${pat}` },
          }).catch(() => null)
          if (glRes?.ok) {
            const glUser = await glRes.json()
            if (glUser.username) handle = glUser.username
            if (glUser.name) name = glUser.name
            if (glUser.email) email = glUser.email
            if (glUser.avatar_url) avatarUrl = glUser.avatar_url
          }
        }

        const cleanUserId =
          handle.replaceAll(/[^a-zA-Z0-9._:@+-]/g, '-').slice(0, 64) || 'developer'

        const token = await mintTideUserToken({
          runtimeBase,
          secretKey,
          userId: cleanUserId,
          name,
          email,
          provider,
          handle: cleanUserId,
          avatarUrl,
        })

        sendJson(200, {
          token,
          user: {
            id: cleanUserId,
            handle: cleanUserId,
            name,
            email,
            provider,
            avatarUrl,
          },
        })
      } catch (err) {
        sendJson(500, {
          error: err instanceof Error ? err.message : 'Auth exchange failed',
        })
      }
      return
    }

    if (req.method === 'POST' && pathname === '/sign-out') {
      try {
        const body = await readJsonBody(req)
        const userId = typeof body.userId === 'string' ? body.userId.trim() : ''
        if (secretKey && userId) {
          await fetch(
            `${runtimeBase}/users/${encodeURIComponent(userId)}/sign-out`,
            {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${secretKey}`,
                'Content-Type': 'application/json',
              },
              body: '{}',
            },
          ).catch(() => {})
        }
      } catch {
        // Ignore malformed sign-out body
      }
      sendJson(200, { signedOut: true })
      return
    }

    if (pathname === '/github/cli-status' || pathname === '/github/cli-token') {
      if (!isLoopbackAddress(req.socket?.remoteAddress)) {
        sendJson(403, { error: 'Local GitHub CLI bridge is restricted to loopback' })
        return
      }
      const reqOrigin = req.headers.origin
      if (typeof reqOrigin === 'string' && reqOrigin && reqOrigin !== origin) {
        sendJson(403, { error: 'Cross-origin request rejected' })
        return
      }
      await resolveVerifiedInternalUserId(runtimeBase, req.headers.authorization)

      if (req.method === 'GET' && pathname === '/github/cli-status') {
        const token = readLocalGhCliToken()
        const login = token ? readLocalGhCliLogin() : ''
        sendJson(200, {
          available: Boolean(token),
          login: login || undefined,
        })
        return
      }

      if (req.method === 'POST' && pathname === '/github/cli-token') {
        const token = readLocalGhCliToken()
        if (!token) {
          sendJson(404, { error: 'GitHub CLI (gh) is not authenticated on this machine' })
          return
        }
        const login = readLocalGhCliLogin()
        sendJson(200, { token, login: login || undefined })
        return
      }
    }

    if (pathname.startsWith('/mcp/oauth-launch/')) {
      if (!isLoopbackAddress(req.socket?.remoteAddress)) {
        sendJson(403, { error: 'Loopback only' })
        return
      }
      const nonce = pathname.slice('/mcp/oauth-launch/'.length).trim()
      const entry = mcpOAuthLaunches.get(nonce)
      mcpOAuthLaunches.delete(nonce)
      if (!entry || entry.expiresAt < Date.now()) {
        res.statusCode = 400
        res.setHeader('Content-Type', 'text/plain; charset=utf-8')
        res.end('OAuth launch ticket expired. Start the connection again from Nzela Code.')
        return
      }
      res.statusCode = 302
      if (entry.setCookies.length > 0) {
        res.setHeader('Set-Cookie', entry.setCookies)
      }
      res.setHeader('Location', entry.authUrl)
      res.setHeader('Cache-Control', 'no-store')
      res.end()
      return
    }

    if (pathname === '/mcp' || pathname.startsWith('/mcp/')) {
      if (!isLoopbackAddress(req.socket?.remoteAddress)) {
        sendJson(403, { error: 'Local MCP management is restricted to loopback' })
        return
      }
      const reqOrigin = req.headers.origin
      if (typeof reqOrigin === 'string' && reqOrigin && reqOrigin !== origin) {
        sendJson(403, { error: 'Cross-origin MCP management request rejected' })
        return
      }

      const subPath = pathname.slice('/mcp'.length) || '/'
      const daemonOrigin = runtimeBase.replace(/\/v1$/, '')

      if (req.method === 'POST' && subPath === '/oauth-start') {
        const parsed = await readJsonBody(req)
        const kind = parsed?.kind === 'native' ? 'native' : 'managed'
        const targetId = String(parsed?.targetId || '').replace(/[^a-zA-Z0-9._-]/g, '')
        const agentId = String(parsed?.agentId || 'tidecode').replace(/[^a-zA-Z0-9._-]/g, '') || 'tidecode'
        if (!targetId) {
          sendJson(400, { error: 'Missing targetId' })
          return
        }

        let upstream
        if (kind === 'native') {
          const authHeader = String(req.headers.authorization || '').trim()
          if (!authHeader) {
            sendJson(401, { error: 'Missing Authorization header' })
            return
          }
          upstream = await fetch(
            `${runtimeBase}/agents/${encodeURIComponent(agentId)}/connectors/${encodeURIComponent(targetId)}/connect`,
            {
              method: 'POST',
              headers: {
                Authorization: authHeader,
                Accept: 'application/json',
                'Content-Type': 'application/json',
              },
              body: '{}',
            },
          )
        } else {
          const internalUserId = await resolveVerifiedInternalUserId(
            runtimeBase,
            req.headers.authorization,
          )
          upstream = await fetch(
            `${daemonOrigin}/api/mcp/servers/${encodeURIComponent(targetId)}/connect`,
            {
              method: 'POST',
              headers: {
                Accept: 'application/json',
                'Content-Type': 'application/json',
                'X-User-ID': internalUserId,
              },
              body: '{}',
            },
          )
        }

        const data = await upstream.json().catch(() => ({}))
        if (!upstream.ok) {
          sendJson(upstream.status, data)
          return
        }
        const authUrl =
          (typeof data?.authorize_url === 'string' && data.authorize_url) ||
          (typeof data?.auth_url === 'string' && data.auth_url) ||
          ''
        if (!authUrl) {
          sendJson(200, { ...data, auth_url: '', launch_url: '' })
          return
        }
        const setCookies =
          typeof upstream.headers.getSetCookie === 'function'
            ? upstream.headers.getSetCookie()
            : upstream.headers.get('set-cookie')
              ? [upstream.headers.get('set-cookie')]
              : []
        const nonce = crypto.randomBytes(18).toString('hex')
        const now = Date.now()
        for (const [k, v] of mcpOAuthLaunches.entries()) {
          if (v.expiresAt < now) mcpOAuthLaunches.delete(k)
        }
        mcpOAuthLaunches.set(nonce, {
          authUrl,
          setCookies,
          expiresAt: now + 60_000,
        })
        const portPart = urlObj.port ? `:${urlObj.port}` : ''
        const launchUrl = `${urlObj.protocol}//127.0.0.1${portPart}/api/auth/mcp/oauth-launch/${nonce}`
        sendJson(200, { ...data, auth_url: authUrl, launch_url: launchUrl })
        return
      }

      const internalUserId = await resolveVerifiedInternalUserId(
        runtimeBase,
        req.headers.authorization,
      )

      let targetPath = ''
      if (req.method === 'GET' && subPath.startsWith('/catalog/')) {
        const appId = decodeURIComponent(subPath.slice('/catalog/'.length)).replace(/[^a-zA-Z0-9_-]/g, '') || 'tidecode'
        targetPath = `/api/apps/${encodeURIComponent(appId)}/tools/catalog`
      } else if (
        subPath === '/probe' ||
        subPath === '/servers' ||
        subPath.startsWith('/servers/')
      ) {
        targetPath = `/api/mcp${subPath}`
      } else {
        sendJson(404, { error: 'Unknown MCP broker route' })
        return
      }

      const forwardHeaders = {
        Accept: 'application/json',
        'X-User-ID': internalUserId,
      }
      let forwardBody
      if (req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'DELETE') {
        const parsed = await readJsonBody(req)
        forwardHeaders['Content-Type'] = 'application/json'
        forwardBody = JSON.stringify(parsed)
      }

      const upstream = await fetch(`${daemonOrigin}${targetPath}${urlObj.search || ''}`, {
        method: req.method,
        headers: forwardHeaders,
        body: forwardBody,
      })
      const text = await upstream.text()
      res.statusCode = upstream.status
      res.setHeader(
        'Content-Type',
        upstream.headers.get('content-type') || 'application/json; charset=utf-8',
      )
      res.end(text)
      return
    }

    if (pathname === '/terminal' || pathname.startsWith('/terminal/')) {
      if (!isLoopbackAddress(req.socket?.remoteAddress)) {
        sendJson(403, { error: 'Integrated terminal is restricted to local loopback' })
        return
      }
      const reqOrigin = req.headers.origin
      if (typeof reqOrigin === 'string' && reqOrigin && reqOrigin !== origin) {
        sendJson(403, { error: 'Cross-origin terminal request rejected' })
        return
      }

      if (req.method === 'POST' && pathname === '/terminal') {
        try {
          const body = await readJsonBody(req)
          const requestedCwd =
            typeof body.cwd === 'string' && body.cwd.trim() ? body.cwd.trim() : ''
          const fallbackCwd =
            process.env.TIDE_DEFAULT_WORKDIR || os.homedir() || rootDir
          const resolvedCwd =
            requestedCwd &&
            fs.existsSync(requestedCwd) &&
            fs.statSync(requestedCwd).isDirectory()
              ? requestedCwd
              : fs.existsSync(fallbackCwd)
                ? fallbackCwd
                : rootDir
          const cols =
            typeof body.cols === 'number' && Number.isFinite(body.cols)
              ? Math.max(20, Math.min(400, Math.floor(body.cols)))
              : 100
          const rows =
            typeof body.rows === 'number' && Number.isFinite(body.rows)
              ? Math.max(5, Math.min(200, Math.floor(body.rows)))
              : 24
          const candidateShell = process.env.SHELL || '/bin/bash'
          const shell = fs.existsSync(candidateShell) ? candidateShell : '/bin/sh'

          if (terminalSessions.size >= 12) {
            let victimKey = ''
            for (const [k, s] of terminalSessions.entries()) {
              if (s.exited) {
                victimKey = k
                break
              }
            }
            if (!victimKey) {
              victimKey = terminalSessions.keys().next().value || ''
            }
            if (victimKey) destroyTerminalSession(victimKey)
          }

          const id = `pty_${crypto.randomBytes(8).toString('hex')}`
          const proc = spawn(
            'python3',
            ['-u', '-c', PYTHON_PTY_BRIDGE, resolvedCwd, shell, String(cols), String(rows)],
            {
              cwd: resolvedCwd,
              stdio: ['pipe', 'pipe', 'pipe'],
            },
          )

          const session = {
            id,
            cwd: resolvedCwd,
            shell: path.basename(shell),
            proc,
            history: [],
            historyBytes: 0,
            clients: new Set(),
            exited: false,
            exitCode: null,
            keepaliveTimer: null,
          }

          session.keepaliveTimer = setInterval(() => {
            for (const client of session.clients) {
              try {
                client.write(': keepalive\n\n')
              } catch {
                session.clients.delete(client)
              }
            }
          }, 15_000)

          let stdoutBuf = ''
          proc.stdout.setEncoding('utf8')
          proc.stdout.on('data', (chunk) => {
            stdoutBuf += chunk
            let nl = stdoutBuf.indexOf('\n')
            while (nl !== -1) {
              const line = stdoutBuf.slice(0, nl).trim()
              stdoutBuf = stdoutBuf.slice(nl + 1)
              nl = stdoutBuf.indexOf('\n')
              if (!line) continue
              try {
                const evt = JSON.parse(line)
                if (evt.type === 'data' && typeof evt.b64 === 'string') {
                  session.history.push(evt.b64)
                  session.historyBytes += evt.b64.length
                  while (session.historyBytes > 96_000 && session.history.length > 1) {
                    const dropped = session.history.shift()
                    session.historyBytes -= dropped ? dropped.length : 0
                  }
                } else if (evt.type === 'exit') {
                  session.exited = true
                  session.exitCode = typeof evt.code === 'number' ? evt.code : 0
                }
                const payload = `data: ${JSON.stringify(evt)}\n\n`
                for (const client of session.clients) {
                  try {
                    client.write(payload)
                  } catch {
                    session.clients.delete(client)
                  }
                }
              } catch {
                // Ignore non-JSON line
              }
            }
          })

          proc.on('exit', (code) => {
            if (!session.exited) {
              session.exited = true
              session.exitCode = typeof code === 'number' ? code : 0
              const payload = `data: ${JSON.stringify({ type: 'exit', code: session.exitCode })}\n\n`
              for (const client of session.clients) {
                try {
                  client.write(payload)
                } catch {
                  // Ignore closed client
                }
              }
            }
            if (session.keepaliveTimer) {
              clearInterval(session.keepaliveTimer)
              session.keepaliveTimer = null
            }
            const gcTimer = setTimeout(() => {
              if (terminalSessions.get(id) === session) {
                destroyTerminalSession(id)
              }
            }, 5 * 60_000)
            if (typeof gcTimer.unref === 'function') gcTimer.unref()
          })

          terminalSessions.set(id, session)
          sendJson(200, { id, cwd: resolvedCwd, shell: session.shell })
        } catch (err) {
          sendJson(500, {
            error: err instanceof Error ? err.message : 'Failed to spawn PTY terminal',
          })
        }
        return
      }

      if (req.method === 'GET' && pathname === '/terminal/status') {
        const id = urlObj.searchParams.get('id') || ''
        const session = terminalSessions.get(id)
        if (!session) {
          sendJson(404, { active: false })
          return
        }
        sendJson(200, {
          active: !session.exited,
          exited: Boolean(session.exited),
          exitCode: session.exitCode ?? null,
        })
        return
      }

      if (req.method === 'GET' && pathname === '/terminal/stream') {
        const id = urlObj.searchParams.get('id') || ''
        const session = terminalSessions.get(id)
        if (!session) {
          sendJson(404, { error: 'Terminal session not found' })
          return
        }
        res.statusCode = 200
        res.setHeader('Content-Type', 'text/event-stream; charset=utf-8')
        res.setHeader('Cache-Control', 'no-cache, no-transform')
        res.setHeader('Connection', 'keep-alive')
        res.setHeader('X-Accel-Buffering', 'no')
        if (typeof res.flushHeaders === 'function') {
          res.flushHeaders()
        }
        for (const b64 of session.history) {
          res.write(`data: ${JSON.stringify({ type: 'data', b64 })}\n\n`)
        }
        if (session.exited) {
          res.write(
            `data: ${JSON.stringify({ type: 'exit', code: session.exitCode ?? 0 })}\n\n`,
          )
          res.end()
          return
        }
        session.clients.add(res)
        req.on('close', () => {
          session.clients.delete(res)
        })
        return
      }

      if (req.method === 'POST' && pathname === '/terminal/input') {
        try {
          const body = await readJsonBody(req)
          const id = typeof body.id === 'string' ? body.id : ''
          const b64 = typeof body.b64 === 'string' ? body.b64 : ''
          const session = terminalSessions.get(id)
          if (!session || session.exited) {
            sendJson(404, { error: 'Terminal session not active' })
            return
          }
          if (b64) {
            session.proc.stdin.write(`${JSON.stringify({ type: 'input', b64 })}\n`)
          }
          sendJson(200, { ok: true })
        } catch (err) {
          const status = err && typeof err.statusCode === 'number' ? err.statusCode : 500
          sendJson(status, {
            error: err instanceof Error ? err.message : 'Terminal input failed',
          })
        }
        return
      }

      if (req.method === 'POST' && pathname === '/terminal/resize') {
        try {
          const body = await readJsonBody(req)
          const id = typeof body.id === 'string' ? body.id : ''
          const session = terminalSessions.get(id)
          if (!session || session.exited) {
            sendJson(404, { error: 'Terminal session not active' })
            return
          }
          const cols =
            typeof body.cols === 'number' && Number.isFinite(body.cols)
              ? Math.max(20, Math.min(400, Math.floor(body.cols)))
              : 100
          const rows =
            typeof body.rows === 'number' && Number.isFinite(body.rows)
              ? Math.max(5, Math.min(200, Math.floor(body.rows)))
              : 24
          session.proc.stdin.write(
            `${JSON.stringify({ type: 'resize', cols, rows })}\n`,
          )
          sendJson(200, { ok: true })
        } catch {
          sendJson(500, { error: 'Terminal resize failed' })
        }
        return
      }

      if (req.method === 'DELETE' && pathname === '/terminal') {
        const id = urlObj.searchParams.get('id') || ''
        if (id) destroyTerminalSession(id)
        sendJson(200, { ok: true })
        return
      }
    }

    if (typeof next === 'function') {
      next()
      return
    }
    sendJson(404, { error: 'Not found' })
    } catch (err) {
      const status = err && typeof err.statusCode === 'number' ? err.statusCode : 500
      sendJson(status, {
        error: err instanceof Error ? err.message : 'Internal broker error',
      })
    }
  }
}
