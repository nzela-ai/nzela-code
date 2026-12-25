'use client'

import {
  type ComponentType,
  type CSSProperties,
  type ReactElement,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import {
  Clock,
  Lightbulb,
  ListPlus,
  Map as MapIcon,
  Paperclip,
  Pencil,
  RefreshCw,
  Shield,
  Sparkles,
  WifiOff,
  Wrench,
  X,
  Zap,
} from 'lucide-react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'

import { TideModeSwitchBar } from '@/components/tidert/tide-mode-picker'
import { useTideRuntime } from '@/components/tidert/tide-provider'
import { TideComposerTaskBar } from '@/components/tidert/tide-task-list'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  type ChatEffort,
  ChatInput,
  type ChatMention,
  type ChatMode,
  type ChatModel,
  type ChatSkill,
  modelMarkFor,
} from '@/components/ui/chat-input'
import { TextShimmer } from '@/components/ui/text-shimmer'
import type { TideRuntimeStore } from '@/lib/tidert/client'
import type {
  TideActiveRetry,
  TideAgentMode,
  TideMidTurnMode,
  TideQueueItem,
  TideReasoningEffort,
} from '@/lib/tidert/types'
import { cn } from '@/lib/utils'

function iconForMode(icon?: string): ComponentType<{ className?: string }> {
  switch (icon) {
    case 'map':
      return MapIcon
    case 'wrench':
      return Wrench
    case 'shield':
      return Shield
    case 'lightbulb':
      return Lightbulb
    default:
      return Sparkles
  }
}

function resolveModeLabel(mode: TideAgentMode, locale?: string): string {
  if (locale) {
    const short = locale.split('-')[0] ?? locale
    const localized = mode.i18n?.[locale]?.label ?? mode.i18n?.[short]?.label
    if (localized) return localized
  }
  return mode.label || mode.id.charAt(0).toUpperCase() + mode.id.slice(1)
}

function resolveModeDescription(mode: TideAgentMode, locale?: string): string | undefined {
  if (locale) {
    const short = locale.split('-')[0] ?? locale
    const localized = mode.i18n?.[locale]?.description ?? mode.i18n?.[short]?.description
    if (localized) return localized
  }
  return mode.description
}

const DEFAULT_EFFORTS: ChatEffort[] = [
  { value: 'default', label: 'Default', short: 'Auto' },
  { value: 'low', label: 'Low', short: 'Low' },
  { value: 'medium', label: 'Medium', short: 'Medium' },
  { value: 'high', label: 'High', short: 'High' },
  { value: 'xhigh', label: 'Max', short: 'Max' },
]

const COMPOSER_DRAFTS_STORAGE_KEY = 'tidert.composer.drafts.v1'
const MAX_PERSISTED_DRAFTS = 25
const MAX_PERSISTED_DRAFT_CHARS = 65_536

function loadPersistedComposerDrafts(): Record<string, string> {
  if (typeof window === 'undefined') return {}
  try {
    const raw = window.localStorage.getItem(COMPOSER_DRAFTS_STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as unknown
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    const out: Record<string, string> = {}
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === 'string' && v.length > 0) {
        out[k] = v.slice(0, MAX_PERSISTED_DRAFT_CHARS)
      }
    }
    return out
  } catch {
    return {}
  }
}

