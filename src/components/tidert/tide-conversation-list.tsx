'use client'

import { type ReactNode, useEffect, useMemo, useState } from 'react'
import {
  Check,
  Download,
  FileJson,
  GitFork,
  Mail,
  MailOpen,
  MessageSquare,
  MoreHorizontal,
  Pencil,
  Pin,
  PinOff,
  Search,
  SquarePen,
  Trash2,
  X,
} from 'lucide-react'

import { useTideRuntime } from '@/components/tidert/tide-provider'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '@/components/ui/input-group'
import { Orb, type OrbVariant } from '@/components/ui/orb'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import type { TideRuntimeStore } from '@/lib/tidert/client'
import type { TideConversationListItem, TideRuntimeState } from '@/lib/tidert/types'
import { cn } from '@/lib/utils'

function formatRelativeActivity(iso: string | undefined, nowMs: number): string | null {
  if (!iso) return null
  const ms = Date.parse(iso)
  if (!Number.isFinite(ms)) return null
  const diffSec = Math.max(0, Math.floor((nowMs - ms) / 1000))
  if (diffSec < 60) return 'now'
  const mins = Math.floor(diffSec / 60)
  if (mins < 60) return `${String(mins)}m`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `${String(hours)}h`
  const days = Math.floor(hours / 24)
  if (days < 7) return `${String(days)}d`
  const weeks = Math.floor(days / 7)
  if (days < 30) return `${String(weeks)}w`
  const months = Math.floor(days / 30)
  if (days < 365) return `${String(months)}mo`
  return `${String(Math.floor(days / 365))}y`
}

function formatFullActivityTooltip(iso?: string, locale?: string): string | undefined {
  if (!iso) return undefined
  const ms = Date.parse(iso)
  if (!Number.isFinite(ms)) return undefined
  return new Intl.DateTimeFormat(locale || undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(ms))
}

function slugifyExportName(title: string, fallbackId: string): string {
  const cleaned = title
    .toLowerCase()
    .normalize('NFD')
    .replaceAll(/[\u0300-\u036f]/g, '')
    .replaceAll(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
  return cleaned || fallbackId.slice(0, 16)
}

function resolveConversationRowStatus(
  conv: TideConversationListItem,
  state: TideRuntimeState,
): 'running' | 'waiting_approval' | 'idle' {
  if (conv.id === state.conversationId) {
    if (state.status === 'running') return 'running'
    if (state.status === 'waiting_approval') return 'waiting_approval'
    return 'idle'
  }
  if (conv.status === 'running') return 'running'
  if (conv.status === 'waiting_approval') {
    return 'waiting_approval'
  }
  return 'idle'
}

function ConversationTurnOrb({ label }: { label: string }) {
  const [variant, setVariant] = useState<OrbVariant>('S3')

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setVariant('S2')
    }, 1850)
    return () => window.clearTimeout(timer)
  }, [])

  return (
    <span className="inline-flex size-4 shrink-0 items-center justify-center text-foreground/85">
      <Orb key={variant} variant={variant} size={16} label={label} />
    </span>
  )
}

export type TideConversationSectionLabels = {
  pinned?: string
  running?: string
  unread?: string
  idle?: string
}

type ConversationSectionKey = 'pinned' | 'running' | 'unread' | 'idle'

const PINNED_STORAGE_PREFIX = 'tidert.pinned.'

function loadPinnedConversations(agent: string): Record<string, true> {
  if (typeof window === 'undefined' || !agent) return {}
  try {
    const raw = window.localStorage.getItem(`${PINNED_STORAGE_PREFIX}${agent}`)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return {}
    const out: Record<string, true> = {}
    for (const id of parsed) {
      if (typeof id === 'string' && id) out[id] = true
    }
    return out
  } catch {
    return {}
  }
}

function savePinnedConversations(agent: string, map: Record<string, true>) {
  if (typeof window === 'undefined' || !agent) return
  try {
    window.localStorage.setItem(
      `${PINNED_STORAGE_PREFIX}${agent}`,
      JSON.stringify(Object.keys(map)),
    )
  } catch {
    // Ignore storage quota issues
  }
}

/**
 * Standalone conversation history grouped into borderless `Running`, `Unread`, and `Idle`
 * sections, with live debounced search (`GET /v1/conversations?q=...`) and per-row
 * contextual `⋯` menu (mark read/unread, inline rename, fork, Markdown/JSON export, and delete).
 */
