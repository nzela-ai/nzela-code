/**
 * Authoritative TypeScript types for the TideRT /v1 HTTP and SSE wire protocol.
 * Mirrors runtime/internal/transport/server/apiv1_*.go without extra dependencies.
 */

export type TideAgentKind = 'chat' | 'background' | 'channel' | 'one_shot' | (string & {})

export type TideModeI18n = {
  label?: string
  description?: string
}

export type TideAgentMode = {
  id: string
  label?: string
  description?: string
  icon?: string
  accent?: string
  i18n?: Record<string, TideModeI18n>
  default?: boolean
}

export type TideQuickPrompt = {
  label: string
  message: string
  icon?: string
}

export type TideSlashCommand = {
  command: string
  description?: string
  template?: string
}

export type TideClientToolSpec = {
  name: string
  description?: string
  display?: boolean
  timeout?: number
  parameters?: Record<string, unknown>
}

export type TideAgentModel = {
  id: string
  default?: boolean
}

export type TideWorkdirMode = 'none' | 'auto' | 'fixed' | 'required' | (string & {})

export type TideAgentFeatures = {
  show_work?: boolean
  thinking?: boolean
  subagents?: boolean
  workspace?: boolean
  user_skills?: boolean
  voice?: boolean
  one_shot?: boolean
  agent_can_switch_mode?: boolean
  connectors_required?: string[]
}

export type TideAgentAttachmentsSpec = {
  enabled: boolean
  categories: string[]
  max_file_bytes: number
  max_files: number
}

export type TideAgentInterface = {
  greeting?: string
  quick_prompts?: TideQuickPrompt[]
  slash_commands?: TideSlashCommand[]
  client_tools?: TideClientToolSpec[]
  attachments?: TideAgentAttachmentsSpec
  workdir_mode?: TideWorkdirMode
  modes?: TideAgentMode[]
  default_mode?: string
  models?: TideAgentModel[]
  features?: TideAgentFeatures
  theme?: Record<string, string>
}

export type TideAgentInfo = {
  id: string
  name: string
  description?: string
  category?: string
  kind: TideAgentKind
  interface?: TideAgentInterface
}

export type TideAttachment = {
  hash: string
  mime?: string
  size?: number
  name: string
}

export type TideFocus = {
  required?: string[]
  preferred?: string[]
  skills?: string[]
}

export type TideClientSurface = 'web' | 'desktop' | 'terminal' | 'mobile' | 'api'

export type TideClientInfo = {
  surface?: TideClientSurface
  tools?: string[]
}

export type TideReasoningEffort =
  | 'none'
  | 'minimal'
  | 'low'
  | 'medium'
  | 'high'
  | 'xhigh'
  | ''

export type TideMidTurnMode = 'queue' | 'inject' | 'answer'

export type TideConversationWireStatus =
  | 'idle'
  | 'running'
  | 'waiting_approval'
  | 'completed'
  | 'failed'

export type TideRuntimeStatus = 'idle' | 'running' | 'waiting_approval' | 'error'

export type TideContextToolTokens = {
  name: string
  tokens: number
}

export type TideContextBreakdown = {
  total: number
  instructions: number
  tools: number
  summary: number
  recalls: number
  user: number
  last_user: number
  assistant: number
  tool_calls: number
  tool_results: number
  media: number
  framing: number
  framing_measured?: boolean
  exact?: boolean
  tool_list?: TideContextToolTokens[]
}

export type TideContextWindow = {
  used_tokens: number
  max_tokens?: number
  limit?: number
  available?: number
  ratio?: number
  compact_at?: number
  window_known?: boolean
  compactions: number
  compacting?: boolean
  cutoff_seq?: number
  compacted_at_seq?: number
  compacted_at?: string
  summary?: string
  breakdown?: TideContextBreakdown | null
}

export type TideContextInspectResponse = {
  id: string
  tokens: number
  window?: number
  limit?: number
  available?: number
  pressure?: number
  compact_at?: number
  window_known?: boolean
  compactions: number
  cutoff_seq?: number
  compacted_at_seq?: number
  compacted_at?: string
  summary?: string
  breakdown: TideContextBreakdown | null
}

export type TideTodoItem = {
  id: string
  title: string
  status: 'pending' | 'in_progress' | 'done' | 'completed' | (string & {})
}

export type TideWidgetRecord = {
  id: string
  kind: string
  state: Record<string, unknown>
}

export type TidePreviewRecord = {
  id: string
  url?: string
  status?: string
  payload?: Record<string, unknown>
}

export type TideQueueItem = {
  id: string
  message: string
  position: number
  status?: string
  client_message_id?: string
  inject?: boolean
  attachment_count?: number
  created_at?: string
}

export type TideUserSkill = {
  name: string
  description: string
  instructions?: string
  created_at?: string
  updated_at?: string
}

