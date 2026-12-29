import {
  type CSSProperties,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from 'react'
import {
  Download,
  FolderGit2,
  FolderOpen,
  Laptop,
  Moon,
  PanelLeft,
  PanelRight,
  RefreshCw,
  Search,
  SquareTerminal,
  Sun,
} from 'lucide-react'

import {
  loadTideRecentWorkdirs,
  requestOpenWorkdirPicker,
  TideAccountFooter,
  TideAgentsPanel,
  TideAuthGate,
  TideChat,
  TideConnectorsPopover,
  TideContextMeter,
  TideConversationList,
  TidePlanPanel,
  TidePreviewPanel,
  TideRuntimeProvider,
  TideSettingsDialog,
  TideSkillsPopover,
  TideTraceWaterfall,
  TideVoiceSession,
  TideWorkdirPicker,
  TideWorkspacePanel,
  useTideClientTool,
  useTideRuntime,
} from '@/components/tidert'
import { NzelaMark } from '@/components/nzela-mark'
import { PRODUCT_AGENT, PRODUCT_NAME } from '@/lib/product'
import {
  StudioCommandPalette,
  type StudioPaletteMode,
} from '@/components/studio/studio-command-palette'
import { StudioErrorBoundary } from '@/components/studio/studio-error-boundary'
import {
  type StudioSurfacePreset,
  type StudioThemeMode,
  useDocumentStudioAppearance,
} from '@/components/ui/app-settings-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { dispatchInsertIntoChat } from '@/components/ui/code-block'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { PasswordInput } from '@/components/ui/password-input'
import {
  Popover,
  PopoverContent,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from '@/components/ui/popover'
import { ResizablePane, ResizeHandle, useResizableSize } from '@/components/ui/resizable'
import { ScrollArea } from '@/components/ui/scroll-area'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { SlidingTabs } from '@/components/ui/sliding-tabs'
import {
  createHttpTideTransport,
  createReplayTideTransport,
  selectTidePlans,
  TIDE_DEMO_SCENARIOS,
  type TideScenarioId,
} from '@/lib/tidert'
import {
  type AuthBrokerProvidersInfo,
  detectClientSurface,
  detectHostCwd,
  desktopNzelaRenew,
  desktopNzelaSignIn,
  nzelaKeySignIn,
  nzelaSignOut,
  openNzelaTopUp,
  exchangeLocalProviderAuth,
  fetchAuthProvidersInfo,
  isTauriDesktop,
  loadInitialConnection,
  persistConnection,
  pickLocalRepositoryDirectory,
  type TideCodeConnectionConfig,
  useDesktopAppUpdater,
  usePwaInstallPrompt,
} from '@/lib/platform'
import { cn } from '@/lib/utils'

type RightTab = 'diff' | 'files' | 'agents' | 'trace' | 'plan' | 'preview'

const LazyStudioCodeEditor = lazy(
  () => import('@/components/studio/studio-code-editor'),
)
const LazyStudioTerminalDrawer = lazy(
  () => import('@/components/studio/studio-terminal-drawer'),
)

function subscribeWindowResize(onStoreChange: () => void): () => void {
  if (typeof window === 'undefined') return () => {}
  window.addEventListener('resize', onStoreChange)
  return () => window.removeEventListener('resize', onStoreChange)
}

function useViewportWidth(): number {
  return useSyncExternalStore(
    subscribeWindowResize,
    () => (typeof window === 'undefined' ? 1440 : window.innerWidth),
    () => 1440,
  )
}

function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onStoreChange: () => void) => {
      if (typeof window === 'undefined') return () => {}
      const mql = window.matchMedia(query)
      mql.addEventListener('change', onStoreChange)
      return () => mql.removeEventListener('change', onStoreChange)
    },
    [query],
  )
  return useSyncExternalStore(
    subscribe,
    () => (typeof window === 'undefined' ? true : window.matchMedia(query).matches),
    () => true,
  )
}

const ACTIVE_SESSION_ID_RE = /^[A-Za-z0-9-]{8,64}$/

function loadInitialActiveSessionId(agent: string): string | null {
  if (typeof window === 'undefined') return null
  try {
    const fromQuery = new URLSearchParams(window.location.search).get('session')?.trim()
    if (fromQuery && ACTIVE_SESSION_ID_RE.test(fromQuery)) {
      return fromQuery
    }
    const fromStorage = window.localStorage
      .getItem(`tidecode.activeSession.${agent || 'tidecode'}`)
      ?.trim()
    if (fromStorage && ACTIVE_SESSION_ID_RE.test(fromStorage)) {
      return fromStorage
    }
  } catch {
    // Ignore restricted storage environments
  }
  return null
}

function persistActiveSessionId(agent: string, conversationId: string | null): void {
  if (typeof window === 'undefined') return
  const key = `tidecode.activeSession.${agent || 'tidecode'}`
  try {
    if (conversationId && ACTIVE_SESSION_ID_RE.test(conversationId)) {
      window.localStorage.setItem(key, conversationId)
    } else {
      window.localStorage.removeItem(key)
    }
  } catch {
    // Ignore storage failures
  }
  try {
    const url = new URL(window.location.href)
    if (conversationId && ACTIVE_SESSION_ID_RE.test(conversationId)) {
      if (url.searchParams.get('session') !== conversationId) {
        url.searchParams.set('session', conversationId)
        window.history.replaceState(null, '', url.toString())
      }
    } else if (url.searchParams.has('session')) {
      url.searchParams.delete('session')
      window.history.replaceState(null, '', url.toString())
    }
  } catch {
    // Ignore URL update errors in custom schemes
  }
}

const FR_SUGGESTIONS = [
  {
    label: 'Cartographier l’architecture',
    prompt:
      '/architect Analyse la structure de ce dépôt, ses points d’entrée et ses frontières clés.',
  },
  {
    label: 'Planifier une feature',
    prompt:
      'Propose un plan d’implémentation étape par étape avant toute modification de code.',
  },
  {
    label: 'Audit & tests',
    prompt:
      '/review Inspecte les modifications récentes, vérifie les cas limites et lance les tests.',
  },
]

const EN_SUGGESTIONS = [
  {
    label: 'Map architecture',
    prompt:
      '/architect Analyze the structure of this repository, its entrypoints, and key module boundaries.',
  },
  {
    label: 'Plan a feature',
    prompt:
      'Draft a clear step-by-step implementation plan before touching any source files.',
  },
  {
    label: 'Audit & test',
    prompt:
      '/review Audit recent workspace changes, check edge cases, and run the test suite.',
  },
]

