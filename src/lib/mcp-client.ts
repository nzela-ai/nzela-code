import { isTauriDesktop } from '@/lib/platform'

export type ManagedMcpServer = {
  id: string
  user_id: string
  server_id: string
  display_name: string
  source: string
  transport: string
  command?: string
  args?: string[]
  url?: string
  env?: Record<string, string>
  secret_keys: string[]
  auth_type?: string
  package?: string
  created_at: string
  updated_at: string
}

export type McpToolInfo = {
  name: string
  description?: string
}

export type McpProbeResult = {
  ok: boolean
  tool_count: number
  tool_names: string[]
  tools?: McpToolInfo[]
  error?: string
}

export type McpInstallPayload = {
  server_id: string
  display_name: string
  transport: 'streamable_http' | 'sse' | 'stdio'
  url?: string
  command?: string
  args?: string[]
  env?: Record<string, string>
  secrets?: Record<string, string>
  auth_type?: 'oauth2' | ''
}

export type McpCatalogCategory = 'code' | 'productivity' | 'cloud' | 'data' | 'docs'

export type McpCatalogPreset = {
  id: string
  name: string
  category: McpCatalogCategory
  descFr: string
  descEn: string
  transport: 'streamable_http' | 'sse' | 'stdio'
  url?: string
  command?: string
  args?: string[]
  /** Backed natively by `/v1/agents/{agent}/connectors` in `app.yaml`. */
  nativeConnector?: boolean
  supportsOAuth?: boolean
  supportsLocalGhCli?: boolean
  secretMode?: 'bearer_header' | 'env_var' | 'arg_append'
  secretKey?: string
  secretLabelFr?: string
  secretLabelEn?: string
  secretPlaceholder?: string
}

export type LocalGithubCliStatus = {
  available: boolean
  login?: string
}

