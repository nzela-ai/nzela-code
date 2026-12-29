import type { PlanStep } from '@/components/ui/plan-card'
import type { Question, QuestionOption } from '@/components/ui/question-card'
import type { Task } from '@/components/ui/task-list'
import type { DiffLine } from '@/lib/diff-lines'
import {
  type PlanDocumentEntry,
  type PlanDocumentStatus,
  serializePlanStepsToMarkdown,
} from '@/lib/plan-markdown'
import type {
  TideApprovalRecord,
  TideAttachment,
  TideConversationListItem,
  TideConversationSummary,
  TideConversationWireStatus,
  TidePlanStepWire,
  TidePreviewRecord,
  TideRichMessage,
  TideRuntimeState,
  TideRuntimeStatus,
  TideSSEEnvelope,
  TideSubagentRecord,
  TideSubagentStatus,
  TideTimelineItem,
  TideTodoItem,
  TideToolCallRecord,
  TideWidgetRecord,
} from '@/lib/tidert/types'

const RUNTIME_DIRECTIVE_BLOCK_RE =
  /\s*<\s*tide-(?:directive|protocol)\b[^>]*>[\s\S]*?<\s*\/\s*tide-(?:directive|protocol)\s*>/gi
const RUNTIME_DIRECTIVE_TRAILING_RE = /\s*<\s*tide-(?:directive|protocol)\b[^>]*>[\s\S]*$/i
const RUNTIME_RECALLED_BLOCK_RE = /\s*<recalled>\nPassages from earlier[\s\S]*?<\/recalled>\s*/g

export function stripRuntimeDirectives(text: string): string {
  if (!text || !text.includes('<')) return text
  const lower = text.toLowerCase()
  if (
    !lower.includes('<tide-directive') &&
    !lower.includes('<tide-protocol') &&
    !lower.includes('< tide-directive') &&
    !lower.includes('< tide-protocol') &&
    !text.includes('<recalled>\nPassages from earlier')
  ) {
    return text
  }
  return text
    .replace(RUNTIME_DIRECTIVE_BLOCK_RE, '')
    .replace(RUNTIME_DIRECTIVE_TRAILING_RE, '')
    .replace(RUNTIME_RECALLED_BLOCK_RE, '')
    .replace(/[ \t\r\n]+$/, '')
}

export function isInternalDiscoveryTool(name: string): boolean {
  const normalized = name.trim().replaceAll('__', '.')
  return (
    normalized.startsWith('context_builder.') ||
    normalized === 'agent_spawn.agent' ||
    normalized === 'memory.set_goal' ||
    normalized === 'memory.task_create' ||
    normalized === 'memory.task_update' ||
    normalized === 'set_goal' ||
    normalized === 'task_create' ||
    normalized === 'task_update'
  )
}

const INTERNAL_MODULE_IDS = new Set([
  'filesystem',
  'fs',
  'bash',
  'shell',
  'vcs',
  'git',
  'lsp',
  'web',
  'memory',
  'workspace',
  'context_builder',
  'agent_spawn',
])

const KNOWN_CONNECTOR_LABELS: Record<string, string> = {
  github: 'GitHub',
  gitlab: 'GitLab',
  linear: 'Linear',
  slack: 'Slack',
  notion: 'Notion',
  stripe: 'Stripe',
  postgres: 'Postgres',
  supabase: 'Supabase',
  figma: 'Figma',
  jira: 'Jira',
}

function humanizeWord(raw: string): string {
  const clean = raw.replaceAll('_', ' ').replaceAll('-', ' ').trim()
  if (!clean) return 'Action'
  return clean.charAt(0).toUpperCase() + clean.slice(1)
}