export function TideConversationList({
  store,
  variant = 'plain',
  title,
  locale,
  searchPlaceholder = 'Search...',
  emptyLabel = 'No conversations yet',
  sectionLabels,
  showFooterActions = false,
  footer,
  onSelectConversation,
  onNewConversation,
  className,
}: {
  store?: TideRuntimeStore
  variant?: 'plain' | 'card'
  title?: string
  locale?: string
  searchPlaceholder?: string
  emptyLabel?: string
  sectionLabels?: TideConversationSectionLabels
  showFooterActions?: boolean
  footer?: ReactNode
  onSelectConversation?: (conversationId: string) => void
  onNewConversation?: () => void
  className?: string
}) {
  const {
    store: activeStore,
    state,
    reset,
    loadConversations,
    loadMoreConversations,
    markConversationRead,
    markConversationUnread,
    selectConversation,
    renameConversation,
    deleteConversation,
    fork,
    exportConversation,
  } = useTideRuntime(store)

  const [query, setQuery] = useState('')
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editingTitle, setEditingTitle] = useState('')
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [busyConvId, setBusyConvId] = useState<string | null>(null)
  const [nowMs, setNowMs] = useState(() => Date.now())
  const [pinnedByAgent, setPinnedByAgent] = useState<
    Record<string, Record<string, true>>
  >({})
  const pinnedIds = useMemo(
    () => pinnedByAgent[state.agent] ?? loadPinnedConversations(state.agent),
    [pinnedByAgent, state.agent],
  )

  const togglePinConversation = (conversationId: string) => {
    setPinnedByAgent((prev) => {
      const current = prev[state.agent] ?? loadPinnedConversations(state.agent)
      const next = { ...current }
      if (next[conversationId]) {
        delete next[conversationId]
      } else {
        next[conversationId] = true
      }
      savePinnedConversations(state.agent, next)
      return { ...prev, [state.agent]: next }
    })
  }

  const isFr = locale?.startsWith('fr') ?? false
  const canFork = Boolean(activeStore.getTransport().forkConversation)
  const canExport = Boolean(activeStore.getTransport().exportConversation)

  useEffect(() => activeStore.watchGlobalEvents(), [activeStore])

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now())
    }, 30_000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    const trimmed = query.trim()
    const timer = window.setTimeout(
      () => {
        void loadConversations(trimmed || undefined)
      },
      trimmed ? 200 : 0,
    )
    return () => window.clearTimeout(timer)
  }, [loadConversations, query, state.agent])

  const sections = useMemo(() => {
    const q = query.trim().toLowerCase()
    const filtered = q
      ? state.conversations.filter(
          (conv) =>
            conv.title.toLowerCase().includes(q) || conv.id.toLowerCase().includes(q),
        )
      : state.conversations

    const pinned: TideConversationListItem[] = []
    const running: TideConversationListItem[] = []
    const unread: TideConversationListItem[] = []
    const idle: TideConversationListItem[] = []

    for (const conv of filtered) {
      const rowStatus = resolveConversationRowStatus(conv, state)
      if (rowStatus === 'running') {
        running.push(conv)
      } else if (state.unreadConversations[conv.id]) {
        unread.push(conv)
      } else if (pinnedIds[conv.id]) {
        pinned.push(conv)
      } else {
        idle.push(conv)
      }
    }

    const ordered: Array<{
      key: ConversationSectionKey
      label: string
      items: TideConversationListItem[]
    }> = [
      {
        key: 'running',
        label: sectionLabels?.running ?? 'Running',
        items: running,
      },
      {
        key: 'unread',
        label: sectionLabels?.unread ?? 'Unread',
        items: unread,
      },
      {
        key: 'pinned',
        label: sectionLabels?.pinned ?? (isFr ? 'Épinglées' : 'Pinned'),
        items: pinned,
      },
      {
        key: 'idle',
        label: sectionLabels?.idle ?? 'Idle',
        items: idle,
      },
    ]

    return ordered.filter((section) => section.items.length > 0)
  }, [
    isFr,
    pinnedIds,
    query,
    sectionLabels?.idle,
    sectionLabels?.pinned,
    sectionLabels?.running,
    sectionLabels?.unread,
    state,
  ])

  const totalVisibleCount = useMemo(
    () => sections.reduce((sum, section) => sum + section.items.length, 0),
    [sections],
  )

  const commitRename = async (conversationId: string) => {
    const trimmed = editingTitle.trim()
    if (!trimmed) {
      setEditingId(null)
      return
    }
    setRenamingId(conversationId)
    try {
      await renameConversation(trimmed, conversationId)
      setEditingId(null)
    } finally {
      setRenamingId(null)
    }
  }

  const handleExportItem = async (
    conversationId: string,
    convTitle: string,
    format: 'markdown' | 'json' = 'markdown',
  ) => {
    setBusyConvId(conversationId)
    try {
      const content = await exportConversation(format, conversationId)
      if (content && typeof window !== 'undefined') {
        const ext = format === 'json' ? 'json' : 'md'
        const mime =
          format === 'json'
            ? 'application/json;charset=utf-8'
            : 'text/markdown;charset=utf-8'
        const blob = new Blob([content], { type: mime })
        const url = URL.createObjectURL(blob)
        const link = document.createElement('a')
        link.href = url
        link.download = `${slugifyExportName(convTitle, conversationId)}.${ext}`
        link.click()
        URL.revokeObjectURL(url)
      }
    } finally {
      setBusyConvId(null)
    }
  }

  const handleForkItem = async (conversationId: string) => {
    setBusyConvId(conversationId)
    try {
      const forkedId = await fork({ conversationId })
      if (forkedId) {
        onSelectConversation?.(forkedId)
      }
    } finally {
      setBusyConvId(null)
    }
  }

  const handleDeleteItem = async (conversationId: string) => {
    setBusyConvId(conversationId)
    try {
      await deleteConversation(conversationId)
    } finally {
      setBusyConvId(null)
    }
  }

  return (
    <div
      className={cn(
        'flex h-full min-h-64 flex-col gap-2.5',
        variant === 'card' && 'rounded-2xl border border-border bg-card p-3',
        className,
      )}
    >
      {title ? (
        <div className="flex items-center justify-between px-0.5">
          <span className="text-xs font-semibold text-foreground">{title}</span>
          <span className="text-xs text-muted-foreground tabular-nums">
            {state.conversations.length}
          </span>
        </div>
      ) : null}

      <div className="flex items-center gap-1.5">
        <InputGroup className="flex-1">
          <InputGroupAddon>
            <Search className="size-3.5 text-muted-foreground" aria-hidden />
          </InputGroupAddon>
          <InputGroupInput
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && query) {
                setQuery('')
              }
            }}
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
          />
          {query ? (
            <InputGroupAddon align="inline-end">
              <InputGroupButton
                size="icon-xs"
                aria-label={isFr ? 'Effacer la recherche' : 'Clear search'}
                onClick={() => setQuery('')}
              >
                <X aria-hidden />
              </InputGroupButton>
            </InputGroupAddon>
          ) : null}
        </InputGroup>

        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant="outline"
                size="icon-sm"
                aria-label={isFr ? 'Nouvelle conversation' : 'New conversation'}
                onClick={() => {
                  reset()
                  onNewConversation?.()
                }}
              >
                <SquarePen aria-hidden />
              </Button>
            }
          />
          <TooltipContent>
            {isFr ? 'Nouvelle conversation' : 'New conversation'}
          </TooltipContent>
        </Tooltip>
      </div>

      {totalVisibleCount === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 px-3 py-10 text-center">
          <div className="grid size-8 place-items-center rounded-full bg-muted/60 text-muted-foreground">
            <MessageSquare className="size-3.5" aria-hidden />
          </div>
          <p className="text-xs text-muted-foreground">
            {query.trim()
              ? isFr
                ? 'Aucune conversation correspondante'
                : 'No matching conversations'
              : emptyLabel}
          </p>
        </div>
      ) : (
        <ScrollArea className="min-h-0 flex-1">
          <div className="flex flex-col gap-4 pr-1">
            {sections.map((section) => (
              <div
                key={section.key}
                data-slot="conversation-section"
                data-section={section.key}
                className="flex flex-col gap-1"
              >
                <div
                  data-slot="conversation-section-header"
                  data-section={section.key}
                  className="flex items-center px-2 text-[11px] font-medium text-muted-foreground/75 select-none"
                >
                  <span>{section.label}</span>
                </div>

                <div className="flex flex-col gap-0.5">
                  {section.items.map((conv) => {
                    const active = conv.id === state.conversationId
                    const rowStatus = resolveConversationRowStatus(conv, state)
                    const isConvRunning = section.key === 'running'
                    const isConvUnread = section.key === 'unread'
                    const isConvWaiting = rowStatus === 'waiting_approval'
                    const isEditing = editingId === conv.id
                    const menuOpen = menuOpenId === conv.id
                    const isBusy = busyConvId === conv.id
                    const displayTitle = conv.title || conv.id.slice(0, 16)
                    const relativeActivity = isConvRunning
                      ? 'now'
                      : formatRelativeActivity(conv.updated_at, nowMs)
                    const activityTooltip = formatFullActivityTooltip(conv.updated_at, locale)

                    if (isEditing) {
                      return (
                        <InputGroup key={conv.id}>
                          <InputGroupInput
                            autoFocus
                            value={editingTitle}
                            onChange={(event) => setEditingTitle(event.target.value)}
                            onKeyDown={(event) => {
                              if (event.key === 'Enter') void commitRename(conv.id)
                              if (event.key === 'Escape') setEditingId(null)
                            }}
                            aria-label={`Rename ${displayTitle}`}
                          />
                          <InputGroupAddon align="inline-end">
                            <InputGroupButton
                              size="icon-xs"
                              loading={renamingId === conv.id}
                              aria-label={
                                isFr ? 'Enregistrer le titre' : 'Save conversation title'
                              }
                              onClick={() => void commitRename(conv.id)}
                            >
                              <Check aria-hidden />
                            </InputGroupButton>
                            <InputGroupButton
                              size="icon-xs"
                              aria-label={isFr ? 'Annuler' : 'Cancel rename'}
                              onClick={() => setEditingId(null)}
                            >
                              <X aria-hidden />
                            </InputGroupButton>
                          </InputGroupAddon>
                        </InputGroup>
                      )
                    }

                    return (
                      <div
                        key={conv.id}
                        data-slot="conversation-list-row"
                        data-section={section.key}
                        data-status={rowStatus}
                        data-unread={isConvUnread ? 'true' : undefined}
                        className={cn(
                          'group flex items-center gap-0.5 rounded-lg pr-0.5 transition-colors',
                          active
                            ? 'bg-secondary'
                            : isConvRunning
                              ? 'bg-muted/40 hover:bg-muted/65'
                              : 'hover:bg-muted/60',
                        )}
                      >
                        <Button
                          variant="ghost"
                          size="sm"
                          className="min-w-0 flex-1 justify-start"
                          onClick={() => {
                            void selectConversation(conv.id)
                            onSelectConversation?.(conv.id)
                          }}
                        >
                          {isConvRunning ? (
                            <ConversationTurnOrb
                              label={isFr ? 'Tour en cours' : 'Turn in progress'}
                            />
                          ) : isConvUnread ? (
                            <span
                              data-slot="conversation-unread-dot"
                              className="inline-flex size-4 shrink-0 items-center justify-center"
                              aria-hidden
                            >
                              <span className="size-2 rounded-full bg-info ring-2 ring-info/20" />
                            </span>
                          ) : isConvWaiting ? (
                            <span
                              className="inline-flex size-4 shrink-0 items-center justify-center"
                              aria-hidden
                            >
                              <span className="size-2 rounded-full bg-warning ring-2 ring-warning/25" />
                            </span>
                            ) : pinnedIds[conv.id] ? (
                              <span
                                className="inline-flex size-4 shrink-0 items-center justify-center"
                                aria-hidden
                              >
                                <Pin className="size-3.5 text-info" />
                              </span>
                            ) : (
                              <span
                                className="inline-flex size-4 shrink-0 items-center justify-center"
                                aria-hidden
                              >
                                <MessageSquare className="size-3.5 text-muted-foreground" />
                              </span>
                            )}
                            <span
                              className={cn(
                                'min-w-0 flex-1 truncate text-start text-xs',
                                (isConvRunning || isConvUnread || isConvWaiting) &&
                                  'font-medium text-foreground',
                              )}
                            >
                              {displayTitle}
                            </span>
                          {relativeActivity && !menuOpen ? (
                            <span
                              title={activityTooltip}
                              className="shrink-0 text-[11px] text-muted-foreground/70 tabular-nums group-hover:hidden group-focus-within:hidden"
                            >
                              {relativeActivity}
                            </span>
                          ) : null}
                        </Button>

                        <div
                          className={cn(
                            'shrink-0 items-center',
                            menuOpen || isBusy
                              ? 'flex'
                              : 'hidden group-hover:flex group-focus-within:flex',
                          )}
                        >
                          <DropdownMenu
                            open={menuOpen}
                            onOpenChange={(nextOpen) =>
                              setMenuOpenId(nextOpen ? conv.id : null)
                            }
                          >
                            <DropdownMenuTrigger
                              render={
                                <Button
                                  variant="ghost"
                                  size="icon-xs"
                                  loading={isBusy}
                                  data-slot="conversation-row-menu-trigger"
                                  aria-label={
                                    isFr
                                      ? `Options pour ${displayTitle}`
                                      : `Actions for ${displayTitle}`
                                  }
                                />
                              }
                            >
                              <MoreHorizontal aria-hidden />
                            </DropdownMenuTrigger>

                            <DropdownMenuContent size="sm" align="end" className="w-48">
                              <DropdownMenuItem
                                onClick={() => togglePinConversation(conv.id)}
                              >
                                {pinnedIds[conv.id] ? (
                                  <PinOff aria-hidden />
                                ) : (
                                  <Pin aria-hidden />
                                )}
                                <span>
                                  {pinnedIds[conv.id]
                                    ? isFr
                                      ? 'Désépingler'
                                      : 'Unpin session'
                                    : isFr
                                      ? 'Épingler en haut'
                                      : 'Pin to top'}
                                </span>
                              </DropdownMenuItem>

                              {!isConvRunning ? (
                                <DropdownMenuItem
                                  onClick={() => {
                                    if (isConvUnread) {
                                      markConversationRead(conv.id)
                                    } else {
                                      markConversationUnread(conv.id)
                                    }
                                  }}
                                >
                                  {isConvUnread ? (
                                    <MailOpen aria-hidden />
                                  ) : (
                                    <Mail aria-hidden />
                                  )}
                                  <span>
                                    {isConvUnread
                                      ? isFr
                                        ? 'Marquer comme lu'
                                        : 'Mark as read'
                                      : isFr
                                        ? 'Marquer comme non lu'
                                        : 'Mark as unread'}
                                  </span>
                                </DropdownMenuItem>
                              ) : null}

                              <DropdownMenuItem
                                onClick={() => {
                                  setEditingId(conv.id)
                                  setEditingTitle(displayTitle)
                                }}
                              >
                                <Pencil aria-hidden />
                                <span>{isFr ? 'Renommer' : 'Rename'}</span>
                              </DropdownMenuItem>

                              {canFork ? (
                                <DropdownMenuItem
                                  disabled={isConvRunning || isConvWaiting}
                                  onClick={() => void handleForkItem(conv.id)}
                                >
                                  <GitFork aria-hidden />
                                  <span>
                                    {isFr ? 'Dupliquer (Fork)' : 'Fork conversation'}
                                  </span>
                                </DropdownMenuItem>
                              ) : null}

                              {canExport ? (
                                <>
                                  <DropdownMenuItem
                                    onClick={() =>
                                      void handleExportItem(
                                        conv.id,
                                        displayTitle,
                                        'markdown',
                                      )
                                    }
                                  >
                                    <Download aria-hidden />
                                    <span>
                                      {isFr
                                        ? 'Exporter en Markdown'
                                        : 'Export Markdown (.md)'}
                                    </span>
                                  </DropdownMenuItem>
                                  <DropdownMenuItem
                                    onClick={() =>
                                      void handleExportItem(conv.id, displayTitle, 'json')
                                    }
                                  >
                                    <FileJson aria-hidden />
                                    <span>
                                      {isFr ? 'Exporter en JSON' : 'Export JSON (.json)'}
                                    </span>
                                  </DropdownMenuItem>
                                </>
                              ) : null}

                              <DropdownMenuSeparator />

                              <DropdownMenuItem
                                variant="destructive"
                                onClick={() => void handleDeleteItem(conv.id)}
                              >
                                <Trash2 aria-hidden />
                                <span>{isFr ? 'Supprimer' : 'Delete'}</span>
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            ))}

            {state.conversationsNextCursor ? (
              <div className="px-1 pt-1">
                <Button
                  variant="ghost"
                  size="xs"
                  data-slot="conversation-load-more"
                  className="w-full"
                  loading={state.conversationsLoadingMore}
                  onClick={() => void loadMoreConversations()}
                >
                  <span>
                    {isFr ? 'Charger plus de sessions' : 'Load older conversations'}
                  </span>
                </Button>
              </div>
            ) : null}
          </div>
        </ScrollArea>
      )}

      {showFooterActions && state.conversationId ? (
        <div className="flex items-center justify-between gap-1.5 border-t border-border pt-2">
          <Button
            variant="ghost"
            size="xs"
            loading={busyConvId === state.conversationId}
            onClick={() => void handleForkItem(state.conversationId!)}
          >
            <GitFork aria-hidden />
            <span>{isFr ? 'Dupliquer' : 'Fork'}</span>
          </Button>
          <Button
            variant="ghost"
            size="xs"
            loading={busyConvId === state.conversationId}
            onClick={() =>
              void handleExportItem(
                state.conversationId!,
                state.title || state.conversationId!,
                'markdown',
              )
            }
          >
            <Download aria-hidden />
            <span>{isFr ? 'Exporter .md' : 'Export .md'}</span>
          </Button>
        </div>
      ) : null}

      {footer ? <div className="mt-auto pt-1">{footer}</div> : null}
    </div>
  )
}