export const MCP_CATALOG_PRESETS: McpCatalogPreset[] = [
  {
    id: 'linear',
    name: 'Linear',
    category: 'productivity',
    descFr: 'Tickets, projets, cycles, PRs et roadmap via le serveur MCP officiel Linear.',
    descEn: 'Issues, projects, cycles, PRs, and roadmap via the official Linear MCP server.',
    transport: 'streamable_http',
    url: 'https://mcp.linear.app/mcp',
    nativeConnector: true,
    supportsOAuth: true,
    secretMode: 'bearer_header',
    secretKey: 'Authorization',
    secretLabelFr: 'Clé API Linear (optionnel si hors OAuth)',
    secretLabelEn: 'Linear API key (optional fallback)',
    secretPlaceholder: 'lin_api_...',
  },
  {
    id: 'github',
    name: 'GitHub',
    category: 'code',
    descFr: 'Dépôts, Pull Requests, Issues, Actions, branches et push Git directement depuis Nzela Code.',
    descEn: 'Repositories, Pull Requests, Issues, Actions, branches, and Git push from Nzela Code.',
    transport: 'streamable_http',
    url: 'https://api.githubcopilot.com/mcp/',
    nativeConnector: true,
    supportsLocalGhCli: true,
    secretMode: 'bearer_header',
    secretKey: 'Authorization',
    secretLabelFr: 'GitHub Personal Access Token',
    secretLabelEn: 'GitHub Personal Access Token',
    secretPlaceholder: 'ghp_... / github_pat_...',
  },
  {
    id: 'gmail',
    name: 'Gmail (Google)',
    category: 'productivity',
    descFr: 'Lecture, recherche, brouillons et envoi d e-mails Gmail via OAuth Google local.',
    descEn: 'Read, search, draft, and send Gmail messages via local Google OAuth.',
    transport: 'stdio',
    command: 'npx',
    args: ['-y', '@gongrzhe/server-gmail-autoauth-mcp'],
  },
  {
    id: 'gdrive',
    name: 'Google Drive & Docs',
    category: 'productivity',
    descFr: 'Recherche et lecture de fichiers Google Drive, Google Docs et feuilles Sheets.',
    descEn: 'Search and read Google Drive files, Google Docs, and Google Sheets.',
    transport: 'stdio',
    command: 'npx',
    args: ['-y', '@modelcontextprotocol/server-gdrive'],
  },
  {
    id: 'slack',
    name: 'Slack',
    category: 'productivity',
    descFr: 'Lecture des canaux, recherche de messages, fils de discussion et notifications Slack.',
    descEn: 'Read channels, search messages, inspect threads, and post Slack updates.',
    transport: 'stdio',
    command: 'npx',
    args: ['-y', '@modelcontextprotocol/server-slack'],
    secretMode: 'env_var',
    secretKey: 'SLACK_BOT_TOKEN',
    secretLabelFr: 'Slack Bot Token (xoxb-...)',
    secretLabelEn: 'Slack Bot Token (xoxb-...)',
    secretPlaceholder: 'xoxb-...',
  },
  {
    id: 'atlassian',
    name: 'Atlassian (Jira & Confluence)',
    category: 'productivity',
    descFr: 'Tickets Jira, sprints, tableaux Agile et pages documentaires Confluence en OAuth 1-clic.',
    descEn: 'Jira issues, sprints, boards, and Confluence pages via 1-click OAuth.',
    transport: 'sse',
    url: 'https://mcp.atlassian.com/v1/sse',
    supportsOAuth: true,
  },
  {
    id: 'stripe',
    name: 'Stripe',
    category: 'cloud',
    descFr: 'Clients, paiements, abonnements, factures, webhooks et remboursements Stripe.',
    descEn: 'Stripe customers, payments, subscriptions, invoices, webhooks, and refunds.',
    transport: 'streamable_http',
    url: 'https://mcp.stripe.com',
    supportsOAuth: true,
    secretMode: 'bearer_header',
    secretKey: 'Authorization',
    secretLabelFr: 'Clé secrète Stripe (sk_test_... / rk_...)',
    secretLabelEn: 'Stripe secret or restricted key (sk_test_... / rk_...)',
    secretPlaceholder: 'sk_test_... / rk_live_...',
  },
  {
    id: 'supabase',
    name: 'Supabase',
    category: 'data',
    descFr: 'Schémas Postgres, migrations, Edge Functions, logs et projets Supabase.',
    descEn: 'Postgres schemas, migrations, Edge Functions, logs, and Supabase projects.',
    transport: 'streamable_http',
    url: 'https://mcp.supabase.com/mcp',
    nativeConnector: true,
    supportsOAuth: true,
    secretMode: 'bearer_header',
    secretKey: 'Authorization',
    secretLabelFr: 'Supabase Personal Access Token (sbp_...)',
    secretLabelEn: 'Supabase Personal Access Token (sbp_...)',
    secretPlaceholder: 'sbp_...',
  },
  {
    id: 'cloudflare',
    name: 'Cloudflare',
    category: 'cloud',
    descFr: 'Workers, KV, D1, R2, DNS, queues et observabilité Cloudflare.',
    descEn: 'Cloudflare Workers, KV, D1, R2, DNS, queues, and observability.',
    transport: 'streamable_http',
    url: 'https://bindings.mcp.cloudflare.com/mcp',
    nativeConnector: true,
    supportsOAuth: true,
  },
  {
    id: 'vercel',
    name: 'Vercel',
    category: 'cloud',
    descFr: 'Projets, déploiements preview/production, variables d environnement et logs Vercel.',
    descEn: 'Vercel projects, preview/production deployments, env vars, and build logs.',
    transport: 'streamable_http',
    url: 'https://mcp.vercel.com',
    supportsOAuth: true,
  },
  {
    id: 'notion',
    name: 'Notion',
    category: 'docs',
    descFr: 'Spécifications produit, pages, bases de données et notes Notion.',
    descEn: 'Product specs, pages, databases, and Notion workspace notes.',
    transport: 'streamable_http',
    url: 'https://mcp.notion.com/mcp',
    nativeConnector: true,
    supportsOAuth: true,
  },
  {
    id: 'sentry',
    name: 'Sentry',
    category: 'cloud',
    descFr: 'Stacktraces de production, erreurs récentes, releases et événements Sentry.',
    descEn: 'Production stacktraces, recent issues, releases, and Sentry events.',
    transport: 'streamable_http',
    url: 'https://mcp.sentry.dev/mcp',
    nativeConnector: true,
    supportsOAuth: true,
  },
  {
    id: 'figma',
    name: 'Figma',
    category: 'docs',
    descFr: 'Inspection de maquettes, tokens design, composants et frames Figma.',
    descEn: 'Design mockups, variables, components, and Figma frames inspection.',
    transport: 'streamable_http',
    url: 'https://mcp.figma.com/mcp',
    nativeConnector: true,
    supportsOAuth: true,
  },
  {
    id: 'context7',
    name: 'Context7 Docs',
    category: 'docs',
    descFr: 'Documentation officielle à jour des librairies et frameworks en temps réel.',
    descEn: 'Up-to-date official documentation for libraries and frameworks in real time.',
    transport: 'streamable_http',
    url: 'https://mcp.context7.com/mcp',
  },
  {
    id: 'playwright',
    name: 'Playwright',
    category: 'code',
    descFr: 'Automatisation navigateur locale, tests E2E, captures et inspection DOM.',
    descEn: 'Local browser automation, E2E testing, screenshots, and DOM inspection.',
    transport: 'stdio',
    command: 'npx',
    args: ['-y', '@playwright/mcp@latest'],
  },
  {
    id: 'postgres',
    name: 'PostgreSQL / Neon',
    category: 'data',
    descFr: 'Inspection des tables, schémas SQL et requêtes analytiques sur PostgreSQL ou Neon.',
    descEn: 'Inspect tables, SQL schemas, and run queries on PostgreSQL or Neon.',
    transport: 'stdio',
    command: 'npx',
    args: ['-y', '@modelcontextprotocol/server-postgres'],
    secretMode: 'arg_append',
    secretLabelFr: 'URL de connexion PostgreSQL',
    secretLabelEn: 'PostgreSQL connection URL',
    secretPlaceholder: 'postgresql://user:pass@localhost:5432/mydb',
  },
  {
    id: 'mongodb',
    name: 'MongoDB',
    category: 'data',
    descFr: 'Collections, index, schémas de documents et agrégations MongoDB / Atlas.',
    descEn: 'Collections, indexes, document schemas, and queries on MongoDB / Atlas.',
    transport: 'stdio',
    command: 'npx',
    args: ['-y', 'mongodb-mcp-server'],
    secretMode: 'env_var',
    secretKey: 'MDB_MCP_CONNECTION_STRING',
    secretLabelFr: 'URI de connexion MongoDB',
    secretLabelEn: 'MongoDB connection string',
    secretPlaceholder: 'mongodb+srv://user:pass@cluster.mongodb.net/mydb',
  },
  {
    id: 'redis',
    name: 'Redis / Upstash',
    category: 'data',
    descFr: 'Inspection des clés, TTL, files et structures de cache Redis ou Valkey.',
    descEn: 'Inspect keys, TTLs, queues, and cache data structures in Redis or Valkey.',
    transport: 'stdio',
    command: 'npx',
    args: ['-y', '@modelcontextprotocol/server-redis'],
    secretMode: 'arg_append',
    secretLabelFr: 'URL Redis',
    secretLabelEn: 'Redis URL',
    secretPlaceholder: 'redis://localhost:6379',
  },
  {
    id: 'gitlab',
    name: 'GitLab',
    category: 'code',
    descFr: 'Projets, Merge Requests, pipelines CI et issues GitLab.',
    descEn: 'GitLab projects, Merge Requests, CI pipelines, and issues.',
    transport: 'stdio',
    command: 'npx',
    args: ['-y', '@modelcontextprotocol/server-gitlab'],
    secretMode: 'env_var',
    secretKey: 'GITLAB_PERSONAL_ACCESS_TOKEN',
    secretLabelFr: 'GitLab Personal Access Token',
    secretLabelEn: 'GitLab Personal Access Token',
    secretPlaceholder: 'glpat-...',
  },
]