export type TideConversationMemory = {
  entries: Record<string, string>
  facts: string[]
  goal: string
  todos: TideTodoItem[]
}

export type TideMessagePin = {
  message_id: string
  text?: string
  author?: string
  message_ts?: string
  pinned_at?: string
}

export type TideMessageFeedbackRating = 'up' | 'down' | 'none'

export type TideBackgroundTaskRecord = {
  task_id: string
  status: string
  tool?: string
  label?: string
  elapsed_ms?: number
  error?: string
}

export type TidePlanStepWire = {
  title: string
  detail?: string
}

export type TideQuestionResponseType = 'answer' | 'approval' | 'plan' | (string & {})

export type TidePendingApprovalWire = {
  id: string
  kind?: TideApprovalKind
  response_type?: TideQuestionResponseType
  action: string
  tool?: string
  server?: string
  call_id?: string
  params?: Record<string, unknown>
  risk?: string
  card?: string
  reason?: string
  guard?: unknown
  question?: string
  content?: string
  steps?: TidePlanStepWire[]
  approve_label?: string
  deny_label?: string
  recommended?: string
  allow_multiple?: boolean
  form?: Array<Record<string, unknown>>
  choices?: string[]
  allow_custom?: boolean
  from?: string
  to?: string
  from_label?: string
  to_label?: string
  timeout_ms?: number
  created_at?: string
}

export type TideGitInfo = {
  is_repo: boolean
  branch?: string
  head?: string
  detached?: boolean
  root?: string
}

export type TideWorkspaceDirectoryEntry = {
  name: string
  path: string
  is_git_repo?: boolean
  is_project?: boolean
}

export type TideWorkspaceInspectResponse = {
  workdir: string
  name: string
  parent?: string
  home?: string
  is_project?: boolean
  git?: TideGitInfo
  directories: TideWorkspaceDirectoryEntry[]
}

export type TideWireUsage = {
  input_tokens?: number
  output_tokens?: number
  reasoning_tokens?: number
  cache_read_tokens?: number
  llm_calls?: number
}

export type TideConversationSummary = {
  id: string
  agent: string
  status: TideConversationWireStatus
  turn_status?: string
  pending_approvals: number | TidePendingApprovalWire[]
  title: string
  model?: string
  mode?: string
  reasoning_effort?: TideReasoningEffort
  workdir?: string
  git?: TideGitInfo
  last_seq?: number
  context_window?: TideContextWindow
  usage?: TideWireUsage
  goal?: string
  todos?: TideTodoItem[]
  widgets?: Record<string, TideWidgetRecord> | TideWidgetRecord[]
  previews?: Record<string, TidePreviewRecord> | TidePreviewRecord[]
  queue?: TideQueueItem[]
  created_at?: string
  updated_at?: string
  last_message_at?: string
  last_error?: {
    code: string
    message: string
    retryable?: boolean
    at?: string
  }
  active_retry?: {
    attempt: number
    max?: number
    code?: string
    message: string
    retry_in_ms: number
  }
  message?: {
    id: string
    role: 'user'
    queued: boolean
    client_message_id?: string
  }
  message_error?: {
    code: string
    message: string
  }
}

export type TideConversationListItem = {
  id: string
  agent: string
  title: string
  status?: TideConversationWireStatus
  updated_at?: string
}

export type TideSubagentUsage = {
  input_tokens: number
  output_tokens: number
}

export type TideEventType =
  | 'conversation'
  | 'turn.started'
  | 'thinking.delta'
  | 'text.delta'
  | 'message'
  | 'tool.call'
  | 'tool.progress'
  | 'tool.result'
  | 'turn.retry'
  | 'mode.changed'
  | 'plan.updated'
  | 'widget.updated'
  | 'preview.updated'
  | 'approval.requested'
  | 'approval.resolved'
  | 'agent.started'
  | 'agent.progress'
  | 'agent.ended'
  | 'task.updated'
  | 'queue.updated'
  | 'file.changed'
  | 'context'
  | 'context.compacting'
  | 'context.compacted'
  | 'conversation.updated'
  | 'usage.updated'
  | 'error'
  | 'turn.ended'

type TideEventBase = {
  seq: number
  at: string
  /** Present on multiplexed sub-agent events (?agents=all) and global /v1/events streams */
  conversation?: string
  /** Agent ID stamped on global /v1/events streams */
  agent?: string
  /** Parent conversation ID stamped on sub-agent events in global /v1/events streams */
  parent?: string
  /** Sub-agent ancestry path such as ["researcher#3fa9c1d2e4"] when ?agents=all is active */
  path?: string[]
}

export type TideTurnStartedEvent = TideEventBase & {
  type: 'turn.started'
}

export type TideThinkingDeltaEvent = TideEventBase & {
  type: 'thinking.delta'
  text: string
}

export type TideMessageSender = {
  agent: string
  conversation?: string
  kind?: string
}