function persistComposerDrafts(map: Record<string, string>): void {
  if (typeof window === 'undefined') return
  try {
    const entries = Object.entries(map).filter(([, val]) => val.length > 0)
    const trimmed = entries
      .slice(-MAX_PERSISTED_DRAFTS)
      .reduce<Record<string, string>>((acc, [k, v]) => {
        acc[k] = v.slice(0, MAX_PERSISTED_DRAFT_CHARS)
        return acc
      }, {})
    if (Object.keys(trimmed).length === 0) {
      window.localStorage.removeItem(COMPOSER_DRAFTS_STORAGE_KEY)
    } else {
      window.localStorage.setItem(COMPOSER_DRAFTS_STORAGE_KEY, JSON.stringify(trimmed))
    }
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

type ProviderRetryCategory = 'network' | 'rate_limit' | 'timeout' | 'overload'

function classifyProviderRetry(retry: TideActiveRetry): ProviderRetryCategory {
  const hay = `${retry.code ?? ''} ${retry.message}`.toLowerCase()
  if (
    hay.includes('rate_limit') ||
    hay.includes('rate limit') ||
    hay.includes('429') ||
    hay.includes('quota') ||
    hay.includes('too many requests')
  ) {
    return 'rate_limit'
  }
  if (
    hay.includes('timeout') ||
    hay.includes('timed out') ||
    hay.includes('deadline')
  ) {
    return 'timeout'
  }
  if (
    hay.includes('no such host') ||
    hay.includes('network') ||
    hay.includes('unreachable') ||
    hay.includes('connection refused') ||
    hay.includes('connection reset') ||
    hay.includes('broken pipe') ||
    hay.includes('dns') ||
    hay.includes('eof') ||
    hay.includes('dial')
  ) {
    return 'network'
  }
  return 'overload'
}

function formatProviderRetryHeadline(
  category: ProviderRetryCategory,
  isFr: boolean,
): string {
  switch (category) {
    case 'network':
      return isFr
        ? 'Réseau interrompu — nouvelle tentative…'
        : 'Network interrupted — retrying…'
    case 'rate_limit':
      return isFr
        ? 'Limite de débit — reprise automatique…'
        : 'Rate limit reached — auto-resuming…'
    case 'timeout':
      return isFr
        ? 'Délai dépassé — nouvelle tentative…'
        : 'Request timed out — retrying…'
    case 'overload':
      return isFr
        ? 'Service occupé — nouvelle tentative…'
        : 'Provider busy — retrying…'
  }
}

function useRetryCountdown(retryInMs: number): {
  remainingSec: number
  progressPct: number
} {
  const [elapsedMs, setElapsedMs] = useState(0)

  useEffect(() => {
    if (retryInMs <= 0) return
    const started = performance.now()
    const timer = window.setInterval(() => {
      const next = Math.min(retryInMs, Math.round(performance.now() - started))
      setElapsedMs(next)
    }, 200)
    return () => window.clearInterval(timer)
  }, [retryInMs])

  const remainingMs = Math.max(0, retryInMs - elapsedMs)
  const remainingSec = Math.ceil(remainingMs / 1000)
  const progressPct =
    retryInMs > 0 ? Math.min(100, Math.max(4, (elapsedMs / retryInMs) * 100)) : 100
  return { remainingSec, progressPct }
}

function ConnectionRetryCardBody({
  connectionStatus,
  retry,
  isFr,
  onReconnect,
}: {
  connectionStatus: 'connected' | 'reconnecting' | 'offline'
  retry: TideActiveRetry | null
  isFr: boolean
  onReconnect: () => void
}) {
  const isOffline = connectionStatus === 'offline'
  const isDaemonDisconnect =
    !isOffline && (connectionStatus === 'reconnecting' || retry?.source === 'daemon')
  const retryInMs = isOffline ? 0 : (retry?.retryInMs ?? 0)
  const { remainingSec, progressPct } = useRetryCountdown(retryInMs)

  let headline: string
  let detail: string | null = null
  let icon: ReactNode

  if (isOffline) {
    headline = isFr
      ? 'Hors ligne — en attente du réseau…'
      : 'Offline — waiting for network…'
    icon = <WifiOff className="size-3.5 shrink-0 text-warning" aria-hidden />
  } else if (isDaemonDisconnect) {
    headline = isFr
      ? 'Connexion au démon perdue — reconnexion…'
      : 'Daemon connection lost — reconnecting…'
    icon = <WifiOff className="size-3.5 shrink-0 text-warning" aria-hidden />
  } else if (retry) {
    const category = classifyProviderRetry(retry)
    headline = formatProviderRetryHeadline(category, isFr)
    const trimmedMsg = retry.message.trim()
    if (
      trimmedMsg &&
      trimmedMsg.length <= 96 &&
      !trimmedMsg.toLowerCase().startsWith('retrying')
    ) {
      detail = trimmedMsg
    }
    icon =
      category === 'network' ? (
        <WifiOff className="size-3.5 shrink-0 text-warning" aria-hidden />
      ) : category === 'rate_limit' || category === 'timeout' ? (
        <Clock className="size-3.5 shrink-0 text-warning" aria-hidden />
      ) : (
        <RefreshCw
          className="size-3.5 shrink-0 animate-spin text-warning motion-reduce:animate-none"
          aria-hidden
        />
      )
  } else {
    return null
  }

  const attemptLabel =
    retry && retry.attempt > 0
      ? retry.max && retry.max > 0
        ? `${String(retry.attempt)}/${String(retry.max)}`
        : isFr
          ? `Essai ${String(retry.attempt)}`
          : `Attempt ${String(retry.attempt)}`
      : null

  const countdownLabel =
    !isOffline && retryInMs > 0
      ? remainingSec > 0
        ? isFr
          ? `dans ${String(remainingSec)}s`
          : `in ${String(remainingSec)}s`
        : isDaemonDisconnect
          ? isFr
            ? 'Connexion…'
            : 'Connecting…'
          : isFr
            ? 'Reprise…'
            : 'Retrying…'
      : null

  return (
    <div
      data-slot="composer-connection-card"
      role="status"
      aria-live="polite"
      className="relative overflow-hidden rounded-xl border border-warning/30 bg-card/95 px-3 py-2 shadow-xs backdrop-blur-md"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <span className="flex size-5 shrink-0 items-center justify-center rounded-md bg-warning/12">
            {icon}
          </span>
          <div className="flex min-w-0 flex-col">
            <span className="truncate text-xs font-medium text-foreground">
              <TextShimmer duration={1.7}>{headline}</TextShimmer>
            </span>
            {detail ? (
              <span className="truncate text-[11px] text-muted-foreground">
                {detail}
              </span>
            ) : null}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {isOffline ? (
            <Badge variant="amber" size="sm">
              {isFr ? 'Hors ligne' : 'Offline'}
            </Badge>
          ) : attemptLabel ? (
            <Badge variant="amber" size="sm">
              {attemptLabel}
            </Badge>
          ) : null}

          {countdownLabel ? (
            <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
              {countdownLabel}
            </span>
          ) : null}

          {isOffline || isDaemonDisconnect ? (
            <Button
              variant="ghost"
              size="xs"
              onClick={onReconnect}
              title={
                isFr
                  ? 'Tester et rétablir la connexion maintenant'
                  : 'Probe and reconnect immediately'
              }
            >
              <RefreshCw aria-hidden />
              <span>{isFr ? 'Reconnecter' : 'Reconnect'}</span>
            </Button>
          ) : null}
        </div>
      </div>

      {!isOffline && retryInMs > 0 ? (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 bottom-0 h-0.5 bg-warning/15"
        >
          <div
            className="h-full w-(--retry-progress) bg-warning/75 transition-[width] duration-200 ease-linear motion-reduce:transition-none"
            style={{ '--retry-progress': `${String(progressPct)}%` } as CSSProperties}
          />
        </div>
      ) : null}
    </div>
  )
}

/**
 * Unified connection & retry status dock positioned directly above `<ChatInput />`:
 * - Surfaces daemon-side LLM / Internet retries (`event: turn.retry`) with live countdown & attempt badge
 * - Surfaces frontend-to-daemon disconnects and browser offline states with 1-click reconnect
 * - Auto-dismisses immediately when forward progress resumes or connection is restored
 */
export function TideComposerConnectionBar({
  store,
  locale,
  className,
}: {
  store?: TideRuntimeStore
  locale?: string
  className?: string
}) {
  const { state, reconnectNow } = useTideRuntime(store)
  const reduce = useReducedMotion()
  const isFr = locale?.startsWith('fr') ?? false

  const shouldShow =
    state.connectionStatus !== 'connected' || Boolean(state.activeRetry)
  const retryKey = state.activeRetry
    ? `${state.connectionStatus}:${state.activeRetry.source}:${String(state.activeRetry.attempt)}:${String(state.activeRetry.retryAtMs)}`
    : state.connectionStatus

  return (
    <AnimatePresence initial={false}>
      {shouldShow ? (
        <motion.div
          key="composer-connection-bar"
          data-slot="composer-connection-bar"
          initial={reduce ? { opacity: 0 } : { opacity: 0, y: 5 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduce ? { opacity: 0 } : { opacity: 0, y: 3 }}
          transition={
            reduce
              ? { duration: 0.1 }
              : { duration: 0.18, ease: [0.22, 1, 0.36, 1] }
          }
          className={cn('w-full', className)}
        >
          <ConnectionRetryCardBody
            key={retryKey}
            connectionStatus={state.connectionStatus}
            retry={state.activeRetry}
            isFr={isFr}
            onReconnect={reconnectNow}
          />
        </motion.div>
      ) : null}
    </AnimatePresence>
  )
}

/**
 * Live queued-messages dock wired onto TideRT `queue.updated` SSE events and
 * `GET / DELETE /v1/conversations/{id}/queue`.
 * Appears only while follow-up messages are queued and disappears automatically when empty.
 */
export function TideComposerQueueBar({
  store,
  locale,
  onEditItem,
}: {
  store?: TideRuntimeStore
  locale?: string
  onEditItem?: (item: TideQueueItem) => void
}) {
  const { state, cancelQueuedMessage, promoteQueuedMessage } = useTideRuntime(store)
  const isFr = locale?.startsWith('fr') ?? false

  if (state.queue.length === 0) return null

  return (
    <div
      data-slot="composer-queue-bar"
      className="flex flex-col gap-1.5 rounded-xl border border-border/80 bg-card/95 px-3 py-2 shadow-xs backdrop-blur-md"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <ListPlus className="size-3.5 text-info" aria-hidden />
          <span>
            {isFr
              ? `File d’attente (${String(state.queue.length)})`
              : `Queued follow-ups (${String(state.queue.length)})`}
          </span>
        </div>
        <span className="text-[11px] text-muted-foreground">
          {isFr ? 'Envoyé après le tour actif' : 'Runs after current turn'}
        </span>
      </div>

      <div className="flex flex-col gap-1">
        {state.queue.map((entry, index) => (
          <div
            key={entry.id}
            data-slot="composer-queue-item"
            className="flex items-center justify-between gap-2 rounded-lg bg-muted/45 px-2.5 py-1.5 text-xs"
          >
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <Badge variant="secondary" size="sm">
                {`#${String(entry.position || index + 1)}`}
              </Badge>
              <span className="truncate text-foreground">{entry.message}</span>
              {entry.attachment_count && entry.attachment_count > 0 ? (
                <span className="inline-flex shrink-0 items-center gap-0.5 text-muted-foreground">
                  <Paperclip className="size-3" aria-hidden />
                  <span>{String(entry.attachment_count)}</span>
                </span>
              ) : null}
            </div>

            <div className="flex shrink-0 items-center gap-0.5">
              <Button
                variant="ghost"
                size="xs"
                onClick={() => void promoteQueuedMessage(entry.id)}
                title={
                  isFr
                    ? 'Injecter immédiatement dans le tour en cours'
                    : 'Steer into the active turn immediately'
                }
              >
                <Zap aria-hidden />
                <span>{isFr ? 'Injecter' : 'Steer'}</span>
              </Button>
              {onEditItem ? (
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label={isFr ? 'Modifier le message en file' : 'Edit queued message'}
                  title={isFr ? 'Reprendre dans la saisie' : 'Move back to input'}
                  onClick={() => onEditItem(entry)}
                >
                  <Pencil aria-hidden />
                </Button>
              ) : null}
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label={isFr ? 'Retirer de la file' : 'Remove queued message'}
                title={isFr ? 'Annuler ce message' : 'Cancel queued message'}
                onClick={() => void cancelQueuedMessage(entry.id)}
              >
                <X aria-hidden />
              </Button>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

/**
 * `ChatInput` pre-wired onto TideRT `/v1`:
 * - Docks `<TideComposerQueueBar />` and `<TideComposerTaskBar />` directly above the input only when active
 * - Embeds dynamic manifest `modes` right after the `+` button inside the input box
 * - Embeds `reasoning_effort` right next to the model selector inside the input box
 * - Auto-discovers `models`, `slash_commands`, and custom `userSkills` (`GET /v1/agents/{agent}/skills`)
 * - Uploads attached files via `POST /v1/files`
 * - Supports mid-turn `queue` (default) vs `inject` live steering, `supersede_approvals`, and inline `Stop`
 */
export function TideComposer({
  store,
  placeholder = 'Message TideRT agent, / for skills, + to upload files',
  models,
  skills,
  mentions,
  tool,
  locale,
  showModeBar = true,
  showEffortPicker = true,
  showTaskBar = true,
  showQueueBar = true,
  showConnectionBar = true,
  showModeSwitchBar = true,
  defaultMidTurnMode = 'queue',
  afterPlus,
  afterModel,
}: {
  store?: TideRuntimeStore
  placeholder?: string
  models?: ChatModel[]
  skills?: ChatSkill[]
  mentions?: ChatMention[]
  tool?: { label: string; render: ReactElement }
  locale?: string
  showModeBar?: boolean
  showEffortPicker?: boolean
  showTaskBar?: boolean
  showQueueBar?: boolean
  showConnectionBar?: boolean
  showModeSwitchBar?: boolean
  defaultMidTurnMode?: Exclude<TideMidTurnMode, 'answer'>
  afterPlus?: ReactNode
  afterModel?: ReactNode
}) {
  const {
    store: activeStore,
    state,
    sendMessage,
    setMode,
    setReasoningEffort,
    cancel,
    cancelQueuedMessage,
    transcribeAudio,
  } = useTideRuntime(store)
  const draftScopeKey = state.conversationId
    ? `conv:${state.conversationId}`
    : `new:${state.workdir || state.agent || 'default'}`
  const [draftsByScope, setDraftsByScope] = useState<Record<string, string>>(() =>
    loadPersistedComposerDrafts(),
  )
  const draft = draftsByScope[draftScopeKey] ?? ''

  const setDraft = useCallback(
    (updater: string | ((prev: string) => string)) => {
      setDraftsByScope((prevMap) => {
        const current = prevMap[draftScopeKey] ?? ''
        const nextVal = typeof updater === 'function' ? updater(current) : updater
        if (nextVal === current) return prevMap
        const nextMap = { ...prevMap }
        delete nextMap[draftScopeKey]
        if (nextVal.length > 0) {
          nextMap[draftScopeKey] = nextVal
        }
        persistComposerDrafts(nextMap)
        return nextMap
      })
    },
    [draftScopeKey],
  )

  const [midTurnMode, setMidTurnMode] = useState<Exclude<TideMidTurnMode, 'answer'>>(
    defaultMidTurnMode,
  )
  const composerWrapRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const onInsert = (event: Event) => {
      const detail = (event as CustomEvent<{ text?: string; replace?: boolean }>).detail
      if (!detail || typeof detail.text !== 'string') return
      const snippet = detail.text
      setDraft((prev) => {
        if (detail.replace) return snippet
        if (!prev) return snippet
        const needsSpace = !prev.endsWith(' ') && !prev.endsWith('\n') && !snippet.startsWith('\n')
        return `${prev}${needsSpace ? ' ' : ''}${snippet}`
      })
      window.requestAnimationFrame(() => {
        const ta = composerWrapRef.current?.querySelector<HTMLTextAreaElement>('textarea')
        if (ta) {
          ta.focus()
          const end = ta.value.length
          ta.setSelectionRange(end, end)
        }
      })
    }
    window.addEventListener('tidecode:insert-chat', onInsert)
    return () => {
      window.removeEventListener('tidecode:insert-chat', onInsert)
    }
  }, [setDraft])

  const isFr = locale?.startsWith('fr') ?? false
  const isRunning = state.status === 'running'
  const isWaitingApproval = state.status === 'waiting_approval'

  useEffect(() => {
    if (
      !mentions &&
      !state.conversationId &&
      state.workdir &&
      state.workspaceFiles.length === 0 &&
      activeStore.canInspectLocalWorkdir()
    ) {
      void activeStore.refreshWorkspaceFiles()
    }
  }, [
    activeStore,
    mentions,
    state.conversationId,
    state.me?.allow_workdir,
    state.workdir,
    state.workspaceFiles.length,
  ])

  const resolvedModels = useMemo<ChatModel[] | undefined>(() => {
    if (models) return models
    const declared = state.agentInterface?.models
    if (!declared || declared.length === 0) return undefined
    return declared.map((item) => {
      const shortName = item.id.split('/').at(-1) ?? item.id
      const { icon, tint } = modelMarkFor(item.id)
      return {
        value: item.id,
        label: shortName,
        short: shortName,
        description: item.default ? `Default model (${item.id})` : item.id,
        context: 'TideRT gateway model',
        reasoning: 3,
        speed: 2,
        icon,
        tint,
      }
    })
  }, [models, state.agentInterface?.models])

  const resolvedModes = useMemo<ChatMode[] | undefined>(() => {
    if (!showModeBar) return undefined
    const declared = state.agentInterface?.modes
    if (!declared || declared.length === 0) return undefined
    return declared.map((entry) => ({
      value: entry.id,
      label: resolveModeLabel(entry, locale),
      description: resolveModeDescription(entry, locale),
      icon: iconForMode(entry.icon),
    }))
  }, [locale, showModeBar, state.agentInterface?.modes])

  const activeModeId = useMemo(() => {
    const declared = state.agentInterface?.modes ?? []
    return (
      state.mode ??
      state.agentInterface?.default_mode ??
      declared.find((entry) => entry.default)?.id ??
      declared[0]?.id
    )
  }, [state.agentInterface?.default_mode, state.agentInterface?.modes, state.mode])

  const resolvedSkills = useMemo<ChatSkill[]>(() => {
    if (skills) return skills
    const commands = state.agentInterface?.slash_commands ?? []
    const customSkills = state.userSkills ?? []
    if (commands.length === 0 && customSkills.length === 0) return []

    const seen = new Set<string>()
    const merged: ChatSkill[] = []
    const agentGroup = state.agentInfo?.name ?? state.agent
    const customGroup = isFr ? 'Skills personnels' : 'Custom skills'

    for (const cmd of commands) {
      const name = cmd.command.replace(/^\//, '')
      if (!name || seen.has(name)) continue
      seen.add(name)
      merged.push({
        name,
        description: cmd.description ?? cmd.template ?? 'Agent command',
        group: agentGroup,
      })
    }

    for (const sk of customSkills) {
      const name = sk.name.replace(/^\//, '')
      if (!name || seen.has(name)) continue
      seen.add(name)
      merged.push({
        name,
        description: sk.description,
        group: customGroup,
      })
    }

    return merged
  }, [
    isFr,
    skills,
    state.agent,
    state.agentInfo?.name,
    state.agentInterface?.slash_commands,
    state.userSkills,
  ])

  const resolvedMentions = useMemo<ChatMention[]>(() => {
    if (mentions) return mentions
    const files = state.workspaceFiles.filter((entry) => !entry.is_dir && Boolean(entry.path))
    if (files.length === 0) return []
    return [...files]
      .sort((a, b) => {
        const aChanged = Boolean(a.lastAction || state.changedFiles[a.path])
        const bChanged = Boolean(b.lastAction || state.changedFiles[b.path])
        if (aChanged !== bChanged) return aChanged ? -1 : 1
        return a.path.localeCompare(b.path)
      })
      .map((entry) => {
        const clean = entry.path.replace(/^\/+/, '')
        const slashIdx = clean.lastIndexOf('/')
        const baseName = slashIdx === -1 ? clean : clean.slice(slashIdx + 1)
        const dirPath = slashIdx === -1 ? undefined : clean.slice(0, slashIdx)
        return {
          handle: clean,
          name: baseName,
          subtitle: dirPath,
          kind: 'file' as const,
        }
      })
  }, [mentions, state.changedFiles, state.workspaceFiles])

  const midTurnSwitch = isRunning ? (
    <Button
      variant="ghost"
      size="xs"
      onClick={() =>
        setMidTurnMode((prev) => (prev === 'queue' ? 'inject' : 'queue'))
      }
      title={
        midTurnMode === 'queue'
          ? isFr
            ? 'Mode File : s’exécute après le tour actuel (cliquer pour Injecter en direct)'
            : 'Queue mode: runs after current turn (click to switch to live Steer)'
          : isFr
            ? 'Mode Injection : envoyé immédiatement au tour actif (cliquer pour Mettre en file)'
            : 'Steer mode: injected live into active turn (click to switch to Queue)'
      }
    >
      {midTurnMode === 'queue' ? <ListPlus aria-hidden /> : <Zap aria-hidden />}
      <span>
        {midTurnMode === 'queue'
          ? isFr
            ? 'En file'
            : 'Queue'
          : isFr
            ? 'Injecter'
            : 'Steer'}
      </span>
    </Button>
  ) : null

  const combinedAfterPlus =
    afterPlus || midTurnSwitch ? (
      <>
        {afterPlus}
        {midTurnSwitch}
      </>
    ) : undefined

  const runningPlaceholder =
    midTurnMode === 'queue'
      ? isFr
        ? 'Mettre un message en file pour le tour suivant...'
        : 'Queue a follow-up message for the next turn...'
      : isFr
        ? 'Injecter une consigne en direct dans le tour actif...'
        : 'Send a live steering instruction into the active turn...'

  const approvalPlaceholder = isFr
    ? 'Autorisez ci-dessus, ou envoyez un message pour remplacer l’approbation...'
    : 'Approve above, or send a new message to supersede pending approval...'

  return (
    <div className="flex w-full flex-col gap-1.5">
      {showModeSwitchBar ? (
        <TideModeSwitchBar store={activeStore} locale={locale} />
      ) : null}
      {showQueueBar && state.queue.length > 0 ? (
        <div className="px-1">
          <TideComposerQueueBar
            store={activeStore}
            locale={locale}
            onEditItem={(entry) => {
              void cancelQueuedMessage(entry.id)
              setDraft((prev) => (prev.trim() ? `${prev.trim()} ${entry.message}` : entry.message))
            }}
          />
        </div>
      ) : null}
      {showTaskBar ? (
        <div className="px-1">
          <TideComposerTaskBar store={activeStore} locale={locale} />
        </div>
      ) : null}
      {showConnectionBar ? (
        <div className="px-1">
          <TideComposerConnectionBar store={activeStore} locale={locale} />
        </div>
      ) : null}
      <div ref={composerWrapRef} className="relative z-10 w-full">
        <ChatInput
          value={draft}
          onValueChange={setDraft}
          placeholder={
            isWaitingApproval
              ? approvalPlaceholder
              : isRunning
                ? runningPlaceholder
                : placeholder
          }
          model={state.model}
          onModelChange={(nextModel) => {
            activeStore.setModel(nextModel)
          }}
          models={resolvedModels}
          modes={resolvedModes}
          mode={activeModeId}
          onModeChange={(nextMode) => {
            setMode(nextMode)
          }}
          efforts={showEffortPicker ? DEFAULT_EFFORTS : undefined}
          effort={state.reasoningEffort || 'default'}
          onEffortChange={(nextEffort) => {
            const mapped = (nextEffort === 'default' ? '' : nextEffort) as TideReasoningEffort
            void setReasoningEffort(mapped)
          }}
          afterPlus={combinedAfterPlus}
          afterModel={afterModel}
          enableVoice={Boolean(state.agentInterface?.features?.voice)}
          transcribe={
            activeStore.getTransport().transcribeAudio
              ? (blob) => transcribeAudio(blob)
              : undefined
          }
          running={isRunning}
          onStop={() => {
            void cancel()
          }}
          skills={resolvedSkills}
          mentions={resolvedMentions}
          tool={tool}
          onSubmit={(text, files) => {
            setDraft('')
            void sendMessage(text, {
              files,
              model: state.model,
              mode: activeModeId,
              midTurnMode: isRunning ? midTurnMode : undefined,
              supersedeApprovals: isWaitingApproval ? true : undefined,
            })
          }}
        />
      </div>
    </div>
  )
}
