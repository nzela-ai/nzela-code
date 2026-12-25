import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { pipeline, Readable } from 'node:stream'
import { fileURLToPath } from 'node:url'
import zlib from 'node:zlib'

import {
  createAuthBrokerMiddleware,
  ensureProjectSecretKey,
  ensureTideDaemonRunning,
} from './auth-broker.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, '..')
const distDir = path.join(root, 'dist')
const indexHtmlPath = path.join(distDir, 'index.html')

if (!fs.existsSync(indexHtmlPath)) {
  console.error('Production bundle dist/index.html not found. Run `bun run build` first.')
  process.exit(1)
}

const secretKey = ensureProjectSecretKey(root, 'tidecode-prod')
process.env.TIDE_PROJECT_SECRET_KEY = secretKey
process.env.TIDE_RUNTIME_INTERNAL_URL =
  process.env.TIDE_RUNTIME_INTERNAL_URL || 'http://127.0.0.1:18920/v1'

const { stop: stopDaemon } = await ensureTideDaemonRunning(root, { supervise: true })
const authBroker = createAuthBrokerMiddleware(root)

const MIME_BY_EXT = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
}

const COMPRESSIBLE_EXTS = new Set([
  '.html',
  '.js',
  '.mjs',
  '.css',
  '.json',
  '.svg',
  '.webmanifest',
])

const MAX_PROXY_BODY_BYTES = 50 * 1024 * 1024

async function proxyTideRuntime(req, res) {
  const upstreamBase = (
    process.env.TIDE_RUNTIME_INTERNAL_URL || 'http://127.0.0.1:18920/v1'
  ).replace(/\/+$/, '')
  const subPath = (req.url || '/').replace(/^\/api\/tide/, '') || '/'
  const targetUrl = `${upstreamBase}${subPath.startsWith('/') ? subPath : `/${subPath}`}`

  const headers = {}
  for (const [key, val] of Object.entries(req.headers)) {
    if (!val || key === 'host' || key === 'connection' || key === 'content-length') {
      continue
    }
    headers[key] = Array.isArray(val) ? val.join(', ') : val
  }

  const hasBody = req.method !== 'GET' && req.method !== 'HEAD'
  const chunks = []
  let totalBytes = 0
  if (hasBody) {
    for await (const chunk of req) {
      const buf = Buffer.from(chunk)
      totalBytes += buf.length
      if (totalBytes > MAX_PROXY_BODY_BYTES) {
        res.statusCode = 413
        res.setHeader('Content-Type', 'application/json; charset=utf-8')
        res.end(
          JSON.stringify({
            error: { code: 'payload_too_large', message: 'Upload exceeds 50 MB limit' },
          }),
        )
        return
      }
      chunks.push(buf)
    }
  }

  const abortController = new AbortController()
  const onClientClose = () => {
    if (!res.writableEnded) {
      abortController.abort()
    }
  }
  res.on('close', onClientClose)

  let upstream
  try {
    upstream = await fetch(targetUrl, {
      method: req.method || 'GET',
      headers,
      body: hasBody && chunks.length > 0 ? Buffer.concat(chunks) : undefined,
      signal: abortController.signal,
    })
  } catch (err) {
    res.off('close', onClientClose)
    if (abortController.signal.aborted || res.writableEnded) return
    res.statusCode = 502
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.end(
      JSON.stringify({
        error: {
          code: 'daemon_unreachable',
          message:
            err instanceof Error
              ? `TideRT daemon unreachable (${err.message})`
              : 'TideRT daemon unreachable',
        },
      }),
    )
    return
  }

  res.statusCode = upstream.status
  upstream.headers.forEach((value, name) => {
    const lower = name.toLowerCase()
    if (
      lower === 'content-encoding' ||
      lower === 'transfer-encoding' ||
      lower === 'content-length'
    ) {
      return
    }
    res.setHeader(name, value)
  })
  res.flushHeaders()

  if (!upstream.body) {
    res.off('close', onClientClose)
    res.end()
    return
  }

  const nodeStream = Readable.fromWeb(upstream.body)
  pipeline(nodeStream, res, () => {
    res.off('close', onClientClose)
  })
}

const port = Number.parseInt(process.env.TIDE_STUDIO_PORT || '4173', 10)
const host = process.env.TIDE_STUDIO_HOST || '127.0.0.1'

const server = http.createServer(async (req, res) => {
  try {
    const rawUrl = req.url || '/'
    if (rawUrl === '/api/auth' || rawUrl.startsWith('/api/auth/')) {
      req.url = rawUrl.slice('/api/auth'.length) || '/'
      await authBroker(req, res)
      return
    }

    if (rawUrl === '/api/tide' || rawUrl.startsWith('/api/tide/')) {
      await proxyTideRuntime(req, res)
      return
    }

    const parsed = new URL(rawUrl, `http://${host}:${String(port)}`)
    const decodedPath = decodeURIComponent(parsed.pathname)
    const candidate = path.resolve(distDir, `.${decodedPath}`)
    if (!candidate.startsWith(distDir)) {
      res.statusCode = 403
      res.end('Forbidden')
      return
    }

    let targetFile = candidate
    if (fs.existsSync(targetFile) && fs.statSync(targetFile).isDirectory()) {
      targetFile = path.join(targetFile, 'index.html')
    }
    if (!fs.existsSync(targetFile) || !fs.statSync(targetFile).isFile()) {
      targetFile = indexHtmlPath
    }

    const ext = path.extname(targetFile).toLowerCase()
    res.statusCode = 200
    res.setHeader('Content-Type', MIME_BY_EXT[ext] || 'application/octet-stream')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    if (decodedPath.startsWith('/assets/')) {
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
    } else {
      res.setHeader('Cache-Control', 'no-cache')
    }

    const acceptEncoding = String(req.headers['accept-encoding'] || '')
    const canGzip = COMPRESSIBLE_EXTS.has(ext) && /\bgzip\b/i.test(acceptEncoding)
    const fileStream = fs.createReadStream(targetFile)

    if (canGzip) {
      res.setHeader('Content-Encoding', 'gzip')
      res.setHeader('Vary', 'Accept-Encoding')
      pipeline(fileStream, zlib.createGzip({ level: 6 }), res, () => {})
    } else {
      pipeline(fileStream, res, () => {})
    }
  } catch (err) {
    if (!res.headersSent) {
      res.statusCode = 500
      res.setHeader('Content-Type', 'application/json; charset=utf-8')
      res.end(
        JSON.stringify({
          error: err instanceof Error ? err.message : 'Internal server error',
        }),
      )
    } else if (!res.writableEnded) {
      res.end()
    }
  }
})

server.listen(port, host, () => {
  console.log('\n==================================================')
  console.log(`Nzela Code: http://${host}:${String(port)}`)
  console.log(`TideRT /v1 daemon:          ${process.env.TIDE_RUNTIME_INTERNAL_URL}`)
  console.log('==================================================\n')
})

const shutdown = () => {
  server.close()
  stopDaemon()
  process.exit(0)
}
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