export type TideMessageEvent = TideEventBase & {
  type: 'message'
  role: 'user' | 'assistant'
  content: string
  reasoning?: string
  client_message_id?: string
  attachments?: TideAttachment[]
  from?: TideMessageSender
}

export type TideTextDeltaEvent = TideEventBase & {
  type: 'text.delta'
  text: string
}

export type TideToolCallEvent = TideEventBase & {
  type: 'tool.call'
  id: string
  name: string
  tool?: string
  server?: string
  intent?: string
  arguments: Record<string, unknown>
}

export type TideToolProgressEvent = TideEventBase & {
  type: 'tool.progress'
  id: string
  name: string
  tool?: string
  server?: string
  intent?: string
  status?: string
  detail?: string
  output?: string
  live_tokens?: number
}

export type TideToolResultEvent = TideEventBase & {
  type: 'tool.result'
  id: string
  name: string
  tool?: string
  server?: string
  status: 'completed' | 'errored' | (string & {})
  duration_ms?: number
  output?: string
  result?: unknown
  diff?: string
  error?: string
}

export type TideTurnRetryEvent = TideEventBase & {
  type: 'turn.retry'
  attempt: number
  max: number
  message: string
  retry_in_ms: number
  code?: string
}

export type TideModeChangedEvent = TideEventBase & {
  type: 'mode.changed'
  mode: string
  label?: string
}

export type TidePlanUpdatedEvent = TideEventBase & {
  type: 'plan.updated'
  goal?: string
  todo?: TideTodoItem
}

export type TideWidgetUpdatedEvent = TideEventBase & {
  type: 'widget.updated'
  id: string
  kind: string
  state: Record<string, unknown>
}

export type TidePreviewUpdatedEvent = TideEventBase & {
  type: 'preview.updated'
  id: string
  url?: string
  status?: string
  payload?: Record<string, unknown>
}

export type TideQueueUpdatedEvent = TideEventBase & {
  type: 'queue.updated'
  action: 'queued' | 'started' | 'cancelled' | 'cleared' | (string & {})
  id?: string
  client_message_id?: string
  message?: string
  position?: number
  inject?: boolean
  attachment_count?: number
}

export type TideTaskUpdatedEvent = TideEventBase & {
  type: 'task.updated'
  task_id: string
  status: string
  tool?: string
  label?: string
  elapsed_ms?: number
  error?: string
}

export type TideFileChangedEvent = Omit<TideEventBase, 'path'> & {
  type: 'file.changed'
  path: string
  action: 'created' | 'modified' | 'deleted' | (string & {})
  size?: number
}

export type TideContextEvent = TideEventBase & {
  type: 'context'
  tokens: number
  window?: number
  limit?: number
  pressure?: number
  window_known?: boolean
  compact_at?: number
  breakdown?: TideContextBreakdown | null
}

export type TideContextCompactingEvent = TideEventBase & {
  type: 'context.compacting'
  cutoff_seq?: number
  reason?: string
  strategy?: string
  used_tokens?: number
}

export type TideContextCompactedEvent = TideEventBase & {
  type: 'context.compacted'
  cutoff_seq: number
  used_tokens?: number
  tokens_freed?: number
  tokens_before?: number
  summary?: string
}

export type TideConversationUpdatedEvent = TideEventBase & {
  type: 'conversation.updated'
  title?: string
}

export type TideUsageUpdatedEvent = TideEventBase & {
  type: 'usage.updated'
  input_tokens?: number
  output_tokens?: number
  reasoning_tokens?: number
  cache_read_tokens?: number
  cache_write_tokens?: number
  used_tokens?: number
  max_tokens?: number
  ratio?: number
}

export type TideApprovalKind =
  | 'tool_call'
  | 'question'
  | 'client_tool'
  | 'mode_switch'
  | (string & {})

export type TideApprovalRequestedEvent = TideEventBase & {
  type: 'approval.requested'
  id: string
  kind: TideApprovalKind
  response_type?: TideQuestionResponseType
  action: string
  tool?: string
  server?: string
  params?: Record<string, unknown>
  risk?: string
  call_id?: string
  card?: string
  reason?: string
  guard?: unknown
  question?: string
  content?: string
  steps?: TidePlanStepWire[]
  approve_label?: string
  deny_label?: string
  recommended?: string
  allow_multiple?: boolean
  form?: Array<Record<string, unknown>>
  choices?: string[]
  allow_custom?: boolean
  default?: unknown
  placeholder?: string
  multiline?: boolean
  from?: string
  to?: string
  from_label?: string
  to_label?: string
  timeout_ms?: number
}

export type TideApprovalResolvedEvent = TideEventBase & {
  type: 'approval.resolved'
  id: string
  decision: 'approved' | 'denied' | 'answered' | (string & {})
  scope?: 'once' | 'session' | (string & {})
  reason?: string
}