function shortWorkspacePath(raw: unknown): string {
  if (typeof raw !== 'string') return ''
  const normalized = raw.trim().replaceAll('\\', '/').replace(/^\.\//, '')
  if (!normalized) return ''
  const parts = normalized.split('/').filter(Boolean)
  if (parts.length <= 3) return parts.join('/')
  return `…/${parts.slice(-3).join('/')}`
}

function clipInline(raw: unknown, max = 68): string {
  if (typeof raw !== 'string') return ''
  const singleLine = raw.trim().replace(/\s+/g, ' ')
  if (singleLine.length <= max) return singleLine
  return `${singleLine.slice(0, max - 1)}…`
}

export type TideToolActionCategory =
  | 'read'
  | 'edit'
  | 'search'
  | 'command'
  | 'vcs'
  | 'web'
  | 'memory'
  | 'external'

export type TideToolActionDescriptor = {
  category: TideToolActionCategory
  verb: string
  runningVerb: string
  target: string
  detail?: string
  summary: string
  filePath?: string
  command?: string
  isFileMutation: boolean
}

function splitCanonicalTool(
  name: string,
  meta?: { tool?: string; server?: string },
): { mod: string; action: string; isExternalServer: boolean } {
  if (meta?.server && meta.tool) {
    const modLower = meta.server.toLowerCase()
    return {
      mod: modLower,
      action: meta.tool.toLowerCase(),
      isExternalServer: !INTERNAL_MODULE_IDS.has(modLower),
    }
  }
  const trimmed = name.trim()
  const mcpMatch = /^mcp_([a-z0-9_-]+?)(?:__|\.)(.+)$/i.exec(trimmed)
  if (mcpMatch) {
    return {
      mod: mcpMatch[1]!.toLowerCase(),
      action: mcpMatch[2]!.toLowerCase(),
      isExternalServer: true,
    }
  }
  const canon = trimmed.replaceAll('__', '.')
  const dot = canon.indexOf('.')
  if (dot > 0) {
    const modLower = canon.slice(0, dot).toLowerCase()
    const actLower = canon.slice(dot + 1).toLowerCase()
    return {
      mod: modLower,
      action: actLower,
      isExternalServer: !INTERNAL_MODULE_IDS.has(modLower),
    }
  }
  return {
    mod: '',
    action: (meta?.tool ?? trimmed).toLowerCase(),
    isExternalServer: false,
  }
}

/**
 * Translates raw runtime tool identifiers (`filesystem.read`, `bash.run`, `vcs.git`, etc.)
 * and their arguments into clean human-readable IDE action descriptors without leaking internal module names.
 */
export function describeToolAction(
  call: Pick<
    TideToolCallRecord,
    'name' | 'tool' | 'server' | 'intent' | 'arguments' | 'diff' | 'progressDetail'
  >,
  locale?: string,
): TideToolActionDescriptor {
  const isFr = locale?.startsWith('fr') ?? false
  const args = call.arguments ?? {}
  const { mod, action, isExternalServer } = splitCanonicalTool(call.name, call)

  const pathArg = shortWorkspacePath(
    args.path ??
      args.file_path ??
      args.filename ??
      args.file ??
      args.target ??
      call.progressDetail,
  )

  if (
    action === 'read' ||
    action === 'read_file' ||
    action === 'view' ||
    (mod === 'filesystem' && action === 'outline')
  ) {
    const startLine = args.start_line ?? args.offset
    const endLine =
      args.end_line ??
      (typeof startLine === 'number' && typeof args.limit === 'number'
        ? startLine + args.limit
        : undefined)
    const rangeDetail =
      typeof startLine === 'number'
        ? typeof endLine === 'number'
          ? `L${String(startLine)}-${String(endLine)}`
          : `L${String(startLine)}`
        : args.outline === true
          ? 'outline'
          : undefined
    const verb = isFr ? 'Lu' : 'Read'
    const runningVerb = pathArg
      ? isFr
        ? 'Lecture'
        : 'Reading'
      : isFr
        ? 'Lecture en cours…'
        : 'Reading…'
    const target = pathArg
    return {
      category: 'read',
      verb,
      runningVerb,
      target,
      detail: rangeDetail,
      summary: target ? `${verb} ${target}` : `${verb} ${isFr ? 'fichier' : 'file'}`,
      filePath: pathArg || undefined,
      isFileMutation: false,
    }
  }

  if (
    action === 'edit' ||
    action === 'multi_edit' ||
    action === 'patch' ||
    action === 'replace'
  ) {
    const verb = isFr ? 'Modifié' : 'Edited'
    const runningVerb = pathArg
      ? isFr
        ? 'Modification'
        : 'Editing'
      : isFr
        ? 'Modification en cours…'
        : 'Editing…'
    const target = pathArg
    return {
      category: 'edit',
      verb,
      runningVerb,
      target,
      summary: target ? `${verb} ${target}` : `${verb} ${isFr ? 'fichier' : 'file'}`,
      filePath: pathArg || undefined,
      isFileMutation: true,
    }
  }

  if (action === 'write' || action === 'write_file' || action === 'create') {
    const verb = isFr ? 'Écrit' : 'Wrote'
    const runningVerb = pathArg
      ? isFr
        ? 'Écriture'
        : 'Writing'
      : isFr
        ? 'Écriture en cours…'
        : 'Writing…'
    const target = pathArg
    return {
      category: 'edit',
      verb,
      runningVerb,
      target,
      summary: target ? `${verb} ${target}` : `${verb} ${isFr ? 'fichier' : 'file'}`,
      filePath: pathArg || undefined,
      isFileMutation: true,
    }
  }

  if (action === 'delete' || action === 'remove') {
    const verb = isFr ? 'Supprimé' : 'Deleted'
    const runningVerb = pathArg
      ? isFr
        ? 'Suppression'
        : 'Deleting'
      : isFr
        ? 'Suppression en cours…'
        : 'Deleting…'
    const target = pathArg
    return {
      category: 'edit',
      verb,
      runningVerb,
      target,
      summary: target ? `${verb} ${target}` : `${verb} ${isFr ? 'fichier' : 'file'}`,
      filePath: pathArg || undefined,
      isFileMutation: true,
    }
  }

  if (action === 'glob' || action === 'list' || action === 'ls' || action === 'find') {
    const pattern = clipInline(args.pattern ?? args.glob ?? args.path, 52) || '*'
    const verb = isFr ? 'Exploré' : 'Listed'
    const runningVerb = isFr ? 'Exploration' : 'Listing'
    return {
      category: 'search',
      verb,
      runningVerb,
      target: pattern,
      summary: `${verb} ${pattern}`,
      isFileMutation: false,
    }
  }

  if (action === 'grep' || action === 'ripgrep' || action === 'search_code') {
    const pattern = clipInline(args.pattern ?? args.query ?? args.regex, 44)
    const scope = shortWorkspacePath(args.path ?? args.dir ?? args.include)
    const verb = isFr ? 'Recherché' : 'Searched'
    const runningVerb = isFr ? 'Recherche' : 'Searching'
    const target = pattern ? `"${pattern}"` : '*'
    const detail = scope ? (isFr ? `dans ${scope}` : `in ${scope}`) : undefined
    return {
      category: 'search',
      verb,
      runningVerb,
      target,
      detail,
      summary: detail ? `${verb} ${target} ${detail}` : `${verb} ${target}`,
      isFileMutation: false,
    }
  }

  if (mod === 'lsp' || action === 'diagnostics' || action === 'hover' || action === 'definition') {
    const verb = isFr ? 'Diagnostics' : 'Checked diagnostics'
    const runningVerb = isFr ? 'Vérification' : 'Checking diagnostics'
    const target = pathArg || (isFr ? 'espace de travail' : 'workspace')
    return {
      category: 'search',
      verb,
      runningVerb,
      target,
      summary: `${verb} ${target}`,
      filePath: pathArg || undefined,
      isFileMutation: false,
    }
  }

  if (mod === 'vcs' || mod === 'git' || action === 'git' || action.startsWith('git_')) {
    const sub =
      action === 'git_status'
        ? 'status'
        : Array.isArray(args.args)
          ? clipInline(args.args.map(String).join(' '), 56)
          : clipInline(args.command ?? args.subcommand, 56) ||
            action.replace(/^git_?/, '').replaceAll('_', ' ') ||
            'status'
    return {
      category: 'vcs',
      verb: 'Git',
      runningVerb: 'Git',
      target: sub,
      command: `git ${sub}`,
      summary: `Git ${sub}`,
      isFileMutation: false,
    }
  }

  if (mod === 'bash' || mod === 'shell' || action === 'run' || action === 'exec') {
    const rawCmd =
      typeof args.command === 'string'
        ? args.command
        : typeof args.cmd === 'string'
          ? args.cmd
          : Array.isArray(args.args)
            ? args.args.map(String).join(' ')
            : typeof call.progressDetail === 'string'
              ? call.progressDetail
              : ''
    const target = clipInline(rawCmd, 64)
    const verb = isFr ? 'Exécuté' : 'Ran'
    const runningVerb = target
      ? isFr
        ? 'Exécution'
        : 'Running'
      : isFr
        ? 'Exécution en cours…'
        : 'Running command…'
    return {
      category: 'command',
      verb,
      runningVerb,
      target,
      command: rawCmd || undefined,
      summary: target
        ? `${verb} ${target}`
        : `${verb} ${isFr ? 'commande shell' : 'shell command'}`,
      isFileMutation: false,
    }
  }

  if (mod === 'web' || action === 'fetch' || action === 'web_search') {
    const isSearch = action.includes('search') || Boolean(args.query)
    const verb = isSearch
      ? isFr
        ? 'Recherche web'
        : 'Searched web'
      : isFr
        ? 'Consulté'
        : 'Fetched'
    const runningVerb = isSearch
      ? isFr
        ? 'Recherche web'
        : 'Searching web'
      : isFr
        ? 'Consultation'
        : 'Fetching'
    const target =
      clipInline(args.query ?? args.url, 56) || (isFr ? 'ressource web' : 'web page')
    return {
      category: 'web',
      verb,
      runningVerb,
      target,
      summary: `${verb} ${target}`,
      isFileMutation: false,
    }
  }

  if (mod === 'memory' || action === 'remember') {
    const verb = isFr ? 'Noté' : 'Noted'
    const runningVerb = isFr ? 'Note' : 'Noting'
    const target = clipInline(args.content ?? args.fact ?? args.key, 56)
    return {
      category: 'memory',
      verb,
      runningVerb,
      target,
      summary: target ? `${verb} ${target}` : verb,
      isFileMutation: false,
    }
  }

  if (call.diff) {
    const verb = isFr ? 'Modifié' : 'Edited'
    const target = pathArg || humanizeWord(action)
    return {
      category: 'edit',
      verb,
      runningVerb: isFr ? 'Modification' : 'Editing',
      target,
      summary: `${verb} ${target}`,
      filePath: pathArg || undefined,
      isFileMutation: true,
    }
  }

  if (call.intent && call.intent.trim()) {
    return {
      category: 'external',
      verb: call.intent.trim(),
      runningVerb: call.intent.trim(),
      target: '',
      summary: call.intent.trim(),
      isFileMutation: false,
    }
  }

  const connectorLabel = isExternalServer
    ? (KNOWN_CONNECTOR_LABELS[mod] ?? humanizeWord(mod))
    : ''
  const actionLabel = humanizeWord(action)
  const verb = connectorLabel ? `${connectorLabel} · ${actionLabel}` : actionLabel
  const primaryArg = clipInline(
    args.query ?? args.title ?? args.name ?? args.path ?? args.url ?? args.id,
    44,
  )

  return {
    category: 'external',
    verb,
    runningVerb: verb,
    target: primaryArg,
    summary: primaryArg ? `${verb} ${primaryArg}` : verb,
    isFileMutation: false,
  }
}

export function summarizeWorkGroup(
  calls: readonly TideToolCallRecord[],
  reasoningCount: number,
  locale?: string,
): string {
  if (calls.length === 1) {
    return describeToolAction(calls[0]!, locale).summary
  }
  const isFr = locale?.startsWith('fr') ?? false
  const readFiles: string[] = []
  const seenRead = new Set<string>()
  let searchCount = 0
  let commandCount = 0
  let vcsCount = 0
  let webCount = 0
  let otherCount = 0

  for (const call of calls) {
    const desc = describeToolAction(call, locale)
    if (desc.category === 'read') {
      const base = (desc.filePath ?? desc.target).split('/').at(-1) || desc.target
      if (!seenRead.has(base)) {
        seenRead.add(base)
        readFiles.push(base)
      }
    } else if (desc.category === 'search') {
      searchCount += 1
    } else if (desc.category === 'command') {
      commandCount += 1
    } else if (desc.category === 'vcs') {
      vcsCount += 1
    } else if (desc.category === 'web') {
      webCount += 1
    } else {
      otherCount += 1
    }
  }

  const parts: string[] = []

  if (readFiles.length > 0) {
    if (readFiles.length <= 2 && searchCount === 0 && commandCount === 0 && vcsCount === 0) {
      parts.push(isFr ? `Lu ${readFiles.join(', ')}` : `Read ${readFiles.join(', ')}`)
    } else {
      parts.push(
        isFr
          ? `Lu ${String(readFiles.length)} fichier${readFiles.length > 1 ? 's' : ''}`
          : `Read ${String(readFiles.length)} file${readFiles.length > 1 ? 's' : ''}`,
      )
    }
  }

  if (searchCount > 0) {
    parts.push(
      isFr
        ? `${String(searchCount)} recherche${searchCount > 1 ? 's' : ''}`
        : `Searched ${String(searchCount)} pattern${searchCount > 1 ? 's' : ''}`,
    )
  }

  const totalExec = commandCount + vcsCount
  if (totalExec > 0) {
    if (commandCount === 0 && vcsCount > 0) {
      parts.push(
        isFr
          ? `${String(vcsCount)} inspection${vcsCount > 1 ? 's' : ''} Git`
          : `Ran ${String(vcsCount)} Git check${vcsCount > 1 ? 's' : ''}`,
      )
    } else {
      parts.push(
        isFr
          ? `Exécuté ${String(totalExec)} commande${totalExec > 1 ? 's' : ''}`
          : `Ran ${String(totalExec)} command${totalExec > 1 ? 's' : ''}`,
      )
    }
  }

  if (webCount > 0) {
    parts.push(
      isFr
        ? `${String(webCount)} source${webCount > 1 ? 's' : ''} web`
        : `Checked ${String(webCount)} web source${webCount > 1 ? 's' : ''}`,
    )
  }

  if (otherCount > 0 && parts.length === 0) {
    parts.push(
      isFr
        ? `${String(otherCount)} action${otherCount > 1 ? 's' : ''}`
        : `Completed ${String(otherCount)} step${otherCount > 1 ? 's' : ''}`,
    )
  }

  if (parts.length === 0 && reasoningCount > 0) {
    return isFr ? 'Analyse terminée' : 'Thought through approach'
  }

  return parts.join(' · ')
}

export function formatToolDisplayName(
  name: string,
  meta?: {
    tool?: string
    server?: string
    intent?: string
    arguments?: Record<string, unknown>
    diff?: string
  },
  locale?: string,
): string {
  if (meta?.intent) return meta.intent
  const desc = describeToolAction(
    {
      name,
      tool: meta?.tool,
      server: meta?.server,
      intent: meta?.intent,
      arguments: meta?.arguments ?? {},
      diff: meta?.diff,
    },
    locale,
  )
  return desc.summary
}

export type ParsedUnifiedDiffFile = {
  filename?: string
  oldStart: number
  newStart: number
  lines: DiffLine[]
}

/**
 * Parses a standard unified diff string (from `tool.result.diff` or `GET .../files/diff`)
 * into structured `DiffLine[]` blocks ready for `<CodeBlock diff={...} />`.
 */
export function parseUnifiedDiff(diffText: string): ParsedUnifiedDiffFile[] {
  if (!diffText.trim()) return []
  const files: ParsedUnifiedDiffFile[] = []
  let current: ParsedUnifiedDiffFile | null = null

  const ensureCurrent = (): ParsedUnifiedDiffFile => {
    if (!current) {
      current = { oldStart: 1, newStart: 1, lines: [] }
      files.push(current)
    }
    return current
  }

  for (const rawLine of diffText.replaceAll('\r\n', '\n').split('\n')) {
    if (rawLine.startsWith('diff --git ')) {
      current = { oldStart: 1, newStart: 1, lines: [] }
      files.push(current)
      continue
    }
    if (rawLine.startsWith('--- ')) {
      continue
    }
    if (rawLine.startsWith('+++ ')) {
      const target = rawLine.slice(4).trim().replace(/^[ab]\//, '')
      if (target && target !== '/dev/null') {
        const active =
          current && current.lines.length === 0 && !current.filename
            ? current
            : (() => {
                current = { oldStart: 1, newStart: 1, lines: [] }
                files.push(current)
                return current
              })()
        active.filename = target
      }
      continue
    }
    if (rawLine.startsWith('@@')) {
      const match = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(rawLine)
      const active = ensureCurrent()
      if (match && active.lines.length === 0) {
        active.oldStart = Number.parseInt(match[1] ?? '1', 10) || 1
        active.newStart = Number.parseInt(match[2] ?? '1', 10) || 1
      }
      continue
    }
    if (rawLine.startsWith('\\ No newline')) continue

    if (rawLine.startsWith('+')) {
      ensureCurrent().lines.push({ kind: 'add', text: rawLine.slice(1) })
    } else if (rawLine.startsWith('-')) {
      ensureCurrent().lines.push({ kind: 'remove', text: rawLine.slice(1) })
    } else if (rawLine.startsWith(' ') || (current && rawLine.length > 0)) {
      ensureCurrent().lines.push({
        kind: 'context',
        text: rawLine.startsWith(' ') ? rawLine.slice(1) : rawLine,
      })
    }
  }

  return files.filter((file) => file.lines.length > 0)
}

function parseTimestampMs(iso: string | undefined, fallback: number): number {
  if (!iso) return fallback
  const parsed = Date.parse(iso)
  return Number.isFinite(parsed) ? parsed : fallback
}

function normalizeSubagentStatus(status?: string): TideSubagentStatus {
  if (
    status === 'queued' ||
    status === 'running' ||
    status === 'completed' ||
    status === 'failed' ||
    status === 'cancelled'
  ) {
    return status
  }
  return 'running'
}

function normalizeWireStatus(status?: string): TideRuntimeStatus {
  if (status === 'running') return 'running'
  if (status === 'waiting_approval') return 'waiting_approval'
  if (status === 'failed') return 'error'
  return 'idle'
}

function normalizePlanSteps(raw: unknown): TidePlanStepWire[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined
  const out: TidePlanStepWire[] = []
  for (const item of raw) {
    if (typeof item === 'string' && item.trim()) {
      out.push({ title: item.trim() })
    } else if (item && typeof item === 'object') {
      const obj = item as Record<string, unknown>
      const title = String(obj.title ?? obj.label ?? obj.task ?? '').trim()
      if (!title) continue
      const detail =
        typeof obj.detail === 'string' && obj.detail.trim()
          ? obj.detail.trim()
          : typeof obj.description === 'string' && obj.description.trim()
            ? obj.description.trim()
            : undefined
      out.push({ title, ...(detail ? { detail } : {}) })
    }
  }
  return out.length > 0 ? out : undefined
}

function normalizeWidgets(
  raw?: Record<string, TideWidgetRecord> | TideWidgetRecord[],
): Record<string, TideWidgetRecord> {
  if (!raw) return {}
  if (Array.isArray(raw)) {
    const map: Record<string, TideWidgetRecord> = {}
    for (const item of raw) {
      if (item?.id) map[item.id] = item
    }
    return map
  }
  return { ...raw }
}

function normalizePreviewUrl(url?: string): string | undefined {
  if (typeof url !== 'string') return url
  const trimmed = url.trim()
  if (!trimmed) return undefined
  return trimmed
    .replace('://0.0.0.0:', '://localhost:')
    .replace('://0.0.0.0/', '://localhost/')
    .replace('://[::]:', '://localhost:')
}

function normalizePreviews(
  raw?: Record<string, TidePreviewRecord> | TidePreviewRecord[],
): Record<string, TidePreviewRecord> {
  if (!raw) return {}
  if (Array.isArray(raw)) {
    const map: Record<string, TidePreviewRecord> = {}
    for (const item of raw) {
      if (item?.id) map[item.id] = { ...item, url: normalizePreviewUrl(item.url) }
    }
    return map
  }
  const normalized: Record<string, TidePreviewRecord> = {}
  for (const [k, item] of Object.entries(raw)) {
    if (item) {
      normalized[k] = { ...item, id: item.id || k, url: normalizePreviewUrl(item.url) }
    }
  }
  return normalized
}

function deriveFallbackTitle(timeline: TideTimelineItem[]): string {
  const firstUser = timeline.find(
    (entry): entry is Extract<TideTimelineItem, { kind: 'user_message' }> =>
      entry.kind === 'user_message' && Boolean(entry.content.trim()),
  )
  if (!firstUser) return ''
  const oneLine = firstUser.content.replaceAll(/\s+/g, ' ').trim()
  return oneLine.length > 56 ? `${oneLine.slice(0, 53)}...` : oneLine
}

function stripTransientRetries(timeline: TideTimelineItem[]): TideTimelineItem[] {
  if (!timeline.some((entry) => entry.kind === 'retry')) return timeline
  return timeline.filter((entry) => entry.kind !== 'retry')
}

export function createInitialTideState(agent = 'assistant', model?: string): TideRuntimeState {
  return {
    conversationId: null,
    agent,
    agentInfo: null,
    agentInterface: null,
    me: null,
    model,
    mode: undefined,
    reasoningEffort: '',
    workdir: undefined,
    title: '',
    status: 'idle',
    turnStatus: undefined,
    connectionStatus: 'connected',
    activeRetry: null,
    lastSeq: 0,
    turnCount: 0,
    streamingMessageId: null,
    activeReasoningId: null,
    discoveryActive: false,
    discoveryToolsSearched: 0,
    contextWindow: null,
    usage: {
      inputTokens: 0,
      outputTokens: 0,
      reasoningTokens: 0,
      cacheReadTokens: 0,
      llmCalls: 0,
    },
    goal: null,
    todos: [],
    activeTurnHasTodos: false,
    widgets: {},
    previews: {},
    queue: [],
    userSkills: [],
    connectors: [],
    snippets: [],
    knowledgeBases: [],
    memory: null,
    pins: [],
    feedbackByMessage: {},
    backgroundTasks: {},
    workspaceFiles: [],
    workspaceGit: null,
    workspaceVersion: 0,
    changedFiles: {},
    conversations: [],
    conversationsNextCursor: null,
    conversationsLoadingMore: false,
    unreadConversations: {},
    reasoningBlocks: {},
    timeline: [],
    toolCalls: {},
    toolOrder: [],
    approvals: {},
    approvalOrder: [],
    subagents: {},
    subagentOrder: [],
    rawEvents: [],
    error: null,
    firstEventAtMs: null,
    lastEventAtMs: null,
  }
}

function stampLatestUserTurnEnd(
  timeline: TideTimelineItem[],
  endedAt: string,
): TideTimelineItem[] {
  const lastUserIdx = timeline.findLastIndex((entry) => entry.kind === 'user_message')
  if (lastUserIdx === -1) return timeline
  const userEntry = timeline[lastUserIdx]
  if (!userEntry || userEntry.kind !== 'user_message') return timeline
  const copy = [...timeline]
  copy[lastUserIdx] = { ...userEntry, turnEndedAt: endedAt }
  return copy
}

function toListWireStatus(status: TideRuntimeStatus): TideConversationWireStatus {
  if (status === 'running') return 'running'
  if (status === 'waiting_approval') return 'waiting_approval'
  return 'idle'
}

function syncActiveConversationInList(
  state: TideRuntimeState,
  updatedAtIso?: string,
): TideRuntimeState {
  if (!state.conversationId) return state
  const targetStatus = toListWireStatus(state.status)
  const idx = state.conversations.findIndex((item) => item.id === state.conversationId)
  if (idx === -1) return state
  const current = state.conversations[idx]
  if (!current) return state
  const nextUpdatedAt = updatedAtIso ?? current.updated_at
  if (current.status === targetStatus && nextUpdatedAt === current.updated_at) {
    return state
  }
  const updatedEntry = {
    ...current,
    status: targetStatus,
    ...(nextUpdatedAt ? { updated_at: nextUpdatedAt } : {}),
  }
  if (updatedAtIso && idx > 0) {
    const rest = state.conversations.filter((_, i) => i !== idx)
    return { ...state, conversations: [updatedEntry, ...rest] }
  }
  const nextConversations = [...state.conversations]
  nextConversations[idx] = updatedEntry
  return { ...state, conversations: nextConversations }
}

export function appendOptimisticUserMessage(
  state: TideRuntimeState,
  content: string,
  attachments?: TideAttachment[],
  clientMessageId?: string,
): TideRuntimeState {
  const nowIso = new Date().toISOString()
  const nowMs = Date.now()
  const wasMidTurnInject = state.status === 'running'
  const baseClosed = wasMidTurnInject ? state : finalizeActiveReasoning(state, nowIso)
  const cleanTimeline = stripTransientRetries(baseClosed.timeline).map((entry) =>
    !wasMidTurnInject && entry.kind === 'assistant_message' && entry.streaming
      ? { ...entry, streaming: false }
      : entry,
  )

  let approvals = baseClosed.approvals
  if (Object.values(approvals).some((ap) => ap.status === 'pending')) {
    const nextApprovals: Record<string, TideApprovalRecord> = {}
    for (const [id, ap] of Object.entries(approvals)) {
      nextApprovals[id] =
        ap.status === 'pending'
          ? {
              ...ap,
              status: 'denied',
              reason: 'Superseded by new message',
              resolvedAt: nowIso,
            }
          : ap
    }
    approvals = nextApprovals
  }

  const item: TideTimelineItem = {
    id: `optimistic-user-${String(nowMs)}`,
    kind: 'user_message',
    content,
    at: nowIso,
    turnStartedAt: wasMidTurnInject ? undefined : nowIso,
    clientMessageId,
    attachments: attachments && attachments.length > 0 ? attachments : undefined,
  }
  let unreadConversations = baseClosed.unreadConversations
  if (baseClosed.conversationId && unreadConversations[baseClosed.conversationId]) {
    unreadConversations = { ...unreadConversations }
    delete unreadConversations[baseClosed.conversationId]
  }

  return syncActiveConversationInList(
    {
      ...baseClosed,
      status: 'running',
      turnStatus: undefined,
      error: null,
      streamingMessageId: wasMidTurnInject ? baseClosed.streamingMessageId : null,
      activeTurnHasTodos: wasMidTurnInject ? baseClosed.activeTurnHasTodos : false,
      unreadConversations,
      approvals,
      timeline: [...cleanTimeline, item],
      firstEventAtMs: baseClosed.firstEventAtMs ?? nowMs,
      lastEventAtMs: nowMs,
    },
    nowIso,
  )
}

function settleOrphanedRuntimeWork(
  state: TideRuntimeState,
  endedAt: string,
  toolFallbackStatus: 'cancelled' | 'completed',
): TideRuntimeState {
  const baseClosed = finalizeActiveReasoning(state, endedAt)

  let reasoningBlocks = baseClosed.reasoningBlocks
  if (Object.values(reasoningBlocks).some((b) => b.streaming)) {
    const nextBlocks = { ...reasoningBlocks }
    for (const [id, block] of Object.entries(nextBlocks)) {
      if (block.streaming) {
        nextBlocks[id] = { ...block, streaming: false, endedAt: block.endedAt ?? endedAt }
      }
    }
    reasoningBlocks = nextBlocks
  }

  const cleanTimeline = stripTransientRetries(baseClosed.timeline).map((entry) => {
    if (entry.kind === 'assistant_message' && entry.streaming) {
      return { ...entry, streaming: false }
    }
    if (entry.kind === 'compaction' && entry.status === 'running') {
      return {
        ...entry,
        status: toolFallbackStatus,
        endedAt: entry.endedAt ?? endedAt,
      }
    }
    return entry
  })

  let toolCalls = baseClosed.toolCalls
  if (Object.values(toolCalls).some((call) => call.status === 'running')) {
    const nextCalls = { ...toolCalls }
    for (const [id, call] of Object.entries(nextCalls)) {
      if (call.status === 'running') {
        nextCalls[id] = {
          ...call,
          status: toolFallbackStatus,
          endedAt: call.endedAt ?? endedAt,
        }
      }
    }
    toolCalls = nextCalls
  }

  let subagents = baseClosed.subagents
  if (
    Object.values(subagents).some((sub) => sub.status === 'running' || sub.status === 'queued')
  ) {
    const nextSubs = { ...subagents }
    for (const [id, sub] of Object.entries(nextSubs)) {
      if (sub.status === 'running' || sub.status === 'queued') {
        nextSubs[id] = {
          ...sub,
          status: 'cancelled',
          endedAt: sub.endedAt ?? endedAt,
        }
      }
    }
    subagents = nextSubs
  }

  let backgroundTasks = baseClosed.backgroundTasks
  if (
    Object.values(backgroundTasks).some(
      (task) => task.status === 'running' || task.status === 'pending',
    )
  ) {
    const nextBg = { ...backgroundTasks }
    for (const [id, task] of Object.entries(nextBg)) {
      if (task.status === 'running' || task.status === 'pending') {
        nextBg[id] = { ...task, status: 'cancelled' }
      }
    }
    backgroundTasks = nextBg
  }

  return {
    ...baseClosed,
    streamingMessageId: null,
    activeReasoningId: null,
    discoveryActive: false,
    activeRetry:
      baseClosed.activeRetry?.source === 'provider' ? null : baseClosed.activeRetry,
    contextWindow: baseClosed.contextWindow?.compacting
      ? { ...baseClosed.contextWindow, compacting: false }
      : baseClosed.contextWindow,
    reasoningBlocks,
    timeline: stampLatestUserTurnEnd(cleanTimeline, endedAt),
    toolCalls,
    subagents,
    backgroundTasks,
  }
}

/**
 * Pure deterministic transition when a turn is stopped (`POST /cancel` or `turn.ended` with `status: "interrupted"`).
 * Settles all streaming text/reasoning, running tools, sub-agents, background tasks, and pending approvals.
 */
export function sanitizeRetryDiagnostic(code?: string, raw?: string): string {
  const trimmed = (raw ?? '').trim()
  if (
    /no such host|temporary failure in name resolution|getaddrinfo|dns/i.test(
      trimmed,
    )
  ) {
    return 'DNS lookup failed — waiting for network connection'
  }
  if (/connection refused|econnrefused/i.test(trimmed)) {
    return 'Upstream endpoint refused connection'
  }
  if (/i\/o timeout|context deadline exceeded|timed? ?out|etimedout/i.test(trimmed)) {
    return 'Upstream request timed out'
  }
  if (/connection reset|broken pipe|unexpected eof|\beof\b|econnreset/i.test(trimmed)) {
    return 'Network stream interrupted'
  }
  if (/tls|certificate|handshake/i.test(trimmed)) {
    return 'TLS handshake interrupted'
  }
  if (code === 'rate_limited' || /429|rate.?limit|too many requests/i.test(trimmed)) {
    return 'Rate limit reached — waiting for quota window'
  }
  if (
    code === 'service_unavailable' ||
    /502|503|504|bad gateway|service unavailable|overloaded/i.test(trimmed)
  ) {
    return 'Model provider temporarily overloaded'
  }
  const withoutHttpWrap = trimmed.replace(
    /^(?:Post|Get|Put|Patch|Delete)\s+"[^"]+":\s*/i,
    '',
  )
  const withoutDialIp = withoutHttpWrap.replace(/dial\s+tcp\s+[^:]+:\s*/i, '')
  return withoutDialIp || 'Transient upstream error'
}

function isRestartInterruptionError(code?: string, message?: string): boolean {
  return (
    code === 'daemon_restarted' ||
    Boolean(message && /was in phase .* at daemon restart/i.test(message))
  )
}

export function settleInterruptedTurn(
  state: TideRuntimeState,
  endedAt?: string,
  reason?: 'user' | 'daemon_restarted',
): TideRuntimeState {
  const at = endedAt ?? new Date().toISOString()
  const settled = settleOrphanedRuntimeWork(state, at, 'cancelled')

  let approvals = settled.approvals
  if (Object.values(approvals).some((ap) => ap.status === 'pending')) {
    const nextApprovals: Record<string, TideApprovalRecord> = {}
    for (const [id, ap] of Object.entries(approvals)) {
      nextApprovals[id] =
        ap.status === 'pending'
          ? {
              ...ap,
              status: 'denied',
              reason: 'Turn stopped by user',
              resolvedAt: at,
            }
          : ap
    }
    approvals = nextApprovals
  }

  let timeline = settled.timeline
  if (timeline.length > 0) {
    const lastUserIdx = timeline.findLastIndex((entry) => entry.kind === 'user_message')
    const tailSlice = timeline.slice(lastUserIdx + 1)
    const alreadyMarked = tailSlice.some(
      (entry) => entry.kind === 'interrupted' || entry.kind === 'error',
    )
    if (!alreadyMarked) {
      timeline = [
        ...timeline,
        {
          id: `interrupted-${String(settled.turnCount)}-${String(settled.lastSeq)}`,
          kind: 'interrupted',
          reason,
          at,
        },
      ]
    }
  }

  return syncActiveConversationInList({
    ...settled,
    status: 'idle',
    turnStatus: 'interrupted',
    activeTurnHasTodos: false,
    error: null,
    approvals,
    timeline,
  })
}

/**
 * Strips an aborted or failed tail turn stub ONLY when it produced zero tool calls,
 * zero sub-agent runs, and zero assistant messages, preventing duplicate user bubbles on immediate retry.
 */
export function pruneEmptyAbortedTailTurn(
  state: TideRuntimeState,
  promptText: string,
): TideRuntimeState {
  const lastUserIdx = state.timeline.findLastIndex((entry) => entry.kind === 'user_message')
  if (lastUserIdx === -1) return state
  const userItem = state.timeline[lastUserIdx]
  if (!userItem || userItem.kind !== 'user_message') return state
  if (userItem.content.trim() !== promptText.trim()) return state

  const tail = state.timeline.slice(lastUserIdx + 1)
  const endedAbortedOrErrored = tail.some(
    (entry) => entry.kind === 'interrupted' || entry.kind === 'error',
  )
  const producedWork = tail.some(
    (entry) =>
      entry.kind === 'tool_call' ||
      entry.kind === 'subagent' ||
      entry.kind === 'preview' ||
      entry.kind === 'assistant_message',
  )
  if (!endedAbortedOrErrored || producedWork) return state

  return {
    ...state,
    error: null,
    turnStatus: undefined,
    timeline: state.timeline.slice(0, lastUserIdx),
  }
}

function finalizeStreamingAssistantTimeline(
  timeline: readonly TideTimelineItem[],
): TideTimelineItem[] {
  let changed = false
  const next = timeline.map((entry) => {
    if (entry.kind === 'assistant_message' && entry.streaming) {
      changed = true
      return { ...entry, streaming: false }
    }
    return entry
  })
  return changed ? next : (timeline as TideTimelineItem[])
}

function finalizeActiveReasoning(state: TideRuntimeState, endedAt?: string): TideRuntimeState {
  if (!state.activeReasoningId) return state
  const current = state.reasoningBlocks[state.activeReasoningId]
  if (!current) return { ...state, activeReasoningId: null }
  return {
    ...state,
    activeReasoningId: null,
    reasoningBlocks: {
      ...state.reasoningBlocks,
      [current.id]: {
        ...current,
        streaming: false,
        endedAt: endedAt ?? new Date().toISOString(),
      },
    },
  }
}

export function applyConversationMetadata(
  state: TideRuntimeState,
  conv: TideConversationSummary,
): TideRuntimeState {
  const nextApprovals = { ...state.approvals }
  const nextApprovalOrder = [...state.approvalOrder]
  if (Array.isArray(conv.pending_approvals)) {
    for (const pending of conv.pending_approvals) {
      if (!nextApprovals[pending.id]) {
        nextApprovals[pending.id] = {
          id: pending.id,
          kind: pending.kind ?? 'tool_call',
          responseType: pending.response_type,
          action: pending.action,
          tool: pending.tool,
          server: pending.server,
          callId: pending.call_id,
          params: pending.params ?? {},
          risk: pending.risk,
          card: pending.card,
          reason: pending.reason,
          guard: pending.guard,
          question: pending.question,
          content: pending.content,
          steps: normalizePlanSteps(pending.steps ?? pending.params?.steps),
          approveLabel: pending.approve_label,
          denyLabel: pending.deny_label,
          recommended: pending.recommended,
          allowMultiple: pending.allow_multiple,
          form: pending.form,
          choices: pending.choices,
          allowCustom: pending.allow_custom,
          fromMode: pending.from,
          toMode: pending.to,
          fromLabel: pending.from_label,
          toLabel: pending.to_label,
          timeoutMs: pending.timeout_ms,
          status: 'pending',
          requestedAt: pending.created_at ?? new Date().toISOString(),
        }
        nextApprovalOrder.push(pending.id)
      }
    }
    if (
      state.lastSeq === 0 ||
      (typeof conv.last_seq === 'number' && state.lastSeq >= conv.last_seq)
    ) {
      const stillPendingIds = new Set(conv.pending_approvals.map((p) => p.id))
      for (const [apId, ap] of Object.entries(nextApprovals)) {
        if (
          ap.status === 'pending' &&
          ap.kind !== 'mode_switch' &&
          ap.kind !== 'client_tool' &&
          !stillPendingIds.has(apId)
        ) {
          nextApprovals[apId] = {
            ...ap,
            status: ap.kind === 'question' ? 'answered' : 'approved',
            resolvedAt: conv.updated_at ?? new Date().toISOString(),
          }
        }
      }
    }
  }

  const convId = conv.id || state.conversationId
  const confirmedTitle = (conv.title && conv.title.trim()) || (state.title && state.title.trim()) || ''
  const displayTitle = confirmedTitle || deriveFallbackTitle(state.timeline)
  const isRestartedTurn = Boolean(
    conv.last_error &&
      isRestartInterruptionError(conv.last_error.code, conv.last_error.message),
  )
  const rawMappedStatus = normalizeWireStatus(conv.status)
  const mappedStatus =
    isRestartedTurn && rawMappedStatus === 'error' ? 'idle' : rawMappedStatus
  const wireListStatus = toListWireStatus(mappedStatus)
  let nextConversations = state.conversations
  if (convId) {
    const idx = nextConversations.findIndex((item) => item.id === convId)
    const entry: TideConversationListItem = {
      id: convId,
      agent: conv.agent || state.agent,
      title: displayTitle || 'New conversation',
      status: wireListStatus,
      updated_at: conv.updated_at ?? conv.created_at ?? new Date().toISOString(),
    }
    if (idx === -1) {
      nextConversations = [entry, ...nextConversations]
    } else {
      nextConversations = nextConversations.map((item, i) =>
        i === idx
          ? {
              ...item,
              title: confirmedTitle || item.title || entry.title,
              status: conv.status ? wireListStatus : item.status,
              updated_at: conv.updated_at ?? item.updated_at ?? entry.updated_at,
            }
          : item,
      )
    }
  }

  return {
    ...state,
    conversationId: convId,
    agent: conv.agent || state.agent,
    title: confirmedTitle,
    conversations: nextConversations,
    model: conv.model ?? state.model,
    mode: conv.mode ?? state.mode ?? state.agentInterface?.default_mode,
    reasoningEffort: conv.reasoning_effort ?? state.reasoningEffort,
    workdir: conv.workdir ?? state.workdir,
    workspaceGit: conv.git ?? state.workspaceGit,
    status: mappedStatus,
    turnStatus: isRestartedTurn
      ? 'interrupted'
      : (conv.turn_status ?? (mappedStatus === 'running' ? undefined : state.turnStatus)),
    lastSeq:
      state.lastSeq === 0 && typeof conv.last_seq === 'number'
        ? conv.last_seq
        : state.lastSeq,
    contextWindow: conv.context_window
      ? {
          ...state.contextWindow,
          ...conv.context_window,
          breakdown:
            conv.context_window.breakdown !== undefined && conv.context_window.breakdown !== null
              ? {
                  ...conv.context_window.breakdown,
                  tool_list:
                    conv.context_window.breakdown.tool_list ??
                    state.contextWindow?.breakdown?.tool_list,
                }
              : (state.contextWindow?.breakdown ?? conv.context_window.breakdown),
        }
      : state.contextWindow,
    usage:
      conv.usage &&
      ((conv.usage.input_tokens ?? 0) > 0 ||
        (conv.usage.output_tokens ?? 0) > 0 ||
        (conv.usage.llm_calls ?? 0) > 0)
        ? {
            inputTokens: Math.max(state.usage.inputTokens, conv.usage.input_tokens ?? 0),
            outputTokens: Math.max(
              state.usage.outputTokens,
              conv.usage.output_tokens ?? 0,
            ),
            reasoningTokens: Math.max(
              state.usage.reasoningTokens,
              conv.usage.reasoning_tokens ?? 0,
            ),
            cacheReadTokens: Math.max(
              state.usage.cacheReadTokens,
              conv.usage.cache_read_tokens ?? 0,
            ),
            llmCalls: Math.max(state.usage.llmCalls, conv.usage.llm_calls ?? 1),
          }
        : state.usage,
    goal: conv.goal ?? state.goal,
    todos: state.status === 'running' ? state.todos : (conv.todos ?? state.todos),
    widgets: conv.widgets ? { ...state.widgets, ...normalizeWidgets(conv.widgets) } : state.widgets,
    previews: conv.previews
      ? { ...state.previews, ...normalizePreviews(conv.previews) }
      : state.previews,
    queue: Array.isArray(conv.queue)
      ? conv.queue
      : Array.isArray(conv.pending_approvals)
        ? []
        : state.queue,
    approvals: nextApprovals,
    approvalOrder: nextApprovalOrder,
    activeRetry:
      mappedStatus === 'running' && conv.active_retry
        ? {
            source: 'provider',
            attempt: conv.active_retry.attempt,
            max: conv.active_retry.max,
            code: conv.active_retry.code,
            message: sanitizeRetryDiagnostic(
              conv.active_retry.code,
              conv.active_retry.message,
            ),
            retryInMs: Math.max(0, conv.active_retry.retry_in_ms || 0),
            retryAtMs: Date.now() + Math.max(0, conv.active_retry.retry_in_ms || 0),
            at: new Date().toISOString(),
          }
        : mappedStatus !== 'running' && state.activeRetry?.source === 'provider'
          ? null
          : state.activeRetry,
    error:
      conv.last_error && !isRestartedTurn
        ? {
            code: conv.last_error.code,
            message: conv.last_error.message,
            retryable: Boolean(conv.last_error.retryable),
            at: conv.last_error.at ?? new Date().toISOString(),
          }
        : isRestartedTurn
          ? null
          : state.error,
  }
}

/**
 * Hydrates `TideRuntimeState` directly from `GET /v1/conversations/{id}` and
 * `GET /v1/conversations/{id}/messages?include=parts` in a single zero-replay pass.
 */
export function hydrateTideStateFromParts(
  baseState: TideRuntimeState,
  conversation: TideConversationSummary | null,
  messages: TideRichMessage[],
  lastSeq?: number,
): TideRuntimeState {
  const hydratedId = conversation?.id
  let nextUnread = baseState.unreadConversations
  if (hydratedId && nextUnread[hydratedId]) {
    nextUnread = { ...nextUnread }
    delete nextUnread[hydratedId]
  }

  let next: TideRuntimeState = {
    ...createInitialTideState(baseState.agent, baseState.model),
    agentInfo: baseState.agentInfo,
    agentInterface: baseState.agentInterface,
    userSkills: baseState.userSkills,
    conversations: baseState.conversations,
    conversationsNextCursor: baseState.conversationsNextCursor,
    conversationsLoadingMore: baseState.conversationsLoadingMore,
    unreadConversations: nextUnread,
    workspaceFiles: baseState.workspaceFiles,
    workspaceGit: baseState.workspaceGit,
    mode: baseState.mode ?? baseState.agentInterface?.default_mode,
    workdir: baseState.workdir,
  }
  if (conversation) {
    next = applyConversationMetadata(next, conversation)
  }

  const timeline: TideTimelineItem[] = []
  const prevPreviewTurnById = new Map<
    string,
    { userOrdinal: number; at: string; seq?: number }
  >()
  if (baseState.conversationId && baseState.conversationId === next.conversationId) {
    let seenUsers = -1
    for (const entry of baseState.timeline) {
      if (entry.kind === 'user_message') {
        seenUsers += 1
      } else if (entry.kind === 'preview' && !prevPreviewTurnById.has(entry.previewId)) {
        prevPreviewTurnById.set(entry.previewId, {
          userOrdinal: seenUsers,
          at: entry.at,
          seq: entry.seq,
        })
      }
    }
  }
  const reasoningBlocks = { ...next.reasoningBlocks }
  const toolCalls = { ...next.toolCalls }
  const toolOrder = [...next.toolOrder]
  const approvals = { ...next.approvals }
  const approvalOrder = [...next.approvalOrder]
  const subagents = { ...next.subagents }
  const subagentOrder = [...next.subagentOrder]

  const baseEpochMs = (() => {
    for (const m of messages) {
      if (m.created_at) {
        const parsed = Date.parse(m.created_at)
        if (Number.isFinite(parsed) && parsed > 0) return parsed
      }
    }
    if (conversation?.created_at) {
      const parsed = Date.parse(conversation.created_at)
      if (Number.isFinite(parsed) && parsed > 0) return parsed
    }
    return Date.now()
  })()
  let syntheticClockMs = baseEpochMs
  let activeHydratedUserIdx = -1
  let activeTurnMaxMs = 0
  const summedTurnUsage = {
    inputTokens: 0,
    outputTokens: 0,
    reasoningTokens: 0,
    cacheReadTokens: 0,
    llmCalls: 0,
  }

  const bumpTurnMax = (iso?: string) => {
    if (!iso) return
    const ms = Date.parse(iso)
    if (Number.isFinite(ms) && ms > activeTurnMaxMs) {
      activeTurnMaxMs = ms
    }
  }

  const flushHydratedUserTurnEnd = () => {
    if (activeHydratedUserIdx === -1 || activeTurnMaxMs <= 0) return
    const prev = timeline[activeHydratedUserIdx]
    if (prev && prev.kind === 'user_message') {
      timeline[activeHydratedUserIdx] = {
        ...prev,
        turnEndedAt: new Date(activeTurnMaxMs).toISOString(),
      }
    }
  }

  const prevCompactions: Array<Extract<TideTimelineItem, { kind: 'compaction' }>> = []
  const prevCompactionByCutoff = new Map<
    number,
    Extract<TideTimelineItem, { kind: 'compaction' }>
  >()
  if (baseState.conversationId && baseState.conversationId === next.conversationId) {
    for (const prevEntry of baseState.timeline) {
      if (prevEntry.kind === 'compaction' && prevEntry.status === 'completed') {
        prevCompactions.push(prevEntry)
        if (typeof prevEntry.cutoffSeq === 'number' && prevEntry.cutoffSeq > 0) {
          prevCompactionByCutoff.set(prevEntry.cutoffSeq, prevEntry)
        }
      }
    }
  }
  const activeCutoffSeq =
    typeof next.contextWindow?.cutoff_seq === 'number' &&
    next.contextWindow.cutoff_seq > 0 &&
    (next.contextWindow.compactions ?? 0) > 0
      ? next.contextWindow.cutoff_seq
      : 0
  const activeCompactedSeq =
    typeof next.contextWindow?.compacted_at_seq === 'number' &&
    next.contextWindow.compacted_at_seq > 0
      ? next.contextWindow.compacted_at_seq
      : activeCutoffSeq
  let lastCutoffTimelineLen = 0
  let lastCutoffIso: string | undefined

  for (const msg of messages) {
    const at = msg.created_at ?? new Date().toISOString()
    const rawMsgSeq =
      typeof msg.seq === 'number' && msg.seq > 0
        ? msg.seq
        : /^\d+$/.test(msg.id)
          ? Number.parseInt(msg.id, 10)
          : undefined
    const msgMs = Date.parse(at)
    if (Number.isFinite(msgMs) && msgMs > syntheticClockMs) {
      syntheticClockMs = msgMs
    }
    if (msg.role === 'user') {
      flushHydratedUserTurnEnd()
      const partAttachments: TideAttachment[] =
        msg.attachments ??
        (msg.parts
          ?.filter(
            (part): part is Extract<typeof part, { type: 'attachment' }> =>
              part.type === 'attachment',
          )
          .map((part) => ({
            hash: part.hash,
            name: part.name ?? part.hash.slice(0, 8),
            mime: part.mime,
            size: part.size,
          })) ??
          [])

      const parsedUserSeq =
        typeof msg.seq === 'number' && msg.seq > 0
          ? msg.seq
          : /^\d+$/.test(msg.id)
            ? Number.parseInt(msg.id, 10)
            : undefined

      const hydratedTurnUsage =
        msg.usage &&
        ((msg.usage.input_tokens ?? 0) > 0 ||
          (msg.usage.output_tokens ?? 0) > 0 ||
          (msg.usage.llm_calls ?? 0) > 0)
          ? {
              inputTokens: msg.usage.input_tokens ?? 0,
              outputTokens: msg.usage.output_tokens ?? 0,
              reasoningTokens: msg.usage.reasoning_tokens ?? 0,
              cacheReadTokens: msg.usage.cache_read_tokens ?? 0,
              llmCalls: msg.usage.llm_calls ?? 1,
            }
          : undefined

      if (hydratedTurnUsage) {
        summedTurnUsage.inputTokens += hydratedTurnUsage.inputTokens
        summedTurnUsage.outputTokens += hydratedTurnUsage.outputTokens
        summedTurnUsage.reasoningTokens += hydratedTurnUsage.reasoningTokens
        summedTurnUsage.cacheReadTokens += hydratedTurnUsage.cacheReadTokens
        summedTurnUsage.llmCalls += hydratedTurnUsage.llmCalls
      }

      timeline.push({
        id: `msg-${msg.id}`,
        kind: 'user_message',
        content: msg.content,
        at,
        seq: parsedUserSeq,
        turnStartedAt: at,
        turnUsage: hydratedTurnUsage,
        clientMessageId: msg.client_message_id,
        attachments: partAttachments.length > 0 ? partAttachments : undefined,
        from: msg.from,
      })
      activeHydratedUserIdx = timeline.length - 1
      activeTurnMaxMs = Number.isFinite(msgMs) ? msgMs : 0
      if (activeCompactedSeq > 0 && rawMsgSeq !== undefined && rawMsgSeq <= activeCompactedSeq) {
        lastCutoffTimelineLen = timeline.length
        lastCutoffIso = at
      }
      continue
    }

    bumpTurnMax(at)

    if (msg.parts && msg.parts.length > 0) {
      let partIndex = 0
      for (const part of msg.parts) {
        partIndex += 1
        if (part.type === 'thinking' && part.text.trim()) {
          const rid = `reasoning-${msg.id}-${String(partIndex)}`
          reasoningBlocks[rid] = {
            id: rid,
            text: part.text,
            streaming: false,
            startedAt: at,
            endedAt: at,
          }
          timeline.push({ id: rid, kind: 'reasoning', reasoningId: rid, at })
        } else if (part.type === 'tool') {
          const convRunning = next.status === 'running'
          const rawPartStatus = (part.status ?? '').toLowerCase()
          const isCancelledPart =
            rawPartStatus === 'cancelled' ||
            rawPartStatus === 'interrupted' ||
            rawPartStatus === 'aborted' ||
            (!convRunning && (rawPartStatus === 'pending' || rawPartStatus === 'running'))
          const isRunningPart =
            convRunning && (rawPartStatus === 'pending' || rawPartStatus === 'running')
          const exactDurMs =
            typeof part.duration_ms === 'number' && part.duration_ms >= 0
              ? part.duration_ms
              : isRunningPart
                ? undefined
                : 0
          const startIso = part.started_at ?? new Date(syntheticClockMs).toISOString()
          const startParsed = Date.parse(startIso)
          if (Number.isFinite(startParsed) && startParsed > syntheticClockMs) {
            syntheticClockMs = startParsed
          }
          const endIso = isRunningPart
            ? undefined
            : (part.ended_at ??
              new Date(
                (Number.isFinite(startParsed) ? startParsed : syntheticClockMs) +
                  (exactDurMs ?? 0),
              ).toISOString())
          if (endIso) {
            bumpTurnMax(endIso)
            const endParsed = Date.parse(endIso)
            if (Number.isFinite(endParsed) && endParsed > syntheticClockMs) {
              syntheticClockMs = endParsed
            }
          }
          syntheticClockMs += 5

          const callRecord: TideToolCallRecord = {
            id: part.id,
            name: part.name,
            tool: part.tool,
            server: part.server,
            intent: part.intent,
            arguments: part.arguments ?? part.input ?? {},
            status:
              rawPartStatus === 'errored' || Boolean(part.error)
                ? 'errored'
                : isCancelledPart
                  ? 'cancelled'
                  : isRunningPart
                    ? 'running'
                    : 'completed',
            output:
              part.output ??
              (part.result !== undefined ? JSON.stringify(part.result, null, 2) : undefined),
            result: part.result,
            diff: part.diff,
            error: part.error,
            startedAt: startIso,
            executedAt: startIso,
            endedAt: endIso,
            durationMs: exactDurMs,
            isInternalDiscovery: isInternalDiscoveryTool(part.name),
          }
          if (!toolCalls[part.id]) toolOrder.push(part.id)
          toolCalls[part.id] = callRecord
          if (!callRecord.isInternalDiscovery) {
            timeline.push({
              id: `tool-${part.id}`,
              kind: 'tool_call',
              callId: part.id,
              at: startIso,
            })
            for (const preview of Object.values(next.previews)) {
              if (
                !preview?.id ||
                prevPreviewTurnById.has(preview.id) ||
                timeline.some(
                  (entry) => entry.kind === 'preview' && entry.previewId === preview.id,
                )
              ) {
                continue
              }
              const purl = preview.url ?? ''
              const portMatch = /:(\d{2,5})(?:\/|$)/.exec(purl)
              const hay = `${callRecord.output ?? ''} ${JSON.stringify(callRecord.arguments ?? {})}`
              if (
                (purl && hay.includes(purl)) ||
                (portMatch?.[1] &&
                  (callRecord.name.includes('bash') || callRecord.name.includes('preview')) &&
                  hay.includes(portMatch[1]))
              ) {
                timeline.push({
                  id: `preview-${preview.id}`,
                  kind: 'preview',
                  previewId: preview.id,
                  at: endIso ?? startIso,
                })
              }
            }
          }
        } else if (part.type === 'approval') {
          const rawApprovalStatus = (part.status ?? '').toLowerCase()
          const status: TideApprovalRecord['status'] =
            rawApprovalStatus === 'denied' ||
            rawApprovalStatus === 'deny' ||
            rawApprovalStatus === 'reject' ||
            rawApprovalStatus === 'expired'
              ? 'denied'
              : rawApprovalStatus === 'approved' ||
                  rawApprovalStatus === 'granted' ||
                  rawApprovalStatus === 'approve' ||
                  rawApprovalStatus === 'approved_always'
                ? 'approved'
                : rawApprovalStatus === 'answered'
                  ? 'answered'
                  : 'pending'
          const reqAt = part.created_at ?? at
          const record: TideApprovalRecord = {
            id: part.id,
            kind: part.kind ?? 'tool_call',
            responseType: part.response_type,
            action: part.action ?? part.tool ?? 'approval',
            tool: part.tool,
            server: part.server,
            callId: part.call_id,
            params: part.params ?? {},
            card: part.card,
            reason: part.reason,
            question: part.question,
            content: part.content,
            steps: normalizePlanSteps(part.steps ?? part.params?.steps),
            approveLabel: part.approve_label,
            denyLabel: part.deny_label,
            recommended: part.recommended,
            allowMultiple: part.allow_multiple,
            form: part.form,
            choices: part.choices,
            allowCustom: part.allow_custom,
            status,
            requestedAt: reqAt,
            resolvedAt: status === 'pending' ? undefined : (part.resolved_at ?? at),
          }
          if (!approvals[part.id]) approvalOrder.push(part.id)
          approvals[part.id] = record
          bumpTurnMax(record.resolvedAt ?? record.requestedAt)
          if (record.kind !== 'client_tool') {
            timeline.push({
              id: `approval-${part.id}`,
              kind: 'approval',
              approvalId: part.id,
              at: reqAt,
            })
          } else if (
            record.tool === 'open_preview' ||
            record.action === 'open_preview'
          ) {
            const rawPid = record.params?.id
            const pid =
              typeof rawPid === 'string' && rawPid.trim() ? rawPid.trim() : 'main'
            const rawUrl = record.params?.url
            const purl =
              typeof rawUrl === 'string' ? normalizePreviewUrl(rawUrl) : undefined
            if (purl && !next.previews[pid]) {
              next.previews = {
                ...next.previews,
                [pid]: { id: pid, url: purl, status: 'live' },
              }
            }
            if (
              !timeline.some(
                (entry) => entry.kind === 'preview' && entry.previewId === pid,
              )
            ) {
              timeline.push({
                id: `preview-${pid}`,
                kind: 'preview',
                previewId: pid,
                at: record.resolvedAt ?? record.requestedAt,
              })
            }
          }
        } else if (part.type === 'subagent') {
          const durMs =
            typeof part.duration_ms === 'number' && part.duration_ms > 0 ? part.duration_ms : 600
          const startIso = new Date(syntheticClockMs).toISOString()
          syntheticClockMs += durMs
          const rawSubStatus = normalizeSubagentStatus(part.status ?? 'completed')
          const normStatus =
            next.status !== 'running' &&
            (rawSubStatus === 'running' || rawSubStatus === 'queued')
              ? 'cancelled'
              : rawSubStatus
          const endIso =
            normStatus === 'running' || normStatus === 'queued'
              ? undefined
              : new Date(syntheticClockMs).toISOString()
          syntheticClockMs += 60

          const subRecord: TideSubagentRecord = {
            run: part.run,
            agent: part.agent,
            task: part.task ?? part.agent,
            status: normStatus,
            toolCalls: part.tool_calls ?? 0,
            durationMs: part.duration_ms ?? 0,
            usage: { input_tokens: 0, output_tokens: 0 },
            result: part.result,
            error: part.error,
            startedAt: startIso,
            endedAt: endIso,
          }
          if (!subagents[part.run]) subagentOrder.push(part.run)
          subagents[part.run] = subRecord
          bumpTurnMax(endIso)
          timeline.push({ id: `subagent-${part.run}`, kind: 'subagent', runId: part.run, at })
        } else if (part.type === 'text' && part.text.trim()) {
          const cleanPartText = stripRuntimeDirectives(part.text)
          if (cleanPartText.trim()) {
            const parsedSeq = Number.parseInt(msg.id, 10)
            timeline.push({
              id: `msg-${msg.id}-${String(partIndex)}`,
              kind: 'assistant_message',
              content: cleanPartText,
              streaming: false,
              at,
              serverMessageId: msg.id,
              seq: Number.isFinite(parsedSeq) && parsedSeq > 0 ? parsedSeq : undefined,
              from: msg.from,
            })
          }
        }
      }
    } else if (msg.content.trim()) {
      const cleanMsgContent = stripRuntimeDirectives(msg.content)
      if (cleanMsgContent.trim()) {
        const parsedSeq = Number.parseInt(msg.id, 10)
        timeline.push({
          id: `msg-${msg.id}`,
          kind: 'assistant_message',
          content: cleanMsgContent,
          streaming: false,
          at,
          serverMessageId: msg.id,
          seq: Number.isFinite(parsedSeq) && parsedSeq > 0 ? parsedSeq : undefined,
          from: msg.from,
        })
      }
    }
    if (activeCompactedSeq > 0 && rawMsgSeq !== undefined && rawMsgSeq <= activeCompactedSeq) {
      lastCutoffTimelineLen = timeline.length
      lastCutoffIso = at
    }
  }
  if (next.status !== 'running') {
    flushHydratedUserTurnEnd()
  }

  const timelineEntryTimestampMs = (entry: TideTimelineItem): number | null => {
    let iso: string | undefined = entry.at
    if (entry.kind === 'tool_call') {
      const tc = toolCalls[entry.callId]
      iso = tc?.startedAt ?? entry.at
    } else if (entry.kind === 'approval') {
      const ap = approvals[entry.approvalId]
      iso = ap?.requestedAt ?? entry.at
    }
    if (!iso) return null
    const parsed = Date.parse(iso)
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null
  }

  const insertCompactionChronologically = (
    compactionEntry: Extract<TideTimelineItem, { kind: 'compaction' }>,
    fallbackIndex: number,
  ) => {
    const targetMs = Date.parse(compactionEntry.endedAt ?? compactionEntry.at)
    if (Number.isFinite(targetMs) && targetMs > 0) {
      let insertAt = -1
      for (let i = 0; i < timeline.length; i += 1) {
        const entryMs = timelineEntryTimestampMs(timeline[i]!)
        if (entryMs !== null) {
          if (entryMs <= targetMs) {
            insertAt = i + 1
          } else if (insertAt !== -1) {
            break
          }
        }
      }
      if (insertAt !== -1) {
        timeline.splice(Math.min(insertAt, timeline.length), 0, compactionEntry)
        return
      }
    }
    const clamped = Math.min(Math.max(0, fallbackIndex), timeline.length)
    timeline.splice(clamped, 0, compactionEntry)
  }

  for (const prevComp of prevCompactions) {
    const dup = timeline.some(
      (entry) =>
        entry.kind === 'compaction' &&
        (entry.id === prevComp.id ||
          (typeof prevComp.cutoffSeq === 'number' &&
            prevComp.cutoffSeq > 0 &&
            entry.cutoffSeq === prevComp.cutoffSeq)),
    )
    if (!dup) {
      insertCompactionChronologically(prevComp, lastCutoffTimelineLen)
    }
  }

  if (
    activeCutoffSeq > 0 &&
    !timeline.some(
      (entry) => entry.kind === 'compaction' && entry.cutoffSeq === activeCutoffSeq,
    )
  ) {
    const savedCompaction = prevCompactionByCutoff.get(activeCutoffSeq)
    const spliceAt = Math.min(Math.max(0, lastCutoffTimelineLen), timeline.length)
    const anchorIso =
      next.contextWindow?.compacted_at ??
      savedCompaction?.at ??
      lastCutoffIso ??
      timeline[spliceAt]?.at ??
      new Date(syntheticClockMs).toISOString()
    insertCompactionChronologically(
      {
        id: savedCompaction?.id ?? `compaction-cutoff-${String(activeCutoffSeq)}`,
        kind: 'compaction',
        status: 'completed',
        at: anchorIso,
        endedAt:
          next.contextWindow?.compacted_at ?? savedCompaction?.endedAt ?? anchorIso,
        cutoffSeq: activeCutoffSeq,
        tokensBefore: savedCompaction?.tokensBefore,
        tokensAfter: savedCompaction?.tokensAfter,
        tokensFreed: savedCompaction?.tokensFreed,
        strategy: savedCompaction?.strategy ?? 'summarize',
        summary: next.contextWindow?.summary ?? savedCompaction?.summary,
      },
      spliceAt,
    )
  }

  for (const preview of Object.values(next.previews)) {
    if (
      !preview?.id ||
      timeline.some((entry) => entry.kind === 'preview' && entry.previewId === preview.id)
    ) {
      continue
    }
    const saved = prevPreviewTurnById.get(preview.id)
    const item: TideTimelineItem = {
      id: `preview-${preview.id}`,
      kind: 'preview',
      previewId: preview.id,
      at: saved?.at ?? timeline.at(-1)?.at ?? new Date(syntheticClockMs).toISOString(),
      seq: saved?.seq,
    }
    if (saved) {
      let seenUsers = -1
      let spliceIdx = timeline.length
      for (let i = 0; i < timeline.length; i += 1) {
        if (timeline[i]?.kind === 'user_message') {
          seenUsers += 1
          if (seenUsers > saved.userOrdinal) {
            spliceIdx = i
            break
          }
        }
      }
      timeline.splice(spliceIdx, 0, item)
    } else {
      timeline.push(item)
    }
  }

  if (next.todos.length > 0 && !timeline.some((entry) => entry.kind === 'task_list')) {
    const lastUserIdx = timeline.findLastIndex((entry) => entry.kind === 'user_message')
    let insertIdx = lastUserIdx >= 0 ? lastUserIdx + 1 : 0
    if (timeline[insertIdx]?.kind === 'reasoning') {
      insertIdx += 1
    }
    const anchorAt =
      timeline[insertIdx]?.at ??
      (lastUserIdx >= 0 ? timeline[lastUserIdx]?.at : undefined) ??
      new Date().toISOString()
    timeline.splice(insertIdx, 0, {
      id: 'conversation-tasks',
      kind: 'task_list',
      at: anchorAt,
    })
  }

  const hydratedUsage =
    next.usage.inputTokens > 0 ||
    next.usage.outputTokens > 0 ||
    next.usage.llmCalls > 0
      ? next.usage
      : summedTurnUsage.llmCalls > 0 ||
          summedTurnUsage.inputTokens > 0 ||
          summedTurnUsage.outputTokens > 0
        ? summedTurnUsage
        : next.usage

  const convRunning = next.status === 'running'
  const tailAt = timeline.at(-1)?.at ?? new Date(syntheticClockMs).toISOString()
  if (
    next.contextWindow?.compacting &&
    !timeline.some((entry) => entry.kind === 'compaction' && entry.status === 'running')
  ) {
    timeline.push({
      id: 'hydrated-compacting',
      kind: 'compaction',
      status: 'running',
      at: tailAt,
      tokensBefore: next.contextWindow.used_tokens || undefined,
    })
  }
  if (!convRunning && next.error && !timeline.some((entry) => entry.kind === 'error')) {
    timeline.push({
      id: 'hydrated-error',
      kind: 'error',
      code: next.error.code,
      message: next.error.message,
      retryable: next.error.retryable,
      at: next.error.at || tailAt,
    })
  } else if (
    !convRunning &&
    (conversation?.turn_status === 'interrupted' ||
      next.turnStatus === 'interrupted' ||
      Boolean(
        conversation?.last_error &&
          isRestartInterruptionError(
            conversation.last_error.code,
            conversation.last_error.message,
          ),
      )) &&
    timeline.length > 0 &&
    !timeline.some((entry) => entry.kind === 'interrupted')
  ) {
    const isRestart = Boolean(
      conversation?.last_error &&
        isRestartInterruptionError(
          conversation.last_error.code,
          conversation.last_error.message,
        ),
    )
    timeline.push({
      id: 'hydrated-interrupted',
      kind: 'interrupted',
      reason: isRestart ? 'daemon_restarted' : undefined,
      at: conversation?.last_error?.at || tailAt,
    })
  }

  return {
    ...next,
    connectionStatus: baseState.connectionStatus,
    workspaceVersion: baseState.workspaceVersion + 1,
    activeRetry:
      baseState.activeRetry?.source === 'daemon'
        ? baseState.activeRetry
        : next.activeRetry,
    activeTurnHasTodos: convRunning && next.todos.length > 0,
    lastSeq: typeof lastSeq === 'number' ? Math.max(next.lastSeq, lastSeq) : next.lastSeq,
    usage: hydratedUsage,
    firstEventAtMs: messages.length > 0 ? baseEpochMs : next.firstEventAtMs,
    lastEventAtMs: messages.length > 0 ? Math.max(baseEpochMs, syntheticClockMs) : next.lastEventAtMs,
    reasoningBlocks,
    timeline,
    toolCalls,
    toolOrder,
    approvals,
    approvalOrder,
    subagents,
    subagentOrder,
  }
}

/**
 * Pure deterministic reducer for TideRT /v1 SSE events (both root and ?agents=all multiplexed).
 */
export function reduceTideEnvelope(
  state: TideRuntimeState,
  envelope: TideSSEEnvelope,
): TideRuntimeState {
  return syncActiveConversationInList(reduceTideEnvelopeInner(state, envelope))
}

const MAX_RAW_EVENTS = 200
const MAX_TOOL_OUTPUT_CHARS = 131_072

function capToolOutputForMemory(raw: string | undefined): string | undefined {
  if (!raw || raw.length <= MAX_TOOL_OUTPUT_CHARS) return raw
  const headChars = 49_152
  const tailChars = 77_824
  return `${raw.slice(0, headChars)}\n...[output truncated in UI memory buffer (${String(raw.length)} chars total)]...\n${raw.slice(-tailChars)}`
}

function reduceTideEnvelopeInner(
  state: TideRuntimeState,
  envelope: TideSSEEnvelope,
): TideRuntimeState {
  const { event, sseId } = envelope

  if (event.type === 'conversation') {
    return applyConversationMetadata(state, event.conversation)
  }

  const isSubagentEvent =
    Boolean(
      event.conversation &&
        state.conversationId &&
        event.conversation !== state.conversationId,
    ) ||
    Boolean(
      event.type !== 'file.changed' && event.path && event.path.length > 0 && !sseId,
    )

  const parsedSseSeq =
    sseId && /^\d+$/.test(sseId) ? Number.parseInt(sseId, 10) : Number.NaN
  const nextSeq = !isSubagentEvent
    ? Number.isFinite(parsedSseSeq)
      ? Math.max(state.lastSeq, parsedSseSeq)
      : Math.max(state.lastSeq, event.seq)
    : state.lastSeq

  const atMs = parseTimestampMs(event.at, state.lastEventAtMs ?? Date.now())
  const firstEventAtMs = state.firstEventAtMs ?? atMs
  const isHighFreqDelta =
    event.type === 'text.delta' ||
    event.type === 'thinking.delta' ||
    event.type === 'tool.progress'
  const rawEvents = isHighFreqDelta
    ? state.rawEvents
    : state.rawEvents.length >= MAX_RAW_EVENTS
      ? [...state.rawEvents.slice(-(MAX_RAW_EVENTS - 1)), event]
      : [...state.rawEvents, event]

  const shouldClearProviderRetry =
    !isSubagentEvent &&
    state.activeRetry?.source === 'provider' &&
    event.type !== 'turn.retry' &&
    event.type !== 'context' &&
    event.type !== 'queue.updated' &&
    event.type !== 'conversation.updated'

  const nextBase: TideRuntimeState = {
    ...state,
    connectionStatus: 'connected',
    activeRetry: shouldClearProviderRetry
      ? null
      : state.activeRetry?.source === 'daemon'
        ? null
        : state.activeRetry,
    lastSeq: nextSeq,
    rawEvents,
    firstEventAtMs,
    lastEventAtMs: Math.max(state.lastEventAtMs ?? atMs, atMs),
  }

  switch (event.type) {
    case 'turn.started': {
      if (isSubagentEvent) return nextBase
      const shouldResetTodos =
        state.turnStatus === 'interrupted' ||
        state.status === 'error' ||
        (state.todos.length > 0 &&
          state.todos.every((todo) => todo.status === 'done' || todo.status === 'completed'))
      const lastUserIdx = state.timeline.findLastIndex(
        (entry) => entry.kind === 'user_message',
      )
      let cleanedTimeline =
        lastUserIdx !== -1 &&
        state.timeline.slice(lastUserIdx + 1).some((entry) => entry.kind === 'interrupted')
          ? state.timeline.filter(
              (entry, idx) => !(idx > lastUserIdx && entry.kind === 'interrupted'),
            )
          : state.timeline
      if (lastUserIdx !== -1) {
        const userEntry = cleanedTimeline[lastUserIdx]
        if (userEntry && userEntry.kind === 'user_message') {
          cleanedTimeline = [...cleanedTimeline]
          cleanedTimeline[lastUserIdx] = {
            ...userEntry,
            turnStartedAt: event.at,
            turnEndedAt: undefined,
          }
        }
      }
      return {
        ...nextBase,
        status: 'running',
        turnStatus: undefined,
        turnCount: state.turnCount + 1,
        error: null,
        activeTurnHasTodos: false,
        goal: shouldResetTodos ? null : state.goal,
        todos: shouldResetTodos ? [] : state.todos,
        timeline: cleanedTimeline,
      }
    }

    case 'thinking.delta': {
      if (isSubagentEvent || !event.text) return nextBase
      const cleanTimeline = stripTransientRetries(state.timeline)
      const activeId = state.activeReasoningId ?? `reasoning-${String(event.seq)}`
      const existing = state.reasoningBlocks[activeId]
      const reasoningBlocks = {
        ...state.reasoningBlocks,
        [activeId]: existing
          ? { ...existing, text: existing.text + event.text, streaming: true }
          : { id: activeId, text: event.text, streaming: true, startedAt: event.at },
      }
      const timeline = existing
        ? cleanTimeline
        : [
            ...cleanTimeline,
            {
              id: activeId,
              kind: 'reasoning' as const,
              reasoningId: activeId,
              at: event.at,
            },
          ]
      return {
        ...nextBase,
        status: 'running',
        activeReasoningId: activeId,
        reasoningBlocks,
        timeline,
      }
    }

    case 'text.delta': {
      if (isSubagentEvent) return nextBase
      const baseClosed = finalizeActiveReasoning(nextBase, event.at)
      const cleanTimeline = stripTransientRetries(baseClosed.timeline)
      const activeId = baseClosed.streamingMessageId ?? `stream-${String(event.seq)}`
      const existingIndex = cleanTimeline.findIndex(
        (entry) => entry.kind === 'assistant_message' && entry.id === activeId,
      )
      const timeline = [...cleanTimeline]
      if (existingIndex === -1) {
        const cleanDelta = stripRuntimeDirectives(event.text)
        if (!cleanDelta) return baseClosed
        timeline.push({
          id: activeId,
          kind: 'assistant_message',
          content: cleanDelta,
          streaming: true,
          at: event.at,
        })
      } else {
        const current = timeline[existingIndex]
        if (current && current.kind === 'assistant_message') {
          timeline[existingIndex] = {
            ...current,
            content: stripRuntimeDirectives(current.content + event.text),
            streaming: true,
          }
        }
      }
      return {
        ...baseClosed,
        status: 'running',
        discoveryActive: false,
        streamingMessageId: activeId,
        timeline,
      }
    }

    case 'message': {
      if (isSubagentEvent) return nextBase
      const baseClosed = finalizeActiveReasoning(nextBase, event.at)
      const timeline = [...stripTransientRetries(baseClosed.timeline)]
      let reasoningBlocks = baseClosed.reasoningBlocks

      if (event.role === 'user') {
        const nextQueue = event.client_message_id
          ? baseClosed.queue.filter(
              (q) =>
                q.client_message_id !== event.client_message_id &&
                q.id !== event.client_message_id,
            )
          : baseClosed.queue
        const lastOptimisticIndex = timeline.findLastIndex(
          (entry) =>
            entry.kind === 'user_message' &&
            entry.id.startsWith('optimistic-user-') &&
            ((Boolean(event.client_message_id) &&
              entry.clientMessageId === event.client_message_id) ||
              entry.content.trim() === event.content.trim()),
        )
        if (lastOptimisticIndex !== -1) {
          const optimistic = timeline[lastOptimisticIndex]
          if (optimistic && optimistic.kind === 'user_message') {
            timeline[lastOptimisticIndex] = {
              ...optimistic,
              id: `msg-${String(event.seq)}`,
              content: event.content,
              at: event.at,
              seq: event.seq > 0 ? event.seq : optimistic.seq,
              turnStartedAt: event.at,
              clientMessageId: event.client_message_id ?? optimistic.clientMessageId,
              attachments: event.attachments ?? optimistic.attachments,
              from: event.from,
            }
            return { ...baseClosed, queue: nextQueue, timeline }
          }
        }
        timeline.push({
          id: `msg-${String(event.seq)}`,
          kind: 'user_message',
          content: event.content,
          at: event.at,
          seq: event.seq > 0 ? event.seq : undefined,
          turnStartedAt: event.at,
          clientMessageId: event.client_message_id,
          attachments: event.attachments,
          from: event.from,
        })
        return { ...baseClosed, queue: nextQueue, timeline }
      }

      if (event.reasoning && event.reasoning.trim()) {
        const lastUserIdx = timeline.findLastIndex((entry) => entry.kind === 'user_message')
        const hasTurnReasoning = timeline
          .slice(lastUserIdx + 1)
          .some((entry) => entry.kind === 'reasoning')
        if (!hasTurnReasoning) {
          const rId = `reasoning-msg-${String(event.seq)}`
          reasoningBlocks = {
            ...reasoningBlocks,
            [rId]: {
              id: rId,
              text: event.reasoning,
              streaming: false,
              startedAt: event.at,
              endedAt: event.at,
            },
          }
          const insertIdx = baseClosed.streamingMessageId
            ? timeline.findIndex(
                (entry) =>
                  entry.kind === 'assistant_message' && entry.id === baseClosed.streamingMessageId,
              )
            : -1
          const rItem: TideTimelineItem = {
            id: rId,
            kind: 'reasoning',
            reasoningId: rId,
            at: event.at,
          }
          if (insertIdx !== -1) timeline.splice(insertIdx, 0, rItem)
          else timeline.push(rItem)
        }
      }

      const cleanContent = stripRuntimeDirectives(event.content)

      if (baseClosed.streamingMessageId) {
        const streamIdx = timeline.findIndex(
          (entry) =>
            entry.kind === 'assistant_message' && entry.id === baseClosed.streamingMessageId,
        )
        if (streamIdx !== -1) {
          if (!cleanContent.trim()) {
            timeline.splice(streamIdx, 1)
          } else {
            const prevEntry = timeline[streamIdx]!
            timeline[streamIdx] = {
              id: prevEntry.id,
              kind: 'assistant_message',
              content: cleanContent,
              streaming: false,
              at: event.at,
              serverMessageId: String(event.seq),
              seq: event.seq,
              from: event.from,
            }
          }
          return {
            ...baseClosed,
            reasoningBlocks,
            streamingMessageId: null,
            discoveryActive: false,
            timeline,
          }
        }
      }

      if (cleanContent.trim()) {
        timeline.push({
          id: `msg-${String(event.seq)}`,
          kind: 'assistant_message',
          content: cleanContent,
          streaming: false,
          at: event.at,
          serverMessageId: String(event.seq),
          seq: event.seq,
          from: event.from,
        })
      }
      return {
        ...baseClosed,
        reasoningBlocks,
        streamingMessageId: null,
        discoveryActive: false,
        timeline,
      }
    }

    case 'tool.call': {
      const baseClosed = isSubagentEvent ? nextBase : finalizeActiveReasoning(nextBase, event.at)
      const previous = baseClosed.toolCalls[event.id]
      const internal = previous?.isInternalDiscovery ?? isInternalDiscoveryTool(event.name)
      const record: TideToolCallRecord = {
        id: event.id,
        name: event.name,
        tool: event.tool ?? previous?.tool,
        server: event.server ?? previous?.server,
        intent: event.intent ?? previous?.intent,
        arguments: event.arguments ?? previous?.arguments ?? {},
        status: 'running',
        progressOutput: previous?.progressOutput,
        progressDetail: previous?.progressDetail,
        liveTokens: previous?.liveTokens,
        startedAt: previous?.startedAt ?? event.at,
        executedAt: previous?.executedAt ?? event.at,
        durationMs: previous?.durationMs,
        conversation: event.conversation ?? previous?.conversation,
        path: event.path ?? previous?.path,
        isInternalDiscovery: internal,
      }
      const exists = Boolean(previous)
      const toolCalls = { ...baseClosed.toolCalls, [event.id]: record }
      const toolOrder = exists ? baseClosed.toolOrder : [...baseClosed.toolOrder, event.id]
      let cleanTimeline = stripTransientRetries(baseClosed.timeline)
      if (!internal && !isSubagentEvent) {
        cleanTimeline = finalizeStreamingAssistantTimeline(cleanTimeline)
      }
      const inTimeline = cleanTimeline.some(
        (entry) => entry.kind === 'tool_call' && entry.callId === event.id,
      )
      const timeline =
        !internal && !isSubagentEvent && !inTimeline
          ? [
              ...cleanTimeline,
              {
                id: `tool-${event.id}`,
                kind: 'tool_call' as const,
                callId: event.id,
                at: event.at,
              },
            ]
          : cleanTimeline

      return {
        ...baseClosed,
        discoveryActive: internal ? true : baseClosed.discoveryActive,
        discoveryToolsSearched: internal
          ? baseClosed.discoveryToolsSearched + 1
          : baseClosed.discoveryToolsSearched,
        streamingMessageId: !internal && !isSubagentEvent ? null : baseClosed.streamingMessageId,
        toolCalls,
        toolOrder,
        timeline,
      }
    }

    case 'tool.progress': {
      const baseClosed = isSubagentEvent ? nextBase : finalizeActiveReasoning(nextBase, event.at)
      const previous = baseClosed.toolCalls[event.id]
      const internal = previous?.isInternalDiscovery ?? isInternalDiscoveryTool(event.name)
      const combinedOutput = capToolOutputForMemory(
        event.output
          ? previous?.progressOutput
            ? `${previous.progressOutput}${event.output}`
            : event.output
          : previous?.progressOutput,
      )
      const updated: TideToolCallRecord = {
        id: event.id,
        name: event.name || previous?.name || 'tool',
        tool: event.tool ?? previous?.tool,
        server: event.server ?? previous?.server,
        intent: event.intent ?? previous?.intent,
        arguments: previous?.arguments ?? {},
        status: previous && previous.status !== 'running' ? previous.status : 'running',
        progressOutput: combinedOutput,
        progressDetail: event.detail ?? previous?.progressDetail,
        liveTokens: event.live_tokens ?? previous?.liveTokens,
        startedAt: previous?.startedAt ?? event.at,
        executedAt: previous?.executedAt,
        endedAt: previous?.endedAt,
        durationMs: previous?.durationMs,
        conversation: event.conversation ?? previous?.conversation,
        path: event.path ?? previous?.path,
        isInternalDiscovery: internal,
      }
      const toolCalls = { ...baseClosed.toolCalls, [event.id]: updated }
      const toolOrder = previous ? baseClosed.toolOrder : [...baseClosed.toolOrder, event.id]
      let cleanTimeline = stripTransientRetries(baseClosed.timeline)
      if (!internal && !isSubagentEvent) {
        cleanTimeline = finalizeStreamingAssistantTimeline(cleanTimeline)
      }
      const inTimeline = cleanTimeline.some(
        (entry) => entry.kind === 'tool_call' && entry.callId === event.id,
      )
      const timeline =
        !internal && !isSubagentEvent && !inTimeline
          ? [
              ...cleanTimeline,
              {
                id: `tool-${event.id}`,
                kind: 'tool_call' as const,
                callId: event.id,
                at: event.at,
              },
            ]
          : cleanTimeline
      return {
        ...baseClosed,
        discoveryActive: internal ? true : baseClosed.discoveryActive,
        streamingMessageId: !internal && !isSubagentEvent ? null : baseClosed.streamingMessageId,
        toolCalls,
        toolOrder,
        timeline,
      }
    }

    case 'tool.result': {
      const previous = state.toolCalls[event.id]
      const internal = previous?.isInternalDiscovery ?? isInternalDiscoveryTool(event.name)
      const status = event.status === 'errored' || Boolean(event.error) ? 'errored' : 'completed'
      const resolvedOutput = capToolOutputForMemory(
        event.output ??
          (event.result !== undefined
            ? JSON.stringify(event.result, null, 2)
            : previous?.progressOutput),
      )
      const execStartIso = previous?.executedAt ?? previous?.startedAt ?? event.at
      const execStartMs = Date.parse(execStartIso)
      const endMs = Date.parse(event.at)
      const durationMs =
        typeof event.duration_ms === 'number' && event.duration_ms >= 0
          ? event.duration_ms
          : Number.isFinite(execStartMs) && Number.isFinite(endMs) && endMs >= execStartMs
            ? Math.round(endMs - execStartMs)
            : undefined
      const updated: TideToolCallRecord = {
        id: event.id,
        name: event.name || previous?.name || 'tool',
        tool: event.tool ?? previous?.tool,
        server: event.server ?? previous?.server,
        intent: previous?.intent,
        arguments: previous?.arguments ?? {},
        status,
        progressOutput: resolvedOutput !== undefined ? undefined : previous?.progressOutput,
        progressDetail: previous?.progressDetail,
        liveTokens: previous?.liveTokens,
        output: resolvedOutput,
        result: event.result,
        diff: event.diff,
        error: event.error,
        startedAt: previous?.startedAt ?? event.at,
        executedAt: execStartIso,
        endedAt: event.at,
        durationMs,
        conversation: event.conversation ?? previous?.conversation,
        path: event.path ?? previous?.path,
        isInternalDiscovery: internal,
      }
      const toolCalls = { ...state.toolCalls, [event.id]: updated }
      const toolOrder = previous ? state.toolOrder : [...state.toolOrder, event.id]
      const mayHaveMutatedWorkspace =
        !internal &&
        (Boolean(event.diff) ||
          /(?:write|edit|patch|replace|create|delete|remove|move|rename|bash|shell|exec|command|git|revert|restore)/i.test(
            `${updated.name} ${updated.tool ?? ''}`,
          ))
      return {
        ...nextBase,
        ...(mayHaveMutatedWorkspace
          ? { workspaceVersion: state.workspaceVersion + 1 }
          : {}),
        discoveryActive: internal ? false : state.discoveryActive,
        toolCalls,
        toolOrder,
      }
    }

    case 'turn.retry': {
      if (isSubagentEvent) return nextBase
      const cleanMessage = sanitizeRetryDiagnostic(event.code, event.message)
      const retryInMs = Math.max(0, event.retry_in_ms || 0)
      const retryItem: TideTimelineItem = {
        id: 'active-turn-retry',
        kind: 'retry',
        attempt: event.attempt,
        max: event.max,
        message: cleanMessage,
        retryInMs,
        code: event.code,
        at: event.at,
      }
      const existingIdx = state.timeline.findLastIndex((entry) => entry.kind === 'retry')
      const timeline =
        existingIdx === -1
          ? [...state.timeline, retryItem]
          : state.timeline.map((entry, idx) => (idx === existingIdx ? retryItem : entry))
      return {
        ...nextBase,
        activeRetry: {
          source: 'provider',
          attempt: event.attempt,
          max: event.max,
          code: event.code,
          message: cleanMessage,
          retryInMs,
          retryAtMs: Date.now() + retryInMs,
          at: event.at,
        },
        timeline,
      }
    }

    case 'mode.changed': {
      if (isSubagentEvent) return nextBase
      return {
        ...nextBase,
        mode: event.mode,
      }
    }

    case 'plan.updated': {
      if (isSubagentEvent) return nextBase
      let todos = state.todos
      if (event.todo) {
        const incoming = event.todo
        const idx = todos.findIndex((item) => item.id === incoming.id)
        if (idx === -1) {
          todos = [...todos, incoming]
        } else {
          todos = todos.map((item, i) =>
            i === idx
              ? {
                  ...item,
                  ...incoming,
                  title: (incoming.title && incoming.title.trim()) || item.title,
                }
              : item,
          )
        }
      }
      let timeline = state.timeline
      if (todos.length > 0) {
        const lastUserIdx = timeline.findLastIndex((entry) => entry.kind === 'user_message')
        const hasTaskListInCurrentTurn = timeline
          .slice(lastUserIdx + 1)
          .some((entry) => entry.kind === 'task_list')
        if (!hasTaskListInCurrentTurn) {
          const baseClosed = finalizeActiveReasoning(nextBase, event.at)
          const filtered = baseClosed.timeline.filter((entry) => entry.kind !== 'task_list')
          timeline = [
            ...filtered,
            {
              id: 'conversation-tasks',
              kind: 'task_list',
              at: event.at,
            },
          ]
          return {
            ...baseClosed,
            goal: event.goal ?? state.goal,
            todos,
            activeTurnHasTodos: state.activeTurnHasTodos || Boolean(event.todo),
            timeline,
          }
        }
      }
      return {
        ...nextBase,
        goal: event.goal ?? state.goal,
        todos,
        activeTurnHasTodos: state.activeTurnHasTodos || Boolean(event.todo),
      }
    }

    case 'widget.updated': {
      if (isSubagentEvent) return nextBase
      return {
        ...nextBase,
        widgets: {
          ...state.widgets,
          [event.id]: { id: event.id, kind: event.kind, state: event.state ?? {} },
        },
      }
    }

    case 'preview.updated': {
      if (isSubagentEvent) return nextBase
      const alreadyInTimeline = state.timeline.some(
        (entry) => entry.kind === 'preview' && entry.previewId === event.id,
      )
      return {
        ...nextBase,
        previews: {
          ...state.previews,
          [event.id]: {
            id: event.id,
            url: normalizePreviewUrl(event.url) ?? state.previews[event.id]?.url,
            status: event.status ?? state.previews[event.id]?.status,
            payload: event.payload ?? state.previews[event.id]?.payload,
          },
        },
        timeline: alreadyInTimeline
          ? state.timeline
          : [
              ...state.timeline,
              {
                id: `preview-${event.id}`,
                kind: 'preview',
                previewId: event.id,
                at: event.at || new Date().toISOString(),
                seq: event.seq,
              },
            ],
      }
    }

    case 'queue.updated': {
      if (isSubagentEvent) return nextBase
      if (event.action === 'cleared') {
        return { ...nextBase, queue: [] }
      }
      if (event.action === 'started' || event.action === 'cancelled') {
        const filtered = state.queue
          .filter((item) => {
            if (event.id && item.id === event.id) return false
            if (
              event.client_message_id &&
              (item.client_message_id === event.client_message_id ||
                item.id === event.client_message_id)
            ) {
              return false
            }
            return true
          })
          .map((item, idx) => ({ ...item, position: idx + 1 }))
        return { ...nextBase, queue: filtered }
      }
      if (event.action === 'queued') {
        const id = event.id ?? event.client_message_id ?? `q-${String(event.seq)}`
        const existingIdx = state.queue.findIndex(
          (item) =>
            item.id === id ||
            (Boolean(event.client_message_id) &&
              (item.client_message_id === event.client_message_id ||
                item.id === event.client_message_id)),
        )
        const nextEntry = {
          id,
          message: event.message ?? (existingIdx >= 0 ? state.queue[existingIdx]!.message : ''),
          position:
            event.position ??
            (existingIdx >= 0 ? state.queue[existingIdx]!.position : state.queue.length + 1),
          status: 'queued',
          client_message_id: event.client_message_id,
          inject: event.inject,
          attachment_count: event.attachment_count,
          created_at: event.at,
        }
        const nextQueue =
          existingIdx >= 0
            ? state.queue.map((item, idx) => (idx === existingIdx ? nextEntry : item))
            : [...state.queue, nextEntry]
        return {
          ...nextBase,
          queue: nextQueue.map((item, idx) => ({ ...item, position: idx + 1 })),
        }
      }
      return nextBase
    }

    case 'task.updated': {
      return {
        ...nextBase,
        backgroundTasks: {
          ...state.backgroundTasks,
          [event.task_id]: {
            task_id: event.task_id,
            status: event.status,
            tool: event.tool,
            label: event.label,
            elapsed_ms: event.elapsed_ms,
            error: event.error,
          },
        },
      }
    }

    case 'file.changed': {
      const action: 'created' | 'modified' | 'deleted' =
        event.action === 'created'
          ? 'created'
          : event.action === 'deleted'
            ? 'deleted'
            : 'modified'
      const changedFiles = {
        ...state.changedFiles,
        [event.path]: action,
      }
      const existingIdx = state.workspaceFiles.findIndex((entry) => entry.path === event.path)
      let workspaceFiles = state.workspaceFiles
      if (action === 'deleted') {
        workspaceFiles = workspaceFiles.filter((entry) => entry.path !== event.path)
      } else if (existingIdx === -1) {
        workspaceFiles = [
          ...workspaceFiles,
          {
            path: event.path,
            name: event.path.split('/').at(-1),
            size: event.size,
            modified_at: event.at,
            lastAction: action,
          },
        ]
      } else {
        workspaceFiles = workspaceFiles.map((entry, idx) =>
          idx === existingIdx
            ? { ...entry, size: event.size ?? entry.size, modified_at: event.at, lastAction: action }
            : entry,
        )
      }
      return {
        ...nextBase,
        workspaceVersion: state.workspaceVersion + 1,
        changedFiles,
        workspaceFiles,
      }
    }

    case 'context': {
      if (isSubagentEvent) return nextBase
      const prevWindow = state.contextWindow
      const used = event.tokens > 0 ? event.tokens : (prevWindow?.used_tokens ?? 0)
      const windowKnown = event.window_known ?? prevWindow?.window_known
      const nextWindow =
        event.window && event.window > 0
          ? event.window
          : event.limit && event.limit > 0
            ? event.limit
            : prevWindow?.max_tokens
      const nextLimit =
        event.limit && event.limit > 0 ? event.limit : prevWindow?.limit
      const denom = nextLimit && nextLimit > 0 ? nextLimit : nextWindow
      const ratio =
        windowKnown !== false && typeof event.pressure === 'number' && event.pressure > 0
          ? event.pressure
          : windowKnown !== false && denom && denom > 0
            ? Math.round((used / denom) * 10000) / 10000
            : prevWindow?.ratio
      const mergedBreakdown = event.breakdown
        ? {
            ...event.breakdown,
            tool_list:
              event.breakdown.tool_list ?? prevWindow?.breakdown?.tool_list,
          }
        : prevWindow?.breakdown

      return {
        ...nextBase,
        contextWindow: {
          used_tokens: used,
          max_tokens: windowKnown === false ? undefined : nextWindow,
          limit: windowKnown === false ? undefined : nextLimit,
          available:
            windowKnown !== false && denom && denom > 0
              ? Math.max(0, denom - used)
              : prevWindow?.available,
          ratio: windowKnown === false ? undefined : ratio,
          compact_at: event.compact_at ?? prevWindow?.compact_at,
          window_known: windowKnown,
          compactions: prevWindow?.compactions ?? 0,
          compacting: prevWindow?.compacting,
          breakdown: mergedBreakdown,
        },
      }
    }

    case 'context.compacting': {
      if (isSubagentEvent) return nextBase
      const prevWindow = state.contextWindow
      const usedBefore = event.used_tokens ?? prevWindow?.used_tokens
      const existingRunningIdx = nextBase.timeline.findLastIndex(
        (entry) => entry.kind === 'compaction' && entry.status === 'running',
      )
      const nextTimeline =
        existingRunningIdx >= 0
          ? nextBase.timeline.map((entry, idx) =>
              idx === existingRunningIdx && entry.kind === 'compaction'
                ? {
                    ...entry,
                    tokensBefore: entry.tokensBefore ?? usedBefore,
                    strategy: entry.strategy ?? event.strategy,
                  }
                : entry,
            )
          : [
              ...nextBase.timeline,
              {
                id: `compaction-${String(event.seq)}`,
                kind: 'compaction' as const,
                status: 'running' as const,
                at: event.at,
                tokensBefore: usedBefore,
                strategy: event.strategy,
              },
            ]
      return {
        ...nextBase,
        timeline: nextTimeline,
        contextWindow: {
          used_tokens: usedBefore ?? 0,
          compactions: prevWindow?.compactions ?? 0,
          ...prevWindow,
          compacting: true,
        },
      }
    }

    case 'context.compacted': {
      if (isSubagentEvent) return nextBase
      const prevWindow = state.contextWindow
      if (!event.cutoff_seq || event.cutoff_seq <= 0) {
        return {
          ...nextBase,
          timeline: nextBase.timeline.filter(
            (entry) => !(entry.kind === 'compaction' && entry.status === 'running'),
          ),
          contextWindow: prevWindow ? { ...prevWindow, compacting: false } : prevWindow,
        }
      }
      const used = event.used_tokens ?? prevWindow?.used_tokens ?? 0
      const max = prevWindow?.max_tokens
      const limit = prevWindow?.limit
      const denom = limit && limit > 0 ? limit : max
      const windowKnown = prevWindow?.window_known

      const resolveCompactionMetrics = (fallbackBefore?: number) => {
        let resolvedBefore = event.tokens_before ?? fallbackBefore
        if (
          used > 0 &&
          typeof event.tokens_freed === 'number' &&
          event.tokens_freed > 0 &&
          (!resolvedBefore || resolvedBefore < used + event.tokens_freed)
        ) {
          resolvedBefore = used + event.tokens_freed
        }
        const computedFreed =
          resolvedBefore && used > 0 && resolvedBefore > used
            ? resolvedBefore - used
            : event.tokens_freed
        return { resolvedBefore, computedFreed }
      }

      const runningIdx = nextBase.timeline.findLastIndex(
        (entry) => entry.kind === 'compaction' && entry.status === 'running',
      )
      const nextTimeline =
        runningIdx >= 0
          ? nextBase.timeline.map((entry, idx) => {
              if (idx !== runningIdx || entry.kind !== 'compaction') return entry
              const { resolvedBefore, computedFreed } = resolveCompactionMetrics(
                entry.tokensBefore,
              )
              return {
                ...entry,
                status: 'completed' as const,
                endedAt: event.at,
                cutoffSeq: event.cutoff_seq,
                tokensBefore: resolvedBefore,
                tokensAfter: used > 0 ? used : entry.tokensAfter,
                tokensFreed: computedFreed,
                summary: event.summary ?? entry.summary,
              }
            })
          : (() => {
              const { resolvedBefore, computedFreed } = resolveCompactionMetrics(undefined)
              return [
                ...nextBase.timeline,
                {
                  id: `compaction-${String(event.seq)}`,
                  kind: 'compaction' as const,
                  status: 'completed' as const,
                  at: event.at,
                  endedAt: event.at,
                  cutoffSeq: event.cutoff_seq,
                  tokensBefore: resolvedBefore,
                  tokensAfter: used > 0 ? used : undefined,
                  tokensFreed: computedFreed,
                  summary: event.summary,
                },
              ]
            })()

      return {
        ...nextBase,
        timeline: nextTimeline,
        contextWindow: {
          ...prevWindow,
          used_tokens: used,
          max_tokens: max,
          limit,
          available:
            windowKnown !== false && denom && denom > 0
              ? Math.max(0, denom - used)
              : prevWindow?.available,
          ratio:
            windowKnown !== false && denom && denom > 0
              ? Math.round((used / denom) * 10000) / 10000
              : prevWindow?.ratio,
          compactions: (prevWindow?.compactions ?? 0) + 1,
          compacting: false,
          cutoff_seq: event.cutoff_seq,
          summary: event.summary ?? prevWindow?.summary,
        },
      }
    }

    case 'conversation.updated': {
      if (isSubagentEvent || !event.title) return nextBase
      const cleanTitle = event.title.trim()
      if (!cleanTitle) return nextBase
      return {
        ...nextBase,
        title: cleanTitle,
        conversations: state.conversationId
          ? state.conversations.map((item) =>
              item.id === state.conversationId ? { ...item, title: cleanTitle } : item,
            )
          : state.conversations,
      }
    }

    case 'usage.updated': {
      if (isSubagentEvent) return nextBase
      const hasStepTokens =
        (event.input_tokens ?? 0) > 0 ||
        (event.output_tokens ?? 0) > 0 ||
        (event.reasoning_tokens ?? 0) > 0
      const nextUsage = hasStepTokens
        ? {
            inputTokens: state.usage.inputTokens + (event.input_tokens ?? 0),
            outputTokens: state.usage.outputTokens + (event.output_tokens ?? 0),
            reasoningTokens: state.usage.reasoningTokens + (event.reasoning_tokens ?? 0),
            cacheReadTokens: state.usage.cacheReadTokens + (event.cache_read_tokens ?? 0),
            llmCalls: state.usage.llmCalls + 1,
          }
        : state.usage

      const prevWindow = state.contextWindow
      const nextUsed =
        event.used_tokens ??
        prevWindow?.used_tokens ??
        (nextUsage.inputTokens + nextUsage.outputTokens > 0
          ? nextUsage.inputTokens + nextUsage.outputTokens
          : 0)
      const nextMax = event.max_tokens ?? prevWindow?.max_tokens
      const nextLimit = prevWindow?.limit
      const denom = nextLimit && nextLimit > 0 ? nextLimit : nextMax
      const windowKnown =
        event.max_tokens !== undefined && event.max_tokens > 0
          ? true
          : prevWindow?.window_known
      const nextContextWindow =
        nextUsed > 0
          ? {
              ...prevWindow,
              used_tokens: nextUsed,
              max_tokens: windowKnown === false ? undefined : nextMax,
              limit: windowKnown === false ? undefined : nextLimit,
              available:
                windowKnown !== false && denom && denom > 0
                  ? Math.max(0, denom - nextUsed)
                  : prevWindow?.available,
              ratio:
                windowKnown === false
                  ? undefined
                  : (event.ratio ??
                    (denom && denom > 0
                      ? Math.round((nextUsed / denom) * 10000) / 10000
                      : prevWindow?.ratio)),
              window_known: windowKnown,
              compactions: prevWindow?.compactions ?? 0,
              compacting: prevWindow?.compacting,
              breakdown: prevWindow?.breakdown,
            }
          : prevWindow

      let nextTimeline = nextBase.timeline
      if (hasStepTokens) {
        const lastUserIdx = nextTimeline.findLastIndex(
          (item) => item.kind === 'user_message',
        )
        if (lastUserIdx >= 0) {
          const userEntry = nextTimeline[lastUserIdx]
          if (userEntry && userEntry.kind === 'user_message') {
            const prevTurnUsage = userEntry.turnUsage ?? {
              inputTokens: 0,
              outputTokens: 0,
              reasoningTokens: 0,
              cacheReadTokens: 0,
              llmCalls: 0,
            }
            const copy = [...nextTimeline]
            copy[lastUserIdx] = {
              ...userEntry,
              turnUsage: {
                inputTokens: prevTurnUsage.inputTokens + (event.input_tokens ?? 0),
                outputTokens: prevTurnUsage.outputTokens + (event.output_tokens ?? 0),
                reasoningTokens: prevTurnUsage.reasoningTokens + (event.reasoning_tokens ?? 0),
                cacheReadTokens: prevTurnUsage.cacheReadTokens + (event.cache_read_tokens ?? 0),
                llmCalls: prevTurnUsage.llmCalls + 1,
              },
            }
            nextTimeline = copy
          }
        }
      }

      return {
        ...nextBase,
        timeline: nextTimeline,
        usage: nextUsage,
        contextWindow: nextContextWindow,
      }
    }

    case 'approval.requested': {
      const baseClosed = isSubagentEvent ? nextBase : finalizeActiveReasoning(nextBase, event.at)
      const record: TideApprovalRecord = {
        id: event.id,
        kind: event.kind,
        responseType: event.response_type,
        action: event.action,
        tool: event.tool,
        server: event.server,
        params: event.params ?? {},
        risk: event.risk,
        callId: event.call_id,
        card: event.card,
        reason: event.reason,
        guard: event.guard,
        question: event.question,
        content: event.content,
        steps: normalizePlanSteps(event.steps ?? event.params?.steps),
        approveLabel: event.approve_label,
        denyLabel: event.deny_label,
        recommended: event.recommended,
        allowMultiple: event.allow_multiple,
        form: event.form,
        choices: event.choices,
        allowCustom: event.allow_custom,
        defaultValue: event.default,
        placeholder: event.placeholder,
        multiline: event.multiline,
        fromMode: event.from,
        toMode: event.to,
        fromLabel: event.from_label,
        toLabel: event.to_label,
        timeoutMs: event.timeout_ms,
        status: 'pending',
        requestedAt: event.at,
        conversation: event.conversation,
        path: event.path,
      }
      const exists = Boolean(baseClosed.approvals[event.id])
      const approvals = { ...baseClosed.approvals, [event.id]: record }
      const approvalOrder = exists
        ? baseClosed.approvalOrder
        : [...baseClosed.approvalOrder, event.id]
      const timeline =
        !exists && event.kind !== 'client_tool' && event.kind !== 'mode_switch'
          ? [
              ...baseClosed.timeline,
              {
                id: `approval-${event.id}`,
                kind: 'approval' as const,
                approvalId: event.id,
                at: event.at,
              },
            ]
          : baseClosed.timeline

      return {
        ...baseClosed,
        status: event.kind === 'mode_switch' ? baseClosed.status : 'waiting_approval',
        streamingMessageId: null,
        approvals,
        approvalOrder,
        timeline,
      }
    }

    case 'approval.resolved': {
      const existing = state.approvals[event.id]
      const resolvedStatus =
        event.decision === 'denied'
          ? 'denied'
          : event.decision === 'answered'
            ? 'answered'
            : 'approved'
      const updated: TideApprovalRecord = existing
        ? {
            ...existing,
            status: resolvedStatus,
            scope: event.scope === 'session' ? 'session' : existing.scope,
            reason: event.reason,
            resolvedAt: event.at,
          }
        : {
            id: event.id,
            kind: 'tool_call',
            action: 'approval',
            params: {},
            status: resolvedStatus,
            scope: event.scope === 'session' ? 'session' : undefined,
            reason: event.reason,
            requestedAt: event.at,
            resolvedAt: event.at,
          }

      const approvals = { ...state.approvals, [event.id]: updated }
      const stillWaiting = Object.values(approvals).some(
        (entry) => entry.status === 'pending' && entry.kind !== 'mode_switch',
      )
      return {
        ...nextBase,
        status: stillWaiting ? 'waiting_approval' : 'running',
        approvals,
      }
    }

    case 'agent.started': {
      const exists = Boolean(state.subagents[event.run])
      const record: TideSubagentRecord = {
        run: event.run,
        agent: event.agent,
        conversation: event.conversation,
        parentRun: event.parent_run,
        task: event.task,
        status: 'running',
        toolCalls: 0,
        durationMs: 0,
        usage: { input_tokens: 0, output_tokens: 0 },
        startedAt: event.at,
      }
      const subagents = { ...state.subagents, [event.run]: record }
      const subagentOrder = exists ? state.subagentOrder : [...state.subagentOrder, event.run]
      const timeline =
        !exists && !event.parent_run
          ? [
              ...state.timeline,
              {
                id: `subagent-${event.run}`,
                kind: 'subagent' as const,
                runId: event.run,
                at: event.at,
              },
            ]
          : state.timeline

      return {
        ...nextBase,
        subagents,
        subagentOrder,
        timeline,
      }
    }

    case 'agent.progress': {
      const prev = state.subagents[event.run]
      const record: TideSubagentRecord = {
        run: event.run,
        agent: event.agent || prev?.agent || 'subagent',
        conversation: event.conversation ?? prev?.conversation,
        parentRun: event.parent_run ?? prev?.parentRun,
        task: prev?.task ?? event.agent,
        status: normalizeSubagentStatus(event.status),
        toolCalls: event.tool_calls,
        durationMs: event.duration_ms,
        usage: event.usage ?? prev?.usage ?? { input_tokens: 0, output_tokens: 0 },
        currentTool: event.current_tool,
        startedAt: prev?.startedAt ?? event.at,
      }
      const subagents = { ...state.subagents, [event.run]: record }
      const subagentOrder = prev ? state.subagentOrder : [...state.subagentOrder, event.run]
      return {
        ...nextBase,
        subagents,
        subagentOrder,
      }
    }

    case 'agent.ended': {
      const prev = state.subagents[event.run]
      const record: TideSubagentRecord = {
        run: event.run,
        agent: event.agent || prev?.agent || 'subagent',
        conversation: event.conversation ?? prev?.conversation,
        parentRun: event.parent_run ?? prev?.parentRun,
        task: prev?.task ?? event.agent,
        status: normalizeSubagentStatus(event.status),
        toolCalls: event.tool_calls,
        durationMs: event.duration_ms,
        usage: event.usage ?? prev?.usage ?? { input_tokens: 0, output_tokens: 0 },
        result: event.result,
        error: event.error,
        startedAt: prev?.startedAt ?? event.at,
        endedAt: event.at,
      }
      const subagents = { ...state.subagents, [event.run]: record }
      const subagentOrder = prev ? state.subagentOrder : [...state.subagentOrder, event.run]
      return {
        ...nextBase,
        subagents,
        subagentOrder,
      }
    }

    case 'error': {
      if (isSubagentEvent) return nextBase
      if (isRestartInterruptionError(event.code, event.message)) {
        return settleInterruptedTurn(nextBase, event.at, 'daemon_restarted')
      }
      const settled = settleOrphanedRuntimeWork(nextBase, event.at, 'cancelled')
      const err = {
        code: event.code,
        message: event.message,
        retryable: event.retryable,
        at: event.at,
      }
      return {
        ...settled,
        status: 'error',
        activeTurnHasTodos: false,
        error: err,
        timeline: [
          ...settled.timeline,
          {
            id: `error-${String(event.seq)}`,
            kind: 'error',
            code: event.code,
            message: event.message,
            retryable: event.retryable,
            at: event.at,
          },
        ],
      }
    }

    case 'turn.ended': {
      if (isSubagentEvent) return nextBase
      if (
        event.status === 'interrupted' ||
        event.status === 'cancelled' ||
        event.status === 'aborted'
      ) {
        const interrupted = settleInterruptedTurn(nextBase, event.at)
        return {
          ...interrupted,
          workspaceVersion: interrupted.workspaceVersion + 1,
        }
      }

      const settled = settleOrphanedRuntimeWork(
        nextBase,
        event.at,
        event.status === 'errored' ? 'cancelled' : 'completed',
      )

      const hasPendingApprovals = Object.values(settled.approvals).some(
        (entry) => entry.status === 'pending' && entry.kind !== 'mode_switch',
      )
      const wasInterrupted = settled.turnStatus === 'interrupted'
      const nextStatus = hasPendingApprovals
        ? 'waiting_approval'
        : (event.status === 'errored' && !wasInterrupted) || settled.status === 'error'
          ? 'error'
          : 'idle'

      return {
        ...settled,
        status: nextStatus,
        turnStatus: wasInterrupted ? 'interrupted' : (event.status ?? 'done'),
        activeTurnHasTodos: nextStatus === 'error' ? false : settled.activeTurnHasTodos,
        workspaceVersion: settled.workspaceVersion + 1,
      }
    }
  }
}

/**
 * Pure reducer for the user-wide `GET /v1/events` SSE stream: keeps `state.conversations`
 * running/waiting/idle indicators and background auto-generated titles synchronized in real time
 * even when the user is viewing a different session or an empty draft.
 */
export function reduceGlobalTideEnvelope(
  state: TideRuntimeState,
  envelope: TideSSEEnvelope,
): TideRuntimeState {
  const { event } = envelope
  if (event.type === 'conversation') return state

  const raw = event as unknown as Record<string, unknown>
  const convId = typeof raw.conversation === 'string' ? raw.conversation : undefined
  const parentId = typeof raw.parent === 'string' ? raw.parent : undefined
  const eventAgent = typeof raw.agent === 'string' ? raw.agent : state.agent
  if (!convId || parentId || convId.startsWith('sub_')) {
    return state
  }
  if (state.agent && eventAgent && eventAgent !== state.agent) {
    return state
  }

  const isBackground = convId !== state.conversationId
  let nextStatus: TideConversationWireStatus | undefined
  let nextTitle: string | undefined
  let unreadChange: 'mark' | 'clear' | undefined

  switch (event.type) {
    case 'turn.started':
    case 'thinking.delta':
    case 'text.delta':
    case 'tool.call':
    case 'tool.progress':
    case 'tool.result':
    case 'turn.retry': {
      nextStatus = 'running'
      if (isBackground && state.unreadConversations[convId]) {
        unreadChange = 'clear'
      }
      break
    }
    case 'message': {
      if (event.role === 'user') {
        nextStatus = 'running'
        if (isBackground && state.unreadConversations[convId]) {
          unreadChange = 'clear'
        }
      }
      break
    }
    case 'approval.requested': {
      nextStatus = event.kind === 'mode_switch' ? 'running' : 'waiting_approval'
      if (isBackground && event.kind !== 'mode_switch') {
        unreadChange = 'mark'
      }
      break
    }
    case 'approval.resolved': {
      nextStatus = 'running'
      if (isBackground && state.unreadConversations[convId]) {
        unreadChange = 'clear'
      }
      break
    }
    case 'turn.ended':
    case 'error': {
      nextStatus = 'idle'
      if (isBackground) {
        unreadChange = 'mark'
      }
      break
    }
    case 'conversation.updated': {
      if (event.title?.trim()) {
        nextTitle = event.title.trim()
      }
      break
    }
    default:
      break
  }

  let nextUnread = state.unreadConversations
  if (unreadChange === 'mark' && !state.unreadConversations[convId]) {
    nextUnread = { ...state.unreadConversations, [convId]: true }
  } else if (unreadChange === 'clear' && state.unreadConversations[convId]) {
    nextUnread = { ...state.unreadConversations }
    delete nextUnread[convId]
  }

  if (!nextStatus && !nextTitle && nextUnread === state.unreadConversations) {
    return state
  }

  const idx = state.conversations.findIndex((item) => item.id === convId)
  if (idx === -1) {
    const entry: TideConversationListItem = {
      id: convId,
      agent: eventAgent || state.agent,
      title: nextTitle || 'New conversation',
      status: nextStatus ?? 'idle',
      updated_at: event.at || new Date().toISOString(),
    }
    return {
      ...state,
      unreadConversations: nextUnread,
      conversations: [entry, ...state.conversations],
    }
  }

  const current = state.conversations[idx]
  if (!current) return state
  const resolvedTitle = nextTitle ?? current.title
  const resolvedStatus = nextStatus ?? current.status
  if (
    resolvedTitle === current.title &&
    resolvedStatus === current.status &&
    nextUnread === state.unreadConversations
  ) {
    return state
  }

  const nextConversations = [...state.conversations]
  nextConversations[idx] = {
    ...current,
    title: resolvedTitle,
    status: resolvedStatus,
    updated_at: event.at || current.updated_at,
  }
  return {
    ...state,
    ...(convId === state.conversationId && nextTitle ? { title: nextTitle } : {}),
    unreadConversations: nextUnread,
    conversations: nextConversations,
  }
}

function todoStateToTaskState(status: TideTodoItem['status']): Task['state'] {
  if (status === 'done' || status === 'completed') return 'done'
  if (status === 'in_progress') return 'active'
  return 'pending'
}

function conciseTodoTitle(raw: string): string {
  const trimmed = raw.trim()
  const sep = trimmed.indexOf(': ')
  if (sep >= 12) {
    const subject = trimmed.slice(0, sep).trim()
    const rest = trimmed.slice(sep + 2).trim()
    if (
      rest.length >= 24 &&
      (rest.length > subject.length ||
        rest.toLowerCase().startsWith(subject.slice(0, 10).toLowerCase()))
    ) {
      return subject
    }
  }
  return trimmed
}

export type SelectTideTasksOptions = {
  includeTodos?: boolean
  includeBackgroundTasks?: boolean
  includeSubagents?: boolean
  includeToolCalls?: boolean
  todosOnly?: boolean
  backgroundOnly?: boolean
}

/**
 * Maps live `plan.updated` todos, background tasks, sub-agent runs, and optionally tool calls into TaskList `Task[]`.
 */
export function selectTideTasks(
  state: TideRuntimeState,
  options: SelectTideTasksOptions = {},
): Task[] {
  const tasks: Task[] = []
  const includeTodos = options.backgroundOnly
    ? false
    : options.todosOnly
      ? true
      : (options.includeTodos ?? true)
  const includeBackgroundTasks = options.todosOnly
    ? false
    : options.backgroundOnly
      ? true
      : (options.includeBackgroundTasks ?? true)
  const includeSubagents =
    options.todosOnly || options.backgroundOnly
      ? false
      : (options.includeSubagents ?? true)
  const includeToolCalls =
    options.todosOnly || options.backgroundOnly
      ? false
      : (options.includeToolCalls ?? false)

  if (includeTodos) {
    const hasExplicitInProgress = state.todos.some((todo) => todo.status === 'in_progress')
    let promotedFirstPending = false

    for (const todo of state.todos) {
      let mappedState = todoStateToTaskState(todo.status)
      if (
        !hasExplicitInProgress &&
        !promotedFirstPending &&
        state.status === 'running' &&
        mappedState === 'pending'
      ) {
        mappedState = 'active'
        promotedFirstPending = true
      }
      tasks.push({
        id: `todo-${todo.id}`,
        label: conciseTodoTitle(todo.title),
        state: mappedState,
      })
    }
  }

  if (includeBackgroundTasks) {
    for (const bg of Object.values(state.backgroundTasks)) {
      const bgState: Task['state'] =
        bg.status === 'running' || bg.status === 'pending' ? 'active' : 'done'
      tasks.push({
        id: `bg-${bg.task_id}`,
        label: bg.label || `${bg.tool ?? 'task'} (${bg.status})`,
        state: bgState,
      })
    }
  }

  if (includeSubagents) {
    for (const runId of state.subagentOrder) {
      const sub = state.subagents[runId]
      if (!sub) continue
      const taskState =
        sub.status === 'completed' || sub.status === 'failed' || sub.status === 'cancelled'
          ? 'done'
          : sub.status === 'running'
            ? 'active'
            : 'pending'
      const suffix =
        sub.status === 'running' && sub.currentTool
          ? ` (${formatToolDisplayName(sub.currentTool)})`
          : sub.status === 'failed'
            ? ' (failed)'
            : ''
      tasks.push({
        id: `run-${sub.run}`,
        label: `${sub.agent}: ${sub.task}${suffix}`,
        state: taskState,
      })
    }
  }

  if (includeToolCalls) {
    for (const callId of state.toolOrder) {
      const call = state.toolCalls[callId]
      if (!call || call.isInternalDiscovery) continue
      tasks.push({
        id: `tool-${call.id}`,
        label: formatToolDisplayName(call.name, call),
        state: call.status === 'running' ? 'active' : 'done',
      })
    }
  }

  return tasks
}

/**
 * Converts a TideRT `approval.requested` (`kind === "question"`) record into QuestionCard's `Question`.
 */
export function approvalToQuestion(approval: TideApprovalRecord): Question {
  const choices = approval.choices ?? []
  const options: QuestionOption[] = choices.map((label) => ({ label }))
  if (approval.allowCustom || options.length === 0) {
    options.push({
      label: approval.placeholder || 'Write a custom answer...',
      freeform: true,
    })
  }
  return {
    prompt: approval.question || approval.card || `Input requested for ${approval.action}`,
    description: approval.card && approval.question ? approval.card : undefined,
    options,
  }
}

export function isPlanApproval(approval?: TideApprovalRecord | null): boolean {
  if (!approval) return false
  if (approval.responseType === 'plan') return true
  if (approval.kind === 'plan' || approval.action === 'approve_plan') return true
  return false
}

/**
 * Extracts chronological multi-plan session history (`Plan #1`, `Plan #2`, ...)
 * from live SSE events and `?include=parts` hydration, handling revision feedback,
 * in-place Markdown edits, superseded versions, and interrupted turns.
 */
export function selectTidePlans(state: TideRuntimeState): PlanDocumentEntry[] {
  const records = state.approvalOrder
    .map((id) => state.approvals[id])
    .filter((entry): entry is TideApprovalRecord => isPlanApproval(entry))

  return records.map((record, idx) => {
    const version = idx + 1
    const hasLaterPlan = idx < records.length - 1
    const title =
      record.question?.trim() ||
      (typeof record.params.title === 'string' ? record.params.title.trim() : '') ||
      record.card?.split('\n')[0]?.trim() ||
      `Plan #${String(version)}`
    const steps = record.steps ?? normalizePlanSteps(record.params.steps)
    const content =
      record.content ??
      (steps && steps.length > 0
        ? serializePlanStepsToMarkdown(title, steps)
        : (record.card ?? ''))

    const reasonText = record.reason?.trim() ?? ''
    let status: PlanDocumentStatus = 'pending'
    let editedContent: string | undefined
    let feedback: string | undefined

    if (record.status === 'pending') {
      if (hasLaterPlan) {
        status = 'superseded'
      } else if (state.status === 'idle' && state.turnStatus === 'interrupted') {
        status = 'cancelled'
      } else {
        status = 'pending'
      }
    } else if (record.status === 'approved') {
      const wasEdited =
        reasonText.length > 0 &&
        reasonText !== content.trim() &&
        reasonText !== title &&
        !reasonText.startsWith('The user APPROVED')
      if (wasEdited) {
        status = 'edited_approved'
        editedContent = record.reason
      } else {
        status = 'approved'
      }
    } else {
      if (
        reasonText === 'Turn stopped by user' ||
        reasonText === 'Turn interrupted' ||
        reasonText === 'cancelled'
      ) {
        status = 'cancelled'
      } else if (
        reasonText === 'Superseded by new message' ||
        (hasLaterPlan && (!reasonText || reasonText === title))
      ) {
        status = 'superseded'
      } else {
        status = 'changes_requested'
        feedback = reasonText && reasonText !== title ? reasonText : undefined
      }
    }

    return {
      id: record.id,
      version,
      title,
      content,
      steps,
      status,
      editedContent,
      feedback,
      approveLabel: record.approveLabel,
      denyLabel: record.denyLabel,
      createdAt: record.requestedAt,
      resolvedAt: record.resolvedAt,
    }
  })
}

export function selectPendingQuestions(state: TideRuntimeState): TideApprovalRecord[] {
  return state.approvalOrder
    .map((id) => state.approvals[id])
    .filter(
      (entry): entry is TideApprovalRecord =>
        Boolean(entry) &&
        entry.kind === 'question' &&
        !isPlanApproval(entry) &&
        entry.status === 'pending',
    )
}

export function selectPendingModeSwitches(state: TideRuntimeState): TideApprovalRecord[] {
  return state.approvalOrder
    .map((id) => state.approvals[id])
    .filter(
      (entry): entry is TideApprovalRecord =>
        Boolean(entry) && entry.kind === 'mode_switch' && entry.status === 'pending',
    )
}

export function selectPendingApprovals(state: TideRuntimeState): TideApprovalRecord[] {
  return state.approvalOrder
    .map((id) => state.approvals[id])
    .filter(
      (entry): entry is TideApprovalRecord =>
        Boolean(entry) &&
        entry.kind !== 'question' &&
        entry.kind !== 'client_tool' &&
        entry.kind !== 'mode_switch' &&
        entry.status === 'pending',
    )
}

/**
 * Extracts `PlanStep[]` for `PlanCard` from `plan.updated` (`goal` + `todos`), plan approvals, or sub-agent runs.
 */
export function selectTidePlan(state: TideRuntimeState): {
  approval: TideApprovalRecord | null
  title: string
  description?: string
  steps: PlanStep[]
} {
  const planApproval =
    state.approvalOrder
      .map((id) => state.approvals[id])
      .find(
        (entry): entry is TideApprovalRecord =>
          Boolean(entry) &&
          entry.kind !== 'question' &&
          entry.kind !== 'client_tool' &&
          entry.kind !== 'mode_switch' &&
          (Array.isArray(entry.params.steps) ||
            entry.action.toLowerCase().includes('plan') ||
            Boolean(entry.card?.includes('\n- '))),
      ) ?? null

  if (planApproval) {
    const rawSteps = planApproval.params.steps
    let steps: PlanStep[] = []
    if (Array.isArray(rawSteps)) {
      steps = rawSteps.map((step) => {
        if (typeof step === 'string') {
          return { label: step, done: planApproval.status === 'approved' }
        }
        const obj = step as Record<string, unknown>
        return {
          label: String(obj.label ?? obj.title ?? obj.task ?? 'Step'),
          done: Boolean(obj.done) || planApproval.status === 'approved',
        }
      })
    } else if (planApproval.card) {
      steps = planApproval.card
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => line.startsWith('- ') || line.startsWith('* '))
        .map((line) => ({
          label: line.slice(2).trim(),
          done: planApproval.status === 'approved',
        }))
    }

    const title =
      typeof planApproval.params.title === 'string'
        ? planApproval.params.title
        : formatToolDisplayName(planApproval.action, planApproval)
    const description =
      typeof planApproval.params.description === 'string'
        ? planApproval.params.description
        : planApproval.card?.split('\n')[0]

    return {
      approval: planApproval,
      title,
      description,
      steps,
    }
  }

  if (state.todos.length > 0) {
    const steps: PlanStep[] = state.todos.map((todo) => ({
      label: todo.title,
      done: todo.status === 'done' || todo.status === 'completed',
    }))
    return {
      approval: null,
      title: state.goal || state.title || `Plan (${state.agent})`,
      description: `${String(steps.filter((step) => step.done).length)} of ${String(steps.length)} steps completed.`,
      steps,
    }
  }

  const subSteps: PlanStep[] = state.subagentOrder
    .map((id) => state.subagents[id])
    .filter((sub): sub is TideSubagentRecord => Boolean(sub))
    .map((sub) => ({
      label: `${sub.agent}: ${sub.task}`,
      done: sub.status === 'completed',
    }))

  return {
    approval: null,
    title: state.goal || state.title || `Plan (${state.agent})`,
    description:
      subSteps.length > 0
        ? `${String(subSteps.filter((step) => step.done).length)} of ${String(subSteps.length)} runtime steps completed.`
        : undefined,
    steps: subSteps,
  }
}