export function resolveDaemonOrigin(v1BaseUrl?: string): string {
  const raw = (v1BaseUrl || 'http://127.0.0.1:18920/v1').trim().replace(/\/+$/, '')
  return raw.endsWith('/v1') ? raw.slice(0, -3) : raw
}

function buildAuthHeaders(token?: string): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
  }
  if (token && token.trim()) {
    headers.Authorization = `Bearer ${token.trim()}`
  }
  return headers
}

export function isEndUserScopedToken(token?: string): boolean {
  return Boolean(token && token.trim().startsWith('eut_'))
}

function extractErrorString(parsed: unknown, fallbackStatus?: number): string {
  if (parsed && typeof parsed === 'object') {
    const obj = parsed as { error?: string | { message?: string }; message?: string }
    if (typeof obj.error === 'string' && obj.error) return obj.error
    if (typeof obj.error === 'object' && obj.error?.message) return obj.error.message
    if (typeof obj.message === 'string' && obj.message) return obj.message
  }
  return fallbackStatus ? `HTTP ${String(fallbackStatus)}` : 'MCP request failed'
}

type BrokerResult = {
  ok: boolean
  status: number
  data: unknown
}

async function requestLocalMcpBroker(
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  subPath: string,
  v1BaseUrl?: string,
  token?: string,
  body?: unknown,
): Promise<BrokerResult> {
  if (isTauriDesktop()) {
    try {
      const { invoke } = await import('@tauri-apps/api/core')
      const raw = await invoke<string>('desktop_mcp_request', {
        method,
        subpath: subPath,
        token: token || '',
        body: body !== undefined ? JSON.stringify(body) : null,
      })
      const parsed = raw ? (JSON.parse(raw) as unknown) : {}
      return { ok: true, status: 200, data: parsed }
    } catch (err) {
      const msg = String(err)
      if (msg.includes('HTTP_409:')) {
        const raw409 = msg.slice(msg.indexOf('HTTP_409:') + 'HTTP_409:'.length)
        let parsed409: unknown = {}
        try {
          parsed409 = JSON.parse(raw409)
        } catch {
          // Ignore malformed 409 JSON
        }
        return { ok: false, status: 409, data: parsed409 }
      }
      if (!msg.includes('unknown command') && !msg.includes('not found')) {
        return { ok: false, status: 500, data: { error: msg } }
      }
    }
  }

  try {
    const res = await fetch(`/api/auth/mcp${subPath}`, {
      method,
      headers: {
        ...buildAuthHeaders(token),
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
    if (res.status !== 404 || subPath.startsWith('/servers/')) {
      const data = await res.json().catch(() => ({}))
      return { ok: res.ok, status: res.status, data }
    }
  } catch {
    // Fall back to direct daemon call when no local broker middleware is mounted
  }

  if (isEndUserScopedToken(token)) {
    return {
      ok: false,
      status: 403,
      data: { error: 'Local MCP broker is unavailable' },
    }
  }

  const origin = resolveDaemonOrigin(v1BaseUrl)
  const directPath = subPath.startsWith('/catalog/')
    ? `/api/apps/${encodeURIComponent(subPath.slice('/catalog/'.length) || 'tidecode')}/tools/catalog`
    : `/api/mcp${subPath}`
  const res = await fetch(`${origin}${directPath}`, {
    method,
    headers: {
      ...buildAuthHeaders(token),
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
  const data = await res.json().catch(() => ({}))
  return { ok: res.ok, status: res.status, data }
}

export async function fetchLocalGithubCliStatus(
  token?: string,
): Promise<LocalGithubCliStatus> {
  if (isTauriDesktop()) {
    try {
      const { invoke } = await import('@tauri-apps/api/core')
      return await invoke<LocalGithubCliStatus>('desktop_github_cli_status')
    } catch {
      // Fall through to HTTP broker
    }
  }
  if (!token) return { available: false }
  try {
    const res = await fetch('/api/auth/github/cli-status', {
      method: 'GET',
      headers: buildAuthHeaders(token),
    })
    if (!res.ok) return { available: false }
    const data = (await res.json()) as { available?: boolean; login?: string }
    return {
      available: Boolean(data.available),
      login: typeof data.login === 'string' && data.login ? data.login : undefined,
    }
  } catch {
    return { available: false }
  }
}

export async function fetchLocalGithubCliToken(
  token?: string,
): Promise<{ token: string; login?: string }> {
  if (isTauriDesktop()) {
    try {
      const { invoke } = await import('@tauri-apps/api/core')
      return await invoke<{ token: string; login?: string }>('desktop_github_cli_token')
    } catch (err) {
      const msg = String(err)
      if (!msg.includes('unknown command')) {
        throw new Error(msg)
      }
    }
  }
  const res = await fetch('/api/auth/github/cli-token', {
    method: 'POST',
    headers: buildAuthHeaders(token),
  })
  const data = (await res.json().catch(() => ({}))) as {
    token?: string
    login?: string
    error?: string
  }
  if (!res.ok || !data.token) {
    throw new Error(data.error || 'GitHub CLI (gh) is not authenticated')
  }
  return { token: data.token, login: data.login }
}

export async function listManagedMcpServers(
  v1BaseUrl?: string,
  token?: string,
): Promise<ManagedMcpServer[]> {
  if (!token) return []
  const res = await requestLocalMcpBroker('GET', '/servers', v1BaseUrl, token)
  if (!res.ok) return []
  const data = res.data as { servers?: ManagedMcpServer[] }
  return Array.isArray(data?.servers) ? data.servers : []
}

export async function installOrUpdateManagedMcpServer(
  v1BaseUrl: string | undefined,
  token: string | undefined,
  payload: McpInstallPayload,
): Promise<{ server: ManagedMcpServer; requires_connect?: boolean; connect_url?: string }> {
  const res = await requestLocalMcpBroker('POST', '/servers', v1BaseUrl, token, payload)
  if (res.status === 409) {
    const updateRes = await requestLocalMcpBroker(
      'PUT',
      `/servers/${encodeURIComponent(payload.server_id)}`,
      v1BaseUrl,
      token,
      {
        display_name: payload.display_name,
        transport: payload.transport,
        url: payload.url ?? '',
        command: payload.command ?? '',
        args: payload.args ?? [],
        env: payload.env ?? {},
        secrets: payload.secrets ?? {},
        auth_type: payload.auth_type ?? '',
      },
    )
    if (!updateRes.ok) {
      throw new Error(extractErrorString(updateRes.data, updateRes.status))
    }
    const updated = updateRes.data as ManagedMcpServer
    return {
      server: updated,
      requires_connect: payload.auth_type === 'oauth2',
    }
  }
  if (!res.ok) {
    throw new Error(extractErrorString(res.data, res.status))
  }
  return res.data as {
    server: ManagedMcpServer
    requires_connect?: boolean
    connect_url?: string
  }
}

export async function deleteManagedMcpServer(
  v1BaseUrl: string | undefined,
  token: string | undefined,
  serverId: string,
): Promise<void> {
  const res = await requestLocalMcpBroker(
    'DELETE',
    `/servers/${encodeURIComponent(serverId)}`,
    v1BaseUrl,
    token,
  )
  if (!res.ok) {
    throw new Error(extractErrorString(res.data, res.status))
  }
}

export async function testManagedMcpServer(
  v1BaseUrl: string | undefined,
  token: string | undefined,
  serverId: string,
): Promise<McpProbeResult> {
  const res = await requestLocalMcpBroker(
    'POST',
    `/servers/${encodeURIComponent(serverId)}/test`,
    v1BaseUrl,
    token,
    {},
  )
  const data = (res.data || {}) as Omit<Partial<McpProbeResult>, 'error'> & {
    error?: string | { message?: string }
  }
  const errMsg =
    typeof data.error === 'string'
      ? data.error
      : typeof data.error === 'object' && data.error?.message
        ? data.error.message
        : !res.ok
          ? `HTTP ${String(res.status)}`
          : undefined
  return {
    ok: Boolean(data.ok),
    tool_count: typeof data.tool_count === 'number' ? data.tool_count : 0,
    tool_names: Array.isArray(data.tool_names) ? data.tool_names : [],
    tools: Array.isArray(data.tools) ? data.tools : undefined,
    error: errMsg,
  }
}

export async function launchMcpOAuthInBrowser(options: {
  kind: 'native' | 'managed'
  targetId: string
  agentId?: string
  v1BaseUrl?: string
  token?: string
}): Promise<{ opened: boolean; authUrl: string }> {
  const { kind, targetId, agentId = 'tidecode', v1BaseUrl, token } = options
  if (isTauriDesktop() && token) {
    const { invoke } = await import('@tauri-apps/api/core')
    const authUrl = await invoke<string>('desktop_open_mcp_oauth', {
      kind,
      agentId,
      targetId,
      token,
    })
    return { opened: Boolean(authUrl), authUrl: authUrl || '' }
  }

  const res = await requestLocalMcpBroker(
    'POST',
    '/oauth-start',
    v1BaseUrl,
    token,
    { kind, agentId, targetId },
  )
  if (!res.ok) {
    throw new Error(extractErrorString(res.data, res.status))
  }
  const payload = (res.data || {}) as {
    launch_url?: string
    auth_url?: string
    authorize_url?: string
  }
  const targetUrl = payload.launch_url || payload.auth_url || payload.authorize_url || ''
  const authUrl = payload.auth_url || payload.authorize_url || ''
  if (targetUrl) {
    window.open(targetUrl, '_blank', 'noopener,noreferrer,width=640,height=760')
    return { opened: true, authUrl }
  }
  return { opened: false, authUrl: '' }
}

export async function startManagedMcpOAuth(
  v1BaseUrl: string | undefined,
  token: string | undefined,
  serverId: string,
): Promise<{ auth_url: string; state: string; server_id: string }> {
  const res = await requestLocalMcpBroker(
    'POST',
    `/servers/${encodeURIComponent(serverId)}/connect`,
    v1BaseUrl,
    token,
    {},
  )
  if (!res.ok) {
    throw new Error(extractErrorString(res.data, res.status))
  }
  return res.data as { auth_url: string; state: string; server_id: string }
}

export async function probeMcpDraft(
  v1BaseUrl: string | undefined,
  token: string | undefined,
  draft: {
    transport: 'streamable_http' | 'sse' | 'stdio'
    url?: string
    command?: string
    args?: string[]
    env?: Record<string, string>
    headers?: Record<string, string>
  },
): Promise<McpProbeResult> {
  const res = await requestLocalMcpBroker('POST', '/probe', v1BaseUrl, token, draft)
  const data = (res.data || {}) as Omit<Partial<McpProbeResult>, 'error'> & {
    error?: string | { message?: string }
  }
  const errMsg =
    typeof data.error === 'string'
      ? data.error
      : typeof data.error === 'object' && data.error?.message
        ? data.error.message
        : !res.ok
          ? `HTTP ${String(res.status)}`
          : undefined
  return {
    ok: Boolean(data.ok),
    tool_count: typeof data.tool_count === 'number' ? data.tool_count : 0,
    tool_names: Array.isArray(data.tool_names) ? data.tool_names : [],
    tools: Array.isArray(data.tools) ? data.tools : undefined,
    error: errMsg,
  }
}

/**
 * Reads discovered live MCP tools for the calling user from
 * `/api/apps/{appId}/tools/catalog` via the verified local broker, keyed by MCP server ID.
 */
export async function fetchAgentMcpToolsByServer(
  v1BaseUrl: string | undefined,
  token: string | undefined,
  appId = 'tidecode',
): Promise<Record<string, McpProbeResult>> {
  if (!token) return {}
  const res = await requestLocalMcpBroker(
    'GET',
    `/catalog/${encodeURIComponent(appId)}`,
    v1BaseUrl,
    token,
  )
  if (!res.ok) return {}
  const data = res.data as {
    modules?: Array<{
      id: string
      actions?: Array<{ name: string; description?: string }>
    }>
  }
  const out: Record<string, McpProbeResult> = {}
  for (const mod of data?.modules ?? []) {
    if (!mod.id.startsWith('mcp_')) continue
    const serverId = mod.id.slice(4)
    const actions = Array.isArray(mod.actions) ? mod.actions : []
    if (actions.length === 0) continue
    out[serverId] = {
      ok: true,
      tool_count: actions.length,
      tool_names: actions.map((a) => a.name),
      tools: actions.map((a) => ({ name: a.name, description: a.description })),
    }
  }
  return out
}

export function sanitizeMcpServerId(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64)
}

export function parseMcpJsonServers(rawJson: string): McpInstallPayload[] {
  const parsed = JSON.parse(rawJson) as Record<string, unknown>
  const container =
    parsed && typeof parsed.mcpServers === 'object' && parsed.mcpServers !== null
      ? (parsed.mcpServers as Record<string, unknown>)
      : parsed && typeof parsed.servers === 'object' && parsed.servers !== null
        ? (parsed.servers as Record<string, unknown>)
        : parsed

  const results: McpInstallPayload[] = []
  for (const [rawKey, rawVal] of Object.entries(container)) {
    if (!rawVal || typeof rawVal !== 'object') continue
    const id = sanitizeMcpServerId(rawKey)
    if (!id) continue
    const entry = rawVal as Record<string, unknown>
    const url = typeof entry.url === 'string' ? entry.url.trim() : ''
    const command = typeof entry.command === 'string' ? entry.command.trim() : ''
    if (!url && !command) continue

    const args = Array.isArray(entry.args)
      ? entry.args.filter((a): a is string => typeof a === 'string')
      : undefined
    const env =
      entry.env && typeof entry.env === 'object'
        ? Object.fromEntries(
            Object.entries(entry.env as Record<string, unknown>)
              .filter(([, v]) => typeof v === 'string')
              .map(([k, v]) => [k, String(v)]),
          )
        : undefined
    const headers =
      entry.headers && typeof entry.headers === 'object'
        ? Object.fromEntries(
            Object.entries(entry.headers as Record<string, unknown>)
              .filter(([, v]) => typeof v === 'string')
              .map(([k, v]) => [k, String(v)]),
          )
        : undefined

    const rawTransport = typeof entry.transport === 'string' ? entry.transport.toLowerCase() : ''
    const transport: 'streamable_http' | 'sse' | 'stdio' = url
      ? rawTransport === 'sse' || url.endsWith('/sse')
        ? 'sse'
        : 'streamable_http'
      : 'stdio'

    results.push({
      server_id: id,
      display_name: rawKey,
      transport,
      url: url || undefined,
      command: command || undefined,
      args,
      env,
      secrets: headers,
    })
  }
  return results
}