export type TideAgentStartedEvent = TideEventBase & {
  type: 'agent.started'
  run: string
  agent: string
  parent_run?: string
  task: string
}

export type TideAgentProgressEvent = TideEventBase & {
  type: 'agent.progress'
  run: string
  agent: string
  parent_run?: string
  status: string
  tool_calls: number
  duration_ms: number
  usage: TideSubagentUsage
  current_tool?: string
}

export type TideAgentEndedEvent = TideEventBase & {
  type: 'agent.ended'
  run: string
  agent: string
  parent_run?: string
  status: 'completed' | 'failed' | 'cancelled' | (string & {})
  tool_calls: number
  duration_ms: number
  usage: TideSubagentUsage
  result?: string
  error?: string
}

export type TideErrorEvent = TideEventBase & {
  type: 'error'
  code: string
  message: string
  retryable: boolean
}

export type TideTurnEndedEvent = TideEventBase & {
  type: 'turn.ended'
  status?: 'done' | 'errored' | 'interrupted' | (string & {})
}

export type TideConversationHeaderEvent = {
  type: 'conversation'
  conversation: TideConversationSummary
}

export type TideWireEvent =
  | TideConversationHeaderEvent
  | TideTurnStartedEvent
  | TideThinkingDeltaEvent
  | TideMessageEvent
  | TideTextDeltaEvent
  | TideToolCallEvent
  | TideToolProgressEvent
  | TideToolResultEvent
  | TideTurnRetryEvent
  | TideModeChangedEvent
  | TidePlanUpdatedEvent
  | TideWidgetUpdatedEvent
  | TidePreviewUpdatedEvent
  | TideApprovalRequestedEvent
  | TideApprovalResolvedEvent
  | TideAgentStartedEvent
  | TideAgentProgressEvent
  | TideAgentEndedEvent
  | TideTaskUpdatedEvent
  | TideQueueUpdatedEvent
  | TideFileChangedEvent
  | TideContextEvent
  | TideContextCompactingEvent
  | TideContextCompactedEvent
  | TideConversationUpdatedEvent
  | TideUsageUpdatedEvent
  | TideErrorEvent
  | TideTurnEndedEvent

export type TideSSEEnvelope = {
  /** SSE frame id. Present for parent events; omitted on multiplexed sub-agent events. */
  sseId?: string
  event: TideWireEvent
}

/** Strict request payload for POST /v1/conversations/{id}/approvals/{approval_id}. */
export type TideApprovalDecisionInput =
  | {
      decision: 'approve' | 'approve_always' | 'deny'
      reason?: string
      answer?: string
      mode?: string
    }
  | {
      answer: string
      mode?: string
    }
  | {
      output?: unknown
      error?: string
    }

export type TideSendMessageOptions = {
  agent?: string
  model?: string
  title?: string
  workdir?: string
  mode?: string
  skill?: string
  midTurnMode?: TideMidTurnMode
  supersedeApprovals?: boolean
  clientMessageId?: string
  context?: Record<string, unknown>
  focus?: TideFocus
  files?: File[]
  attachments?: TideAttachment[]
}

export type TideClientToolHandler = (
  params: Record<string, unknown>,
) => Promise<unknown> | unknown

export type TideToolCallRecord = {
  id: string
  name: string
  tool?: string
  server?: string
  intent?: string
  arguments: Record<string, unknown>
  status: 'running' | 'completed' | 'errored' | 'cancelled'
  progressOutput?: string
  progressDetail?: string
  liveTokens?: number
  output?: string
  result?: unknown
  diff?: string
  error?: string
  startedAt: string
  executedAt?: string
  endedAt?: string
  durationMs?: number
  conversation?: string
  path?: string[]
  isInternalDiscovery: boolean
}

export type TideApprovalRecord = {
  id: string
  kind: TideApprovalKind
  responseType?: TideQuestionResponseType
  action: string
  tool?: string
  server?: string
  params: Record<string, unknown>
  risk?: string
  callId?: string
  card?: string
  reason?: string
  guard?: unknown
  question?: string
  content?: string
  steps?: TidePlanStepWire[]
  approveLabel?: string
  denyLabel?: string
  recommended?: string
  allowMultiple?: boolean
  form?: Array<Record<string, unknown>>
  choices?: string[]
  allowCustom?: boolean
  defaultValue?: unknown
  placeholder?: string
  multiline?: boolean
  fromMode?: string
  toMode?: string
  fromLabel?: string
  toLabel?: string
  timeoutMs?: number
  status: 'pending' | 'approved' | 'denied' | 'answered'
  scope?: 'once' | 'session'
  requestedAt: string
  resolvedAt?: string
  conversation?: string
  path?: string[]
}

export type TideSubagentStatus = 'queued' | 'running' | 'completed' | 'failed' | 'cancelled'

