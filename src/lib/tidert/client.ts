import {
  appendOptimisticUserMessage,
  applyConversationMetadata,
  createInitialTideState,
  hydrateTideStateFromParts,
  pruneEmptyAbortedTailTurn,
  reduceGlobalTideEnvelope,
  reduceTideEnvelope,
  settleInterruptedTurn,
} from '@/lib/tidert/reducer'
import { consumeTideSSEStream } from '@/lib/tidert/sse'
import type {
  TideAgentInfo,
  TideApprovalDecisionInput,
  TideAttachment,
  TideBackgroundTaskRecord,
  TideClientSurface,
  TideClientToolHandler,
  TideConnectConnectorInput,
  TideConnectConnectorResponse,
  TideConnectorRecord,
  TideContextInspectResponse,
  TideConversationListItem,
  TideConversationMemory,
  TideConversationSummary,
  TideConversationWireStatus,
  TideCreateConversationInput,
  TideFocus,
  TideFollowParams,
  TideGitInfo,
  TideKnowledgeBase,
  TideKnowledgeDocument,
  TideKnowledgeSearchHit,
  TideMeProfile,
  TideMessageFeedbackRating,
  TideMessagePin,
  TidePostMessageInput,
  TidePromptSnippet,
  TideQueueItem,
  TideReasoningEffort,
  TideRichMessage,
  TideRuntimeState,
  TideSendMessageOptions,
  TideSSEEnvelope,
  TideTransport,
  TideUserSkill,
  TideVoiceRoomCredentials,
  TideWorkspaceDiffFile,
  TideWorkspaceFileEntry,
  TideWorkspaceInspectResponse,
  TideWorkspaceReviewAction,
} from '@/lib/tidert/types'

const SKILL_TAG_REGEX = /(?:^|\s)\/([a-zA-Z0-9_-]+)(?=\s|$)/g

export function extractSkillsFromMessage(text: string): {
  cleanedText: string
  skills: string[]
} {
  const skills: string[] = []
  for (const match of text.matchAll(SKILL_TAG_REGEX)) {
    const skill = match[1]
    if (skill && !skills.includes(skill)) skills.push(skill)
  }
  return {
    cleanedText: text.trim(),
    skills,
  }
}

function makeClientMessageId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `cmsg_${crypto.randomUUID()}`
  }
  return `cmsg_${String(Date.now())}_${Math.random().toString(36).slice(2, 10)}`
}

function isBrowserOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false
}

function isTransientNetworkError(error: unknown): boolean {
  if (isBrowserOffline()) return true
  if (!error) return false
  if ((error as { name?: string }).name === 'AbortError') return false
  const status = (error as { status?: number }).status
  if (status === 502 || status === 503 || status === 504) return true
  if (status !== undefined && status >= 400 && status < 500) return false
  if (error instanceof TypeError) return true
  const msg = error instanceof Error ? error.message : String(error)
  if (/^(?:400|401|403|404|409|422)\b/.test(msg)) return false
  return /failed to fetch|network|load failed|econnrefused|econnreset|etimedout|socket|eof|502\b|503\b|504\b/i.test(
    msg,
  )
}

function isNotFoundError(error: unknown): boolean {
  if (!error) return false
  if ((error as { status?: number }).status === 404) return true
  const msg = error instanceof Error ? error.message : String(error)
  return /^404\b|not found/i.test(msg)
}

function fetchWithControlTimeout(
  input: string,
  init: RequestInit,
  timeoutMs = 15_000,
): Promise<Response> {
  const parentSignal = init.signal
  if (parentSignal?.aborted) {
    return fetch(input, init)
  }
  const controller = new AbortController()
  let onParentAbort: (() => void) | null = null
  if (parentSignal) {
    onParentAbort = () => {
      controller.abort(parentSignal.reason)
    }
    parentSignal.addEventListener('abort', onParentAbort, { once: true })
  }
  const timer = setTimeout(() => {
    controller.abort(new Error('Control request timed out (ETIMEDOUT)'))
  }, timeoutMs)

  return fetch(input, { ...init, signal: controller.signal }).finally(() => {
    clearTimeout(timer)
    if (parentSignal && onParentAbort) {
      parentSignal.removeEventListener('abort', onParentAbort)
    }
  })
}

function serializeStrictApprovalBody(
  input: TideApprovalDecisionInput,
  stream?: boolean,
): Record<string, unknown> {
  const payload: Record<string, unknown> = {}
  if ('decision' in input) {
    payload.decision = input.decision
    if (input.answer !== undefined) {
      payload.answer = input.answer
    }
    if (input.reason !== undefined && input.reason !== '') {
      payload.reason = input.reason
    }
    if (input.mode) {
      payload.mode = input.mode
    }
  } else if ('answer' in input) {
    payload.answer = input.answer
    if (input.mode) {
      payload.mode = input.mode
    }
  } else if (input.error !== undefined && input.error !== '') {
    payload.decision = 'deny'
    payload.reason = input.error
  } else if (input.output !== undefined) {
    payload.output = input.output
  }
  if (stream) payload.stream = true
  return payload
}