function TideCodeStudioShell({
  connection,
  onSaveConnection,
  onSignOut,
  onActiveSessionChange,
  replayScenario,
  onChangeReplayScenario,
}: {
  connection: TideCodeConnectionConfig
  onSaveConnection: (next: TideCodeConnectionConfig) => void
  onSignOut: () => void
  onActiveSessionChange: (conversationId: string | null) => void
  replayScenario: TideScenarioId
  onChangeReplayScenario: (next: TideScenarioId) => void
}) {
  const {
    store,
    state,
    loadAgentInterface,
    loadConversations,
    setWorkdir,
    canInspectLocalWorkdir,
  } = useTideRuntime()
  const { canInstall, installApp } = usePwaInstallPrompt()

  useEffect(() => store.watchGlobalEvents(), [store])

  useEffect(() => {
    if (connection.transportMode !== 'http') return
    onActiveSessionChange(state.conversationId)
    persistActiveSessionId(state.agent || connection.agent, state.conversationId)
  }, [
    connection.agent,
    connection.transportMode,
    onActiveSessionChange,
    state.agent,
    state.conversationId,
  ])

  const isLg = useMediaQuery('(min-width: 1024px)')
  const isXl = useMediaQuery('(min-width: 1280px)')
  const viewportWidth = useViewportWidth()

  const [leftDockedOpen, setLeftDockedOpen] = useState(false)
  const [rightDockedOpen, setRightDockedOpen] = useState(false)
  const [leftDrawerOpen, setLeftDrawerOpen] = useState(false)
  const [rightDrawerOpen, setRightDrawerOpen] = useState(false)

  const leftPane = useResizableSize({
    defaultSize: 220,
    min: 184,
    max: Math.max(230, Math.min(360, Math.floor(viewportWidth * 0.28))),
    storageKey: 'nzela.layout.leftWidth.v2',
  })

  const rightDockedMax = Math.max(
    320,
    viewportWidth - (isLg && leftDockedOpen ? leftPane.size : 0) - 380,
  )
  const rightPane = useResizableSize({
    defaultSize: 360,
    min: 280,
    max: rightDockedMax,
    storageKey: 'nzela.layout.rightWidth.v2',
  })

  const rightDrawerPane = useResizableSize({
    defaultSize: 360,
    min: 280,
    max: Math.max(300, viewportWidth - 40),
    storageKey: 'nzela.layout.rightDrawerWidth.v2',
  })

  const [rightTab, setRightTab] = useState<RightTab>('diff')
  const [planSelection, setPlanSelection] = useState<{
    conversationId: string | null
    planId: string | null
  }>({ conversationId: null, planId: null })
  const selectedPlanId =
    planSelection.conversationId === state.conversationId
      ? planSelection.planId
      : null
  const [fileSelection, setFileSelection] = useState<{
    conversationId: string | null
    path: string | null
    line: number | null
    endLine: number | null
  }>({ conversationId: null, path: null, line: null, endLine: null })
  const selectedFilePath =
    fileSelection.conversationId === state.conversationId ? fileSelection.path : null
  const lastFocusedLine =
    fileSelection.conversationId === state.conversationId ? fileSelection.line : null
  const lastFocusedEndLine =
    fileSelection.conversationId === state.conversationId
      ? fileSelection.endLine
      : null

  const [paletteOpen, setPaletteOpen] = useState(false)
  const [paletteMode, setPaletteMode] = useState<StudioPaletteMode>('files')
  const [terminalOpen, setTerminalOpen] = useState(false)

  const [draftBaseUrl, setDraftBaseUrl] = useState(connection.baseUrl)
  const [draftToken, setDraftToken] = useState(connection.token)
  const [draftAgent, setDraftAgent] = useState(connection.agent)
  const [draftTransport, setDraftTransport] = useState<'http' | 'replay'>(
    connection.transportMode,
  )
  const [probing, setProbing] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [settingsSection, setSettingsSection] = useState('appearance')

  const desktop = isTauriDesktop()
  const desktopUpdate = useDesktopAppUpdater()
  const isFr = connection.locale === 'fr'

  useEffect(() => {
    if (!desktop || state.workdir) return
    void detectHostCwd().then((cwd) => {
      if (cwd) setWorkdir(cwd)
    })
  }, [desktop, setWorkdir, state.workdir])

  const handleOpenFolderQuickStart = useCallback(async () => {
    if (desktop) {
      const picked = await pickLocalRepositoryDirectory(state.workdir)
      if (picked) {
        setWorkdir(picked)
        onSaveConnection({ ...connection, workdir: picked })
      }
      return
    }
    requestOpenWorkdirPicker()
  }, [connection, desktop, onSaveConnection, setWorkdir, state.workdir])

  const recentProjectsForEmptyState = useMemo(
    () => (state.workdir ? [] : loadTideRecentWorkdirs().slice(0, 4)),
    [state.workdir],
  )

  const revealRightStudio = useCallback(() => {
    if (isXl) setRightDockedOpen(true)
    else setRightDrawerOpen(true)
  }, [isXl])

  const normalizeWorkspacePath = useCallback(
    (rawPath: string): string => {
      const trimmed = rawPath.trim().replace(/^file:\/\//, '')
      const cleanWorkdir = state.workdir?.replace(/\/+$/, '')
      if (cleanWorkdir && trimmed.startsWith(`${cleanWorkdir}/`)) {
        return trimmed.slice(cleanWorkdir.length + 1)
      }
      return trimmed.replace(/^\.\//, '')
    },
    [state.workdir],
  )

  const openWorkspaceFileAtLine = useCallback(
    (rawPath: string, line?: number | null, endLine?: number | null) => {
      const normalized = normalizeWorkspacePath(rawPath)
      if (!normalized) return
      revealRightStudio()
      setRightTab('files')
      setFileSelection({
        conversationId: state.conversationId,
        path: normalized,
        line: typeof line === 'number' && line > 0 ? line : null,
        endLine:
          typeof endLine === 'number' && line && endLine >= line ? endLine : null,
      })
    },
    [normalizeWorkspacePath, revealRightStudio, state.conversationId],
  )

  useEffect(() => {
    const onOpenFileEvent = (event: Event) => {
      const detail = (
        event as CustomEvent<{
          path?: string
          line?: number | null
          endLine?: number | null
        }>
      ).detail
      if (!detail?.path) return
      event.preventDefault()
      openWorkspaceFileAtLine(detail.path, detail.line, detail.endLine)
    }
    window.addEventListener('tidecode:open-file', onOpenFileEvent)
    return () => window.removeEventListener('tidecode:open-file', onOpenFileEvent)
  }, [openWorkspaceFileAtLine])

  useTideClientTool('open_file', (params) => {
    const rawPath = typeof params.path === 'string' ? params.path.trim() : ''
    const line = typeof params.line === 'number' ? params.line : null
    const endLine = typeof params.end_line === 'number' ? params.end_line : null
    if (!rawPath) {
      return { opened: false, error: 'Missing file path' }
    }
    openWorkspaceFileAtLine(rawPath, line, endLine)
    return { opened: true, path: rawPath, line }
  })

  useTideClientTool('open_diff', (params) => {
    const rawPath = typeof params.path === 'string' ? params.path.trim() : null
    revealRightStudio()
    setRightTab('diff')
    if (rawPath) {
      setFileSelection({
        conversationId: state.conversationId,
        path: normalizeWorkspacePath(rawPath),
        line: null,
        endLine: null,
      })
    }
    return { opened: true, view: 'diff', path: rawPath }
  })

  useTideClientTool('open_preview', (params) => {
    const url = typeof params.url === 'string' ? params.url.trim() : ''
    const id =
      typeof params.id === 'string' && params.id.trim() ? params.id.trim() : 'main'
    if (!url) {
      return { opened: false, error: 'Missing preview URL' }
    }
    store.ingestEnvelope({
      event: {
        type: 'preview.updated',
        seq: state.lastSeq,
        at: new Date().toISOString(),
        id,
        url,
        status: 'live',
      },
    })
    setSelectedPreviewId(id)
    revealRightStudio()
    setRightTab('preview')
    return { opened: true, id, url }
  })

  const subagentsCount = state.subagentOrder.filter((id) =>
    Boolean(state.subagents[id]),
  ).length
  const runningSubagentsCount = state.subagentOrder.filter(
    (id) => state.subagents[id]?.status === 'running',
  ).length
  const backgroundTasksList = Object.values(state.backgroundTasks)
  const backgroundTasksCount = backgroundTasksList.length
  const runningBackgroundTasksCount = backgroundTasksList.filter(
    (task) => task.status === 'running' || task.status === 'pending',
  ).length
  const runtimeAgentsAndTasksCount = subagentsCount + backgroundTasksCount
  const activeRuntimeCount = runningSubagentsCount + runningBackgroundTasksCount
  const changedCount = Object.keys(state.changedFiles).length
  const previewsCount = Object.keys(state.previews).length
  const plans = useMemo(() => selectTidePlans(state), [state])
  const pendingPlan = useMemo(
    () => plans.findLast((entry) => entry.status === 'pending') ?? null,
    [plans],
  )
  const pendingPlanKey = pendingPlan
    ? `${state.conversationId ?? 'draft'}:${pendingPlan.id}`
    : null
  const [autoOpenedPlanKey, setAutoOpenedPlanKey] = useState<string | null>(null)
  if (pendingPlan && pendingPlanKey && pendingPlanKey !== autoOpenedPlanKey) {
    setAutoOpenedPlanKey(pendingPlanKey)
    setRightTab('plan')
    setPlanSelection({
      conversationId: state.conversationId,
      planId: pendingPlan.id,
    })
    if (isXl) setRightDockedOpen(true)
    else setRightDrawerOpen(true)
  }

  const diffConvKey = state.conversationId ?? 'draft'
  const [autoOpenedDiffKey, setAutoOpenedDiffKey] = useState<string | null>(null)
  if (
    state.status === 'running' &&
    changedCount > 0 &&
    autoOpenedDiffKey !== diffConvKey
  ) {
    setAutoOpenedDiffKey(diffConvKey)
    setRightTab('diff')
    if (isXl) setRightDockedOpen(true)
    else setRightDrawerOpen(true)
  }

  const [selectedPreviewId, setSelectedPreviewId] = useState<string | null>(null)

  const handleOpenPlan = useCallback(
    (planId: string) => {
      setPlanSelection({
        conversationId: state.conversationId,
        planId,
      })
      setRightTab('plan')
      if (isXl) setRightDockedOpen(true)
      else setRightDrawerOpen(true)
    },
    [isXl, state.conversationId],
  )

  const handleOpenPreview = useCallback(
    (previewId: string) => {
      setSelectedPreviewId(previewId)
      setRightTab('preview')
      revealRightStudio()
    },
    [revealRightStudio],
  )

  const effectiveRightTab: RightTab =
    rightTab === 'preview' && previewsCount === 0 ? 'diff' : rightTab

  const handleToggleLeft = useCallback(() => {
    if (isLg) setLeftDockedOpen((prev) => !prev)
    else setLeftDrawerOpen((prev) => !prev)
  }, [isLg])

  const handleToggleRight = useCallback(() => {
    if (isXl) setRightDockedOpen((prev) => !prev)
    else setRightDrawerOpen((prev) => !prev)
  }, [isXl])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey)) return
      const key = event.key.toLowerCase()
      if (
        (event.key === '`' || event.code === 'Backquote') &&
        !event.altKey &&
        !event.shiftKey
      ) {
        event.preventDefault()
        setTerminalOpen((prev) => !prev)
        return
      }
      if (key === 'p' && !event.shiftKey && !event.altKey) {
        event.preventDefault()
        setPaletteMode('files')
        setPaletteOpen(true)
      } else if (
        (key === 'k' && !event.shiftKey && !event.altKey) ||
        (key === 'p' && event.shiftKey && !event.altKey)
      ) {
        event.preventDefault()
        setPaletteMode('commands')
        setPaletteOpen((prev) => (prev && paletteMode === 'commands' ? false : true))
      } else if (key === 'l' && !event.shiftKey && !event.altKey) {
        const target = event.target as HTMLElement | null
        if (target?.closest('[data-slot="studio-codemirror-editor"]')) return
        const selectedText = window.getSelection()?.toString().trim() ?? ''
        if (selectedText) {
          event.preventDefault()
          dispatchInsertIntoChat(`\n\`\`\`\n${selectedText}\n\`\`\`\n`)
        }
      } else if (key === 'b' && !event.shiftKey && !event.altKey) {
        event.preventDefault()
        handleToggleLeft()
      } else if (key === 'j' && !event.shiftKey && !event.altKey) {
        event.preventDefault()
        handleToggleRight()
      } else if (key === 'o' && event.shiftKey && !event.altKey) {
        event.preventDefault()
        store.reset(state.agent)
      } else if (key === ',' && !event.shiftKey && !event.altKey) {
        event.preventDefault()
        setSettingsOpen((prev) => !prev)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [handleToggleLeft, handleToggleRight, paletteMode, state.agent, store])

  const handleApplyConnection = async () => {
    const next: TideCodeConnectionConfig = {
      ...connection,
      baseUrl: draftBaseUrl.trim() || 'http://127.0.0.1:18920/v1',
      token: draftToken.trim(),
      agent: draftAgent.trim() || 'tidecode',
      transportMode: draftTransport,
    }
    onSaveConnection(next)
    setProbing(true)
    try {
      await loadAgentInterface()
      await loadConversations()
    } finally {
      setProbing(false)
    }
  }

  const toggleLocale = () => {
    const nextLocale = isFr ? 'en' : 'fr'
    onSaveConnection({ ...connection, locale: nextLocale })
  }

  const isConnected =
    Boolean(state.agentInfo) && state.connectionStatus === 'connected'
  const isReconnecting = state.connectionStatus === 'reconnecting'
  const isOffline = state.connectionStatus === 'offline'
  const isDefaultAgent = (state.agent || connection.agent) === 'tidecode'
  const leftIsVisible = isLg ? leftDockedOpen : leftDrawerOpen
  const rightIsVisible = isXl ? rightDockedOpen : rightDrawerOpen
  const backgroundRunningCount = state.conversations.filter(
    (item) => item.id !== state.conversationId && item.status === 'running',
  ).length
  const backgroundUnreadCount = state.conversations.filter(
    (item) =>
      item.status !== 'running' && Boolean(state.unreadConversations[item.id]),
  ).length

  const renderLeftPanelBody = (closeOnSelect: boolean) => (
    <div className="flex h-full min-h-0 flex-col">
      <TideConversationList
        locale={connection.locale}
        searchPlaceholder={isFr ? 'Rechercher...' : 'Search...'}
        emptyLabel={isFr ? 'Aucune conversation' : 'No conversations yet'}
        onSelectConversation={
          closeOnSelect ? () => setLeftDrawerOpen(false) : undefined
        }
        onNewConversation={
          closeOnSelect ? () => setLeftDrawerOpen(false) : undefined
        }
        footer={
          <TideAccountFooter
            locale={connection.locale}
            fallbackUser={connection.user ?? undefined}
            onOpenSettings={(sec) => {
              if (closeOnSelect) setLeftDrawerOpen(false)
              setSettingsSection(sec || 'appearance')
              setSettingsOpen(true)
            }}
            onSignOut={onSignOut}
          />
        }
      />
    </div>
  )

  const renderRightPanelBody = () => (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SlidingTabs
          value={effectiveRightTab}
          onChange={setRightTab}
          tabClassName="px-2.5 py-1 text-xs"
          tabs={[
            {
              id: 'diff',
              label: changedCount > 0 ? `Diff (${String(changedCount)})` : 'Diff',
            },
            {
              id: 'files',
              label: isFr ? 'Fichiers' : 'Files',
            },
            {
              id: 'agents',
              label: (
                <span className="inline-flex items-center gap-1.5">
                  {activeRuntimeCount > 0 ? (
                    <span
                      aria-hidden
                      className="size-1.5 rounded-full bg-info"
                    />
                  ) : null}
                  <span>
                    {runtimeAgentsAndTasksCount > 0
                      ? `Agents (${String(runtimeAgentsAndTasksCount)})`
                      : 'Agents'}
                  </span>
                </span>
              ),
            },
            {
              id: 'trace',
              label: 'Trace',
            },
            {
              id: 'plan',
              label: (
                <span className="inline-flex items-center gap-1.5">
                  {pendingPlan ? (
                    <span
                      aria-hidden
                      className="size-1.5 rounded-full bg-info"
                    />
                  ) : null}
                  <span>
                    {plans.length > 1
                      ? `Plan (${String(plans.length)})`
                      : 'Plan'}
                  </span>
                </span>
              ),
            },
            ...(previewsCount > 0
              ? [
                  {
                    id: 'preview' as const,
                    label: isFr
                      ? `Aperçu (${String(previewsCount)})`
                      : `Preview (${String(previewsCount)})`,
                  },
                ]
              : []),
          ]}
        />

        <div className="flex items-center gap-1.5">
          {lastFocusedLine !== null && selectedFilePath ? (
            <Badge variant="blue" size="sm">
              {lastFocusedEndLine && lastFocusedEndLine > lastFocusedLine
                ? `${selectedFilePath}:L${String(lastFocusedLine)}-L${String(lastFocusedEndLine)}`
                : `${selectedFilePath}:L${String(lastFocusedLine)}`}
            </Badge>
          ) : null}
          {desktop ? (
            <Badge variant="secondary" size="sm">
              <Laptop className="size-3" aria-hidden />
              <span>Local FS</span>
            </Badge>
          ) : null}
        </div>
      </div>

      <div className="min-h-0 flex-1">
        <StudioErrorBoundary
          resetKey={`${state.conversationId ?? 'draft'}:${effectiveRightTab}`}
          locale={connection.locale}
        >
        {effectiveRightTab === 'plan' ? (
          <TidePlanPanel
            key={state.conversationId ?? 'draft'}
            locale={connection.locale}
            selectedPlanId={selectedPlanId}
            onSelectPlan={(planId) => {
              setPlanSelection({
                conversationId: state.conversationId,
                planId,
              })
            }}
          />
        ) : effectiveRightTab === 'trace' ? (
          <TideTraceWaterfall locale={connection.locale} />
        ) : effectiveRightTab === 'agents' ? (
          <ScrollArea className="h-full">
            <TideAgentsPanel locale={connection.locale} className="pr-1" />
          </ScrollArea>
        ) : effectiveRightTab === 'preview' ? (
          <TidePreviewPanel
            locale={connection.locale}
            selectedPreviewId={selectedPreviewId}
            onSelectPreview={setSelectedPreviewId}
          />
        ) : (
          <TideWorkspacePanel
            key={state.conversationId ?? 'draft'}
            showTabs={false}
            locale={connection.locale}
            tab={effectiveRightTab}
            onTabChange={(next) => setRightTab(next)}
            selectedPath={selectedFilePath}
            focusLine={lastFocusedLine}
            focusEndLine={lastFocusedEndLine}
            onSelectedPathChange={(path) => {
              setFileSelection({
                conversationId: state.conversationId,
                path: path || null,
                line: null,
                endLine: null,
              })
            }}
            renderCodeEditor={(editorProps) => (
              <Suspense
                fallback={
                  <div className="flex h-full items-center justify-center rounded-xl border border-border/70 bg-card text-xs text-muted-foreground">
                    {isFr ? 'Chargement de l’éditeur...' : 'Loading editor...'}
                  </div>
                }
              >
                <LazyStudioCodeEditor {...editorProps} />
              </Suspense>
            )}
          />
        )}
        </StudioErrorBoundary>
      </div>
    </div>
  )

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-background text-foreground">
      {/* Responsive Minimal Top Studio Bar */}
      <header className="flex h-11 shrink-0 items-center justify-between gap-1.5 border-b border-border/70 bg-background/85 px-2.5 backdrop-blur-md sm:gap-3 sm:px-3 [&_button_svg:not([class*='size-'])]:size-[15px]">
        <div className="flex min-w-0 items-center gap-1 sm:gap-1.5">
          <Button
            variant={leftIsVisible ? 'secondary' : 'ghost'}
            size={
              !leftIsVisible &&
              (backgroundRunningCount > 0 || backgroundUnreadCount > 0)
                ? 'sm'
                : 'icon-sm'
            }
            onClick={handleToggleLeft}
            aria-label="Toggle conversations"
            aria-expanded={leftIsVisible}
            title={isFr ? 'Historique (Ctrl+B)' : 'Conversations (Ctrl+B)'}
          >
            <PanelLeft aria-hidden />
            {!leftIsVisible && backgroundRunningCount > 0 ? (
              <span className="inline-flex h-4 w-[21px] shrink-0 items-center justify-center text-foreground/85">
                <NzelaMark
                  animated
                  className="h-3.5 w-[21px]"
                  label={isFr ? 'Sessions en cours' : 'Running sessions'}
                />
              </span>
            ) : !leftIsVisible && backgroundUnreadCount > 0 ? (
              <span
                className="inline-flex size-3 shrink-0 items-center justify-center"
                aria-hidden
              >
                <span className="size-2 rounded-full bg-info ring-2 ring-info/20" />
              </span>
            ) : null}
          </Button>

          <div className="flex shrink-0 items-center gap-2 ps-0.5 sm:ps-1">
            <NzelaMark hoverAnimate className="h-4 w-6" />
            <span className="hidden text-sm font-semibold tracking-tight min-[420px]:inline">
              {PRODUCT_NAME}
            </span>
          </div>

          <span className="px-0.5 text-xs text-muted-foreground/40 select-none">/</span>

          <div className="min-w-0">
            <TideWorkdirPicker
              locale={connection.locale}
              onPickDirectory={
                desktop ? () => pickLocalRepositoryDirectory(state.workdir) : undefined
              }
              onWorkdirChange={(nextWorkdir) => {
                onSaveConnection({ ...connection, workdir: nextWorkdir })
              }}
            />
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => {
              setPaletteMode('files')
              setPaletteOpen(true)
            }}
            aria-label={
              isFr
                ? 'Recherche rapide & commandes (Ctrl+P / Ctrl+K)'
                : 'Quick open & commands (Ctrl+P / Ctrl+K)'
            }
            title={
              isFr
                ? 'Fichiers & Commandes (Ctrl+P / Ctrl+K)'
                : 'Files & Commands (Ctrl+P / Ctrl+K)'
            }
          >
            <Search aria-hidden />
          </Button>

          <Button
            variant={terminalOpen ? 'secondary' : 'ghost'}
            size="icon-sm"
            onClick={() => setTerminalOpen((prev) => !prev)}
            aria-label={
              isFr ? 'Terminal intégré (Ctrl+`)' : 'Integrated terminal (Ctrl+`)'
            }
            aria-expanded={terminalOpen}
            title={isFr ? 'Terminal (Ctrl+`)' : 'Terminal (Ctrl+`)'}
          >
            <SquareTerminal aria-hidden />
          </Button>

          <div className="hidden sm:block">
            <TideContextMeter hideWhenEmpty locale={connection.locale} />
          </div>

          <TideVoiceSession
            hideWhenUnsupported
            compactTrigger
            locale={connection.locale}
          />

          <TideConnectorsPopover
            locale={connection.locale}
            onOpenFullSettings={() => {
              setSettingsSection('extensions')
              setSettingsOpen(true)
            }}
          />

          <TideSkillsPopover locale={connection.locale} />

          {desktopUpdate.available ? (
            <Button
              variant="secondary"
              size="sm"
              loading={desktopUpdate.installing}
              onClick={() => void desktopUpdate.installUpdate()}
            >
              <Download aria-hidden />
              <span className="hidden sm:inline">
                {isFr
                  ? `Mise à jour v${desktopUpdate.version}`
                  : `Update v${desktopUpdate.version}`}
              </span>
            </Button>
          ) : null}

          {canInstall ? (
            <Button variant="secondary" size="sm" onClick={() => void installApp()}>
              <Download aria-hidden />
              <span className="hidden sm:inline">{isFr ? 'Installer' : 'Install'}</span>
            </Button>
          ) : null}

          <Popover>
            <PopoverTrigger
              render={
                <Button variant="ghost" size="sm" aria-label={isFr ? 'Connexion' : 'Connection'}>
                  <span
                    aria-hidden
                    className={cn(
                      'size-2 shrink-0 rounded-full',
                      connection.transportMode === 'replay'
                        ? 'bg-amber-500'
                        : isOffline
                          ? 'bg-destructive'
                          : isReconnecting
                            ? 'animate-pulse bg-amber-500'
                            : isConnected
                              ? 'bg-emerald-500'
                              : 'bg-muted-foreground/40',
                    )}
                  />
                  <span className="hidden min-[520px]:inline">
                    {connection.transportMode === 'replay'
                      ? 'Replay'
                      : connection.agent === PRODUCT_AGENT
                        ? PRODUCT_NAME
                        : connection.agent}
                  </span>
                </Button>
              }
            />
            <PopoverContent align="end" className="w-80">
              <PopoverHeader>
                <PopoverTitle>{isFr ? 'Connexion' : 'Connection'}</PopoverTitle>
                <p className="text-xs text-muted-foreground">
                  {isFr
                    ? 'Connexion directe par token client (eut_) ou clé locale (dk_), sans SDK.'
                    : 'Direct connection via client token (eut_) or local operator key (dk_), zero SDK.'}
                </p>
              </PopoverHeader>

              <div className="flex flex-col gap-2.5 pt-1">
                <div className="flex items-center justify-between gap-2">
                  <Label>Transport</Label>
                  <SlidingTabs
                    value={draftTransport}
                    onChange={setDraftTransport}
                    tabs={[
                      { id: 'http', label: 'Live /v1' },
                      { id: 'replay', label: 'Replay' },
                    ]}
                  />
                </div>

                {draftTransport === 'replay' ? (
                  <div className="flex flex-col gap-1">
                    <Label>{isFr ? 'Scénario Replay' : 'Replay scenario'}</Label>
                    <Select
                      value={replayScenario}
                      onValueChange={(next) => {
                        if (next) onChangeReplayScenario(next as TideScenarioId)
                      }}
                    >
                      <SelectTrigger size="sm" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {TIDE_DEMO_SCENARIOS.map((sc) => (
                          <SelectItem key={sc.id} value={sc.id}>
                            {sc.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                ) : null}

                <div className="flex flex-col gap-1">
                  <Label htmlFor="tide-base-url">Base URL</Label>
                  <Input
                    id="tide-base-url"
                    value={draftBaseUrl}
                    onChange={(event) => setDraftBaseUrl(event.target.value)}
                    placeholder="http://127.0.0.1:18920/v1"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <Label htmlFor="tide-agent-id">Agent ID</Label>
                  <Input
                    id="tide-agent-id"
                    value={draftAgent}
                    onChange={(event) => setDraftAgent(event.target.value)}
                    placeholder="nzela-code"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <Label htmlFor="tide-token">Bearer Token</Label>
                  <PasswordInput
                    id="tide-token"
                    value={draftToken}
                    onChange={(event) => setDraftToken(event.target.value)}
                    placeholder="eut_... / dk_..."
                  />
                </div>

                {state.error ? (
                  <p className="rounded-md bg-destructive/10 px-2.5 py-1.5 text-xs text-destructive">
                    {state.error.message}
                  </p>
                ) : null}

                <div className="flex items-center justify-end gap-2 pt-1">
                  <Button
                    size="xs"
                    loading={probing}
                    onClick={() => void handleApplyConnection()}
                  >
                    <RefreshCw aria-hidden />
                    <span>{isFr ? 'Connecter' : 'Connect'}</span>
                  </Button>
                </div>
              </div>
            </PopoverContent>
          </Popover>

          <Button
            variant="ghost"
            size="sm"
            onClick={toggleLocale}
            aria-label="Switch language"
          >
            <span>{connection.locale.toUpperCase()}</span>
          </Button>

          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() =>
              onSaveConnection({
                ...connection,
                theme: connection.theme === 'dark' ? 'light' : 'dark',
              })
            }
            aria-label="Toggle dark or light theme"
          >
            {connection.theme === 'dark' ? <Sun aria-hidden /> : <Moon aria-hidden />}
          </Button>

          <div className="relative">
            <Button
              variant={rightIsVisible ? 'secondary' : 'ghost'}
              size="icon-sm"
              onClick={handleToggleRight}
              aria-label="Toggle workspace diff and trace"
              aria-expanded={rightIsVisible}
              title={isFr ? 'Studio Diff, Fichiers & Aperçu (Ctrl+J)' : 'Workspace, Files & Preview (Ctrl+J)'}
            >
              <PanelRight aria-hidden />
            </Button>
            {!rightIsVisible &&
            (Boolean(pendingPlan) || activeRuntimeCount > 0 || changedCount > 0) ? (
              <span
                aria-hidden
                className={cn(
                  'pointer-events-none absolute top-1 end-1 size-1.5 rounded-full',
                  pendingPlan || activeRuntimeCount > 0
                    ? 'bg-info'
                    : 'bg-amber-500',
                )}
              />
            ) : null}
          </div>
        </div>
      </header>

      {/* Main Adaptive Body */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Desktop (>= 1024px) Docked & Resizable Left Sidebar */}
        {isLg && leftDockedOpen ? (
          <>
            <ResizablePane
              size={leftPane.size}
              orientation="horizontal"
              className="flex flex-col bg-sidebar/30 p-2.5"
            >
              {renderLeftPanelBody(false)}
            </ResizablePane>
            <ResizeHandle
              orientation="horizontal"
              withHandle
              label="Resize conversations sidebar"
              value={leftPane.size}
              min={leftPane.min}
              max={leftPane.max}
              onResizeDelta={leftPane.adjustBy}
              onReset={leftPane.reset}
            />
          </>
        ) : null}

        {/* Mobile & Tablet (< 1024px) Slide-Over Left Drawer */}
        {!isLg ? (
          <Sheet open={leftDrawerOpen} onOpenChange={setLeftDrawerOpen}>
            <SheetContent side="left">
              <SheetHeader>
                <SheetTitle>
                  <span className="inline-flex items-center gap-2">
                    <NzelaMark className="h-4 w-6" />
                    <span>{PRODUCT_NAME}</span>
                  </span>
                </SheetTitle>
              </SheetHeader>
              <div className="min-h-0 flex-1 p-3">
                {renderLeftPanelBody(true)}
              </div>
            </SheetContent>
          </Sheet>
        ) : null}

        {/* Center Main Coding Agent Thread + Retractable Integrated PTY Terminal */}
        <main
          data-slot="studio-main-canvas"
          className="flex min-w-0 flex-1 flex-col overflow-hidden bg-background"
        >
          <div className="min-h-0 flex-1 overflow-hidden">
            <StudioErrorBoundary
              resetKey={state.conversationId ?? 'draft'}
              locale={connection.locale}
            >
              <TideChat
                fullHeight
                mark={<NzelaMark animated className="h-6 w-9" label={PRODUCT_NAME} />}
                showEffortPicker
                locale={connection.locale}
                onOpenPlan={handleOpenPlan}
                onOpenPreview={handleOpenPreview}
                onTopUp={
                  connection.user?.provider === 'nzela'
                    ? () => {
                        openNzelaTopUp().catch(() => {
                          window.open('https://nzela.dev/credits', '_blank', 'noopener,noreferrer')
                        })
                      }
                    : undefined
                }
                emptySlot={
                  !state.workdir &&
                  connection.transportMode === 'http' &&
                  canInspectLocalWorkdir() ? (
                    <div
                      data-slot="studio-first-folder-card"
                      className="flex w-full max-w-sm flex-col gap-2 rounded-xl border border-border/70 bg-card/65 p-2.5 text-start shadow-2xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-foreground/85">
                          {isFr ? 'Espace de travail' : 'Workspace folder'}
                        </span>
                        <Button
                          variant="secondary"
                          size="xs"
                          onClick={() => void handleOpenFolderQuickStart()}
                        >
                          <FolderOpen aria-hidden />
                          <span>
                            {isFr ? 'Ouvrir un dossier...' : 'Open folder...'}
                          </span>
                        </Button>
                      </div>
                      {recentProjectsForEmptyState.length > 0 ? (
                        <div className="flex flex-col gap-0.5 border-t border-border/60 pt-1.5">
                          <span className="px-1.5 pb-0.5 text-[11px] text-muted-foreground">
                            {isFr ? 'Projets récents' : 'Recent projects'}
                          </span>
                          {recentProjectsForEmptyState.map((entry) => {
                            const clean = entry.path.replace(/\/+$/, '')
                            const parts = clean.split('/').filter(Boolean)
                            const name = parts.at(-1) || clean
                            const parent =
                              parts.length > 1
                                ? `…/${parts.slice(-2, -1)[0] ?? ''}`
                                : ''
                            return (
                              <Button
                                key={entry.path}
                                variant="ghost"
                                size="xs"
                                title={entry.path}
                                className="w-full justify-between"
                                onClick={() => {
                                  setWorkdir(entry.path)
                                  onSaveConnection({
                                    ...connection,
                                    workdir: entry.path,
                                  })
                                }}
                              >
                                <span className="inline-flex min-w-0 items-center gap-1.5">
                                  <FolderGit2
                                    className="size-3.5 shrink-0 text-info"
                                    aria-hidden
                                  />
                                  <span className="truncate">{name}</span>
                                </span>
                                {parent ? (
                                  <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
                                    {parent}
                                  </span>
                                ) : null}
                              </Button>
                            )
                          })}
                        </div>
                      ) : null}
                    </div>
                  ) : null
                }
                greeting={
                  isDefaultAgent
                    ? isFr
                      ? 'Sur quoi travaille-t-on ?'
                      : 'What are we building?'
                    : undefined
                }
                suggestions={
                  isDefaultAgent
                    ? isFr
                      ? FR_SUGGESTIONS
                      : EN_SUGGESTIONS
                    : undefined
                }
                placeholder={
                  isFr
                    ? 'Décrivez une tâche, @ pour cibler un fichier, / pour les skills...'
                    : 'Describe a task, @ to reference a file, / for skills...'
                }
              />
            </StudioErrorBoundary>
          </div>

          {terminalOpen ? (
            <StudioErrorBoundary resetKey="terminal-drawer" locale={connection.locale}>
              <Suspense fallback={null}>
                <LazyStudioTerminalDrawer
                  open={terminalOpen}
                  onClose={() => setTerminalOpen(false)}
                  workdir={state.workdir}
                  theme={connection.theme === 'light' ? 'light' : 'dark'}
                  locale={connection.locale}
                />
              </Suspense>
            </StudioErrorBoundary>
          ) : null}
        </main>

        {/* Widescreen (>= 1280px) Docked & Resizable Right Studio */}
        {isXl && rightDockedOpen ? (
          <>
            <ResizeHandle
              orientation="horizontal"
              invert
              withHandle
              label="Resize workspace diff and files studio"
              value={rightPane.size}
              min={rightPane.min}
              max={rightPane.max}
              onResizeDelta={rightPane.adjustBy}
              onReset={rightPane.reset}
            />
            <ResizablePane
              size={rightPane.size}
              orientation="horizontal"
              className="flex flex-col bg-sidebar/20 p-2.5"
            >
              {renderRightPanelBody()}
            </ResizablePane>
          </>
        ) : null}

        {/* Mobile, Tablet & Laptop (< 1280px) Slide-Over & Resizable Right Studio Drawer */}
        {!isXl ? (
          <Sheet open={rightDrawerOpen} onOpenChange={setRightDrawerOpen}>
            <SheetContent
              side="right"
              style={{ '--drawer-w': `${String(rightDrawerPane.size)}px` } as CSSProperties}
              className="w-(--drawer-w) border-s-0"
            >
              <div className="flex h-full min-h-0">
                <ResizeHandle
                  orientation="horizontal"
                  invert
                  withHandle
                  label="Resize workspace drawer"
                  value={rightDrawerPane.size}
                  min={rightDrawerPane.min}
                  max={rightDrawerPane.max}
                  onResizeDelta={rightDrawerPane.adjustBy}
                  onReset={rightDrawerPane.reset}
                />
                <div className="flex min-h-0 min-w-0 flex-1 flex-col">
                  <SheetHeader>
                    <SheetTitle>
                      {isFr ? 'Espace de travail & Trace' : 'Workspace & Trace'}
                    </SheetTitle>
                  </SheetHeader>
                  <div className="min-h-0 flex-1 p-3">
                    {renderRightPanelBody()}
                  </div>
                </div>
              </div>
            </SheetContent>
          </Sheet>
        ) : null}
      </div>

      <StudioCommandPalette
        open={paletteOpen}
        mode={paletteMode}
        onOpenChange={setPaletteOpen}
        onModeChange={setPaletteMode}
        onOpenFile={openWorkspaceFileAtLine}
        onToggleTerminal={() => setTerminalOpen((prev) => !prev)}
        onToggleLeft={handleToggleLeft}
        onToggleRight={handleToggleRight}
        onSelectRightTab={(tab) => {
          revealRightStudio()
          setRightTab(tab)
        }}
        onSwitchWorkdir={(nextWorkdir) => {
          setWorkdir(nextWorkdir)
          onSaveConnection({ ...connection, workdir: nextWorkdir })
        }}
        onToggleTheme={() =>
          onSaveConnection({
            ...connection,
            theme: connection.theme === 'dark' ? 'light' : 'dark',
          })
        }
        onToggleLocale={toggleLocale}
        onOpenSettings={() => {
          setSettingsSection('appearance')
          setSettingsOpen(true)
        }}
        theme={connection.theme === 'light' ? 'light' : 'dark'}
        locale={connection.locale}
      />

      <TideSettingsDialog
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        initialSection={settingsSection}
        fallbackUser={connection.user ?? undefined}
        theme={connection.theme}
        onThemeChange={(nextTheme: StudioThemeMode) =>
          onSaveConnection({ ...connection, theme: nextTheme })
        }
        surface={connection.surface}
        onSurfaceChange={(nextSurface: StudioSurfacePreset) =>
          onSaveConnection({ ...connection, surface: nextSurface })
        }
        locale={connection.locale}
        onLocaleChange={(nextLocale) =>
          onSaveConnection({ ...connection, locale: nextLocale })
        }
        onSignOut={() => {
          setSettingsOpen(false)
          onSignOut()
        }}
      />
    </div>
  )
}

export function App() {
  const [connection, setConnection] = useState<TideCodeConnectionConfig>(() =>
    loadInitialConnection(),
  )
  const [activeSessionId, setActiveSessionId] = useState<string | null>(() =>
    connection.transportMode === 'http'
      ? loadInitialActiveSessionId(connection.agent)
      : null,
  )
  const [replayScenario, setReplayScenario] = useState<TideScenarioId>(
    'coding-agent-workspace',
  )
  const [providersInfo, setProvidersInfo] = useState<AuthBrokerProvidersInfo | null>(
    null,
  )
  const [authBusy, setAuthBusy] = useState<string | null>(null)
  const [authError, setAuthError] = useState<string | null>(null)

  useDocumentStudioAppearance(connection.theme, connection.surface)

  useEffect(() => {
    void fetchAuthProvidersInfo().then((info) => {
      if (info) setProvidersInfo(info)
    })
  }, [])

  useEffect(() => {
    if (
      !connection.signedIn ||
      connection.transportMode !== 'http' ||
      !connection.token
    ) {
      return
    }
    const usesNzela = Boolean(providersInfo?.providers?.nzela?.oauthConfigured)
    const nzelaUser = connection.user?.provider === 'nzela' ? connection.user : null
    const endSession = () => {
      const signedOut: TideCodeConnectionConfig = {
        ...connection,
        token: '',
        signedIn: false,
        user: null,
      }
      setConnection(signedOut)
      persistConnection(signedOut)
    }
    if (usesNzela && !nzelaUser) {
      endSession()
      return
    }
    let cancelled = false
    const cleanBase = connection.baseUrl.replace(/\/+$/, '')
    const check = () => fetch(`${cleanBase}/me`, {
      headers: { Authorization: `Bearer ${connection.token}` },
    })
      .then(async (res) => {
        if (cancelled) return
        let missingAccountSession = false
        if (res.ok && nzelaUser) {
          const me = (await res.json().catch(() => null)) as { account_session?: boolean } | null
          missingAccountSession = me?.account_session === false
        }
        if (!missingAccountSession && res.status !== 401 && res.status !== 403) return
        if (nzelaUser) {
          try {
            if (!isTauriDesktop() || missingAccountSession) throw new Error('nzela session expired')
            const token = await desktopNzelaRenew(nzelaUser.id)
            if (cancelled) return
            const next: TideCodeConnectionConfig = { ...connection, token }
            setConnection(next)
            persistConnection(next)
          } catch {
            if (cancelled) return
            endSession()
            setAuthError(
              connection.locale === 'fr'
                ? 'Votre session passerelle Nzela a expiré. Reconnectez-vous en un clic.'
                : 'Your Nzela gateway session has expired. Sign in with Nzela again.',
            )
          }
          return
        }
        try {
          const prevUser = connection.user
          const def = providersInfo?.defaultIdentity
          const refreshed = await exchangeLocalProviderAuth({
            provider: prevUser?.provider || 'github',
            handle: prevUser?.handle || def?.handle || 'paul',
            name: prevUser?.name || def?.name || 'Paul',
            email: prevUser?.email || def?.email,
          })
          if (cancelled) return
          const next: TideCodeConnectionConfig = {
            ...connection,
            token: refreshed.token,
            user: refreshed.user,
            signedIn: true,
          }
          setConnection(next)
          persistConnection(next)
        } catch (refreshErr) {
          if (cancelled) return
          // Do not sign out on transient network/broker drops while offline
          if (refreshErr instanceof TypeError) return
          endSession()
        }
      })
      .catch(() => {})
    void check()
    const timer = window.setInterval(() => void check(), 5 * 60 * 1000)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [
    connection,
    providersInfo?.defaultIdentity,
    providersInfo?.providers,
  ])

  const handleSaveConnection = (next: TideCodeConnectionConfig) => {
    setConnection(next)
    persistConnection(next)
  }

  const handleSignOut = () => {
    if (connection.user?.provider === 'nzela') {
      nzelaSignOut(connection.user.id, connection.token).catch(() => {
        setAuthError(
          connection.locale === 'fr'
            ? 'Vous êtes déconnecté, mais votre accès Nzela n’a pas pu être effacé de Nzela Code. Reconnectez-vous puis déconnectez-vous pour l’effacer.'
            : 'You are signed out, but your Nzela access could not be erased from Nzela Code. Sign in and sign out again to erase it.',
        )
      })
    }
    persistActiveSessionId(connection.agent, null)
    const signedOut: TideCodeConnectionConfig = {
      ...connection,
      token: '',
      signedIn: false,
      user: null,
      transportMode: 'http',
    }
    handleSaveConnection(signedOut)
  }

  const transport = useMemo(() => {
    if (connection.transportMode === 'replay') {
      return createReplayTideTransport({ defaultScenario: replayScenario })
    }
    return createHttpTideTransport({
      baseUrl: connection.baseUrl,
      token: connection.token || undefined,
    })
  }, [connection.baseUrl, connection.token, connection.transportMode, replayScenario])

  const clientSurface = useMemo(() => detectClientSurface(), [])

  if (!connection.signedIn) {
    const nzelaSignIn = Boolean(providersInfo?.providers?.nzela?.oauthConfigured)
    const anyRealOAuth = Boolean(
      nzelaSignIn ||
        providersInfo?.providers?.github?.oauthConfigured ||
        providersInfo?.providers?.gitlab?.oauthConfigured ||
        providersInfo?.providers?.google?.oauthConfigured,
    )

    return (
      <TideAuthGate
        appName={PRODUCT_NAME}
        logo={<NzelaMark hoverAnimate className="h-5 w-[30px]" label={PRODUCT_NAME} />}
        {...(nzelaSignIn
          ? {
              providers: [
                {
                  id: 'nzela',
                  label: 'Nzela',
                  icon: (
                    <NzelaMark className="h-3.5 w-[21px]" />
                  ),
                },
              ],
              tokenLabel: connection.locale === 'fr' ? 'Clé API Nzela' : 'Nzela API key',
              tokenPlaceholder: 'sk-tide-...',
              showBaseUrl: false,
            }
          : {})}
        locale={connection.locale}
        defaultBaseUrl={connection.baseUrl}
        defaultIdentity={
          providersInfo?.defaultIdentity ?? {
            handle: 'paul',
            name: 'Paul',
          }
        }
        useIdentityStepForProviders={
          providersInfo !== null && !providersInfo.brokerAvailable && !anyRealOAuth
        }
        busyProvider={authBusy}
        error={authError}
        theme={connection.theme === 'light' ? 'light' : 'dark'}
        onToggleLocale={() =>
          handleSaveConnection({
            ...connection,
            locale: connection.locale === 'fr' ? 'en' : 'fr',
          })
        }
        onToggleTheme={() =>
          handleSaveConnection({
            ...connection,
            theme: connection.theme === 'dark' ? 'light' : 'dark',
          })
        }
        onSignInWithProvider={async (provider) => {
          setAuthError(null)
          if (provider === 'nzela' && isTauriDesktop()) {
            setAuthBusy(provider)
            try {
              const signed = await desktopNzelaSignIn()
              handleSaveConnection({
                ...connection,
                token: signed.token,
                user: signed.user,
                signedIn: true,
                transportMode: 'http',
              })
            } catch (err) {
              setAuthError(err instanceof Error ? err.message : String(err))
            } finally {
              setAuthBusy(null)
            }
            return
          }
          if (providersInfo?.providers?.[provider]?.oauthConfigured) {
            setAuthBusy(provider)
            window.location.assign(`/api/auth/${encodeURIComponent(provider)}/authorize`)
            return
          }
          setAuthBusy(provider)
          try {
            const def = providersInfo?.defaultIdentity
            const exchanged = await exchangeLocalProviderAuth({
              provider,
              handle: def?.handle || 'paul',
              name: def?.name || 'Paul',
              email: def?.email,
            })
            handleSaveConnection({
              ...connection,
              token: exchanged.token,
              user: exchanged.user,
              signedIn: true,
              transportMode: 'http',
            })
          } catch (err) {
            setAuthError(err instanceof Error ? err.message : 'Unable to sign in')
          } finally {
            setAuthBusy(null)
          }
        }}
        onSubmitProviderIdentity={async (input) => {
          setAuthError(null)
          setAuthBusy(input.provider)
          try {
            const exchanged = await exchangeLocalProviderAuth(input)
            handleSaveConnection({
              ...connection,
              token: exchanged.token,
              user: exchanged.user,
              signedIn: true,
              transportMode: 'http',
            })
          } catch (err) {
            setAuthError(err instanceof Error ? err.message : 'Unable to sign in')
          } finally {
            setAuthBusy(null)
          }
        }}
        onConnectToken={async ({ baseUrl, token }) => {
          setAuthError(null)
          setAuthBusy('token')
          if (nzelaSignIn) {
            try {
              const signed = await nzelaKeySignIn(token)
              handleSaveConnection({
                ...connection,
                token: signed.token,
                user: signed.user,
                signedIn: true,
                transportMode: 'http',
              })
            } catch (err) {
              const fr = connection.locale === 'fr'
              const refused = err instanceof Error && err.message === 'nzela_key_refused'
              setAuthError(
                refused
                  ? fr
                    ? 'Nzela ne reconnaît pas cette clé. Vérifiez-la dans votre console Nzela.'
                    : 'Nzela does not recognise this key. Check it in your Nzela console.'
                  : fr
                    ? 'Connexion à Nzela impossible. Réessayez dans un instant.'
                    : 'Could not reach Nzela. Try again in a moment.',
              )
            } finally {
              setAuthBusy(null)
            }
            return
          }
          try {
            const cleanBase = (baseUrl || connection.baseUrl).replace(/\/+$/, '')
            const probe = await fetch(`${cleanBase}/me`, {
              headers: { Authorization: `Bearer ${token}` },
            })
            if (!probe.ok) {
              throw new Error(
                connection.locale === 'fr'
                  ? `Jeton refusé par ${cleanBase} (HTTP ${String(probe.status)})`
                  : `Token rejected by ${cleanBase} (HTTP ${String(probe.status)})`,
              )
            }
            const me = (await probe.json()) as {
              user?: { id?: string; name?: string; email?: string }
              account?: { id?: string }
            }
            const uid = me.user?.id || me.account?.id || 'operator'
            handleSaveConnection({
              ...connection,
              baseUrl: cleanBase,
              token,
              signedIn: true,
              transportMode: 'http',
              user: {
                id: uid,
                handle: uid,
                name: me.user?.name || uid,
                email: me.user?.email,
              },
            })
          } catch (err) {
            setAuthError(err instanceof Error ? err.message : 'Connection failed')
          } finally {
            setAuthBusy(null)
          }
        }}
        onTryDemo={() => {
          handleSaveConnection({
            ...connection,
            transportMode: 'replay',
            signedIn: true,
            user: {
              id: 'demo',
              handle: 'demo',
              name: 'Demo Developer',
              provider: 'github',
            },
          })
        }}
      />
    )
  }

  return (
    <TideRuntimeProvider
      transport={transport}
      baseUrl={connection.baseUrl}
      token={connection.token || undefined}
      agent={connection.agent}
      workdir={connection.workdir || undefined}
      conversationId={connection.transportMode === 'http' ? activeSessionId : null}
      surface={clientSurface}
      includeSubagents
      autoDiscoverAgent
    >
      <TideCodeStudioShell
        connection={connection}
        onSaveConnection={handleSaveConnection}
        onSignOut={handleSignOut}
        onActiveSessionChange={setActiveSessionId}
        replayScenario={replayScenario}
        onChangeReplayScenario={setReplayScenario}
      />
    </TideRuntimeProvider>
  )
}