export type TideSubagentRecord = {
  run: string
  agent: string
  conversation?: string
  parentRun?: string
  task: string
  status: TideSubagentStatus
  toolCalls: number
  durationMs: number
  usage: TideSubagentUsage
  currentTool?: string
  result?: string
  error?: string
  startedAt: string
  endedAt?: string
}

export type TideReasoningRecord = {
  id: string
  text: string
  streaming: boolean
  startedAt: string
  endedAt?: string
}

export type TideWorkspaceFileEntry = {
  path: string
  name?: string
  size?: number
  modified_at?: string
  is_dir?: boolean
  lastAction?: 'created' | 'modified' | 'deleted'
}

export type TideWorkspaceReviewAction = 'approve' | 'reject' | 'commit' | 'revert'

export type TideWorkspaceDiffFile = {
  path: string
  status?: string
  validation?: 'pending' | 'approved' | (string & {})
  diff?: string
  unified_diff_pending?: string
  additions?: number
  deletions?: number
  insertions_pending?: number
  deletions_pending?: number
}

export type TideAssembledPart =
  | { type: 'text'; text: string }
  | { type: 'thinking'; text: string }
  | { type: 'attachment'; hash: string; name?: string; mime?: string; size?: number }
  | {
      type: 'tool'
      id: string
      name: string
      tool?: string
      server?: string
      intent?: string
      status?: string
      arguments?: Record<string, unknown>
      input?: Record<string, unknown>
      duration_ms?: number
      started_at?: string
      ended_at?: string
      output?: string
      result?: unknown
      diff?: string
      error?: string
    }
  | {
      type: 'approval'
      id: string
      kind?: TideApprovalKind
      response_type?: TideQuestionResponseType
      action?: string
      tool?: string
      server?: string
      call_id?: string
      status?: string
      params?: Record<string, unknown>
      card?: string
      reason?: string
      question?: string
      content?: string
      steps?: TidePlanStepWire[]
      approve_label?: string
      deny_label?: string
      recommended?: string
      allow_multiple?: boolean
      form?: Array<Record<string, unknown>>
      choices?: string[]
      allow_custom?: boolean
      created_at?: string
      resolved_at?: string
    }
  | {
      type: 'subagent'
      run: string
      agent: string
      task?: string
      status?: string
      tool_calls?: number
      duration_ms?: number
      result?: string
      error?: string
    }

export type TideRichMessage = {
  id: string
  seq?: number
  role: 'user' | 'assistant'
  content: string
  created_at?: string
  client_message_id?: string
  attachments?: TideAttachment[]
  from?: TideMessageSender
  usage?: TideWireUsage
  parts?: TideAssembledPart[]
}

export type TideTimelineItem =
  | {
      id: string
      kind: 'user_message'
      content: string
      at: string
      seq?: number
      turnStartedAt?: string
      turnEndedAt?: string
      turnUsage?: TideSessionUsage
      clientMessageId?: string
      attachments?: TideAttachment[]
      from?: TideMessageSender
    }
  | {
      id: string
      kind: 'reasoning'
      reasoningId: string
      at: string
    }
  | {
      id: string
      kind: 'assistant_message'
      content: string
      streaming: boolean
      at: string
      serverMessageId?: string
      seq?: number
      from?: TideMessageSender
    }
  | {
      id: string
      kind: 'task_list'
      at: string
    }
  | {
      id: string
      kind: 'tool_call'
      callId: string
      at: string
    }
  | {
      id: string
      kind: 'approval'
      approvalId: string
      at: string
    }
  | {
      id: string
      kind: 'subagent'
      runId: string
      at: string
    }
  | {
      id: string
      kind: 'preview'
      previewId: string
      at: string
      seq?: number
    }
  | {
      id: string
      kind: 'compaction'
      status: 'running' | 'completed' | 'cancelled'
      at: string
      endedAt?: string
      cutoffSeq?: number
      tokensBefore?: number
      tokensAfter?: number
      tokensFreed?: number
      strategy?: string
      summary?: string
    }
  | {
      id: string
      kind: 'retry'
      attempt: number
      max: number
      message: string
      retryInMs: number
      code?: string
      at: string
    }
  | {
      id: string
      kind: 'interrupted'
      reason?: 'user' | 'daemon_restarted' | (string & {})
      at: string
    }
  | {
      id: string
      kind: 'error'
      code: string
      message: string
      retryable: boolean
      at: string
    }

export type TideRuntimeError = {
  code: string
  message: string
  retryable: boolean
  at: string
}

export type TideSessionUsage = {
  inputTokens: number
  outputTokens: number
  reasoningTokens: number
  cacheReadTokens: number
  llmCalls: number
}

export type TideConnectorRecord = {
  id: string
  kind?: string
  provider?: string
  mode?: 'oauth2' | 'token_deposit'
  required?: boolean
  status: 'connected' | 'disconnected' | 'pending'
  authorize_url?: string
}