export function createHttpTideTransport(
  options: {
    /**
     * Either a direct TideRT `/v1` URL (e.g. "http://127.0.0.1:8080/v1" with an `eut_...` or local `dk_...` token)
     * or your Next.js relay path (default: "/api/tide").
     */
    baseUrl?: string
    /** Optional Bearer token (`eut_...` client token or local `dk_...` operator key) for direct zero-proxy `/v1` calls. */
    token?: string | (() => string | undefined)
    headers?: Record<string, string> | (() => Record<string, string>)
  } = {},
): TideTransport {
  const baseUrl = (options.baseUrl ?? '/api/tide').replace(/\/$/, '')
  const resolveHeaders = (): Record<string, string> => {
    const base =
      typeof options.headers === 'function' ? options.headers() : { ...options.headers }
    const tok = typeof options.token === 'function' ? options.token() : options.token
    if (tok && !base.Authorization && !base.authorization) {
      base.Authorization = `Bearer ${tok}`
    }
    return base
  }

  async function checkJson<T>(res: Response): Promise<T> {
    if (!res.ok) {
      let detail = `${String(res.status)} ${res.statusText}`
      let errorCode: string | undefined
      try {
        const body = (await res.json()) as {
          error?: { code?: string; message?: string }
          message?: string
        }
        errorCode = body.error?.code
        detail = body.error?.message ?? body.message ?? detail
      } catch {
        // Ignore non-JSON error body
      }
      const httpErr = new Error(detail) as Error & { status?: number; code?: string }
      httpErr.status = res.status
      if (errorCode) httpErr.code = errorCode
      throw httpErr
    }
    if (res.status === 204) return {} as T
    return (await res.json()) as T
  }

  function waitWithAbort(delayMs: number, signal?: AbortSignal): Promise<void> {
    if (signal?.aborted) return Promise.resolve()
    return new Promise((resolve) => {
      const onAbort = () => {
        clearTimeout(timer)
        resolve()
      }
      const timer = setTimeout(() => {
        signal?.removeEventListener('abort', onAbort)
        resolve()
      }, delayMs)
      signal?.addEventListener('abort', onAbort, { once: true })
    })
  }

  async function fetchPostWithTransientRetry(
    url: string,
    buildInit: () => RequestInit,
    signal?: AbortSignal,
  ): Promise<Response> {
    const delays = [450, 950]
    for (let attempt = 0; ; attempt += 1) {
      try {
        const res = await fetch(url, { ...buildInit(), signal })
        if (
          (res.status === 502 || res.status === 503 || res.status === 504) &&
          attempt < delays.length &&
          !signal?.aborted
        ) {
          void res.body?.cancel().catch(() => {})
          await waitWithAbort(delays[attempt], signal)
          if (!signal?.aborted) continue
        }
        return res
      } catch (err) {
        if (
          attempt < delays.length &&
          !signal?.aborted &&
          (err as { name?: string } | null)?.name !== 'AbortError' &&
          err instanceof TypeError
        ) {
          await waitWithAbort(delays[attempt], signal)
          if (!signal?.aborted) continue
        }
        throw err
      }
    }
  }

  function buildCreateBody(
    input: TideCreateConversationInput,
    stream: boolean,
  ): Record<string, unknown> {
    const payload: Record<string, unknown> = { agent: input.agent }
    if (!stream) payload.wait = 0
    else payload.stream = true
    if (input.model) payload.model = input.model
    if (input.title) payload.title = input.title
    if (input.workdir) payload.workdir = input.workdir
    if (input.mode) payload.mode = input.mode
    if (input.skill) payload.skill = input.skill
    if (input.message !== undefined && input.message !== '') payload.message = input.message
    if (input.client_message_id) payload.client_message_id = input.client_message_id
    if (input.client) payload.client = input.client
    if (input.context && Object.keys(input.context).length > 0) payload.context = input.context
    if (input.focus) payload.focus = input.focus
    if (input.attachments && input.attachments.length > 0) payload.attachments = input.attachments
    if (stream && input.agents) payload.agents = input.agents
    return payload
  }

  function buildMessageBody(
    input: TidePostMessageInput,
    stream: boolean,
  ): Record<string, unknown> {
    const payload: Record<string, unknown> = { message: input.content }
    if (!stream) payload.wait = 0
    else payload.stream = true
    if (input.mode) payload.mode = input.mode
    if (input.skill) payload.skill = input.skill
    if (input.mid_turn_mode) payload.mid_turn_mode = input.mid_turn_mode
    if (input.supersede_approvals) payload.supersede_approvals = true
    if (input.client_message_id) payload.client_message_id = input.client_message_id
    if (input.client) payload.client = input.client
    if (input.context && Object.keys(input.context).length > 0) payload.context = input.context
    if (input.focus) payload.focus = input.focus
    if (input.attachments && input.attachments.length > 0) payload.attachments = input.attachments
    if (stream && input.agents) payload.agents = input.agents
    return payload
  }

  return {
    mode: 'http',

    async getMe(signal) {
      const res = await fetchWithControlTimeout(`${baseUrl}/me`, {
        method: 'GET',
        headers: resolveHeaders(),
        signal,
      })
      return checkJson<TideMeProfile>(res)
    },

    async patchMe(input, signal) {
      const res = await fetch(`${baseUrl}/me`, {
        method: 'PATCH',
        headers: {
          ...resolveHeaders(),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(input),
        signal,
      })
      return checkJson<TideMeProfile>(res)
    },

    async listAgents(signal) {
      const res = await fetchWithControlTimeout(`${baseUrl}/agents`, {
        method: 'GET',
        headers: resolveHeaders(),
        signal,
      })
      const body = await checkJson<{ data?: TideAgentInfo[] }>(res)
      return body.data ?? []
    },

    async getAgent(agentId, signal) {
      const res = await fetchWithControlTimeout(
        `${baseUrl}/agents/${encodeURIComponent(agentId)}`,
        {
          method: 'GET',
          headers: resolveHeaders(),
          signal,
        },
      )
      return checkJson<TideAgentInfo>(res)
    },

    async uploadFile(file, signal) {
      const query = new URLSearchParams({ name: file.name })
      const res = await fetch(`${baseUrl}/files?${query.toString()}`, {
        method: 'POST',
        headers: {
          ...resolveHeaders(),
          'Content-Type': file.type || 'application/octet-stream',
        },
        body: file,
        signal,
      })
      return checkJson<TideAttachment>(res)
    },

    getFileDownloadUrl(hash, conversationId) {
      const query = conversationId
        ? `?conversation=${encodeURIComponent(conversationId)}`
        : ''
      return `${baseUrl}/files/${encodeURIComponent(hash)}${query}`
    },

    async fetchFileBlob(hash, conversationId, signal) {
      const query = conversationId
        ? `?conversation=${encodeURIComponent(conversationId)}`
        : ''
      const res = await fetch(`${baseUrl}/files/${encodeURIComponent(hash)}${query}`, {
        method: 'GET',
        headers: resolveHeaders(),
        signal,
      })
      if (!res.ok) {
        throw new Error(`HTTP ${String(res.status)} fetching file ${hash}`)
      }
      return res.blob()
    },

    async listConversations(params, signal) {
      const qs = new URLSearchParams()
      if (params?.agent) qs.set('agent', params.agent)
      if (params?.q) qs.set('q', params.q)
      if (params?.limit) qs.set('limit', String(params.limit))
      if (params?.cursor) qs.set('cursor', params.cursor)
      const suffix = qs.toString() ? `?${qs.toString()}` : ''
      const res = await fetchWithControlTimeout(`${baseUrl}/conversations${suffix}`, {
        method: 'GET',
        headers: resolveHeaders(),
        signal,
      })
      const body = await checkJson<{
        data?: TideConversationListItem[]
        next_cursor?: string | null
      }>(res)
      return { data: body.data ?? [], next_cursor: body.next_cursor ?? null }
    },

    async getConversation(conversationId, signal) {
      const res = await fetchWithControlTimeout(
        `${baseUrl}/conversations/${encodeURIComponent(conversationId)}`,
        {
          method: 'GET',
          headers: resolveHeaders(),
          signal,
        },
      )
      return checkJson<TideConversationSummary>(res)
    },

    async patchConversation(conversationId, patch, signal) {
      const body: Record<string, unknown> = {}
      if (patch.title !== undefined) body.title = patch.title
      if (patch.model !== undefined) body.model = patch.model
      if (patch.reasoning_effort !== undefined) body.reasoning_effort = patch.reasoning_effort
      const res = await fetch(
        `${baseUrl}/conversations/${encodeURIComponent(conversationId)}`,
        {
          method: 'PATCH',
          headers: {
            ...resolveHeaders(),
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(body),
          signal,
        },
      )
      return checkJson<TideConversationSummary>(res)
    },

    async deleteConversation(conversationId, signal) {
      const res = await fetch(
        `${baseUrl}/conversations/${encodeURIComponent(conversationId)}`,
        {
          method: 'DELETE',
          headers: resolveHeaders(),
          signal,
        },
      )
      await checkJson(res)
    },

    async listRichMessages(conversationId, signal) {
      const allData: TideRichMessage[] = []
      let status: TideConversationWireStatus | undefined
      let lastSeq: number | undefined
      let cursor: string | undefined
      for (let pageIdx = 0; pageIdx < 100; pageIdx += 1) {
        const afterParam = cursor ? `&after=${encodeURIComponent(cursor)}` : ''
        const res = await fetchWithControlTimeout(
          `${baseUrl}/conversations/${encodeURIComponent(conversationId)}/messages?include=parts&limit=100${afterParam}`,
          {
            method: 'GET',
            headers: resolveHeaders(),
            signal,
          },
          20_000,
        )
        const page = await checkJson<{
          data: TideRichMessage[]
          next_cursor?: string | null
          status?: TideConversationWireStatus
          last_seq?: number
        }>(res)
        if (Array.isArray(page.data) && page.data.length > 0) {
          allData.push(...page.data)
        }
        if (page.status !== undefined) status = page.status
        if (typeof page.last_seq === 'number') lastSeq = page.last_seq
        const nextCursor =
          typeof page.next_cursor === 'string' && page.next_cursor.trim()
            ? page.next_cursor.trim()
            : undefined
        if (!nextCursor || nextCursor === cursor || !page.data || page.data.length === 0) {
          break
        }
        cursor = nextCursor
      }
      return {
        data: allData,
        status,
        last_seq: lastSeq,
      }
    },

    async createConversation(input, signal) {
      const bodyJson = JSON.stringify(buildCreateBody(input, false))
      const res = await fetchPostWithTransientRetry(
        `${baseUrl}/conversations`,
        () => ({
          method: 'POST',
          headers: {
            ...resolveHeaders(),
            'Content-Type': 'application/json',
          },
          body: bodyJson,
        }),
        signal,
      )
      return checkJson<TideConversationSummary>(res)
    },

    async streamCreateConversation(input, onEnvelope, signal) {
      const bodyJson = JSON.stringify(buildCreateBody(input, true))
      const res = await fetchPostWithTransientRetry(
        `${baseUrl}/conversations`,
        () => ({
          method: 'POST',
          headers: {
            ...resolveHeaders(),
            'Content-Type': 'application/json',
            Accept: 'text/event-stream',
          },
          body: bodyJson,
        }),
        signal,
      )
      if (!res.ok || !res.body) {
        await checkJson(res)
        return
      }
      const contentType = res.headers.get('content-type') ?? ''
      if (contentType.includes('application/json')) {
        await checkJson(res)
        return
      }
      await consumeTideSSEStream(res.body, onEnvelope, signal)
    },

    async postMessage(conversationId, input, signal) {
      const bodyJson = JSON.stringify(buildMessageBody(input, false))
      const res = await fetchPostWithTransientRetry(
        `${baseUrl}/conversations/${encodeURIComponent(conversationId)}/messages`,
        () => ({
          method: 'POST',
          headers: {
            ...resolveHeaders(),
            'Content-Type': 'application/json',
          },
          body: bodyJson,
        }),
        signal,
      )
      const data = await checkJson<{
        conversation?: string
        status: TideConversationWireStatus
        message?: { queued?: boolean }
      }>(res)
      return {
        conversation: data.conversation ?? conversationId,
        status: data.status,
        queued: Boolean(data.message?.queued),
      }
    },

    async streamMessage(conversationId, input, onEnvelope, signal) {
      const bodyJson = JSON.stringify(buildMessageBody(input, true))
      const res = await fetchPostWithTransientRetry(
        `${baseUrl}/conversations/${encodeURIComponent(conversationId)}/messages`,
        () => ({
          method: 'POST',
          headers: {
            ...resolveHeaders(),
            'Content-Type': 'application/json',
            Accept: 'text/event-stream',
          },
          body: bodyJson,
        }),
        signal,
      )
      if (!res.ok || !res.body) {
        await checkJson(res)
        return
      }
      const contentType = res.headers.get('content-type') ?? ''
      if (contentType.includes('application/json')) {
        await checkJson(res)
        return
      }
      await consumeTideSSEStream(res.body, onEnvelope, signal)
    },

    async followEvents({
      conversationId,
      since,
      until = 'settled',
      agents = 'all',
      signal,
      onOpen,
      onEnvelope,
    }: TideFollowParams) {
      const params = new URLSearchParams({ since: String(since) })
      if (until) params.set('until', until)
      if (agents) params.set('agents', agents)

      const res = await fetch(
        `${baseUrl}/conversations/${encodeURIComponent(conversationId)}/events?${params.toString()}`,
        {
          method: 'GET',
          headers: {
            ...resolveHeaders(),
            Accept: 'text/event-stream',
          },
          signal,
        },
      )
      if (!res.ok || !res.body) {
        await checkJson(res)
        return
      }
      onOpen?.()
      await consumeTideSSEStream(res.body, onEnvelope, signal)
    },

    async followGlobalEvents({ agent, deltas = false, signal, onOpen, onEnvelope }) {
      const params = new URLSearchParams()
      if (agent) params.set('agent', agent)
      if (deltas) params.set('deltas', 'true')
      const suffix = params.toString() ? `?${params.toString()}` : ''
      const res = await fetch(`${baseUrl}/events${suffix}`, {
        method: 'GET',
        headers: {
          ...resolveHeaders(),
          Accept: 'text/event-stream',
        },
        signal,
      })
      if (!res.ok || !res.body) {
        await checkJson(res)
        return
      }
      onOpen?.()
      await consumeTideSSEStream(res.body, onEnvelope, signal)
    },

    async decideApproval(conversationId, approvalId, input, signal) {
      const bodyJson = JSON.stringify(serializeStrictApprovalBody(input, false))
      const res = await fetchPostWithTransientRetry(
        `${baseUrl}/conversations/${encodeURIComponent(conversationId)}/approvals/${encodeURIComponent(approvalId)}`,
        () => ({
          method: 'POST',
          headers: {
            ...resolveHeaders(),
            'Content-Type': 'application/json',
          },
          body: bodyJson,
        }),
        signal,
      )
      await checkJson(res)
    },

    async streamApproval(conversationId, approvalId, input, onEnvelope, signal) {
      const bodyJson = JSON.stringify(serializeStrictApprovalBody(input, true))
      const res = await fetchPostWithTransientRetry(
        `${baseUrl}/conversations/${encodeURIComponent(conversationId)}/approvals/${encodeURIComponent(approvalId)}`,
        () => ({
          method: 'POST',
          headers: {
            ...resolveHeaders(),
            'Content-Type': 'application/json',
            Accept: 'text/event-stream',
          },
          body: bodyJson,
        }),
        signal,
      )
      if (!res.ok || !res.body) {
        await checkJson(res)
        return
      }
      const contentType = res.headers.get('content-type') ?? ''
      if (contentType.includes('application/json')) {
        await checkJson(res)
        return
      }
      await consumeTideSSEStream(res.body, onEnvelope, signal)
    },

    async cancel(conversationId, signal) {
      const res = await fetch(
        `${baseUrl}/conversations/${encodeURIComponent(conversationId)}/cancel`,
        {
          method: 'POST',
          headers: {
            ...resolveHeaders(),
            'Content-Type': 'application/json',
          },
          body: '{}',
          signal,
        },
      )
      return checkJson<TideConversationSummary>(res)
    },

    async getContext(conversationId, signal) {
      const res = await fetchWithControlTimeout(
        `${baseUrl}/conversations/${encodeURIComponent(conversationId)}/context`,
        {
          method: 'GET',
          headers: resolveHeaders(),
          signal,
        },
      )
      return checkJson<TideContextInspectResponse>(res)
    },

    async compactConversation(conversationId, signal) {
      const res = await fetch(
        `${baseUrl}/conversations/${encodeURIComponent(conversationId)}/compact`,
        {
          method: 'POST',
          headers: {
            ...resolveHeaders(),
            'Content-Type': 'application/json',
          },
          body: '{}',
          signal,
        },
      )
      return checkJson<Record<string, unknown>>(res)
    },

    async forkConversation(conversationId, options, signal) {
      const payload: Record<string, unknown> = {}
      if (typeof options?.before_seq === 'number' && options.before_seq > 0) {
        payload.before_seq = options.before_seq
      }
      if (options?.title) payload.title = options.title
      const res = await fetch(
        `${baseUrl}/conversations/${encodeURIComponent(conversationId)}/fork`,
        {
          method: 'POST',
          headers: {
            ...resolveHeaders(),
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
          signal,
        },
      )
      return checkJson<TideConversationSummary>(res)
    },

    async exportConversation(conversationId, format = 'markdown', signal) {
      const res = await fetch(
        `${baseUrl}/conversations/${encodeURIComponent(conversationId)}/export?format=${encodeURIComponent(format)}`,
        {
          method: 'GET',
          headers: resolveHeaders(),
          signal,
        },
      )
      if (!res.ok) {
        await checkJson(res)
        return ''
      }
      const raw = await res.text()
      try {
        const parsed = JSON.parse(raw) as {
          content?: string
          markdown?: string
        }
        if (format === 'markdown') {
          if (typeof parsed.content === 'string') return parsed.content
          if (typeof parsed.markdown === 'string') return parsed.markdown
        }
        return JSON.stringify(parsed, null, 2)
      } catch {
        return raw
      }
    },

    async listQueue(conversationId, signal) {
      const res = await fetch(
        `${baseUrl}/conversations/${encodeURIComponent(conversationId)}/queue`,
        {
          method: 'GET',
          headers: resolveHeaders(),
          signal,
        },
      )
      const body = await checkJson<{ data?: TideQueueItem[] }>(res)
      return body.data ?? []
    },

    async deleteQueueEntry(conversationId, entryId, signal) {
      const res = await fetch(
        `${baseUrl}/conversations/${encodeURIComponent(conversationId)}/queue/${encodeURIComponent(entryId)}`,
        {
          method: 'DELETE',
          headers: resolveHeaders(),
          signal,
        },
      )
      await checkJson(res)
    },

    async listTasks(conversationId, signal) {
      const res = await fetch(
        `${baseUrl}/conversations/${encodeURIComponent(conversationId)}/tasks`,
        {
          method: 'GET',
          headers: resolveHeaders(),
          signal,
        },
      )
      const body = await checkJson<{
        data?: Array<{
          id?: string
          task_id?: string
          status: string
          tool?: string
          label?: string
          elapsed_ms?: number
          duration_ms?: number
          error?: string
        }>
      }>(res)
      return (body.data ?? [])
        .map((row) => ({
          task_id: row.task_id ?? row.id ?? '',
          status: row.status,
          tool: row.tool,
          label: row.label,
          elapsed_ms: row.elapsed_ms ?? row.duration_ms,
          error: row.error,
        }))
        .filter((row) => Boolean(row.task_id))
    },

    async cancelTask(conversationId, taskId, signal) {
      const res = await fetch(
        `${baseUrl}/conversations/${encodeURIComponent(conversationId)}/tasks/${encodeURIComponent(taskId)}/cancel`,
        {
          method: 'POST',
          headers: {
            ...resolveHeaders(),
            'Content-Type': 'application/json',
          },
          body: '{}',
          signal,
        },
      )
      await checkJson(res)
    },

    async getMemory(conversationId, signal) {
      const res = await fetch(
        `${baseUrl}/conversations/${encodeURIComponent(conversationId)}/memory`,
        {
          method: 'GET',
          headers: resolveHeaders(),
          signal,
        },
      )
      return checkJson<TideConversationMemory>(res)
    },

    async postFeedback(conversationId, messageId, rating, signal) {
      const res = await fetch(
        `${baseUrl}/conversations/${encodeURIComponent(conversationId)}/feedback`,
        {
          method: 'POST',
          headers: {
            ...resolveHeaders(),
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ message_id: messageId, rating }),
          signal,
        },
      )
      await checkJson(res)
    },

    async listPins(conversationId, signal) {
      const res = await fetch(
        `${baseUrl}/conversations/${encodeURIComponent(conversationId)}/pins`,
        {
          method: 'GET',
          headers: resolveHeaders(),
          signal,
        },
      )
      const body = await checkJson<{ data?: TideMessagePin[] }>(res)
      return body.data ?? []
    },

    async postPin(conversationId, input, signal) {
      const res = await fetch(
        `${baseUrl}/conversations/${encodeURIComponent(conversationId)}/pins`,
        {
          method: 'POST',
          headers: {
            ...resolveHeaders(),
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(input),
          signal,
        },
      )
      await checkJson(res)
    },

    async listSkills(agentId, signal) {
      const res = await fetch(
        `${baseUrl}/agents/${encodeURIComponent(agentId)}/skills`,
        {
          method: 'GET',
          headers: resolveHeaders(),
          signal,
        },
      )
      const body = await checkJson<{ data?: TideUserSkill[] }>(res)
      return body.data ?? []
    },

    async getSkill(agentId, skillName, signal) {
      const res = await fetch(
        `${baseUrl}/agents/${encodeURIComponent(agentId)}/skills/${encodeURIComponent(skillName)}`,
        {
          method: 'GET',
          headers: resolveHeaders(),
          signal,
        },
      )
      return checkJson<TideUserSkill>(res)
    },

    async putSkill(agentId, skillName, input, signal) {
      const res = await fetch(
        `${baseUrl}/agents/${encodeURIComponent(agentId)}/skills/${encodeURIComponent(skillName)}`,
        {
          method: 'PUT',
          headers: {
            ...resolveHeaders(),
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(input),
          signal,
        },
      )
      return checkJson<TideUserSkill>(res)
    },

    async deleteSkill(agentId, skillName, signal) {
      const res = await fetch(
        `${baseUrl}/agents/${encodeURIComponent(agentId)}/skills/${encodeURIComponent(skillName)}`,
        {
          method: 'DELETE',
          headers: resolveHeaders(),
          signal,
        },
      )
      await checkJson(res)
    },

    async listConnectors(agentId, signal) {
      const res = await fetch(
        `${baseUrl}/agents/${encodeURIComponent(agentId)}/connectors`,
        {
          method: 'GET',
          headers: resolveHeaders(),
          signal,
        },
      )
      const body = await checkJson<{ data?: TideConnectorRecord[] }>(res)
      return body.data ?? []
    },

    async connectConnector(agentId, connectorId, input, signal) {
      const res = await fetch(
        `${baseUrl}/agents/${encodeURIComponent(agentId)}/connectors/${encodeURIComponent(connectorId)}/connect`,
        {
          method: 'POST',
          headers: {
            ...resolveHeaders(),
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(input ?? {}),
          signal,
        },
      )
      return checkJson<TideConnectConnectorResponse>(res)
    },

    async disconnectConnector(agentId, connectorId, signal) {
      const res = await fetch(
        `${baseUrl}/agents/${encodeURIComponent(agentId)}/connectors/${encodeURIComponent(connectorId)}`,
        {
          method: 'DELETE',
          headers: resolveHeaders(),
          signal,
        },
      )
      await checkJson(res)
    },

    async listSnippets(agentId, signal) {
      const res = await fetch(
        `${baseUrl}/agents/${encodeURIComponent(agentId)}/snippets`,
        {
          method: 'GET',
          headers: resolveHeaders(),
          signal,
        },
      )
      const body = await checkJson<{ data?: TidePromptSnippet[] }>(res)
      return body.data ?? []
    },

    async putSnippet(agentId, snippetId, input, signal) {
      const res = await fetch(
        `${baseUrl}/agents/${encodeURIComponent(agentId)}/snippets/${encodeURIComponent(snippetId)}`,
        {
          method: 'PUT',
          headers: {
            ...resolveHeaders(),
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(input),
          signal,
        },
      )
      return checkJson<TidePromptSnippet>(res)
    },

    async deleteSnippet(agentId, snippetId, signal) {
      const res = await fetch(
        `${baseUrl}/agents/${encodeURIComponent(agentId)}/snippets/${encodeURIComponent(snippetId)}`,
        {
          method: 'DELETE',
          headers: resolveHeaders(),
          signal,
        },
      )
      await checkJson(res)
    },

    async listKnowledgeBases(signal) {
      const res = await fetch(`${baseUrl}/knowledge`, {
        method: 'GET',
        headers: resolveHeaders(),
        signal,
      })
      const body = await checkJson<{
        data?: TideKnowledgeBase[]
        knowledge?: TideKnowledgeBase[]
      }>(res)
      return body.data ?? body.knowledge ?? []
    },

    async listKnowledgeDocuments(kbId, signal) {
      const res = await fetch(
        `${baseUrl}/knowledge/${encodeURIComponent(kbId)}/documents`,
        {
          method: 'GET',
          headers: resolveHeaders(),
          signal,
        },
      )
      const body = await checkJson<{ data?: TideKnowledgeDocument[] }>(res)
      return body.data ?? []
    },

    async addKnowledgeDocument(kbId, input, signal) {
      const res = await fetch(
        `${baseUrl}/knowledge/${encodeURIComponent(kbId)}/documents`,
        {
          method: 'POST',
          headers: {
            ...resolveHeaders(),
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(input),
          signal,
        },
      )
      const body = await checkJson<Record<string, unknown>>(res)
      return {
        id:
          typeof body.id === 'string'
            ? body.id
            : typeof body.document_id === 'string'
              ? body.document_id
              : `doc_${String(Date.now())}`,
        name:
          typeof body.name === 'string'
            ? body.name
            : input.name || input.url || 'Document',
        status: typeof body.status === 'string' ? body.status : 'indexed',
        url: input.url,
        folder: input.folder,
      }
    },

    async deleteKnowledgeDocument(kbId, documentId, signal) {
      const res = await fetch(
        `${baseUrl}/knowledge/${encodeURIComponent(kbId)}/documents/${encodeURIComponent(documentId)}`,
        {
          method: 'DELETE',
          headers: resolveHeaders(),
          signal,
        },
      )
      await checkJson(res)
    },

    async searchKnowledge(kbId, query, topK = 6, signal) {
      const res = await fetch(
        `${baseUrl}/knowledge/${encodeURIComponent(kbId)}/search`,
        {
          method: 'POST',
          headers: {
            ...resolveHeaders(),
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ query, top_k: topK }),
          signal,
        },
      )
      const body = await checkJson<{
        results?: Array<Record<string, unknown>>
        chunks?: Array<Record<string, unknown>>
        data?: Array<Record<string, unknown>>
      }>(res)
      const raw = body.results ?? body.chunks ?? body.data ?? []
      return raw.map((item, idx) => ({
        id: typeof item.id === 'string' ? item.id : `hit_${String(idx + 1)}`,
        text:
          typeof item.text === 'string'
            ? item.text
            : typeof item.content === 'string'
              ? item.content
              : JSON.stringify(item),
        source:
          typeof item.source === 'string'
            ? item.source
            : typeof item.document === 'string'
              ? item.document
              : typeof item.name === 'string'
                ? item.name
                : undefined,
        score: typeof item.score === 'number' ? item.score : undefined,
      }))
    },

    async openVoiceRoom(conversationId, voiceOptions, signal) {
      const res = await fetch(
        `${baseUrl}/conversations/${encodeURIComponent(conversationId)}/voice`,
        {
          method: 'POST',
          headers: {
            ...resolveHeaders(),
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(voiceOptions ?? {}),
          signal,
        },
      )
      return checkJson<TideVoiceRoomCredentials>(res)
    },

    async inspectLocalWorkspace(workdir, signal) {
      const qs = workdir ? `?workdir=${encodeURIComponent(workdir)}` : ''
      const res = await fetch(`${baseUrl}/workspace${qs}`, {
        method: 'GET',
        headers: resolveHeaders(),
        signal,
      })
      return checkJson<TideWorkspaceInspectResponse>(res)
    },

    async initLocalWorkspaceGit(workdir, signal) {
      const res = await fetchWithControlTimeout(`${baseUrl}/workspace/git-init`, {
        method: 'POST',
        headers: {
          ...resolveHeaders(),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ workdir }),
        signal,
      })
      return checkJson<{
        workdir: string
        initialized: boolean
        git?: TideGitInfo
      }>(res)
    },

    async listLocalWorkspaceFiles(workdir, q, signal) {
      const params = new URLSearchParams({ workdir })
      if (q) params.set('q', q)
      const res = await fetch(`${baseUrl}/workspace/files?${params.toString()}`, {
        method: 'GET',
        headers: resolveHeaders(),
        signal,
      })
      const body = await checkJson<{
        data?: TideWorkspaceFileEntry[]
        files?: TideWorkspaceFileEntry[]
        git?: TideGitInfo
      }>(res)
      return {
        files: body.data ?? body.files ?? [],
        git: body.git,
      }
    },

    async readLocalWorkspaceFile(workdir, path, signal) {
      const params = new URLSearchParams({ workdir, path })
      const res = await fetch(
        `${baseUrl}/workspace/files/content?${params.toString()}`,
        {
          method: 'GET',
          headers: resolveHeaders(),
          signal,
        },
      )
      return checkJson<{ path: string; content: string; size?: number }>(res)
    },

    async listWorkspaceFiles(conversationId, q, signal) {
      const qs = q ? `?q=${encodeURIComponent(q)}` : ''
      const res = await fetch(
        `${baseUrl}/conversations/${encodeURIComponent(conversationId)}/files${qs}`,
        {
          method: 'GET',
          headers: resolveHeaders(),
          signal,
        },
      )
      const body = await checkJson<{
        data?: TideWorkspaceFileEntry[]
        files?: TideWorkspaceFileEntry[]
      }>(res)
      return body.data ?? body.files ?? []
    },

    async readWorkspaceFile(conversationId, path, signal) {
      const qs = new URLSearchParams({ path })
      const res = await fetch(
        `${baseUrl}/conversations/${encodeURIComponent(conversationId)}/files/content?${qs.toString()}`,
        {
          method: 'GET',
          headers: resolveHeaders(),
          signal,
        },
      )
      return checkJson<{ path: string; content: string; size?: number }>(res)
    },

    async writeWorkspaceFile(conversationId, path, content, signal) {
      const qs = new URLSearchParams({ path })
      const res = await fetch(
        `${baseUrl}/conversations/${encodeURIComponent(conversationId)}/files/content?${qs.toString()}`,
        {
          method: 'PUT',
          headers: {
            ...resolveHeaders(),
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ content }),
          signal,
        },
      )
      await checkJson(res)
    },

    async workspaceFileOp(conversationId, op, signal) {
      const res = await fetch(
        `${baseUrl}/conversations/${encodeURIComponent(conversationId)}/files/ops`,
        {
          method: 'POST',
          headers: {
            ...resolveHeaders(),
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(op),
          signal,
        },
      )
      await checkJson(res)
    },

    async getWorkspaceDiff(conversationId, signal) {
      const res = await fetchWithControlTimeout(
        `${baseUrl}/conversations/${encodeURIComponent(conversationId)}/files/diff`,
        {
          method: 'GET',
          headers: resolveHeaders(),
          signal,
        },
      )
      const body = await checkJson<{
        files?: TideWorkspaceDiffFile[]
        data?: TideWorkspaceDiffFile[]
        diff?: string
      }>(res)
      return { files: body.data ?? body.files ?? [], diff: body.diff }
    },

    async reviewWorkspaceFiles(conversationId, action, paths, options, signal) {
      const payload: Record<string, unknown> = { action }
      if (paths && paths.length > 0) payload.paths = paths
      if (options?.message) payload.message = options.message
      if (typeof options?.revision === 'number') payload.revision = options.revision
      const res = await fetch(
        `${baseUrl}/conversations/${encodeURIComponent(conversationId)}/files/review`,
        {
          method: 'POST',
          headers: {
            ...resolveHeaders(),
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
          signal,
        },
      )
      await checkJson(res)
    },

    async transcribeAudio(audio, filename = 'dictation.webm', signal) {
      const formData = new FormData()
      formData.append('file', audio, filename)
      const res = await fetch(`${baseUrl}/audio/transcriptions`, {
        method: 'POST',
        headers: resolveHeaders(),
        body: formData,
        signal,
      })
      return checkJson<{ text: string }>(res)
    },
  }
}

export type TideRuntimeStoreOptions = {
  transport: TideTransport
  agent?: string
  model?: string
  mode?: string
  workdir?: string
  surface?: TideClientSurface
  conversationId?: string | null
  context?: Record<string, unknown>
  includeSubagents?: boolean
  clientTools?: Record<string, TideClientToolHandler>
}

const UNREAD_STORAGE_PREFIX = 'tidert.unread.'
const BOOT_CACHE_STORAGE_PREFIX = 'tidert.bootCache.v1.'
const MAX_CACHED_CONVERSATIONS = 30

type TidePersistedBootCache = {
  agentInfo?: TideAgentInfo | null
  conversations?: TideConversationListItem[]
}

function loadPersistedBootCache(agent: string): TidePersistedBootCache | null {
  if (typeof window === 'undefined' || !agent) return null
  try {
    const raw = window.localStorage.getItem(`${BOOT_CACHE_STORAGE_PREFIX}${agent}`)
    if (!raw) return null
    const parsed = JSON.parse(raw) as unknown
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
    const obj = parsed as TidePersistedBootCache
    return {
      agentInfo: obj.agentInfo && typeof obj.agentInfo === 'object' ? obj.agentInfo : null,
      conversations: Array.isArray(obj.conversations) ? obj.conversations : [],
    }
  } catch {
    return null
  }
}

function savePersistedBootCache(
  agent: string,
  patch: Partial<TidePersistedBootCache>,
): void {
  if (typeof window === 'undefined' || !agent) return
  try {
    const prev = loadPersistedBootCache(agent) ?? {}
    const next: TidePersistedBootCache = {
      agentInfo: patch.agentInfo !== undefined ? patch.agentInfo : prev.agentInfo,
      conversations:
        patch.conversations !== undefined
          ? patch.conversations.slice(0, MAX_CACHED_CONVERSATIONS)
          : prev.conversations,
    }
    window.localStorage.setItem(
      `${BOOT_CACHE_STORAGE_PREFIX}${agent}`,
      JSON.stringify(next),
    )
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

function loadPersistedUnread(agent: string): Record<string, true> {
  if (typeof window === 'undefined' || !agent) return {}
  try {
    const raw = window.localStorage.getItem(`${UNREAD_STORAGE_PREFIX}${agent}`)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return {}
    const out: Record<string, true> = {}
    for (const id of parsed) {
      if (typeof id === 'string' && id.trim()) {
        out[id] = true
      }
    }
    return out
  } catch {
    return {}
  }
}

function savePersistedUnread(agent: string, unread: Record<string, true>): void {
  if (typeof window === 'undefined' || !agent) return
  try {
    const ids = Object.keys(unread)
    const key = `${UNREAD_STORAGE_PREFIX}${agent}`
    if (ids.length === 0) {
      window.localStorage.removeItem(key)
    } else {
      window.localStorage.setItem(key, JSON.stringify(ids))
    }
  } catch {
    // Ignore storage quota or private browsing restrictions
  }
}

/**
 * External store managing a TideRT /v1 agent & conversation lifecycle.
 * Compatible directly with React 19 `useSyncExternalStore`, Tauri Desktop, or standalone usage.
 */
export class TideRuntimeStore {
  private state: TideRuntimeState
  private transport: TideTransport
  private defaultContext?: Record<string, unknown>
  private includeSubagents: boolean
  private surface: TideClientSurface
  private clientTools = new Map<string, TideClientToolHandler>()
  private handledClientApprovals = new Set<string>()
  private listeners = new Set<() => void>()
  private streamAbort: AbortController | null = null
  private pendingCancelPromise: Promise<void> | null = null
  private titleSyncTimers: ReturnType<typeof setTimeout>[] = []
  private contextRefreshInFlight = new Map<string, Promise<TideContextInspectResponse | null>>()
  private globalWatchCount = 0
  private globalStreamAbort: AbortController | null = null
  private globalPollTimer: ReturnType<typeof setInterval> | null = null
  private removeNetworkListeners: (() => void) | null = null
  private reconnectWakeups = new Set<() => void>()
  private reloadTicket = 0
  private reloadAbort: AbortController | null = null
  private lastConversationsQuery: string | undefined
  private lastSubmittedPrompt: { text: string; options?: TideSendMessageOptions } | null = null
  private cancelledQueueIds = new Set<string>()
  private pendingOptimisticQueue = new Map<string, TideQueueItem>()

  constructor(options: TideRuntimeStoreOptions) {
    this.transport = options.transport
    this.defaultContext = options.context
    this.includeSubagents = options.includeSubagents ?? true
    this.surface = options.surface ?? 'web'
    const initialAgent = options.agent ?? 'assistant'
    const initialUnread = loadPersistedUnread(initialAgent)
    if (options.conversationId && initialUnread[options.conversationId]) {
      delete initialUnread[options.conversationId]
    }
    const bootCache =
      this.transport.mode === 'http' ? loadPersistedBootCache(initialAgent) : null
    const cachedIface = bootCache?.agentInfo?.interface ?? null
    const cachedModel =
      options.model ||
      cachedIface?.models?.find((item) => item.default)?.id ||
      cachedIface?.models?.[0]?.id
    const cachedMode =
      options.mode ||
      cachedIface?.default_mode ||
      cachedIface?.modes?.find((item) => item.default)?.id ||
      cachedIface?.modes?.[0]?.id
    this.state = {
      ...createInitialTideState(initialAgent, cachedModel),
      agentInfo: bootCache?.agentInfo ?? null,
      agentInterface: cachedIface,
      conversations: bootCache?.conversations ?? [],
      conversationId: options.conversationId ?? null,
      mode: cachedMode,
      workdir: options.workdir,
      unreadConversations: initialUnread,
    }
    if (options.clientTools) {
      for (const [name, handler] of Object.entries(options.clientTools)) {
        this.clientTools.set(name, handler)
      }
    }
  }

  getState = (): TideRuntimeState => this.state

  getTransport = (): TideTransport => this.transport

  getTransportMode = (): 'http' | 'replay' => this.transport.mode

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  private setState(next: TideRuntimeState) {
    if (next.conversationId !== this.state.conversationId) {
      this.cancelledQueueIds.clear()
      this.pendingOptimisticQueue.clear()
    } else if (this.cancelledQueueIds.size > 0 || this.pendingOptimisticQueue.size > 0) {
      let adjusted = next.queue.filter(
        (item) =>
          !this.cancelledQueueIds.has(item.id) &&
          !(item.client_message_id && this.cancelledQueueIds.has(item.client_message_id)),
      )
      for (const [cid, optItem] of this.pendingOptimisticQueue.entries()) {
        if (this.cancelledQueueIds.has(cid)) continue
        const present = adjusted.some(
          (item) => item.id === cid || item.client_message_id === cid,
        )
        if (!present) {
          adjusted = [...adjusted, optItem]
        }
      }
      if (
        adjusted.length !== next.queue.length ||
        adjusted.some((item, idx) => item !== next.queue[idx])
      ) {
        next = {
          ...next,
          queue: adjusted.map((item, idx) => ({ ...item, position: idx + 1 })),
        }
      }
    }
    const prevUnread = this.state.unreadConversations
    const prevAgent = this.state.agent
    this.state = next
    if (next.unreadConversations !== prevUnread || next.agent !== prevAgent) {
      savePersistedUnread(next.agent, next.unreadConversations)
    }
    for (const listener of this.listeners) listener()
  }

  setTransport(transport: TideTransport, resetConversation = true) {
    this.disconnect()
    this.transport = transport
    if (resetConversation) {
      this.handledClientApprovals.clear()
      this.setState({
        ...createInitialTideState(this.state.agent, this.state.model),
        workdir: this.state.workdir,
        unreadConversations: loadPersistedUnread(this.state.agent),
      })
    } else {
      for (const listener of this.listeners) listener()
    }
    this.restartGlobalEventWatcher()
  }

  setAgent(agent: string) {
    const changed = this.state.agent !== agent
    this.setState({
      ...this.state,
      agent,
      agentInfo: changed ? null : this.state.agentInfo,
      agentInterface: changed ? null : this.state.agentInterface,
      unreadConversations: changed ? loadPersistedUnread(agent) : this.state.unreadConversations,
    })
    if (changed) {
      this.restartGlobalEventWatcher()
    }
  }

  async loadAgentInterface(targetAgent?: string): Promise<void> {
    const agentId = (targetAgent ?? this.state.agent).trim()
    if (!agentId || !this.transport.getAgent) return
    try {
      const info = await this.transport.getAgent(agentId)
      if (!isBrowserOffline()) {
        this.markDaemonConnectionHealthy()
      }
      const iface = info.interface ?? null
      const defaultModel =
        this.state.model ||
        iface?.models?.find((item) => item.default)?.id ||
        iface?.models?.[0]?.id
      const defaultMode =
        this.state.mode ||
        iface?.default_mode ||
        iface?.modes?.find((item) => item.default)?.id ||
        iface?.modes?.[0]?.id
      this.setState({
        ...this.state,
        agent: info.id || agentId,
        agentInfo: info,
        agentInterface: iface,
        model: defaultModel,
        mode: defaultMode,
      })
      if (this.transport.mode === 'http') {
        savePersistedBootCache(info.id || agentId, { agentInfo: info })
      }
      if (iface?.features?.user_skills) {
        void this.loadUserSkills(info.id || agentId)
      }
      void this.loadMe()
    } catch (err) {
      if (this.transport.mode === 'http' && isTransientNetworkError(err)) {
        this.markDaemonReconnecting(1, 2000)
      }
    }
  }

  setModel(model: string) {
    this.setState({ ...this.state, model })
    if (
      this.state.conversationId &&
      this.state.status === 'idle' &&
      this.transport.patchConversation
    ) {
      const targetId = this.state.conversationId
      void this.transport
        .patchConversation(targetId, { model })
        .then((conv) => {
          this.setState(applyConversationMetadata(this.state, conv))
          void this.refreshContext(targetId)
        })
        .catch(() => {})
    }
  }

  setMode(mode: string) {
    this.setState({ ...this.state, mode })
  }

  canInspectLocalWorkdir = (): boolean => {
    if (this.transport.mode === 'replay') return true
    return Boolean(this.state.me?.allow_workdir)
  }

  setWorkdir(workdir: string) {
    const nextWorkdir = workdir || undefined
    const changed = nextWorkdir !== this.state.workdir
    this.setState({
      ...this.state,
      workdir: nextWorkdir,
      ...(changed && !this.state.conversationId
        ? { workspaceFiles: [], workspaceGit: null }
        : {}),
    })
    if (changed && !this.state.conversationId && nextWorkdir && this.canInspectLocalWorkdir()) {
      void this.refreshWorkspaceFiles()
    }
  }

  async setReasoningEffort(effort: TideReasoningEffort): Promise<void> {
    this.setState({ ...this.state, reasoningEffort: effort })
    if (
      this.state.conversationId &&
      this.state.status === 'idle' &&
      this.transport.patchConversation
    ) {
      try {
        const updated = await this.transport.patchConversation(this.state.conversationId, {
          reasoning_effort: effort,
        })
        this.setState(applyConversationMetadata(this.state, updated))
      } catch {
        // Keep local preference when temporarily offline; applied on next turn
      }
    }
  }

  async renameConversation(title: string, targetConversationId?: string): Promise<void> {
    const trimmed = title.trim()
    if (!trimmed) return
    const id = targetConversationId ?? this.state.conversationId
    const isCurrent = Boolean(id && id === this.state.conversationId)

    this.setState({
      ...this.state,
      ...(isCurrent || !id ? { title: trimmed } : {}),
      conversations: id
        ? this.state.conversations.map((item) =>
            item.id === id ? { ...item, title: trimmed } : item,
          )
        : this.state.conversations,
    })

    if (id && this.transport.patchConversation) {
      try {
        const updated = await this.transport.patchConversation(id, {
          title: trimmed,
        })
        if (id === this.state.conversationId) {
          this.setState({
            ...applyConversationMetadata(this.state, updated),
            conversations: this.state.conversations.map((item) =>
              item.id === id ? { ...item, title: updated.title || trimmed } : item,
            ),
          })
        }
      } catch {
        // Keep optimistic title locally if connection temporarily dropped
      }
    }
  }

  registerClientTool(name: string, handler: TideClientToolHandler): () => void {
    this.clientTools.set(name, handler)
    return () => {
      this.clientTools.delete(name)
    }
  }

  private clearTitleSync() {
    for (const timer of this.titleSyncTimers) clearTimeout(timer)
    this.titleSyncTimers = []
  }

  private scheduleTitleSync(conversationId: string) {
    this.clearTitleSync()
    if (!this.transport.getConversation || this.state.title.trim()) return
    for (const delayMs of [1800, 4200, 8000]) {
      const timer = setTimeout(() => {
        if (!this.transport.getConversation) return
        if (this.state.conversationId === conversationId && this.state.title.trim()) {
          this.clearTitleSync()
          return
        }
        void this.transport
          .getConversation(conversationId)
          .then((conv) => {
            const generated = conv.title?.trim()
            if (!generated) return
            this.clearTitleSync()
            if (this.state.conversationId === conversationId) {
              this.setState({
                ...this.state,
                title: generated,
                conversations: this.state.conversations.map((item) =>
                  item.id === conversationId ? { ...item, title: generated } : item,
                ),
              })
            } else {
              this.setState({
                ...this.state,
                conversations: this.state.conversations.map((item) =>
                  item.id === conversationId ? { ...item, title: generated } : item,
                ),
              })
            }
          })
          .catch(() => {})
      }, delayMs)
      this.titleSyncTimers.push(timer)
    }
  }

  private wakeReconnectWaiters() {
    for (const wake of [...this.reconnectWakeups]) {
      wake()
    }
    this.reconnectWakeups.clear()
  }

  private waitInterruptible(ms: number, signal?: AbortSignal): Promise<void> {
    return new Promise((resolve) => {
      if (signal?.aborted) {
        resolve()
        return
      }
      const finish = () => {
        clearTimeout(timer)
        signal?.removeEventListener('abort', finish)
        this.reconnectWakeups.delete(finish)
        resolve()
      }
      const timer = setTimeout(finish, ms)
      signal?.addEventListener('abort', finish, { once: true })
      this.reconnectWakeups.add(finish)
    })
  }

  private markDaemonConnectionHealthy() {
    if (
      this.state.connectionStatus === 'connected' &&
      this.state.activeRetry?.source !== 'daemon'
    ) {
      return
    }
    this.setState({
      ...this.state,
      connectionStatus: 'connected',
      activeRetry:
        this.state.activeRetry?.source === 'daemon' ? null : this.state.activeRetry,
    })
  }

  private markDaemonReconnecting(
    attempt: number,
    delayMs: number,
    max?: number,
    forceOffline = false,
  ) {
    const offline = forceOffline || isBrowserOffline()
    const nowMs = Date.now()
    this.setState({
      ...this.state,
      connectionStatus: offline ? 'offline' : 'reconnecting',
      activeRetry: {
        source: 'daemon',
        attempt,
        max,
        code: offline ? 'offline' : 'daemon_unreachable',
        message: offline
          ? 'Browser is offline — waiting for network connection'
          : 'Connection to TideRT daemon lost — reconnecting automatically',
        retryInMs: delayMs,
        retryAtMs: nowMs + delayMs,
        at: new Date(nowMs).toISOString(),
      },
    })
  }

  /**
   * Immediately wakes any pending reconnect backoff and probes the TideRT daemon.
   */
  reconnectNow = (): void => {
    this.wakeReconnectWaiters()
    if (this.globalWatchCount > 0) {
      this.restartGlobalEventWatcher()
    }
    void this.loadAgentInterface()
    void this.loadConversations(this.lastConversationsQuery)
    if (this.state.conversationId && this.state.status !== 'running') {
      void this.reload(this.state.conversationId)
    }
  }

  disconnect() {
    this.clearTitleSync()
    this.streamAbort?.abort()
    this.streamAbort = null
    this.reloadAbort?.abort()
    this.reloadAbort = null
  }

  reset(agent?: string) {
    this.reloadTicket += 1
    this.disconnect()
    this.handledClientApprovals.clear()
    this.lastSubmittedPrompt = null
    const nextAgent = agent ?? this.state.agent
    const keepInterface = nextAgent === this.state.agent
    this.setState({
      ...createInitialTideState(nextAgent, this.state.model),
      connectionStatus: this.state.connectionStatus,
      activeRetry:
        this.state.activeRetry?.source === 'daemon' ? this.state.activeRetry : null,
      agentInfo: keepInterface ? this.state.agentInfo : null,
      agentInterface: keepInterface ? this.state.agentInterface : null,
      me: this.state.me,
      userSkills: keepInterface ? this.state.userSkills : [],
      workspaceFiles: keepInterface && Boolean(this.state.workdir) ? this.state.workspaceFiles : [],
      workspaceGit: keepInterface && Boolean(this.state.workdir) ? this.state.workspaceGit : null,
      mode: keepInterface
        ? (this.state.mode ?? this.state.agentInterface?.default_mode)
        : undefined,
      workdir: this.state.workdir,
      conversations: this.state.conversations,
      conversationsNextCursor: this.state.conversationsNextCursor,
      conversationsLoadingMore: false,
      unreadConversations: keepInterface
        ? this.state.unreadConversations
        : loadPersistedUnread(nextAgent),
    })
    if (keepInterface && this.state.workdir && this.canInspectLocalWorkdir()) {
      void this.refreshWorkspaceFiles()
    }
  }

  /**
   * Feeds a single SSE envelope into the reducer and triggers any registered `client_tool`.
   */
  ingestEnvelope = (envelope: TideSSEEnvelope) => {
    const prevConvId = this.state.conversationId
    const next = reduceTideEnvelope(this.state, envelope)
    this.setState(next)

    if (
      envelope.event.type === 'conversation' &&
      envelope.event.conversation.id &&
      envelope.event.conversation.id !== prevConvId
    ) {
      void this.refreshWorkspaceFiles(envelope.event.conversation.id)
    }

    if (
      this.state.conversationId &&
      !('agent_id' in envelope.event && Boolean(envelope.event.agent_id)) &&
      (envelope.event.type === 'turn.ended' ||
        (envelope.event.type === 'approval.requested' &&
          envelope.event.kind !== 'mode_switch' &&
          envelope.event.kind !== 'client_tool'))
    ) {
      void this.refreshContext(this.state.conversationId)
    }

    if (
      envelope.event.type === 'approval.requested' &&
      envelope.event.kind === 'client_tool' &&
      !this.handledClientApprovals.has(envelope.event.id)
    ) {
      this.handledClientApprovals.add(envelope.event.id)
      void this.runClientTool(
        envelope.event.id,
        envelope.event.tool,
        envelope.event.action,
        envelope.event.params ?? {},
      )
    }
  }

  private async runClientTool(
    approvalId: string,
    toolName: string | undefined,
    actionName: string,
    params: Record<string, unknown>,
  ) {
    await new Promise((resolve) => setTimeout(resolve, 15))
    const handler =
      (toolName ? this.clientTools.get(toolName) : undefined) ??
      this.clientTools.get(actionName)
    let decision: TideApprovalDecisionInput
    if (!handler) {
      decision = {
        error: `Client tool "${toolName || actionName}" is not registered on this surface`,
      }
    } else {
      try {
        const result = await handler(params)
        decision = { output: result ?? { ok: true } }
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Client tool execution failed'
        decision = { error: message }
      }
    }
    try {
      await this.decideApproval(approvalId, decision)
    } catch {
      // Ignore stale or non-blocking display client_tool resolutions
    }
  }

  private buildClientInfo() {
    const tools = [...this.clientTools.keys()]
    return {
      surface: this.surface,
      ...(tools.length > 0 ? { tools } : {}),
    }
  }

  async openConversation(options: {
    agent?: string
    model?: string
    title?: string
    workdir?: string
    mode?: string
  } = {}): Promise<string> {
    const agent = options.agent ?? this.state.agent
    const model = options.model ?? this.state.model
    const mode = options.mode ?? this.state.mode
    const workdir = options.workdir ?? this.state.workdir
    const created = await this.transport.createConversation({
      agent,
      model,
      title: options.title,
      workdir,
      mode,
      client: this.buildClientInfo(),
      context: this.defaultContext,
    })
    this.setState(applyConversationMetadata(this.state, created))
    void this.loadConversations()
    void this.refreshWorkspaceFiles(created.id)
    return created.id
  }

  private async recoverActiveTurnStream(
    conversationId: string,
    parentSignal?: AbortSignal,
    requireRunning = false,
  ): Promise<boolean> {
    if (!this.transport.getConversation) return false
    const maxAttempts = 8
    let delayMs = 1200

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      if (parentSignal?.aborted || this.state.conversationId !== conversationId) {
        return true
      }
      this.markDaemonReconnecting(attempt, delayMs, maxAttempts)
      await this.waitInterruptible(delayMs, parentSignal)
      if (parentSignal?.aborted || this.state.conversationId !== conversationId) {
        return true
      }

      try {
        const conv = await this.transport.getConversation(conversationId, parentSignal)
        this.markDaemonConnectionHealthy()
        if (conv.status === 'running') {
          await this.follow(conversationId, 'settled')
          return true
        }
        if (requireRunning) {
          return false
        }
        await this.reload(conversationId)
        return true
      } catch (err) {
        if (parentSignal?.aborted) return true
        if (!isTransientNetworkError(err)) {
          return false
        }
      }
      delayMs = Math.min(8000, Math.round(delayMs * 1.55))
    }

    return false
  }

  private async reconcileAfterStreamEnd(
    conversationId: string | null,
    abortedByClient: boolean,
    parentSignal?: AbortSignal,
  ): Promise<void> {
    if (abortedByClient || !conversationId) return
    if (!this.transport.getConversation) {
      if (this.state.status === 'running') {
        this.setState(settleInterruptedTurn(this.state))
      }
      return
    }

    try {
      for (let chain = 0; chain < 4; chain += 1) {
        if (parentSignal?.aborted || this.state.conversationId !== conversationId) {
          return
        }
        const conv = await this.transport.getConversation(conversationId, parentSignal)
        if (parentSignal?.aborted || this.state.conversationId !== conversationId) {
          return
        }
        this.markDaemonConnectionHealthy()

        if (conv.status === 'running') {
          this.setState(applyConversationMetadata(this.state, conv))
          await this.follow(conversationId, 'settled')
          continue
        }

        if (typeof conv.last_seq === 'number' && conv.last_seq > this.state.lastSeq) {
          if (this.state.lastSeq > 0) {
            await this.follow(conversationId, 'now')
          } else {
            await this.reload(conversationId)
            return
          }
        }

        if (!parentSignal?.aborted && this.state.conversationId === conversationId) {
          this.setState(applyConversationMetadata(this.state, conv))
          if (!conv.title?.trim()) {
            this.scheduleTitleSync(conversationId)
          }
        }
        return
      }
    } catch (err) {
      if (isTransientNetworkError(err)) {
        const recovered = await this.recoverActiveTurnStream(conversationId, parentSignal)
        if (recovered || parentSignal?.aborted) return
      }
      if (!parentSignal?.aborted && this.state.status === 'running') {
        this.setState({
          ...settleInterruptedTurn(this.state),
          status: 'error',
          activeRetry: null,
          error: {
            code: 'transport_error',
            message: 'Connection to TideRT runtime lost during active turn',
            retryable: true,
            at: new Date().toISOString(),
          },
        })
      }
    }
  }

  async sendMessage(content: string, options: TideSendMessageOptions = {}): Promise<void> {
    const trimmed = content.trim()
    const files = options.files ?? []
    if (!trimmed && files.length === 0 && !options.attachments?.length) return

    if (this.pendingCancelPromise) {
      await this.pendingCancelPromise
    }

    this.lastSubmittedPrompt = { text: trimmed, options }
    const agent = options.agent ?? this.state.agent
    const model = options.model ?? this.state.model
    const mode = options.mode ?? this.state.mode
    const workdir = options.workdir ?? this.state.workdir
    const clientMessageId = options.clientMessageId ?? makeClientMessageId()
    const wasWaitingApproval = this.state.status === 'waiting_approval'
    const wasInterrupted = this.state.turnStatus === 'interrupted'
    const wasRunning = this.state.status === 'running'

    let turnController: AbortController | null = null
    if (!wasRunning) {
      this.disconnect()
      turnController = new AbortController()
      this.streamAbort = turnController
    }

    let turnAcceptedByServer = false
    try {
      const uploaded: TideAttachment[] = [...(options.attachments ?? [])]
      if (files.length > 0 && this.transport.uploadFile) {
        for (const file of files) {
          if (turnController?.signal.aborted) return
          const att = await this.transport.uploadFile(file, turnController?.signal)
          uploaded.push(att)
        }
      }
      if (turnController?.signal.aborted) return

      const { skills } = extractSkillsFromMessage(trimmed)
      const explicitSkill = options.skill ?? skills[0]
      const mergedSkills = [
        ...(options.focus?.skills ?? []),
        ...skills.filter((skill) => !(options.focus?.skills ?? []).includes(skill)),
      ]
      const focus: TideFocus | undefined =
        options.focus || mergedSkills.length > 0
          ? {
              ...options.focus,
              skills: mergedSkills.length > 0 ? mergedSkills : undefined,
            }
          : undefined

      const mergedContext =
        this.defaultContext || options.context
          ? { ...this.defaultContext, ...options.context }
          : undefined

      const conversationId = this.state.conversationId
      const effectiveMidTurnMode =
        options.midTurnMode ?? (wasRunning && conversationId ? 'queue' : undefined)
      const isQueuedFollowUp = Boolean(
        wasRunning && conversationId && effectiveMidTurnMode === 'queue',
      )
      const displayMessageText =
        trimmed || uploaded.map((item) => item.name).join(', ') || 'Attachment'

      if (isQueuedFollowUp) {
        const nextEntry: TideQueueItem = {
          id: clientMessageId,
          client_message_id: clientMessageId,
          message: displayMessageText,
          position: this.state.queue.length + 1,
          status: 'queued',
          inject: false,
          attachment_count: uploaded.length > 0 ? uploaded.length : undefined,
          created_at: new Date().toISOString(),
        }
        this.pendingOptimisticQueue.set(clientMessageId, nextEntry)
        this.setState({
          ...this.state,
          agent,
          model,
          mode,
          workdir,
          queue: [...this.state.queue, nextEntry],
        })
      } else {
        this.setState(
          appendOptimisticUserMessage(
            { ...this.state, agent, model, mode, workdir },
            displayMessageText,
            uploaded,
            clientMessageId,
          ),
        )
      }

      const agentsFlag = this.includeSubagents ? ('all' as const) : ('' as const)

      if (!conversationId) {
        this.reloadTicket += 1
        const createInput: TideCreateConversationInput = {
          agent,
          model,
          title: options.title,
          workdir,
          mode,
          skill: explicitSkill,
          message: trimmed,
          client_message_id: clientMessageId,
          client: this.buildClientInfo(),
          context: mergedContext,
          focus,
          attachments: uploaded,
          agents: agentsFlag,
        }
        if (this.transport.streamCreateConversation && turnController) {
          try {
            await this.transport.streamCreateConversation(
              createInput,
              (envelope) => {
                turnAcceptedByServer = true
                this.ingestEnvelope(envelope)
              },
              turnController.signal,
            )
          } finally {
            if (this.streamAbort === turnController) this.streamAbort = null
          }
          await this.reconcileAfterStreamEnd(
            this.state.conversationId,
            turnController.signal.aborted,
            turnController.signal,
          )
        } else {
          const created = await this.transport.createConversation(
            createInput,
            turnController?.signal,
          )
          turnAcceptedByServer = true
          if (turnController?.signal.aborted) return
          this.setState(applyConversationMetadata(this.state, created))
          await this.follow(created.id, 'settled')
        }
      } else {
        const postInput: TidePostMessageInput = {
          content: trimmed,
          mode,
          skill: explicitSkill,
          mid_turn_mode: effectiveMidTurnMode,
          supersede_approvals:
            options.supersedeApprovals ?? (wasWaitingApproval || wasInterrupted),
          client_message_id: clientMessageId,
          client: this.buildClientInfo(),
          context: mergedContext,
          focus,
          attachments: uploaded,
          agents: agentsFlag,
        }
        if (!wasRunning && this.transport.streamMessage && turnController) {
          try {
            await this.transport.streamMessage(
              conversationId,
              postInput,
              (envelope) => {
                turnAcceptedByServer = true
                this.ingestEnvelope(envelope)
              },
              turnController.signal,
            )
          } finally {
            if (this.streamAbort === turnController) this.streamAbort = null
          }
          await this.reconcileAfterStreamEnd(
            this.state.conversationId,
            turnController.signal.aborted,
            turnController.signal,
          )
        } else {
          try {
            await this.transport.postMessage(
              conversationId,
              postInput,
              turnController?.signal,
            )
          } finally {
            this.pendingOptimisticQueue.delete(clientMessageId)
          }
          turnAcceptedByServer = true
          if (turnController?.signal.aborted) return
          if (!wasRunning) {
            await this.follow(conversationId, 'settled')
          }
        }
      }

      if (!wasRunning && !turnController?.signal.aborted && this.state.queue.length > 0 && this.state.conversationId) {
        await this.follow(this.state.conversationId, 'settled')
      }

      if (turnController?.signal.aborted) return

      if (this.state.conversationId) {
        const activeId = this.state.conversationId
        if (!wasRunning && !this.streamAbort) {
          await this.reconcileAfterStreamEnd(activeId, false, turnController?.signal)
        }
        void this.refreshContext(activeId)
      }
      void this.loadConversations()
    } catch (error) {
      if (
        turnController?.signal.aborted ||
        (error as { name?: string } | null)?.name === 'AbortError'
      ) {
        return
      }
      const activeId = this.state.conversationId
      if (activeId && isTransientNetworkError(error)) {
        const recovered = await this.recoverActiveTurnStream(
          activeId,
          turnController?.signal,
          !turnAcceptedByServer,
        )
        if (recovered || turnController?.signal.aborted) {
          return
        }
      }
      const message = error instanceof Error ? error.message : 'Unable to reach TideRT runtime'
      this.setState({
        ...this.state,
        status: 'error',
        activeTurnHasTodos: false,
        activeRetry: null,
        error: {
          code: 'transport_error',
          message,
          retryable: true,
          at: new Date().toISOString(),
        },
      })
    } finally {
      if (turnController && this.streamAbort === turnController) {
        this.streamAbort = null
      }
    }
  }

  async retryLastMessage(): Promise<void> {
    if (this.pendingCancelPromise) {
      await this.pendingCancelPromise
    }
    let prompt = this.lastSubmittedPrompt
    if (!prompt) {
      const lastUser = [...this.state.timeline]
        .reverse()
        .find(
          (entry): entry is Extract<(typeof this.state.timeline)[number], { kind: 'user_message' }> =>
            entry.kind === 'user_message',
        )
      if (!lastUser) return
      prompt = {
        text: lastUser.content,
        options:
          lastUser.attachments && lastUser.attachments.length > 0
            ? { attachments: lastUser.attachments }
            : undefined,
      }
    }
    this.setState(pruneEmptyAbortedTailTurn(this.state, prompt.text))
    await this.sendMessage(prompt.text, {
      ...prompt.options,
      supersedeApprovals: true,
    })
  }

  async follow(conversationId?: string, until: 'settled' | 'now' | '' = 'settled'): Promise<void> {
    const targetId = conversationId ?? this.state.conversationId
    if (!targetId) return

    this.disconnect()
    const controller = new AbortController()
    this.streamAbort = controller

    try {
      let delayMs = 1200
      const maxAttempts = until === 'settled' ? 8 : 2
      for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
        try {
          await this.transport.followEvents({
            conversationId: targetId,
            since: this.state.lastSeq,
            until,
            agents: this.includeSubagents ? 'all' : '',
            signal: controller.signal,
            onOpen: () => this.markDaemonConnectionHealthy(),
            onEnvelope: this.ingestEnvelope,
          })
          this.markDaemonConnectionHealthy()
          return
        } catch (err) {
          if (
            controller.signal.aborted ||
            (err as { name?: string } | null)?.name === 'AbortError'
          ) {
            return
          }
          if (!isTransientNetworkError(err) || attempt === maxAttempts) {
            throw err
          }
          this.markDaemonReconnecting(attempt, delayMs, maxAttempts)
          await this.waitInterruptible(delayMs, controller.signal)
          if (controller.signal.aborted) return
          delayMs = Math.min(8000, Math.round(delayMs * 1.55))
        }
      }
    } catch (error) {
      if (
        controller.signal.aborted ||
        (error as { name?: string } | null)?.name === 'AbortError'
      ) {
        return
      }
      const message = error instanceof Error ? error.message : 'Event stream interrupted'
      this.setState({
        ...this.state,
        status: 'error',
        activeRetry: null,
        error: {
          code: 'stream_error',
          message,
          retryable: true,
          at: new Date().toISOString(),
        },
      })
    } finally {
      if (this.streamAbort === controller) {
        this.streamAbort = null
      }
    }
  }

  async reload(conversationId?: string): Promise<void> {
    const targetId = conversationId ?? this.state.conversationId
    if (!targetId) return

    const ticket = ++this.reloadTicket
    this.disconnect()
    this.handledClientApprovals.clear()
    const loadController = new AbortController()
    this.reloadAbort = loadController

    if (this.transport.getConversation && this.transport.listRichMessages) {
      try {
        const [conv, rich] = await Promise.all([
          this.transport.getConversation(targetId, loadController.signal),
          this.transport.listRichMessages(targetId, loadController.signal),
        ])
        if (ticket !== this.reloadTicket || loadController.signal.aborted) return
        this.markDaemonConnectionHealthy()
        this.setState(hydrateTideStateFromParts(this.state, conv, rich.data ?? [], rich.last_seq))
        if (
          this.state.usage.inputTokens === 0 &&
          this.state.usage.outputTokens === 0 &&
          this.state.timeline.some((entry) => entry.kind === 'assistant_message')
        ) {
          void this.backfillUsageFromJournal(targetId)
        }
        void this.refreshWorkspaceFiles(targetId)
        void this.refreshContext(targetId)
        void this.loadPins(targetId)
        void this.refreshBackgroundTasks(targetId)
        if (this.state.status === 'running') {
          await this.follow(targetId, 'settled')
        }
        return
      } catch (err) {
        if (ticket !== this.reloadTicket || loadController.signal.aborted) return
        if (isNotFoundError(err)) {
          this.reset()
          return
        }
        if (isTransientNetworkError(err)) {
          this.markDaemonReconnecting(1, 2000)
          return
        }
        // Fall back to SSE journal replay when parts endpoint is unavailable
      } finally {
        if (this.reloadAbort === loadController) {
          this.reloadAbort = null
        }
      }
    }

    if (ticket !== this.reloadTicket) return

    let nextUnread = this.state.unreadConversations
    if (nextUnread[targetId]) {
      nextUnread = { ...nextUnread }
      delete nextUnread[targetId]
    }

    this.setState({
      ...createInitialTideState(this.state.agent, this.state.model),
      connectionStatus: this.state.connectionStatus,
      activeRetry:
        this.state.activeRetry?.source === 'daemon' ? this.state.activeRetry : null,
      agentInfo: this.state.agentInfo,
      agentInterface: this.state.agentInterface,
      me: this.state.me,
      userSkills: this.state.userSkills,
      conversations: this.state.conversations,
      conversationsNextCursor: this.state.conversationsNextCursor,
      conversationsLoadingMore: this.state.conversationsLoadingMore,
      unreadConversations: nextUnread,
      workspaceFiles: this.state.workspaceFiles,
      workspaceGit: this.state.workspaceGit,
      mode: this.state.mode ?? this.state.agentInterface?.default_mode,
      workdir: this.state.workdir,
      conversationId: targetId,
    })

    await this.follow(targetId, 'now')
    if (this.state.status === 'running') {
      await this.follow(targetId, 'settled')
    }
  }

  private async backfillUsageFromJournal(conversationId: string): Promise<void> {
    let inputTokens = 0
    let outputTokens = 0
    let reasoningTokens = 0
    let cacheReadTokens = 0
    let llmCalls = 0
    const samples: Array<{
      seq: number
      inputTokens: number
      outputTokens: number
      reasoningTokens: number
      cacheReadTokens: number
    }> = []

    try {
      await this.transport.followEvents({
        conversationId,
        since: 0,
        until: 'now',
        agents: '',
        onEnvelope: (env) => {
          if (env.event.type !== 'usage.updated') return
          const inp = env.event.input_tokens ?? 0
          const out = env.event.output_tokens ?? 0
          const reas = env.event.reasoning_tokens ?? 0
          const cache = env.event.cache_read_tokens ?? 0
          if (inp > 0 || out > 0 || reas > 0 || cache > 0) {
            inputTokens += inp
            outputTokens += out
            reasoningTokens += reas
            cacheReadTokens += cache
            llmCalls += 1
            if (typeof env.event.seq === 'number') {
              samples.push({
                seq: env.event.seq,
                inputTokens: inp,
                outputTokens: out,
                reasoningTokens: reas,
                cacheReadTokens: cache,
              })
            }
          }
        },
      })
    } catch {
      return
    }

    if (
      this.state.conversationId !== conversationId ||
      (inputTokens === 0 && outputTokens === 0 && llmCalls === 0)
    ) {
      return
    }

    const userSeqs = this.state.timeline
      .filter(
        (item): item is Extract<typeof item, { kind: 'user_message' }> =>
          item.kind === 'user_message',
      )
      .map((item) => item.seq ?? 0)

    let userCursor = 0
    const nextTimeline = this.state.timeline.map((item) => {
      if (item.kind !== 'user_message') return item
      const currentIdx = userCursor
      userCursor += 1
      if (item.turnUsage) return item
      const startSeq = item.seq ?? 0
      const nextSeq = userSeqs[currentIdx + 1] ?? Number.MAX_SAFE_INTEGER
      if (startSeq <= 0) return item
      let tIn = 0
      let tOut = 0
      let tReas = 0
      let tCache = 0
      let tCalls = 0
      for (const s of samples) {
        if (s.seq >= startSeq && s.seq < nextSeq) {
          tIn += s.inputTokens
          tOut += s.outputTokens
          tReas += s.reasoningTokens
          tCache += s.cacheReadTokens
          tCalls += 1
        }
      }
      if (tCalls === 0) return item
      return {
        ...item,
        turnUsage: {
          inputTokens: tIn,
          outputTokens: tOut,
          reasoningTokens: tReas,
          cacheReadTokens: tCache,
          llmCalls: tCalls,
        },
      }
    })

    this.setState({
      ...this.state,
      timeline: nextTimeline,
      usage: {
        inputTokens: Math.max(this.state.usage.inputTokens, inputTokens),
        outputTokens: Math.max(this.state.usage.outputTokens, outputTokens),
        reasoningTokens: Math.max(this.state.usage.reasoningTokens, reasoningTokens),
        cacheReadTokens: Math.max(this.state.usage.cacheReadTokens, cacheReadTokens),
        llmCalls: Math.max(this.state.usage.llmCalls, llmCalls),
      },
    })
  }

  async decideApproval(
    approvalId: string,
    input: TideApprovalDecisionInput,
  ): Promise<void> {
    const conversationId = this.state.conversationId
    if (!conversationId) return

    if (this.transport.streamApproval) {
      this.disconnect()
      const controller = new AbortController()
      this.streamAbort = controller
      try {
        await this.transport.streamApproval(
          conversationId,
          approvalId,
          input,
          this.ingestEnvelope,
          controller.signal,
        )
      } catch (err) {
        if (!controller.signal.aborted && isTransientNetworkError(err)) {
          const recovered = await this.recoverActiveTurnStream(
            conversationId,
            controller.signal,
          )
          if (recovered) return
        }
        throw err
      } finally {
        if (this.streamAbort === controller) this.streamAbort = null
      }
      await this.reconcileAfterStreamEnd(
        conversationId,
        controller.signal.aborted,
        controller.signal,
      )
      if (!controller.signal.aborted) {
        void this.refreshContext(conversationId)
        void this.loadConversations()
      }
      return
    }

    await this.transport.decideApproval(conversationId, approvalId, input)
    await this.follow(conversationId, 'settled')
    if (this.transport.getConversation) {
      void this.transport
        .getConversation(conversationId)
        .then((conv) => {
          this.setState(applyConversationMetadata(this.state, conv))
        })
        .catch(() => {})
    }
    void this.refreshContext(conversationId)
    void this.loadConversations()
  }

  approve = async (approvalId: string, reason?: string): Promise<void> => {
    await this.decideApproval(approvalId, { decision: 'approve', reason })
  }

  approveAlways = async (approvalId: string, reason?: string): Promise<void> => {
    await this.decideApproval(approvalId, { decision: 'approve_always', reason })
  }

  deny = async (approvalId: string, reason?: string): Promise<void> => {
    await this.decideApproval(approvalId, { decision: 'deny', reason })
  }

  answerQuestion = async (approvalId: string, answer: string): Promise<void> => {
    await this.decideApproval(approvalId, { answer })
  }

  skipQuestion = async (approvalId: string): Promise<void> => {
    await this.decideApproval(approvalId, { decision: 'deny' })
  }

  approvePlan = async (
    approvalId: string,
    options?: { editedContent?: string; targetMode?: string },
  ): Promise<void> => {
    if (options?.targetMode) {
      this.setState({ ...this.state, mode: options.targetMode })
    }
    await this.decideApproval(approvalId, {
      decision: 'approve',
      ...(options?.editedContent !== undefined
        ? { answer: options.editedContent }
        : {}),
      ...(options?.targetMode ? { mode: options.targetMode } : {}),
    })
  }

  requestPlanChanges = async (
    approvalId: string,
    feedback: string,
  ): Promise<void> => {
    await this.decideApproval(approvalId, {
      decision: 'deny',
      reason: feedback.trim() || 'Changes requested by user',
    })
  }

  cancelModeSwitch = async (approvalId: string): Promise<void> => {
    const conversationId = this.state.conversationId
    if (!conversationId) return
    try {
      await this.transport.decideApproval(conversationId, approvalId, {
        decision: 'deny',
        reason: 'Mode switch cancelled by user',
      })
      if (!this.streamAbort) {
        await this.follow(conversationId, 'settled')
      }
    } catch {
      // Ignore transient failure when cancelling mode switch
    }
  }

  cancel = async (targetConversationId?: string): Promise<void> => {
    const isCurrent =
      !targetConversationId || targetConversationId === this.state.conversationId
    const id = targetConversationId ?? this.state.conversationId

    if (isCurrent) {
      this.disconnect()
      if (
        this.state.status === 'running' ||
        this.state.status === 'waiting_approval' ||
        this.state.streamingMessageId ||
        this.state.activeReasoningId
      ) {
        this.setState(settleInterruptedTurn(this.state))
      }
    }

    if (!id) return

    const cancelRequest = this.transport
      .cancel(id)
      .then((conv) => {
        if (
          conv &&
          typeof conv.last_seq === 'number' &&
          this.state.conversationId === id
        ) {
          this.setState({
            ...this.state,
            lastSeq: Math.max(this.state.lastSeq, conv.last_seq),
          })
        }
      })
      .catch(() => {})
      .finally(() => {
        if (this.pendingCancelPromise === cancelRequest) {
          this.pendingCancelPromise = null
        }
      })
    if (isCurrent) {
      this.pendingCancelPromise = cancelRequest
    }
    await cancelRequest
  }

  refreshContext = async (
    conversationId?: string,
  ): Promise<TideContextInspectResponse | null> => {
    const id = conversationId ?? this.state.conversationId
    if (!id || !this.transport.getContext) return null
    const existing = this.contextRefreshInFlight.get(id)
    if (existing) return existing

    const request = (async (): Promise<TideContextInspectResponse | null> => {
      try {
        const res = await this.transport.getContext!(id)
        if (id === this.state.conversationId) {
          const prev = this.state.contextWindow
          const windowTokens =
            res.window && res.window > 0
              ? res.window
              : res.limit && res.limit > 0
                ? res.limit
                : prev?.max_tokens
          const limitTokens =
            res.limit && res.limit > 0 ? res.limit : prev?.limit
          const denom = limitTokens && limitTokens > 0 ? limitTokens : windowTokens
          const windowKnown = res.window_known ?? prev?.window_known
          const ratio =
            windowKnown !== false && typeof res.pressure === 'number' && res.pressure > 0
              ? res.pressure
              : windowKnown !== false && denom && denom > 0
                ? Math.round((res.tokens / denom) * 10000) / 10000
                : prev?.ratio

          this.setState({
            ...this.state,
            contextWindow: {
              used_tokens: res.tokens > 0 ? res.tokens : (prev?.used_tokens ?? 0),
              max_tokens: windowKnown === false ? undefined : windowTokens,
              limit: windowKnown === false ? undefined : limitTokens,
              available:
                windowKnown !== false ? (res.available ?? prev?.available) : undefined,
              ratio: windowKnown === false ? undefined : ratio,
              compact_at: res.compact_at ?? prev?.compact_at,
              window_known: windowKnown,
              compactions: res.compactions ?? prev?.compactions ?? 0,
              compacting: prev?.compacting,
              cutoff_seq: res.cutoff_seq ?? prev?.cutoff_seq,
              summary: res.summary ?? prev?.summary,
              breakdown: res.breakdown ?? prev?.breakdown ?? null,
            },
          })
        }
        return res
      } catch {
        return null
      } finally {
        this.contextRefreshInFlight.delete(id)
      }
    })()

    this.contextRefreshInFlight.set(id, request)
    return request
  }

  compact = async (): Promise<void> => {
    const id = this.state.conversationId
    if (!id || !this.transport.compactConversation) return

    const startedIso = new Date().toISOString()
    const manualStepId = `compaction-manual-${String(Date.now())}`
    const prevWindow = this.state.contextWindow
    const tokensBefore = prevWindow?.used_tokens
    const alreadyRunning = this.state.timeline.some(
      (entry) => entry.kind === 'compaction' && entry.status === 'running',
    )

    if (!alreadyRunning) {
      this.setState({
        ...this.state,
        contextWindow: {
          used_tokens: tokensBefore ?? 0,
          compactions: prevWindow?.compactions ?? 0,
          ...prevWindow,
          compacting: true,
        },
        timeline: [
          ...this.state.timeline,
          {
            id: manualStepId,
            kind: 'compaction',
            status: 'running',
            at: startedIso,
            tokensBefore,
          },
        ],
      })
    }

    try {
      await this.transport.compactConversation(id)
      const endedIso = new Date().toISOString()
      let nextState = this.state
      if (this.transport.getConversation) {
        const conv = await this.transport.getConversation(id)
        nextState = applyConversationMetadata(nextState, conv)
      }
      const afterUsed = nextState.contextWindow?.used_tokens
      const afterCutoff = nextState.contextWindow?.cutoff_seq
      const afterSummary = nextState.contextWindow?.summary
      const computedFreed =
        tokensBefore && afterUsed && tokensBefore > afterUsed
          ? tokensBefore - afterUsed
          : undefined
      nextState = {
        ...nextState,
        contextWindow: nextState.contextWindow
          ? { ...nextState.contextWindow, compacting: false }
          : nextState.contextWindow,
        timeline: nextState.timeline.map((entry) =>
          entry.id === manualStepId &&
          entry.kind === 'compaction' &&
          entry.status === 'running'
            ? {
                ...entry,
                status: 'completed',
                endedAt: endedIso,
                cutoffSeq: afterCutoff ?? entry.cutoffSeq,
                tokensAfter: afterUsed,
                tokensFreed: computedFreed,
                summary: afterSummary ?? entry.summary,
              }
            : entry,
        ),
      }
      this.setState(nextState)
      void this.refreshContext(id)
    } catch (err) {
      this.setState({
        ...this.state,
        contextWindow: this.state.contextWindow
          ? { ...this.state.contextWindow, compacting: false }
          : this.state.contextWindow,
        timeline: this.state.timeline.filter((entry) => entry.id !== manualStepId),
      })
      throw err
    }
  }

  fork = async (options?: {
    beforeSeq?: number
    title?: string
    conversationId?: string
  }): Promise<string | null> => {
    const id = options?.conversationId ?? this.state.conversationId
    if (!id || !this.transport.forkConversation) return null
    const forked = await this.transport.forkConversation(id, {
      before_seq: options?.beforeSeq,
      title: options?.title,
    })
    await this.reload(forked.id)
    void this.loadConversations(this.lastConversationsQuery)
    return forked.id
  }

  /**
   * Branches the active conversation right before `beforeSeq` via `POST /v1/conversations/{id}/fork`
   * and immediately sends the edited user prompt on the forked timeline.
   */
  editUserMessage = async (
    beforeSeq: number,
    nextContent: string,
    options?: TideSendMessageOptions,
  ): Promise<string | null> => {
    const trimmed = nextContent.trim()
    const id = this.state.conversationId
    if (!id || !trimmed || beforeSeq <= 0 || !this.transport.forkConversation) {
      return null
    }
    const preservedTitle = this.state.title.trim() || undefined
    const forked = await this.transport.forkConversation(id, {
      before_seq: beforeSeq,
      title: preservedTitle,
    })
    await this.reload(forked.id)
    void this.loadConversations(this.lastConversationsQuery)
    await this.sendMessage(trimmed, options)
    return forked.id
  }

  exportConversation = async (
    format: 'markdown' | 'json' = 'markdown',
    targetConversationId?: string,
  ): Promise<string> => {
    const id = targetConversationId ?? this.state.conversationId
    if (!id || !this.transport.exportConversation) return ''
    return this.transport.exportConversation(id, format)
  }

  private ingestGlobalEnvelope = (envelope: TideSSEEnvelope) => {
    const next = reduceGlobalTideEnvelope(this.state, envelope)
    if (next !== this.state) {
      this.setState(next)
    }

    const raw = envelope.event as unknown as Record<string, unknown>
    const convId = typeof raw.conversation === 'string' ? raw.conversation : undefined
    const parentId = typeof raw.parent === 'string' ? raw.parent : undefined
    if (
      convId &&
      !parentId &&
      !convId.startsWith('sub_') &&
      convId === this.state.conversationId &&
      !this.streamAbort &&
      !this.reloadAbort
    ) {
      const ev = envelope.event
      if (ev.type === 'turn.started' || ev.type === 'approval.resolved') {
        void this.follow(convId, 'settled')
      } else if (
        (ev.type === 'turn.ended' ||
          ev.type === 'error' ||
          (ev.type === 'approval.requested' && ev.kind !== 'mode_switch')) &&
        (this.state.status === 'running' ||
          (typeof ev.seq === 'number' && ev.seq > this.state.lastSeq))
      ) {
        void this.reload(convId)
      }
    }
  }

  private stopGlobalEventWatcher() {
    this.globalStreamAbort?.abort()
    this.globalStreamAbort = null
    if (this.globalPollTimer) {
      clearInterval(this.globalPollTimer)
      this.globalPollTimer = null
    }
    if (this.removeNetworkListeners) {
      this.removeNetworkListeners()
      this.removeNetworkListeners = null
    }
  }

  private restartGlobalEventWatcher() {
    this.stopGlobalEventWatcher()
    if (this.globalWatchCount <= 0) return

    if (typeof window !== 'undefined' && this.transport.mode === 'http') {
      const onOffline = () => {
        this.markDaemonReconnecting(1, 2000, undefined, true)
      }
      const onOnline = () => {
        this.wakeReconnectWaiters()
        void this.loadAgentInterface()
        void this.loadConversations(this.lastConversationsQuery)
      }
      window.addEventListener('offline', onOffline)
      window.addEventListener('online', onOnline)
      this.removeNetworkListeners = () => {
        window.removeEventListener('offline', onOffline)
        window.removeEventListener('online', onOnline)
      }
      if (isBrowserOffline()) {
        this.markDaemonReconnecting(1, 2000)
      }
    }

    const controller = new AbortController()
    this.globalStreamAbort = controller

    if (this.transport.followGlobalEvents) {
      const followFn = this.transport.followGlobalEvents
      void (async () => {
        let backoffMs = 1200
        let attempt = 0
        let wasDisconnected = false
        while (!controller.signal.aborted && this.globalWatchCount > 0) {
          try {
            await followFn({
              agent: this.state.agent || undefined,
              deltas: false,
              signal: controller.signal,
              onOpen: () => {
                backoffMs = 1200
                attempt = 0
                this.markDaemonConnectionHealthy()
                if (wasDisconnected) {
                  wasDisconnected = false
                  void this.loadAgentInterface()
                  void this.loadConversations(this.lastConversationsQuery)
                  if (
                    this.state.conversationId &&
                    !this.streamAbort &&
                    !this.reloadAbort
                  ) {
                    void this.reload(this.state.conversationId)
                  }
                }
              },
              onEnvelope: this.ingestGlobalEnvelope,
            })
            if (controller.signal.aborted || this.globalWatchCount <= 0) break
            // Stream closed cleanly without abort (e.g. daemon restart / proxy idle cut)
            attempt += 1
            wasDisconnected = true
            this.markDaemonReconnecting(attempt, backoffMs)
          } catch (err) {
            if (controller.signal.aborted || this.globalWatchCount <= 0) break
            if (isTransientNetworkError(err)) {
              attempt += 1
              wasDisconnected = true
              this.markDaemonReconnecting(attempt, backoffMs)
            }
          }
          if (controller.signal.aborted || this.globalWatchCount <= 0) break
          await this.waitInterruptible(backoffMs, controller.signal)
          backoffMs = Math.min(10_000, Math.round(backoffMs * 1.55))
        }
      })()
    }

    this.globalPollTimer = setInterval(() => {
      const hasBackgroundActive = this.state.conversations.some(
        (item) => item.id !== this.state.conversationId && item.status === 'running',
      )
      if (hasBackgroundActive) {
        void this.loadConversations()
      }
    }, 3000)
  }

  /**
   * Subscribes to `GET /v1/events` so `state.conversations` reflects live running spinners,
   * approval pauses, and auto-titles across background sessions. Reference-counted.
   */
  watchGlobalEvents = (): (() => void) => {
    this.globalWatchCount += 1
    if (this.globalWatchCount === 1) {
      this.restartGlobalEventWatcher()
    }
    return () => {
      this.globalWatchCount = Math.max(0, this.globalWatchCount - 1)
      if (this.globalWatchCount === 0) {
        this.stopGlobalEventWatcher()
      }
    }
  }

  loadConversations = async (q?: string): Promise<TideConversationListItem[]> => {
    if (!this.transport.listConversations) return []
    this.lastConversationsQuery = q
    try {
      const res = await this.transport.listConversations({
        agent: this.state.agent || undefined,
        q,
        limit: 50,
      })
      const existingById = new Map(this.state.conversations.map((item) => [item.id, item]))
      let nextUnread = this.state.unreadConversations
      let unreadMutated = false
      const ensureMutableUnread = () => {
        if (!unreadMutated) {
          nextUnread = { ...nextUnread }
          unreadMutated = true
        }
      }

      const merged = res.data.map((item) => {
        const prev = existingById.get(item.id)
        const title = item.title && item.title.trim() ? item.title : (prev?.title ?? item.title)
        const isCurrentActive = item.id === this.state.conversationId
        const hasLiveLocalStream = Boolean(this.streamAbort)
        const status =
          isCurrentActive && hasLiveLocalStream
            ? this.state.status === 'running'
              ? ('running' as const)
              : this.state.status === 'waiting_approval'
                ? ('waiting_approval' as const)
                : (item.status ?? prev?.status ?? ('idle' as const))
            : (item.status ?? prev?.status)

        if (isCurrentActive && !this.streamAbort && !this.reloadAbort && item.status) {
          if (item.status === 'running' && this.state.status !== 'running') {
            void this.follow(item.id, 'settled')
          } else if (item.status !== 'running' && this.state.status === 'running') {
            void this.reload(item.id)
          }
        }

        if (!isCurrentActive && prev?.status === 'running' && status !== 'running') {
          if (!nextUnread[item.id]) {
            ensureMutableUnread()
            nextUnread[item.id] = true
          }
        } else if (!isCurrentActive && status === 'running' && nextUnread[item.id]) {
          ensureMutableUnread()
          delete nextUnread[item.id]
        }

        return {
          ...item,
          title,
          ...(status ? { status } : {}),
        }
      })

      if (!q && !res.next_cursor) {
        const knownIds = new Set(merged.map((item) => item.id))
        for (const unreadId of Object.keys(nextUnread)) {
          if (!knownIds.has(unreadId)) {
            ensureMutableUnread()
            delete nextUnread[unreadId]
          }
        }
      }

      this.setState({
        ...this.state,
        conversations: merged,
        conversationsNextCursor: res.next_cursor ?? null,
        conversationsLoadingMore: false,
        unreadConversations: nextUnread,
      })
      if (this.transport.mode === 'http' && !q) {
        savePersistedBootCache(this.state.agent, { conversations: merged })
      }
      return merged
    } catch {
      return []
    }
  }

  loadMoreConversations = async (): Promise<TideConversationListItem[]> => {
    if (
      !this.transport.listConversations ||
      !this.state.conversationsNextCursor ||
      this.state.conversationsLoadingMore
    ) {
      return this.state.conversations
    }
    const cursor = this.state.conversationsNextCursor
    const q = this.lastConversationsQuery
    this.setState({ ...this.state, conversationsLoadingMore: true })
    try {
      const res = await this.transport.listConversations({
        agent: this.state.agent || undefined,
        q,
        limit: 50,
        cursor,
      })
      const seen = new Set(this.state.conversations.map((item) => item.id))
      const appended = [...this.state.conversations]
      for (const item of res.data) {
        if (!seen.has(item.id)) {
          seen.add(item.id)
          appended.push(item)
        }
      }
      this.setState({
        ...this.state,
        conversations: appended,
        conversationsNextCursor: res.next_cursor ?? null,
        conversationsLoadingMore: false,
      })
      return appended
    } catch {
      this.setState({ ...this.state, conversationsLoadingMore: false })
      return this.state.conversations
    }
  }

  markConversationRead = (conversationId: string): void => {
    if (!conversationId || !this.state.unreadConversations[conversationId]) return
    const nextUnread = { ...this.state.unreadConversations }
    delete nextUnread[conversationId]
    this.setState({ ...this.state, unreadConversations: nextUnread })
  }

  markConversationUnread = (conversationId: string): void => {
    if (!conversationId || this.state.unreadConversations[conversationId]) return
    this.setState({
      ...this.state,
      unreadConversations: {
        ...this.state.unreadConversations,
        [conversationId]: true,
      },
    })
  }

  selectConversation = async (conversationId: string): Promise<void> => {
    this.markConversationRead(conversationId)
    await this.reload(conversationId)
  }

  deleteConversation = async (conversationId: string): Promise<void> => {
    if (!this.transport.deleteConversation) return
    await this.transport.deleteConversation(conversationId)
    const remaining = this.state.conversations.filter((item) => item.id !== conversationId)
    let nextUnread = this.state.unreadConversations
    if (nextUnread[conversationId]) {
      nextUnread = { ...nextUnread }
      delete nextUnread[conversationId]
    }
    if (this.state.conversationId === conversationId) {
      this.reset()
    }
    this.setState({
      ...this.state,
      conversations: remaining,
      unreadConversations: nextUnread,
    })
  }

  inspectLocalWorkspace = async (
    workdir?: string,
  ): Promise<TideWorkspaceInspectResponse | null> => {
    if (!this.canInspectLocalWorkdir() || !this.transport.inspectLocalWorkspace) {
      return null
    }
    try {
      const target = workdir ?? this.state.workdir
      const res = await this.transport.inspectLocalWorkspace(target)
      if (target && target === this.state.workdir) {
        this.setState({
          ...this.state,
          workspaceGit: res.git ?? { is_repo: false },
        })
      }
      return res
    } catch {
      return null
    }
  }

  initLocalGitRepo = async (workdir?: string): Promise<TideGitInfo | null> => {
    if (!this.canInspectLocalWorkdir() || !this.transport.initLocalWorkspaceGit) {
      return null
    }
    const target = (workdir ?? this.state.workdir ?? '').trim()
    if (!target) return null
    const res = await this.transport.initLocalWorkspaceGit(target)
    const git = res.git ?? { is_repo: true, branch: 'main', root: res.workdir || target }
    if (this.state.workdir === target || this.state.workdir === res.workdir) {
      this.setState({
        ...this.state,
        workspaceGit: git,
        workspaceVersion: this.state.workspaceVersion + 1,
      })
    }
    return git
  }

  refreshWorkspaceFiles = async (
    conversationId?: string,
    q?: string,
  ): Promise<TideWorkspaceFileEntry[]> => {
    const id = conversationId ?? this.state.conversationId
    if (id && this.transport.listWorkspaceFiles) {
      try {
        const files = await this.transport.listWorkspaceFiles(id, q)
        if (id === this.state.conversationId) {
          this.setState({ ...this.state, workspaceFiles: files })
          if (!this.state.workspaceGit && this.state.workdir && this.canInspectLocalWorkdir()) {
            void this.inspectLocalWorkspace(this.state.workdir)
          }
        }
        return files
      } catch {
        return []
      }
    }

    const wd = this.state.workdir
    if (!id && wd && this.canInspectLocalWorkdir() && this.transport.listLocalWorkspaceFiles) {
      try {
        const res = await this.transport.listLocalWorkspaceFiles(wd, q)
        if (!this.state.conversationId && this.state.workdir === wd) {
          this.setState({
            ...this.state,
            workspaceFiles: res.files,
            workspaceGit: res.git ?? { is_repo: false },
          })
        }
        return res.files
      } catch {
        return []
      }
    }

    return []
  }

  readWorkspaceFile = async (
    path: string,
  ): Promise<{ path: string; content: string; size?: number } | null> => {
    const id = this.state.conversationId
    if (id && this.transport.readWorkspaceFile) {
      return this.transport.readWorkspaceFile(id, path)
    }
    const wd = this.state.workdir
    if (!id && wd && this.canInspectLocalWorkdir() && this.transport.readLocalWorkspaceFile) {
      return this.transport.readLocalWorkspaceFile(wd, path)
    }
    return null
  }

  writeWorkspaceFile = async (path: string, content: string): Promise<void> => {
    const id = this.state.conversationId
    if (!id || !this.transport.writeWorkspaceFile) return
    await this.transport.writeWorkspaceFile(id, path, content)
    this.setState({ ...this.state, workspaceVersion: this.state.workspaceVersion + 1 })
    await this.refreshWorkspaceFiles(id)
  }

  getWorkspaceDiff = async (
    signal?: AbortSignal,
  ): Promise<{ files: TideWorkspaceDiffFile[]; diff?: string }> => {
    const id = this.state.conversationId
    if (!id || !this.transport.getWorkspaceDiff) return { files: [] }
    return this.transport.getWorkspaceDiff(id, signal)
  }

  reviewWorkspaceFiles = async (
    action: TideWorkspaceReviewAction,
    paths?: string[],
    options?: { message?: string; revision?: number },
  ): Promise<void> => {
    const id = this.state.conversationId
    if (!id || !this.transport.reviewWorkspaceFiles) return
    await this.transport.reviewWorkspaceFiles(id, action, paths, options)
    const nextChanged = { ...this.state.changedFiles }
    if (action === 'approve' || action === 'reject' || action === 'commit') {
      if (!paths || paths.length === 0) {
        for (const key of Object.keys(nextChanged)) delete nextChanged[key]
      } else {
        for (const p of paths) delete nextChanged[p]
      }
    }
    this.setState({
      ...this.state,
      changedFiles: nextChanged,
      workspaceVersion: this.state.workspaceVersion + 1,
    })
    await this.refreshWorkspaceFiles(id)
  }

  createWorkspaceFile = async (path: string, content = ''): Promise<void> => {
    await this.writeWorkspaceFile(path, content)
  }

  createWorkspaceFolder = async (path: string): Promise<void> => {
    const id = this.state.conversationId
    if (!id || !this.transport.workspaceFileOp) return
    await this.transport.workspaceFileOp(id, { op: 'mkdir', path })
    await this.refreshWorkspaceFiles(id)
  }

  deleteWorkspacePath = async (path: string): Promise<void> => {
    const id = this.state.conversationId
    if (!id || !this.transport.workspaceFileOp) return
    await this.transport.workspaceFileOp(id, { op: 'delete', path })
    await this.refreshWorkspaceFiles(id)
  }

  moveWorkspacePath = async (path: string, to: string): Promise<void> => {
    const id = this.state.conversationId
    if (!id || !this.transport.workspaceFileOp) return
    await this.transport.workspaceFileOp(id, { op: 'move', path, to })
    await this.refreshWorkspaceFiles(id)
  }

  refreshQueue = async (conversationId?: string): Promise<TideQueueItem[]> => {
    const id = conversationId ?? this.state.conversationId
    if (!id || !this.transport.listQueue) return this.state.queue
    try {
      const queue = await this.transport.listQueue(id)
      if (id === this.state.conversationId) {
        this.setState({ ...this.state, queue })
      }
      return queue
    } catch {
      return this.state.queue
    }
  }

  cancelQueuedMessage = async (entryId: string): Promise<void> => {
    const id = this.state.conversationId
    const target = this.state.queue.find(
      (item) => item.id === entryId || item.client_message_id === entryId,
    )
    const tombstones = [entryId, target?.id, target?.client_message_id].filter(
      (val): val is string => Boolean(val),
    )
    for (const key of tombstones) {
      this.cancelledQueueIds.add(key)
      this.pendingOptimisticQueue.delete(key)
    }
    this.setState({
      ...this.state,
      queue: this.state.queue
        .filter((item) => item.id !== entryId && item.client_message_id !== entryId)
        .map((item, idx) => ({ ...item, position: idx + 1 })),
    })
    if (!id || !this.transport.deleteQueueEntry) return
    try {
      await this.transport.deleteQueueEntry(id, entryId)
    } catch {
      for (const key of tombstones) {
        this.cancelledQueueIds.delete(key)
      }
      void this.refreshQueue(id)
    }
  }

  promoteQueuedMessage = async (entryId: string): Promise<void> => {
    const target = this.state.queue.find(
      (item) => item.id === entryId || item.client_message_id === entryId,
    )
    if (!target) return
    await this.cancelQueuedMessage(entryId)
    if (target.message.trim()) {
      await this.sendMessage(target.message, { midTurnMode: 'inject' })
    }
  }

  refreshBackgroundTasks = async (
    conversationId?: string,
  ): Promise<TideBackgroundTaskRecord[]> => {
    const id = conversationId ?? this.state.conversationId
    if (!id || !this.transport.listTasks) return Object.values(this.state.backgroundTasks)
    try {
      const rows = await this.transport.listTasks(id)
      if (id === this.state.conversationId) {
        const nextMap: Record<string, TideBackgroundTaskRecord> = {
          ...this.state.backgroundTasks,
        }
        for (const row of rows) {
          nextMap[row.task_id] = row
        }
        this.setState({ ...this.state, backgroundTasks: nextMap })
      }
      return rows
    } catch {
      return Object.values(this.state.backgroundTasks)
    }
  }

  cancelBackgroundTask = async (taskId: string): Promise<void> => {
    const id = this.state.conversationId
    if (!id || !this.transport.cancelTask) return
    await this.transport.cancelTask(id, taskId)
    const existing = this.state.backgroundTasks[taskId]
    if (existing) {
      this.setState({
        ...this.state,
        backgroundTasks: {
          ...this.state.backgroundTasks,
          [taskId]: { ...existing, status: 'cancelled' },
        },
      })
    }
  }

  loadUserSkills = async (targetAgent?: string): Promise<TideUserSkill[]> => {
    const agentId = (targetAgent ?? this.state.agent).trim()
    if (!agentId || !this.transport.listSkills) return this.state.userSkills
    try {
      const skills = await this.transport.listSkills(agentId)
      if (agentId === this.state.agent) {
        this.setState({ ...this.state, userSkills: skills })
      }
      return skills
    } catch {
      return this.state.userSkills
    }
  }

  getUserSkill = async (skillName: string): Promise<TideUserSkill | null> => {
    const agentId = this.state.agent.trim()
    if (!agentId || !this.transport.getSkill) return null
    return this.transport.getSkill(agentId, skillName)
  }

  saveUserSkill = async (
    skillName: string,
    input: { description: string; instructions: string },
  ): Promise<TideUserSkill | null> => {
    const agentId = this.state.agent.trim()
    if (!agentId || !this.transport.putSkill) return null
    const saved = await this.transport.putSkill(agentId, skillName, input)
    const existingIdx = this.state.userSkills.findIndex((item) => item.name === saved.name)
    const nextSkills =
      existingIdx >= 0
        ? this.state.userSkills.map((item, idx) => (idx === existingIdx ? saved : item))
        : [...this.state.userSkills, saved]
    this.setState({ ...this.state, userSkills: nextSkills })
    return saved
  }

  deleteUserSkill = async (skillName: string): Promise<void> => {
    const agentId = this.state.agent.trim()
    if (!agentId || !this.transport.deleteSkill) return
    await this.transport.deleteSkill(agentId, skillName)
    this.setState({
      ...this.state,
      userSkills: this.state.userSkills.filter((item) => item.name !== skillName.toLowerCase()),
    })
  }

  loadConversationMemory = async (
    conversationId?: string,
  ): Promise<TideConversationMemory | null> => {
    const id = conversationId ?? this.state.conversationId
    if (!id || !this.transport.getMemory) return null
    try {
      const mem = await this.transport.getMemory(id)
      if (id === this.state.conversationId) {
        this.setState({ ...this.state, memory: mem })
      }
      return mem
    } catch {
      return null
    }
  }

  rateMessage = async (
    messageId: string,
    rating: TideMessageFeedbackRating,
  ): Promise<void> => {
    const id = this.state.conversationId
    if (!id || !messageId) return
    const current = this.state.feedbackByMessage[messageId]
    const nextRating: TideMessageFeedbackRating = current === rating ? 'none' : rating
    const nextMap = { ...this.state.feedbackByMessage }
    if (nextRating === 'none') {
      delete nextMap[messageId]
    } else {
      nextMap[messageId] = nextRating
    }
    this.setState({ ...this.state, feedbackByMessage: nextMap })
    if (this.transport.postFeedback) {
      try {
        await this.transport.postFeedback(id, messageId, nextRating)
      } catch {
        // Keep optimistic feedback locally if offline
      }
    }
  }

  loadPins = async (conversationId?: string): Promise<TideMessagePin[]> => {
    const id = conversationId ?? this.state.conversationId
    if (!id || !this.transport.listPins) return this.state.pins
    try {
      const pins = await this.transport.listPins(id)
      if (id === this.state.conversationId) {
        this.setState({ ...this.state, pins })
      }
      return pins
    } catch {
      return this.state.pins
    }
  }

  togglePinMessage = async (input: {
    messageId: string
    text?: string
    author?: string
    messageTs?: string
  }): Promise<void> => {
    const id = this.state.conversationId
    if (!id || !input.messageId) return
    const alreadyPinned = this.state.pins.some((item) => item.message_id === input.messageId)
    const nextPinned = !alreadyPinned
    const optimisticPins = nextPinned
      ? [
          {
            message_id: input.messageId,
            text: input.text,
            author: input.author ?? 'assistant',
            message_ts: input.messageTs,
            pinned_at: new Date().toISOString(),
          },
          ...this.state.pins,
        ]
      : this.state.pins.filter((item) => item.message_id !== input.messageId)
    this.setState({ ...this.state, pins: optimisticPins })
    if (this.transport.postPin) {
      try {
        await this.transport.postPin(id, {
          message_id: input.messageId,
          pinned: nextPinned,
          text: input.text,
          author: input.author ?? 'assistant',
          message_ts: input.messageTs,
        })
      } catch {
        // Keep optimistic pin locally if offline
      }
    }
  }

  transcribeAudio = async (audio: Blob, filename?: string): Promise<string> => {
    if (!this.transport.transcribeAudio) return ''
    const res = await this.transport.transcribeAudio(audio, filename)
    return res.text ?? ''
  }

  commitWorkspaceFiles = async (message: string, paths?: string[]): Promise<void> => {
    await this.reviewWorkspaceFiles('commit', paths, { message })
  }

  fetchAttachmentBlob = async (
    hash: string,
    conversationId?: string | null,
  ): Promise<Blob | null> => {
    const targetConv = conversationId ?? this.state.conversationId
    if (!hash || !this.transport.fetchFileBlob) return null
    return this.transport.fetchFileBlob(hash, targetConv)
  }

  loadConnectors = async (targetAgent?: string): Promise<TideConnectorRecord[]> => {
    const agentId = (targetAgent ?? this.state.agent).trim()
    if (!agentId || !this.transport.listConnectors) return this.state.connectors
    try {
      const connectors = await this.transport.listConnectors(agentId)
      if (agentId === this.state.agent) {
        this.setState({ ...this.state, connectors })
      }
      return connectors
    } catch {
      return this.state.connectors
    }
  }

  connectConnector = async (
    connectorId: string,
    input?: TideConnectConnectorInput,
  ): Promise<TideConnectConnectorResponse | null> => {
    const agentId = this.state.agent.trim()
    if (!agentId || !this.transport.connectConnector) return null
    const res = await this.transport.connectConnector(agentId, connectorId, input)
    this.setState({
      ...this.state,
      connectors: this.state.connectors.map((item) =>
        item.id === connectorId
          ? {
              ...item,
              status: res.status,
              authorize_url: res.authorize_url,
            }
          : item,
      ),
    })
    return res
  }

  disconnectConnector = async (connectorId: string): Promise<void> => {
    const agentId = this.state.agent.trim()
    if (!agentId || !this.transport.disconnectConnector) return
    await this.transport.disconnectConnector(agentId, connectorId)
    this.setState({
      ...this.state,
      connectors: this.state.connectors.map((item) =>
        item.id === connectorId
          ? { ...item, status: 'disconnected', authorize_url: undefined }
          : item,
      ),
    })
  }

  loadSnippets = async (targetAgent?: string): Promise<TidePromptSnippet[]> => {
    const agentId = (targetAgent ?? this.state.agent).trim()
    if (!agentId || !this.transport.listSnippets) return this.state.snippets
    try {
      const snippets = await this.transport.listSnippets(agentId)
      if (agentId === this.state.agent) {
        this.setState({ ...this.state, snippets })
      }
      return snippets
    } catch {
      return this.state.snippets
    }
  }

  saveSnippet = async (input: {
    id?: string
    title: string
    body: string
    emoji?: string
    tags?: string[]
  }): Promise<TidePromptSnippet | null> => {
    const agentId = this.state.agent.trim()
    if (!agentId || !this.transport.putSnippet) return null
    const snippetId =
      input.id ||
      `snp_${input.title
        .toLowerCase()
        .replaceAll(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 32) || String(Date.now())}`
    const saved = await this.transport.putSnippet(agentId, snippetId, {
      title: input.title,
      body: input.body,
      emoji: input.emoji,
      tags: input.tags,
    })
    const existingIdx = this.state.snippets.findIndex((item) => item.id === saved.id)
    const nextSnippets =
      existingIdx >= 0
        ? this.state.snippets.map((item, idx) => (idx === existingIdx ? saved : item))
        : [saved, ...this.state.snippets]
    this.setState({ ...this.state, snippets: nextSnippets })
    return saved
  }

  deleteSnippet = async (snippetId: string): Promise<void> => {
    const agentId = this.state.agent.trim()
    if (!agentId || !this.transport.deleteSnippet) return
    await this.transport.deleteSnippet(agentId, snippetId)
    this.setState({
      ...this.state,
      snippets: this.state.snippets.filter((item) => item.id !== snippetId),
    })
  }

  loadKnowledgeBases = async (): Promise<TideKnowledgeBase[]> => {
    if (!this.transport.listKnowledgeBases) return this.state.knowledgeBases
    try {
      const bases = await this.transport.listKnowledgeBases()
      this.setState({ ...this.state, knowledgeBases: bases })
      return bases
    } catch {
      return this.state.knowledgeBases
    }
  }

  listKnowledgeDocuments = async (kbId: string): Promise<TideKnowledgeDocument[]> => {
    if (!kbId || !this.transport.listKnowledgeDocuments) return []
    return this.transport.listKnowledgeDocuments(kbId)
  }

  uploadKnowledgeFile = async (
    kbId: string,
    file: File,
    folder?: string,
  ): Promise<TideKnowledgeDocument | null> => {
    if (!kbId || !this.transport.uploadFile || !this.transport.addKnowledgeDocument) {
      return null
    }
    const uploaded = await this.transport.uploadFile(file)
    return this.transport.addKnowledgeDocument(kbId, {
      file_hash: uploaded.hash,
      name: uploaded.name || file.name,
      folder,
    })
  }

  addKnowledgeUrl = async (
    kbId: string,
    url: string,
    folder?: string,
  ): Promise<TideKnowledgeDocument | null> => {
    if (!kbId || !this.transport.addKnowledgeDocument) return null
    return this.transport.addKnowledgeDocument(kbId, { url, folder })
  }

  deleteKnowledgeDocument = async (kbId: string, documentId: string): Promise<void> => {
    if (!kbId || !documentId || !this.transport.deleteKnowledgeDocument) return
    await this.transport.deleteKnowledgeDocument(kbId, documentId)
  }

  searchKnowledge = async (
    kbId: string,
    query: string,
    topK = 6,
  ): Promise<TideKnowledgeSearchHit[]> => {
    if (!kbId || !query.trim() || !this.transport.searchKnowledge) return []
    return this.transport.searchKnowledge(kbId, query, topK)
  }

  openVoiceRoom = async (
    voiceOptions?: Record<string, unknown>,
  ): Promise<TideVoiceRoomCredentials | null> => {
    if (!this.transport.openVoiceRoom) return null
    const conversationId =
      this.state.conversationId ?? (await this.openConversation())
    return this.transport.openVoiceRoom(conversationId, voiceOptions)
  }

  loadMe = async (): Promise<TideMeProfile | null> => {
    if (!this.transport.getMe) return this.state.me
    try {
      const profile = await this.transport.getMe()
      this.setState({ ...this.state, me: profile })
      if (
        !this.state.conversationId &&
        this.state.workdir &&
        this.state.workspaceFiles.length === 0 &&
        (profile.allow_workdir || this.transport.mode === 'replay')
      ) {
        void this.refreshWorkspaceFiles()
      }
      return profile
    } catch {
      return this.state.me
    }
  }

  updateMePreferences = async (input: {
    timezone?: string
    locale?: string
  }): Promise<TideMeProfile | null> => {
    if (!this.transport.patchMe) return this.state.me
    const updated = await this.transport.patchMe(input)
    this.setState({ ...this.state, me: updated })
    return updated
  }
}
