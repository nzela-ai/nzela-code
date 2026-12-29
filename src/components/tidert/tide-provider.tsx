'use client'

import {
  createContext,
  type ReactNode,
  use,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'

import {
  createHttpTideTransport,
  TideRuntimeStore,
} from '@/lib/tidert/client'
import type {
  TideClientSurface,
  TideClientToolHandler,
  TideRuntimeState,
  TideTransport,
} from '@/lib/tidert/types'

const TideStoreContext = createContext<TideRuntimeStore | null>(null)

export type TideRuntimeProviderProps = {
  /** Pass an existing TideRuntimeStore if you manage it outside React. */
  store?: TideRuntimeStore
  /** Custom transport (for example `createReplayTideTransport()` in tests or previews). */
  transport?: TideTransport
  /** Direct TideRT `/v1` base URL or server relay path (default: "/api/tide"). */
  baseUrl?: string
  /** Optional `eut_...` client token or local `dk_...` operator key for direct zero-proxy `/v1` connections. */
  token?: string | (() => string | undefined)
  /** Target TideRT agent ID (default: "assistant"). */
  agent?: string
  /** Optional model override passed on conversation creation. */
  model?: string
  /** Optional initial dynamic manifest mode ID. */
  mode?: string
  /** Optional local working directory path (for local/operator daemons and Desktop apps). */
  workdir?: string
  /** Client surface reported to TideRT (`web` | `desktop` | `terminal` | `mobile` | `api`). */
  surface?: TideClientSurface
  /** Existing conversation ID to hydrate via `?include=parts` on mount. */
  conversationId?: string | null
  /** Default context payload attached to messages. */
  context?: Record<string, unknown>
  /** Multiplex sub-agent events with `?agents=all` (default: true). */
  includeSubagents?: boolean
  /** Map of `client_tool` handlers invoked automatically on `approval.requested` (`kind: "client_tool"`). */
  clientTools?: Record<string, TideClientToolHandler>
  /** Automatically fetch `GET /v1/agents/{agent}` interface manifest on mount (default: true). */
  autoDiscoverAgent?: boolean
  /** Automatically hydrate existing conversation when `conversationId` is provided (default: true). */
  autoReload?: boolean
  children: ReactNode
}

export function TideRuntimeProvider({
  store: externalStore,
  transport,
  baseUrl = '/api/tide',
  token,
  agent = 'assistant',
  model,
  mode,
  workdir,
  surface = 'web',
  conversationId = null,
  context,
  includeSubagents = true,
  clientTools,
  autoDiscoverAgent = true,
  autoReload = true,
  children,
}: TideRuntimeProviderProps) {
  const [internalStore, setInternalStore] = useState(
    () =>
      externalStore ??
      new TideRuntimeStore({
        transport: transport ?? createHttpTideTransport({ baseUrl, token }),
        agent,
        model,
        mode,
        workdir,
        surface,
        conversationId,
        context,
        includeSubagents,
        clientTools,
      }),
  )

  let resolvedInternalStore = internalStore
  if (!externalStore && !(internalStore instanceof TideRuntimeStore)) {
    const staleStore = internalStore as TideRuntimeStore
    const prev = staleStore.getState()
    staleStore.disconnect()
    resolvedInternalStore = new TideRuntimeStore({
      transport: transport ?? createHttpTideTransport({ baseUrl, token }),
      agent: prev.agent || agent,
      model: prev.model ?? model,
      mode: prev.mode ?? mode,
      workdir: prev.workdir ?? workdir,
      surface,
      conversationId: prev.conversationId ?? conversationId,
      context,
      includeSubagents,
      clientTools,
    })
    setInternalStore(resolvedInternalStore)
  }

  const activeStore = externalStore ?? resolvedInternalStore
  const mountedConfigRef = useRef({ baseUrl, token, transport, agent })

  useEffect(() => {
    if (externalStore) return
    const prev = mountedConfigRef.current
    const transportChanged =
      prev.baseUrl !== baseUrl || prev.token !== token || prev.transport !== transport
    const agentChanged = prev.agent !== agent
    mountedConfigRef.current = { baseUrl, token, transport, agent }

    if (transportChanged) {
      activeStore.setTransport(
        transport ?? createHttpTideTransport({ baseUrl, token }),
        false,
      )
    }
    if (agentChanged || activeStore.getState().agent !== agent) {
      activeStore.setAgent(agent)
    }
    if ((transportChanged || agentChanged) && autoDiscoverAgent) {
      void activeStore.loadAgentInterface(agent)
      void activeStore.loadConversations()
    }
  }, [activeStore, agent, autoDiscoverAgent, baseUrl, externalStore, token, transport])

  useEffect(() => {
    if (!clientTools) return
    const cleanups = Object.entries(clientTools).map(([name, handler]) =>
      activeStore.registerClientTool(name, handler),
    )
    return () => {
      for (const cleanup of cleanups) cleanup()
    }
  }, [activeStore, clientTools])

  useEffect(() => {
    if (autoDiscoverAgent) {
      void activeStore.loadAgentInterface()
    }
  }, [activeStore, autoDiscoverAgent])

  const prevConversationPropRef = useRef(conversationId)
  useEffect(() => {
    const propChanged = prevConversationPropRef.current !== conversationId
    prevConversationPropRef.current = conversationId
    const storeConvId = activeStore.getState().conversationId
    const targetId = propChanged
      ? conversationId
      : (storeConvId ?? conversationId)
    if (
      autoReload &&
      targetId &&
      ((propChanged && conversationId !== storeConvId) ||
        activeStore.getState().timeline.length === 0)
    ) {
      void activeStore.reload(targetId)
    }
    return () => {
      if (!externalStore) activeStore.disconnect()
    }
  }, [activeStore, autoReload, conversationId, externalStore])

  return <TideStoreContext value={activeStore}>{children}</TideStoreContext>
}

export function useTideStore(explicitStore?: TideRuntimeStore): TideRuntimeStore {
  const contextStore = use(TideStoreContext)
  const resolved = explicitStore ?? contextStore
  if (!resolved) {
    throw new Error(
      'TideRT component requires either a `store` prop or a parent <TideRuntimeProvider>.',
    )
  }
  return resolved
}

export function useTideState(explicitStore?: TideRuntimeStore): TideRuntimeState {
  const store = useTideStore(explicitStore)
  return useSyncExternalStore(store.subscribe, store.getState, store.getState)
}

export function useTideRuntime(explicitStore?: TideRuntimeStore) {
  const store = useTideStore(explicitStore)
  const state = useTideState(store)

  return {
    store,
    state,
    transportMode: store.getTransportMode(),
    loadAgentInterface: store.loadAgentInterface.bind(store),
    openConversation: store.openConversation.bind(store),
    sendMessage: store.sendMessage.bind(store),
    retryLastMessage: store.retryLastMessage.bind(store),
    follow: store.follow.bind(store),
    reload: store.reload.bind(store),
    reset: store.reset.bind(store),
    setMode: store.setMode.bind(store),
    setModel: store.setModel.bind(store),
    setWorkdir: store.setWorkdir.bind(store),
    setReasoningEffort: store.setReasoningEffort.bind(store),
    renameConversation: store.renameConversation.bind(store),
    approve: store.approve,
    approveAlways: store.approveAlways,
    deny: store.deny,
    answerQuestion: store.answerQuestion,
    skipQuestion: store.skipQuestion,
    approvePlan: store.approvePlan,
    requestPlanChanges: store.requestPlanChanges,
    cancelModeSwitch: store.cancelModeSwitch,
    cancel: store.cancel,
    reconnectNow: store.reconnectNow,
    refreshContext: store.refreshContext,
    compact: store.compact,
    fork: store.fork,
    editUserMessage: store.editUserMessage,
    exportConversation: store.exportConversation,
    loadConversations: store.loadConversations,
    loadMoreConversations: store.loadMoreConversations,
    watchGlobalEvents: store.watchGlobalEvents,
    markConversationRead: store.markConversationRead,
    markConversationUnread: store.markConversationUnread,
    selectConversation: store.selectConversation,
    deleteConversation: store.deleteConversation,
    canInspectLocalWorkdir: store.canInspectLocalWorkdir,
    inspectLocalWorkspace: store.inspectLocalWorkspace,
    initLocalGitRepo: store.initLocalGitRepo,
    refreshWorkspaceFiles: store.refreshWorkspaceFiles,
    readWorkspaceFile: store.readWorkspaceFile,
    writeWorkspaceFile: store.writeWorkspaceFile,
    createWorkspaceFile: store.createWorkspaceFile,
    createWorkspaceFolder: store.createWorkspaceFolder,
    deleteWorkspacePath: store.deleteWorkspacePath,
    moveWorkspacePath: store.moveWorkspacePath,
    getWorkspaceDiff: store.getWorkspaceDiff,
    reviewWorkspaceFiles: store.reviewWorkspaceFiles,
    refreshQueue: store.refreshQueue,
    cancelQueuedMessage: store.cancelQueuedMessage,
    promoteQueuedMessage: store.promoteQueuedMessage,
    refreshBackgroundTasks: store.refreshBackgroundTasks,
    cancelBackgroundTask: store.cancelBackgroundTask,
    loadUserSkills: store.loadUserSkills,
    getUserSkill: store.getUserSkill,
    saveUserSkill: store.saveUserSkill,
    deleteUserSkill: store.deleteUserSkill,
    loadConversationMemory: store.loadConversationMemory,
    rateMessage: store.rateMessage,
    loadPins: store.loadPins,
    togglePinMessage: store.togglePinMessage,
    transcribeAudio: store.transcribeAudio,
    commitWorkspaceFiles: store.commitWorkspaceFiles,
    fetchAttachmentBlob: store.fetchAttachmentBlob,
    loadConnectors: store.loadConnectors,
    connectConnector: store.connectConnector,
    disconnectConnector: store.disconnectConnector,
    loadSnippets: store.loadSnippets,
    saveSnippet: store.saveSnippet,
    deleteSnippet: store.deleteSnippet,
    loadKnowledgeBases: store.loadKnowledgeBases,
    listKnowledgeDocuments: store.listKnowledgeDocuments,
    uploadKnowledgeFile: store.uploadKnowledgeFile,
    addKnowledgeUrl: store.addKnowledgeUrl,
    deleteKnowledgeDocument: store.deleteKnowledgeDocument,
    searchKnowledge: store.searchKnowledge,
    openVoiceRoom: store.openVoiceRoom,
    loadMe: store.loadMe,
    updateMePreferences: store.updateMePreferences,
  }
}

/**
 * Registers a browser or desktop `client_tool` handler for the lifetime of the component.
 * Invoked automatically whenever TideRT emits `approval.requested` with `kind: "client_tool"`.
 */
export function useTideClientTool(
  action: string,
  handler: TideClientToolHandler,
  explicitStore?: TideRuntimeStore,
) {
  const store = useTideStore(explicitStore)
  const latest = useRef(handler)

  useEffect(() => {
    latest.current = handler
  }, [handler])

  useEffect(() => {
    return store.registerClientTool(action, (params) => latest.current(params))
  }, [store, action])
}