export type TideConnectConnectorInput = {
  access_token?: string
  refresh_token?: string
  token_type?: string
  expires_at?: number
  expires_in?: number
  scope?: string
}

export type TideConnectConnectorResponse = {
  id: string
  status: 'connected' | 'pending'
  authorize_url?: string
  state?: string
  expires_in?: number
}

export type TidePromptSnippet = {
  id: string
  app_id?: string
  title: string
  body: string
  emoji?: string
  tags?: string[]
  created_at?: string
  updated_at?: string
}

export type TideKnowledgeBase = {
  id: string
  name: string
  created_at?: string
}

export type TideKnowledgeDocument = {
  id: string
  name: string
  status?: string
  size?: number
  url?: string
  folder?: string
  created_at?: string
}

export type TideKnowledgeSearchHit = {
  id: string
  text: string
  source?: string
  score?: number
}

export type TideVoiceRoomCredentials = {
  url: string
  token: string
  room: string
  agent?: string
  topic?: string
  expires_in?: number
}

export type TideMeProfile = {
  kind?: 'project' | 'account' | (string & {})
  client_token?: boolean
  allow_workdir?: boolean
  agents?: string[]
  project?: { id: string; name?: string }
  account?: { id: string }
  user?: {
    id: string
    email?: string
    name?: string
    disabled?: boolean
    created_at?: string
    plan?: string
    claims?: Record<string, unknown>
  }
  timezone?: string
  locale?: string
  plan?: {
    key?: string
    name?: string
    until?: string
    features?: unknown
    usage?: unknown
  }
}

export type TideConnectionStatus = 'connected' | 'reconnecting' | 'offline'

export type TideActiveRetry = {
  source: 'provider' | 'daemon'
  attempt: number
  max?: number
  code?: string
  message: string
  retryInMs: number
  retryAtMs: number
  at: string
}

export type TideRuntimeState = {
  conversationId: string | null
  agent: string
  agentInfo: TideAgentInfo | null
  agentInterface: TideAgentInterface | null
  me: TideMeProfile | null
  model?: string
  mode?: string
  reasoningEffort: TideReasoningEffort
  workdir?: string
  title: string
  status: TideRuntimeStatus
  turnStatus?: string
  connectionStatus: TideConnectionStatus
  activeRetry: TideActiveRetry | null
  lastSeq: number
  turnCount: number
  streamingMessageId: string | null
  activeReasoningId: string | null
  discoveryActive: boolean
  discoveryToolsSearched: number
  contextWindow: TideContextWindow | null
  usage: TideSessionUsage
  goal: string | null
  todos: TideTodoItem[]
  activeTurnHasTodos: boolean
  widgets: Record<string, TideWidgetRecord>
  previews: Record<string, TidePreviewRecord>
  queue: TideQueueItem[]
  userSkills: TideUserSkill[]
  connectors: TideConnectorRecord[]
  snippets: TidePromptSnippet[]
  knowledgeBases: TideKnowledgeBase[]
  memory: TideConversationMemory | null
  pins: TideMessagePin[]
  feedbackByMessage: Record<string, TideMessageFeedbackRating>
  backgroundTasks: Record<string, TideBackgroundTaskRecord>
  workspaceFiles: TideWorkspaceFileEntry[]
  workspaceGit: TideGitInfo | null
  workspaceVersion: number
  changedFiles: Record<string, 'created' | 'modified' | 'deleted'>
  conversations: TideConversationListItem[]
  conversationsNextCursor: string | null
  conversationsLoadingMore: boolean
  unreadConversations: Record<string, true>
  reasoningBlocks: Record<string, TideReasoningRecord>
  timeline: TideTimelineItem[]
  toolCalls: Record<string, TideToolCallRecord>
  toolOrder: string[]
  approvals: Record<string, TideApprovalRecord>
  approvalOrder: string[]
  subagents: Record<string, TideSubagentRecord>
  subagentOrder: string[]
  rawEvents: TideWireEvent[]
  error: TideRuntimeError | null
  firstEventAtMs: number | null
  lastEventAtMs: number | null
}

export type TideFollowUntil = 'settled' | 'now' | ''

export type TideFollowParams = {
  conversationId: string
  since: number
  until?: TideFollowUntil
  agents?: 'all' | ''
  signal?: AbortSignal
  onOpen?: () => void
  onEnvelope: (envelope: TideSSEEnvelope) => void
}

export type TideCreateConversationInput = {
  agent: string
  model?: string
  title?: string
  workdir?: string
  mode?: string
  skill?: string
  message?: string
  client_message_id?: string
  client?: TideClientInfo
  context?: Record<string, unknown>
  focus?: TideFocus
  attachments?: TideAttachment[]
  agents?: 'all' | ''
}

export type TidePostMessageInput = {
  content: string
  mode?: string
  skill?: string
  mid_turn_mode?: TideMidTurnMode
  supersede_approvals?: boolean
  client_message_id?: string
  client?: TideClientInfo
  context?: Record<string, unknown>
  focus?: TideFocus
  attachments?: TideAttachment[]
  agents?: 'all' | ''
}

export interface TideTransport {
  readonly mode: 'http' | 'replay'
  getMe?: (signal?: AbortSignal) => Promise<TideMeProfile>
  patchMe?: (
    input: { timezone?: string; locale?: string },
    signal?: AbortSignal,
  ) => Promise<TideMeProfile>
  listAgents?: (signal?: AbortSignal) => Promise<TideAgentInfo[]>
  getAgent?: (agentId: string, signal?: AbortSignal) => Promise<TideAgentInfo>
  uploadFile?: (file: File, signal?: AbortSignal) => Promise<TideAttachment>
  getFileDownloadUrl?: (hash: string, conversationId?: string | null) => string
  fetchFileBlob?: (
    hash: string,
    conversationId?: string | null,
    signal?: AbortSignal,
  ) => Promise<Blob>
  listConversations?: (
    params?: { agent?: string; q?: string; limit?: number; cursor?: string },
    signal?: AbortSignal,
  ) => Promise<{ data: TideConversationListItem[]; next_cursor?: string | null }>
  getConversation?: (
    conversationId: string,
    signal?: AbortSignal,
  ) => Promise<TideConversationSummary>
  patchConversation?: (
    conversationId: string,
    patch: { title?: string; model?: string; reasoning_effort?: TideReasoningEffort },
    signal?: AbortSignal,
  ) => Promise<TideConversationSummary>
  deleteConversation?: (conversationId: string, signal?: AbortSignal) => Promise<void>
  listRichMessages?: (
    conversationId: string,
    signal?: AbortSignal,
  ) => Promise<{
    data: TideRichMessage[]
    status?: TideConversationWireStatus
    last_seq?: number
  }>
  createConversation: (
    input: TideCreateConversationInput,
    signal?: AbortSignal,
  ) => Promise<TideConversationSummary>
  streamCreateConversation?: (
    input: TideCreateConversationInput,
    onEnvelope: (envelope: TideSSEEnvelope) => void,
    signal?: AbortSignal,
  ) => Promise<void>
  postMessage: (
    conversationId: string,
    input: TidePostMessageInput,
    signal?: AbortSignal,
  ) => Promise<{ conversation: string; status: TideConversationWireStatus; queued: boolean }>
  streamMessage?: (
    conversationId: string,
    input: TidePostMessageInput,
    onEnvelope: (envelope: TideSSEEnvelope) => void,
    signal?: AbortSignal,
  ) => Promise<void>
  followEvents: (params: TideFollowParams) => Promise<void>
  followGlobalEvents?: (params: {
    agent?: string
    deltas?: boolean
    signal?: AbortSignal
    onOpen?: () => void
    onEnvelope: (envelope: TideSSEEnvelope) => void
  }) => Promise<void>
  decideApproval: (
    conversationId: string,
    approvalId: string,
    input: TideApprovalDecisionInput,
    signal?: AbortSignal,
  ) => Promise<void>
  streamApproval?: (
    conversationId: string,
    approvalId: string,
    input: TideApprovalDecisionInput,
    onEnvelope: (envelope: TideSSEEnvelope) => void,
    signal?: AbortSignal,
  ) => Promise<void>
  cancel: (
    conversationId: string,
    signal?: AbortSignal,
  ) => Promise<TideConversationSummary | void>
  getContext?: (
    conversationId: string,
    signal?: AbortSignal,
  ) => Promise<TideContextInspectResponse>
  listQueue?: (
    conversationId: string,
    signal?: AbortSignal,
  ) => Promise<TideQueueItem[]>
  deleteQueueEntry?: (
    conversationId: string,
    entryId: string,
    signal?: AbortSignal,
  ) => Promise<void>
  listTasks?: (
    conversationId: string,
    signal?: AbortSignal,
  ) => Promise<TideBackgroundTaskRecord[]>
  cancelTask?: (
    conversationId: string,
    taskId: string,
    signal?: AbortSignal,
  ) => Promise<void>
  getMemory?: (
    conversationId: string,
    signal?: AbortSignal,
  ) => Promise<TideConversationMemory>
  postFeedback?: (
    conversationId: string,
    messageId: string,
    rating: TideMessageFeedbackRating,
    signal?: AbortSignal,
  ) => Promise<void>
  listPins?: (
    conversationId: string,
    signal?: AbortSignal,
  ) => Promise<TideMessagePin[]>
  postPin?: (
    conversationId: string,
    input: {
      message_id: string
      pinned: boolean
      text?: string
      author?: string
      message_ts?: string
    },
    signal?: AbortSignal,
  ) => Promise<void>
  listSkills?: (
    agentId: string,
    signal?: AbortSignal,
  ) => Promise<TideUserSkill[]>
  getSkill?: (
    agentId: string,
    skillName: string,
    signal?: AbortSignal,
  ) => Promise<TideUserSkill>
  putSkill?: (
    agentId: string,
    skillName: string,
    input: { description: string; instructions: string },
    signal?: AbortSignal,
  ) => Promise<TideUserSkill>
  deleteSkill?: (
    agentId: string,
    skillName: string,
    signal?: AbortSignal,
  ) => Promise<void>
  listConnectors?: (
    agentId: string,
    signal?: AbortSignal,
  ) => Promise<TideConnectorRecord[]>
  connectConnector?: (
    agentId: string,
    connectorId: string,
    input?: TideConnectConnectorInput,
    signal?: AbortSignal,
  ) => Promise<TideConnectConnectorResponse>
  disconnectConnector?: (
    agentId: string,
    connectorId: string,
    signal?: AbortSignal,
  ) => Promise<void>
  listSnippets?: (
    agentId: string,
    signal?: AbortSignal,
  ) => Promise<TidePromptSnippet[]>
  putSnippet?: (
    agentId: string,
    snippetId: string,
    input: { title: string; body: string; emoji?: string; tags?: string[] },
    signal?: AbortSignal,
  ) => Promise<TidePromptSnippet>
  deleteSnippet?: (
    agentId: string,
    snippetId: string,
    signal?: AbortSignal,
  ) => Promise<void>
  listKnowledgeBases?: (signal?: AbortSignal) => Promise<TideKnowledgeBase[]>
  listKnowledgeDocuments?: (
    kbId: string,
    signal?: AbortSignal,
  ) => Promise<TideKnowledgeDocument[]>
  addKnowledgeDocument?: (
    kbId: string,
    input: { file_hash?: string; name?: string; url?: string; folder?: string },
    signal?: AbortSignal,
  ) => Promise<TideKnowledgeDocument>
  deleteKnowledgeDocument?: (
    kbId: string,
    documentId: string,
    signal?: AbortSignal,
  ) => Promise<void>
  searchKnowledge?: (
    kbId: string,
    query: string,
    topK?: number,
    signal?: AbortSignal,
  ) => Promise<TideKnowledgeSearchHit[]>
  openVoiceRoom?: (
    conversationId: string,
    options?: Record<string, unknown>,
    signal?: AbortSignal,
  ) => Promise<TideVoiceRoomCredentials>
  compactConversation?: (
    conversationId: string,
    signal?: AbortSignal,
  ) => Promise<Record<string, unknown>>
  forkConversation?: (
    conversationId: string,
    options?: { before_seq?: number; title?: string },
    signal?: AbortSignal,
  ) => Promise<TideConversationSummary>
  exportConversation?: (
    conversationId: string,
    format?: 'markdown' | 'json',
    signal?: AbortSignal,
  ) => Promise<string>
  inspectLocalWorkspace?: (
    workdir?: string,
    signal?: AbortSignal,
  ) => Promise<TideWorkspaceInspectResponse>
  initLocalWorkspaceGit?: (
    workdir: string,
    signal?: AbortSignal,
  ) => Promise<{
    workdir: string
    initialized: boolean
    git?: TideGitInfo
  }>
  listLocalWorkspaceFiles?: (
    workdir: string,
    q?: string,
    signal?: AbortSignal,
  ) => Promise<{ files: TideWorkspaceFileEntry[]; git?: TideGitInfo }>
  readLocalWorkspaceFile?: (
    workdir: string,
    path: string,
    signal?: AbortSignal,
  ) => Promise<{ path: string; content: string; size?: number }>
  listWorkspaceFiles?: (
    conversationId: string,
    q?: string,
    signal?: AbortSignal,
  ) => Promise<TideWorkspaceFileEntry[]>
  readWorkspaceFile?: (
    conversationId: string,
    path: string,
    signal?: AbortSignal,
  ) => Promise<{ path: string; content: string; size?: number }>
  writeWorkspaceFile?: (
    conversationId: string,
    path: string,
    content: string,
    signal?: AbortSignal,
  ) => Promise<void>
  workspaceFileOp?: (
    conversationId: string,
    op: { op: 'mkdir' | 'move' | 'delete'; path: string; to?: string },
    signal?: AbortSignal,
  ) => Promise<void>
  getWorkspaceDiff?: (
    conversationId: string,
    signal?: AbortSignal,
  ) => Promise<{ files: TideWorkspaceDiffFile[]; diff?: string }>
  reviewWorkspaceFiles?: (
    conversationId: string,
    action: TideWorkspaceReviewAction,
    paths?: string[],
    options?: { message?: string; revision?: number },
    signal?: AbortSignal,
  ) => Promise<void>
  transcribeAudio?: (
    audio: Blob,
    filename?: string,
    signal?: AbortSignal,
  ) => Promise<{ text: string }>
}
