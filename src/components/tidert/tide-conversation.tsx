'use client'

import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  Ban,
  Check,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileText,
  GitFork,
  Loader2,
  MessageSquare,
  Minimize2,
  Pencil,
  Pin,
  RefreshCw,
  RotateCcw,
  ThumbsDown,
  ThumbsUp,
  Wallet,
} from 'lucide-react'

import { TideApprovalItem } from '@/components/tidert/tide-approval-card'
import { normalizeLocalPreviewUrl, openExternalUrl } from '@/lib/tidert/url'
import { TideConnectApprovalCard } from '@/components/tidert/tide-connectors'
import { TidePlanArtifactCard } from '@/components/tidert/tide-plan-card'
import { useTideRuntime } from '@/components/tidert/tide-provider'
import { TideQuestionItem } from '@/components/tidert/tide-question-card'
import { TideReasoning, TideTurnLoader } from '@/components/tidert/tide-reasoning'
import { TideSubagentsBar } from '@/components/tidert/tide-subagents-bar'
import { TideTaskList } from '@/components/tidert/tide-task-list'
import { TideWidgetSlot } from '@/components/tidert/tide-widget-slot'
import {
  buildActionStepFromCall,
  buildDiffEntriesFromCalls,
  hasStructuredGenerativeOutput,
  TideToolCall,
  TideToolOutput,
} from '@/components/tidert/tide-tool-output'
import {
  AgentActionRow,
  AgentDiffGroup,
  AgentIntermediateNote,
  AgentTurnRollup,
  AgentWorkGroup,
  type AgentWorkStepItem,
} from '@/components/ui/agent-activity'
import {
  Attachment,
  AttachmentAction,
  AttachmentActions,
  AttachmentContent,
  AttachmentDescription,
  AttachmentGroup,
  AttachmentMedia,
  AttachmentTitle,
} from '@/components/ui/attachment'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Conversation,
  ConversationBubble,
  ConversationContent,
} from '@/components/ui/conversation'
import { Markdown } from '@/components/ui/markdown'
import { Textarea } from '@/components/ui/textarea'
import type { TideRuntimeStore } from '@/lib/tidert/client'
import {
  describeToolAction,
  isPlanApproval,
  summarizeWorkGroup,
} from '@/lib/tidert/reducer'
import type {
  TideAttachment,
  TideRuntimeState,
  TideTimelineItem,
  TideToolCallRecord,
} from '@/lib/tidert/types'

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return ''
  if (bytes < 1024) return `${String(bytes)} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function TideAttachmentChip({
  attachment,
  conversationId,
  store,
}: {
  attachment: TideAttachment
  conversationId?: string | null
  store?: TideRuntimeStore
}) {
  const { fetchAttachmentBlob } = useTideRuntime(store)
  const [imageUrl, setImageUrl] = useState<string | null>(null)
  const [downloading, setDownloading] = useState(false)
  const isImage = Boolean(attachment.mime && attachment.mime.startsWith('image/'))

  useEffect(() => {
    if (!isImage || !attachment.hash) return
    let active = true
    let objectUrl: string | null = null
    void fetchAttachmentBlob(attachment.hash, conversationId)
      .then((blob) => {
        if (!active || !blob || blob.size === 0) return
        objectUrl = URL.createObjectURL(blob)
        setImageUrl(objectUrl)
      })
      .catch(() => {})
    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [attachment.hash, conversationId, fetchAttachmentBlob, isImage])

  const handleDownload = async () => {
    if (!attachment.hash || downloading) return
    setDownloading(true)
    try {
      const blob = await fetchAttachmentBlob(attachment.hash, conversationId)
      if (!blob) return
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = attachment.name || attachment.hash
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } finally {
      setDownloading(false)
    }
  }

  return (
    <Attachment size="sm">
      {isImage && imageUrl ? (
        <AttachmentMedia variant="image">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={imageUrl} alt={attachment.name || 'Attachment'} />
        </AttachmentMedia>
      ) : (
        <AttachmentMedia>
          <FileText className="size-4 text-muted-foreground" aria-hidden />
        </AttachmentMedia>
      )}
      <AttachmentContent>
        <AttachmentTitle>{attachment.name}</AttachmentTitle>
        {attachment.size ? (
          <AttachmentDescription>{formatBytes(attachment.size)}</AttachmentDescription>
        ) : null}
      </AttachmentContent>
      {attachment.hash ? (
        <AttachmentActions>
          <AttachmentAction
            aria-label={`Download ${attachment.name || 'file'}`}
            loading={downloading}
            onClick={() => void handleDownload()}
          >
            <Download aria-hidden />
          </AttachmentAction>
        </AttachmentActions>
      ) : null}
    </Attachment>
  )
}

export function TideAttachmentStrip({
  attachments,
  conversationId,
  store,
}: {
  attachments: TideAttachment[]
  conversationId?: string | null
  store?: TideRuntimeStore
}) {
  if (attachments.length === 0) return null
  return (
    <AttachmentGroup layout="scroll">
      {attachments.map((att) => (
        <TideAttachmentChip
          key={att.hash}
          attachment={att}
          conversationId={conversationId}
          store={store}
        />
      ))}
    </AttachmentGroup>
  )
}

type AgentItem = Exclude<TideTimelineItem, { kind: 'user_message' }>

function formatHumanTurnError(code: string, message: string, isFr: boolean): string {
  const trimmed = message.trim()
  if (
    code === 'daemon_restarted' ||
    /was in phase .* at daemon restart/i.test(trimmed)
  ) {
    return isFr
      ? 'Tour interrompu par le redémarrage du service'
      : 'Turn stopped by a service restart'
  }
  switch (code) {
    case 'rate_limited':
      return isFr
        ? `Limite de requêtes atteinte${trimmed ? ` — ${trimmed}` : ''}`
        : `Rate limit reached${trimmed ? ` — ${trimmed}` : ''}`
    case 'service_unavailable':
    case 'provider_error':
      return trimmed || (isFr ? 'Le modèle est temporairement indisponible.' : 'Model provider is temporarily unavailable.')
    case 'timeout':
    case 'turn_stalled':
      return isFr
        ? 'Délai d’attente dépassé pendant la génération.'
        : 'Request timed out while waiting for the model.'
    case 'network_error':
    case 'transport_error':
    case 'stream_error':
      return trimmed || (isFr ? 'Connexion interrompue avec le service.' : 'Connection to runtime interrupted.')
    default:
      return trimmed || (isFr ? 'Une erreur a interrompu ce tour.' : 'An error stopped this turn.')
  }
}

function formatCompactionTokens(n: number): string {
  return n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n)
}

function TideCompactionCard({
  item,
  locale,
}: {
  item: Extract<AgentItem, { kind: 'compaction' }>
  locale?: string
}) {
  const isFr = locale?.startsWith('fr') ?? false
  const isRunning = item.status === 'running'

  const effectiveFreed =
    item.tokensBefore &&
    item.tokensAfter &&
    item.tokensBefore > item.tokensAfter
      ? item.tokensBefore - item.tokensAfter
      : item.tokensFreed

  let metricsLabel = ''
  if (isRunning) {
    if (item.tokensBefore && item.tokensBefore > 0) {
      metricsLabel = `${formatCompactionTokens(item.tokensBefore)} tok`
    }
  } else if (
    item.tokensBefore &&
    item.tokensBefore > 0 &&
    item.tokensAfter &&
    item.tokensAfter > 0
  ) {
    metricsLabel = `${formatCompactionTokens(item.tokensBefore)} -> ${formatCompactionTokens(item.tokensAfter)} tok`
  } else if (effectiveFreed && effectiveFreed > 0) {
    metricsLabel = `-${formatCompactionTokens(effectiveFreed)} tok`
  } else if (item.tokensAfter && item.tokensAfter > 0) {
    metricsLabel = `-> ${formatCompactionTokens(item.tokensAfter)} tok`
  }

  return (
    <div
      data-slot="compaction-card"
      className="my-1 flex items-center justify-between gap-2.5 rounded-xl border border-border/70 bg-muted/20 px-3.5 py-2"
    >
      <div className="flex min-w-0 items-center gap-2 text-xs">
        {isRunning ? (
          <Loader2 className="size-3.5 shrink-0 animate-spin text-info" aria-hidden />
        ) : (
          <Minimize2 className="size-3.5 shrink-0 text-info" aria-hidden />
        )}
        <span className="font-medium text-foreground">
          {isRunning
            ? isFr
              ? 'Compactage du contexte…'
              : 'Compacting context…'
            : isFr
              ? 'Contexte compacté'
              : 'Context compacted'}
        </span>
        {metricsLabel ? (
          <span className="truncate font-mono text-[11px] tabular-nums text-muted-foreground">
            {metricsLabel}
          </span>
        ) : null}
      </div>
      {!isRunning && effectiveFreed && effectiveFreed > 0 && item.tokensBefore && item.tokensAfter ? (
        <Badge variant="secondary" size="sm">
          {`-${formatCompactionTokens(effectiveFreed)} tok`}
        </Badge>
      ) : null}
    </div>
  )
}

type GroupedAgentCluster =
  | { kind: 'single'; item: AgentItem }
  | {
      kind: 'work_group'
      id: string
      calls: TideToolCallRecord[]
      steps: AgentWorkStepItem[]
      reasoningCount: number
    }
  | {
      kind: 'diff_group'
      id: string
      calls: TideToolCallRecord[]
    }

function groupLoopTraceClusters(
  items: readonly AgentItem[],
  state: TideRuntimeState,
  locale?: string,
): GroupedAgentCluster[] {
  const clusters: GroupedAgentCluster[] = []
  let i = 0

  const getGroupableCall = (callId: string): TideToolCallRecord | null => {
    const call = state.toolCalls[callId]
    if (!call) return null
    if (call.status === 'errored') return null
    return call
  }

  while (i < items.length) {
    const current = items[i]!

    if (current.kind === 'tool_call') {
      const firstCall = getGroupableCall(current.callId)
      if (firstCall) {
        const workCalls: TideToolCallRecord[] = [firstCall]
        const steps: AgentWorkStepItem[] = [buildActionStepFromCall(firstCall, locale)]
        let reasoningCount = 0
        let j = i + 1

        while (j < items.length) {
          const next = items[j]!
          if (next.kind === 'tool_call') {
            const nextCall = getGroupableCall(next.callId)
            if (nextCall) {
              workCalls.push(nextCall)
              steps.push(buildActionStepFromCall(nextCall, locale))
              j += 1
              continue
            }
            break
          }
          if (next.kind === 'reasoning') {
            const block = state.reasoningBlocks[next.reasoningId]
            const after = items[j + 1]
            const nextIsGroupable =
              after?.kind === 'tool_call' && getGroupableCall(after.callId) !== null
            if (nextIsGroupable && block && block.text.trim()) {
              reasoningCount += 1
              steps.push({
                kind: 'thought',
                id: block.id,
                text: block.text,
                streaming: block.streaming,
              })
              j += 1
              continue
            }
          }
          break
        }

        clusters.push({
          kind: 'work_group',
          id: `work-group-${current.id}`,
          calls: workCalls,
          steps,
          reasoningCount,
        })
        i = j
        continue
      }
    }

    if (current.kind === 'reasoning') {
      const next = items[i + 1]
      if (next?.kind === 'tool_call' && getGroupableCall(next.callId) !== null) {
        const block = state.reasoningBlocks[current.reasoningId]
        const workCalls: TideToolCallRecord[] = []
        const steps: AgentWorkStepItem[] = []
        let reasoningCount = 0

        if (block && block.text.trim()) {
          reasoningCount += 1
          steps.push({
            kind: 'thought',
            id: block.id,
            text: block.text,
            streaming: block.streaming,
          })
        }

        let j = i + 1
        while (j < items.length) {
          const cand = items[j]!
          if (cand.kind === 'tool_call') {
            const candCall = getGroupableCall(cand.callId)
            if (candCall) {
              workCalls.push(candCall)
              steps.push(buildActionStepFromCall(candCall, locale))
              j += 1
              continue
            }
            break
          }
          if (cand.kind === 'reasoning') {
            const rBlock = state.reasoningBlocks[cand.reasoningId]
            const after = items[j + 1]
            if (
              after?.kind === 'tool_call' &&
              getGroupableCall(after.callId) !== null &&
              rBlock &&
              rBlock.text.trim()
            ) {
              reasoningCount += 1
              steps.push({
                kind: 'thought',
                id: rBlock.id,
                text: rBlock.text,
                streaming: rBlock.streaming,
              })
              j += 1
              continue
            }
          }
          break
        }

        if (workCalls.length > 0) {
          clusters.push({
            kind: 'work_group',
            id: `work-group-${current.id}`,
            calls: workCalls,
            steps,
            reasoningCount,
          })
          i = j
          continue
        }
      }
    }

    clusters.push({ kind: 'single', item: current })
    i += 1
  }

  return clusters
}

function resolveWireMessageKey(
  item: Extract<TideTimelineItem, { kind: 'assistant_message' }>,
): string {
  const candidate =
    item.serverMessageId ||
    (typeof item.seq === 'number' && item.seq > 0 ? `seq_${String(item.seq)}` : item.id)
  return candidate.slice(0, 64)
}

function TideAssistantMessageActions({
  item,
  state,
  store,
  locale,
}: {
  item: Extract<TideTimelineItem, { kind: 'assistant_message' }>
  state: TideRuntimeState
  store: TideRuntimeStore
  locale?: string
}) {
  const [copied, setCopied] = useState(false)
  const [forking, setForking] = useState(false)
  const isFr = locale?.startsWith('fr') ?? false

  if (item.streaming || !item.content.trim()) return null

  const msgKey = resolveWireMessageKey(item)
  const rating = state.feedbackByMessage[msgKey]
  const isPinned = state.pins.some((pin) => pin.message_id === msgKey)
  const canFork = Boolean(
    state.conversationId &&
      state.status === 'idle' &&
      store.getTransport().forkConversation,
  )

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(item.content)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } catch {
      // Clipboard unavailable in restricted contexts
    }
  }

  const handleFork = async () => {
    setForking(true)
    try {
      await store.fork(
        typeof item.seq === 'number' && item.seq > 0
          ? { beforeSeq: item.seq + 1 }
          : undefined,
      )
    } catch {
      // Transient fork error (e.g. offline); preserve current thread state
    } finally {
      setForking(false)
    }
  }

  return (
    <div
      data-slot="assistant-message-actions"
      className="flex flex-wrap items-center gap-0.5 pt-0.5 opacity-75 transition-opacity hover:opacity-100"
    >
      <Button
        variant="ghost"
        size="icon-xs"
        aria-label={isFr ? 'Copier la réponse' : 'Copy response'}
        title={
          copied
            ? isFr
              ? 'Copié'
              : 'Copied'
            : isFr
              ? 'Copier la réponse'
              : 'Copy response'
        }
        onClick={() => void handleCopy()}
      >
        {copied ? (
          <Check className="text-success" aria-hidden />
        ) : (
          <Copy aria-hidden />
        )}
      </Button>

      {state.conversationId ? (
        <>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={isFr ? 'Réponse utile' : 'Helpful response'}
            title={isFr ? 'Réponse utile' : 'Helpful response'}
            onClick={() => void store.rateMessage(msgKey, 'up')}
          >
            <ThumbsUp
              className={rating === 'up' ? 'text-success' : undefined}
              aria-hidden
            />
          </Button>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={isFr ? 'Réponse à améliorer' : 'Unhelpful response'}
            title={isFr ? 'Réponse à améliorer' : 'Unhelpful response'}
            onClick={() => void store.rateMessage(msgKey, 'down')}
          >
            <ThumbsDown
              className={rating === 'down' ? 'text-destructive' : undefined}
              aria-hidden
            />
          </Button>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={isFr ? 'Épingler ce message' : 'Pin message'}
            title={
              isPinned
                ? isFr
                  ? 'Retirer l’épingle'
                  : 'Unpin message'
                : isFr
                  ? 'Épingler ce message'
                  : 'Pin message'
            }
            onClick={() =>
              void store.togglePinMessage({
                messageId: msgKey,
                text: item.content.slice(0, 320),
                author: item.from?.agent ?? 'assistant',
                messageTs: item.at,
              })
            }
          >
            <Pin
              className={isPinned ? 'text-info' : undefined}
              aria-hidden
            />
          </Button>
        </>
      ) : null}

      {canFork ? (
        <Button
          variant="ghost"
          size="icon-xs"
          loading={forking}
          aria-label={isFr ? 'Bifurquer ici' : 'Fork from here'}
          title={isFr ? 'Bifurquer la session depuis cette réponse' : 'Fork conversation from here'}
          onClick={() => void handleFork()}
        >
          <GitFork aria-hidden />
        </Button>
      ) : null}
    </div>
  )
}

export function TideAgentTurnItem({
  item,
  state,
  store,
  locale,
  showMessageActions = false,
  planApproveTargetMode,
  onOpenPlan,
  onOpenPreview,
  onTopUp,
  onApprove,
  onApproveAlways,
  onDeny,
  onAnswerQuestion,
  onSkipQuestion,
  onRetry,
}: {
  item: AgentItem
  state: TideRuntimeState
  store: TideRuntimeStore
  locale?: string
  showMessageActions?: boolean
  planApproveTargetMode?: string
  onOpenPlan?: (planId: string) => void
  onOpenPreview?: (previewId: string, url?: string) => void
  onTopUp?: () => void
  onApprove: (id: string, reason?: string) => Promise<void>
  onApproveAlways?: (id: string, reason?: string) => Promise<void>
  onDeny: (id: string, reason?: string) => Promise<void>
  onAnswerQuestion: (id: string, answer: string) => Promise<void>
  onSkipQuestion: (id: string) => Promise<void>
  onRetry: () => Promise<void>
}) {
  switch (item.kind) {
    case 'reasoning':
      return <TideReasoning reasoningId={item.reasoningId} store={store} locale={locale} />

    case 'task_list':
      return <TideTaskList store={store} todosOnly locale={locale} />

    case 'assistant_message':
      return (
        <div className="flex flex-col gap-1">
          {item.from?.agent ? (
            <div className="flex items-center gap-1.5">
              <Badge variant="neutral" size="sm">
                {`from ${item.from.agent}`}
              </Badge>
            </div>
          ) : null}
          <Markdown content={item.content} streaming={item.streaming} />
          {showMessageActions ? (
            <TideAssistantMessageActions
              item={item}
              state={state}
              store={store}
              locale={locale}
            />
          ) : null}
        </div>
      )

    case 'tool_call':
      return <TideToolCall callId={item.callId} store={store} locale={locale} />

    case 'subagent':
      return <TideSubagentsBar runId={item.runId} store={store} locale={locale} />

    case 'preview': {
      const preview = state.previews[item.previewId]
      if (!preview) return null
      const isFr = locale?.startsWith('fr') ?? false
      const resolvedUrl = preview.url ? normalizeLocalPreviewUrl(preview.url) : ''
      return (
        <div
          data-slot="tide-preview-banner"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card px-3.5 py-2 text-xs"
        >
          <div className="flex min-w-0 items-center gap-2">
            <Badge variant="blue" size="sm">
              {preview.status ?? 'live'}
            </Badge>
            <span className="truncate font-mono text-foreground">
              {resolvedUrl || preview.id}
            </span>
          </div>
          {resolvedUrl ? (
            <div className="flex shrink-0 items-center gap-1">
              <Button
                variant="secondary"
                size="xs"
                onClick={() => {
                  if (onOpenPreview) {
                    onOpenPreview(preview.id, resolvedUrl)
                  } else {
                    void openExternalUrl(resolvedUrl)
                  }
                }}
              >
                <Eye aria-hidden />
                <span>{isFr ? 'Ouvrir l’aperçu' : 'Open preview'}</span>
              </Button>
              {onOpenPreview ? (
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label={
                    isFr ? 'Ouvrir dans le navigateur' : 'Open in system browser'
                  }
                  title={
                    isFr ? 'Ouvrir dans le navigateur' : 'Open in system browser'
                  }
                  onClick={() => {
                    void openExternalUrl(resolvedUrl)
                  }}
                >
                  <ExternalLink aria-hidden />
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>
      )
    }

    case 'compaction':
      return <TideCompactionCard item={item} locale={locale} />

    case 'approval': {
      const approval = state.approvals[item.approvalId]
      if (!approval || approval.kind === 'client_tool' || approval.kind === 'mode_switch') {
        return null
      }
      if (isPlanApproval(approval)) {
        return (
          <TidePlanArtifactCard
            approvalId={approval.id}
            store={store}
            locale={locale}
            targetModeOnApprove={planApproveTargetMode}
            onOpenPlan={onOpenPlan}
          />
        )
      }
      if (approval.kind === 'question') {
        return (
          <TideQuestionItem
            approval={approval}
            locale={locale}
            onAnswer={(answer) => onAnswerQuestion(approval.id, answer)}
            onSkip={() => onSkipQuestion(approval.id)}
          />
        )
      }
      if (approval.card === 'connect' || approval.action === 'request_connection') {
        return (
          <TideConnectApprovalCard
            approval={approval}
            store={store}
            locale={locale}
          />
        )
      }
      return (
        <TideApprovalItem
          approval={approval}
          locale={locale}
          onApprove={(reason) => onApprove(approval.id, reason)}
          onApproveAlways={
            onApproveAlways ? (reason) => onApproveAlways(approval.id, reason) : undefined
          }
          onDeny={(reason) => onDeny(approval.id, reason)}
        />
      )
    }

    case 'retry':
      return (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
          <div className="flex items-center gap-2">
            <RefreshCw className="size-3.5 animate-spin text-muted-foreground" aria-hidden />
            <span>
              {`Provider retry ${String(item.attempt)}/${String(item.max)}: ${item.message}`}
            </span>
          </div>
          <Badge variant="amber" size="sm">
            {`in ${String(Math.round(item.retryInMs / 100) / 10)}s`}
          </Badge>
        </div>
      )

    case 'interrupted': {
      const isFr = locale?.startsWith('fr') ?? false
      const isRestart = item.reason === 'daemon_restarted'
      return (
        <div
          data-slot="turn-interrupted-banner"
          className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-border/75 bg-muted/35 px-3 py-2 text-xs text-muted-foreground"
        >
          <div className="flex items-center gap-2">
            <Ban className="size-3.5 shrink-0 text-muted-foreground/80" aria-hidden />
            <span>
              {isRestart
                ? isFr
                  ? 'Tour interrompu par le redémarrage du service'
                  : 'Turn stopped by a service restart'
                : isFr
                  ? 'Tour interrompu'
                  : 'Turn stopped'}
            </span>
          </div>
          <Button variant="outline" size="xs" onClick={() => void onRetry()}>
            <RotateCcw aria-hidden />
            <span>{isFr ? 'Relancer' : 'Retry'}</span>
          </Button>
        </div>
      )
    }

    case 'error': {
      const isFr = locale?.startsWith('fr') ?? false
      const canTopUp = item.code === 'insufficient_balance' && Boolean(onTopUp)
      const cleanMessage = canTopUp
        ? isFr
          ? 'Votre solde ne suffit plus. Rechargez votre compte pour continuer.'
          : 'Your balance has run out. Top up your account to continue.'
        : formatHumanTurnError(item.code, item.message, isFr)
      return (
        <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          <div className="flex items-center gap-2">
            <AlertTriangle className="size-3.5 shrink-0" aria-hidden />
            <span>{cleanMessage}</span>
          </div>
          {item.retryable || canTopUp ? (
            <div className="flex items-center gap-1.5">
              {canTopUp ? (
                <Button size="xs" onClick={onTopUp}>
                  <Wallet aria-hidden />
                  <span>{isFr ? 'Recharger' : 'Top up'}</span>
                </Button>
              ) : null}
              <Button variant="outline" size="xs" onClick={() => void onRetry()}>
                <RotateCcw aria-hidden />
                <span>{isFr ? 'Relancer' : 'Retry'}</span>
              </Button>
            </div>
          ) : null}
        </div>
      )
    }
  }
}

/**
 * Renders a full agentic turn using the Cursor Composer / Claude Code / Antigravity
 * turn-level rollup pattern:
 * - Pure conversational replies (no tool calls or sub-agents) render directly.
 * - Multi-step agentic loops fold all intermediate thoughts, narrations, tool actions,
 *   sub-agents, and per-file diffs into one collapsed `<AgentTurnRollup />` summary bar
 *   (`steps · duration` + consolidated `created / modified / deleted` file counts & `+add -del`),
 *   keeping pending human approvals/questions and the agent's final response clearly visible below.
 */
function parseIsoMs(iso?: string): number | null {
  if (!iso) return null
  const ms = Date.parse(iso)
  return Number.isFinite(ms) && ms > 0 ? ms : null
}

function mergeIntervals(intervals: Array<[number, number]>): number {
  if (intervals.length === 0) return 0
  const sorted = [...intervals].sort((a, b) => a[0] - b[0])
  let total = 0
  let [curStart, curEnd] = sorted[0]!
  for (let i = 1; i < sorted.length; i += 1) {
    const [s, e] = sorted[i]!
    if (s <= curEnd) {
      if (e > curEnd) curEnd = e
    } else {
      total += curEnd - curStart
      curStart = s
      curEnd = e
    }
  }
  total += curEnd - curStart
  return total
}

function resolveCallLiveLabel(call: TideToolCallRecord, locale?: string): string {
  const explicitIntent =
    call.intent?.trim() ||
    (typeof call.arguments?.intent === 'string' ? call.arguments.intent.trim() : '')
  if (explicitIntent) return explicitIntent
  const desc = describeToolAction(call, locale)
  return desc.target ? `${desc.runningVerb} ${desc.target}` : desc.runningVerb
}

function isSubstantiveFinalResponseStream(content: string): boolean {
  const trimmed = content.trim()
  if (!trimmed) return false
  if (trimmed.length >= 160) return true
  if (trimmed.includes('\n\n') || trimmed.includes('```')) return true
  if (/^#{1,4}\s/m.test(trimmed)) return true
  if (/^\s*(?:[-*+]|\d+\.)\s/m.test(trimmed)) return true
  return false
}

const IDLE_GAP_PAUSE_MS = 180_000

function mergeSpanRanges(intervals: Array<[number, number]>): Array<[number, number]> {
  if (intervals.length === 0) return []
  const sorted = [...intervals].sort((a, b) => a[0] - b[0])
  const out: Array<[number, number]> = []
  let [curStart, curEnd] = sorted[0]!
  for (let i = 1; i < sorted.length; i += 1) {
    const [s, e] = sorted[i]!
    if (s <= curEnd) {
      if (e > curEnd) curEnd = e
    } else {
      out.push([curStart, curEnd])
      curStart = s
      curEnd = e
    }
  }
  out.push([curStart, curEnd])
  return out
}

function collectIdleGapPauses(
  startMs: number,
  activeSpans: Array<[number, number]>,
): Array<[number, number]> {
  if (activeSpans.length === 0) return []
  const merged = mergeSpanRanges(activeSpans)
  const gaps: Array<[number, number]> = []
  let cursor = startMs
  for (const [s, e] of merged) {
    if (s > cursor && s - cursor > IDLE_GAP_PAUSE_MS) {
      gaps.push([cursor, s])
    }
    if (e > cursor) cursor = e
  }
  return gaps
}

export function computeTurnLiveTiming(
  visibleItems: readonly AgentItem[],
  state: TideRuntimeState,
  turnStartedAt?: string,
  isTurnRunning?: boolean,
): { liveOriginMs?: number; liveFrozenSec?: number } {
  if (!isTurnRunning) return {}

  let earliestItemMs: number | null = null
  let latestItemMs: number | null = null
  let earliestPendingMs: number | null = null
  const activeSpans: Array<[number, number]> = []
  const pauseIntervals: Array<[number, number]> = []

  const trackMs = (ms: number | null) => {
    if (ms === null) return
    if (earliestItemMs === null || ms < earliestItemMs) earliestItemMs = ms
    if (latestItemMs === null || ms > latestItemMs) latestItemMs = ms
  }

  const pushSpan = (sMs: number | null, eMs: number | null) => {
    if (sMs === null) return
    const end = eMs !== null && eMs >= sMs ? eMs : sMs
    activeSpans.push([sMs, end])
  }

  for (const entry of visibleItems) {
    const entryMs = parseIsoMs(entry.at)
    trackMs(entryMs)
    if (entry.kind === 'tool_call') {
      const call = state.toolCalls[entry.callId]
      if (call) {
        const sMs = parseIsoMs(call.executedAt ?? call.startedAt) ?? entryMs
        const eMs =
          parseIsoMs(call.endedAt) ??
          (sMs !== null && typeof call.durationMs === 'number' ? sMs + call.durationMs : null)
        trackMs(sMs)
        trackMs(eMs)
        pushSpan(sMs, eMs)
      }
    } else if (entry.kind === 'subagent') {
      const sub = state.subagents[entry.runId]
      if (sub) {
        const sMs = parseIsoMs(sub.startedAt) ?? entryMs
        const eMs =
          parseIsoMs(sub.endedAt) ??
          (sMs !== null && sub.durationMs > 0 ? sMs + sub.durationMs : null)
        trackMs(sMs)
        trackMs(eMs)
        pushSpan(sMs, eMs)
      }
    } else if (entry.kind === 'reasoning') {
      const block = state.reasoningBlocks[entry.reasoningId]
      const sMs = parseIsoMs(block?.startedAt) ?? entryMs
      const eMs = parseIsoMs(block?.endedAt)
      trackMs(sMs)
      trackMs(eMs)
      pushSpan(sMs, eMs)
    } else if (entry.kind === 'compaction') {
      const sMs = entryMs
      const eMs = parseIsoMs(entry.endedAt)
      trackMs(eMs)
      pushSpan(sMs, eMs)
    } else if (entry.kind === 'approval') {
      const ap = state.approvals[entry.approvalId]
      if (!ap || ap.kind === 'client_tool' || ap.kind === 'mode_switch') continue
      const reqMs = parseIsoMs(ap.requestedAt) ?? entryMs
      const resMs = parseIsoMs(ap.resolvedAt)
      trackMs(reqMs)
      trackMs(resMs)
      pushSpan(reqMs, resMs)
      if (ap.status === 'pending' && reqMs !== null) {
        if (earliestPendingMs === null || reqMs < earliestPendingMs) {
          earliestPendingMs = reqMs
        }
      } else if (reqMs !== null && resMs !== null && resMs > reqMs) {
        pauseIntervals.push([reqMs, resMs])
      }
    } else {
      pushSpan(entryMs, entryMs)
    }
  }

  const startMs = parseIsoMs(turnStartedAt) ?? earliestItemMs
  if (startMs === null) return {}

  const allPauses = [...pauseIntervals, ...collectIdleGapPauses(startMs, activeSpans)]

  if (earliestPendingMs !== null && earliestPendingMs >= startMs) {
    const clamped: Array<[number, number]> = []
    for (const [pStart, pEnd] of allPauses) {
      const cs = Math.max(startMs, pStart)
      const ce = Math.min(earliestPendingMs, pEnd)
      if (ce > cs) clamped.push([cs, ce])
    }
    const pausedMs = mergeIntervals(clamped)
    return {
      liveFrozenSec: Math.max(0, (earliestPendingMs - startMs - pausedMs) / 1000),
    }
  }

  const clamped: Array<[number, number]> = []
  for (const [pStart, pEnd] of allPauses) {
    const cs = Math.max(startMs, pStart)
    if (pEnd > cs) clamped.push([cs, pEnd])
  }
  const pausedMs = mergeIntervals(clamped)
  return { liveOriginMs: startMs + pausedMs }
}

export function computeTurnActiveDurationSec(
  visibleItems: readonly AgentItem[],
  state: TideRuntimeState,
  turnStartedAt?: string,
  turnEndedAt?: string,
  isTurnRunning?: boolean,
): number | undefined {
  if (isTurnRunning) return undefined

  let earliestItemMs: number | null = null
  let latestItemMs: number | null = null
  const workIntervals: Array<[number, number]> = []
  const activeSpans: Array<[number, number]> = []
  const pauseIntervals: Array<[number, number]> = []

  const trackMs = (ms: number | null) => {
    if (ms === null) return
    if (earliestItemMs === null || ms < earliestItemMs) earliestItemMs = ms
    if (latestItemMs === null || ms > latestItemMs) latestItemMs = ms
  }

  const pushSpan = (sMs: number | null, eMs: number | null) => {
    if (sMs === null) return
    const end = eMs !== null && eMs >= sMs ? eMs : sMs
    activeSpans.push([sMs, end])
  }

  for (const entry of visibleItems) {
    const entryMs = parseIsoMs(entry.at)
    trackMs(entryMs)
    if (entry.kind === 'tool_call') {
      const call = state.toolCalls[entry.callId]
      if (!call) continue
      const sMs = parseIsoMs(call.executedAt ?? call.startedAt) ?? entryMs
      const eMs =
        parseIsoMs(call.endedAt) ??
        (sMs !== null && typeof call.durationMs === 'number' ? sMs + call.durationMs : null)
      trackMs(sMs)
      trackMs(eMs)
      pushSpan(sMs, eMs)
      if (sMs !== null && eMs !== null && eMs >= sMs) {
        workIntervals.push([sMs, eMs])
      }
    } else if (entry.kind === 'subagent') {
      const sub = state.subagents[entry.runId]
      if (!sub) continue
      const sMs = parseIsoMs(sub.startedAt) ?? entryMs
      const eMs =
        parseIsoMs(sub.endedAt) ??
        (sMs !== null && sub.durationMs > 0 ? sMs + sub.durationMs : null)
      trackMs(sMs)
      trackMs(eMs)
      pushSpan(sMs, eMs)
      if (sMs !== null && eMs !== null && eMs >= sMs) {
        workIntervals.push([sMs, eMs])
      }
    } else if (entry.kind === 'compaction') {
      const sMs = entryMs
      const eMs = parseIsoMs(entry.endedAt)
      trackMs(sMs)
      trackMs(eMs)
      pushSpan(sMs, eMs)
      if (sMs !== null && eMs !== null && eMs >= sMs) {
        workIntervals.push([sMs, eMs])
      }
    } else if (entry.kind === 'reasoning') {
      const block = state.reasoningBlocks[entry.reasoningId]
      const sMs = parseIsoMs(block?.startedAt) ?? entryMs
      const eMs = parseIsoMs(block?.endedAt)
      trackMs(sMs)
      trackMs(eMs)
      pushSpan(sMs, eMs)
    } else if (entry.kind === 'approval') {
      const ap = state.approvals[entry.approvalId]
      if (!ap || ap.kind === 'client_tool' || ap.kind === 'mode_switch') continue
      const reqMs = parseIsoMs(ap.requestedAt) ?? entryMs
      const resMs = parseIsoMs(ap.resolvedAt)
      trackMs(reqMs)
      trackMs(resMs)
      pushSpan(reqMs, resMs)
      if (reqMs !== null && resMs !== null && resMs > reqMs) {
        pauseIntervals.push([reqMs, resMs])
      }
    } else {
      pushSpan(entryMs, entryMs)
    }
  }

  const startMs = parseIsoMs(turnStartedAt) ?? earliestItemMs
  const endMs = parseIsoMs(turnEndedAt) ?? latestItemMs

  if (startMs !== null && endMs !== null && endMs > startMs) {
    const allPauses = [...pauseIntervals, ...collectIdleGapPauses(startMs, activeSpans)]
    const clampedPauses: Array<[number, number]> = []
    for (const [pStart, pEnd] of allPauses) {
      const cs = Math.max(startMs, pStart)
      const ce = Math.min(endMs, pEnd)
      if (ce > cs) clampedPauses.push([cs, ce])
    }
    const pausedMs = mergeIntervals(clampedPauses)
    const activeMs = Math.max(0, endMs - startMs - pausedMs)
    if (activeMs > 0) return activeMs / 1000
  }

  const mergedWorkMs = mergeIntervals(workIntervals)
  return mergedWorkMs > 0 ? mergedWorkMs / 1000 : undefined
}

export function TideAgentTurnItems({
  items,
  state,
  store,
  locale,
  showInlineTasks = false,
  showInlineRetries = false,
  isTurnRunning = false,
  isLatestTurn = true,
  turnStartedAt,
  turnEndedAt,
  planApproveTargetMode,
  onOpenPlan,
  onOpenPreview,
  onTopUp,
  onApprove,
  onApproveAlways,
  onDeny,
  onAnswerQuestion,
  onSkipQuestion,
  onRetry,
}: {
  items: readonly AgentItem[]
  state: TideRuntimeState
  store: TideRuntimeStore
  locale?: string
  showInlineTasks?: boolean
  showInlineRetries?: boolean
  isTurnRunning?: boolean
  isLatestTurn?: boolean
  turnStartedAt?: string
  turnEndedAt?: string
  planApproveTargetMode?: string
  onOpenPlan?: (planId: string) => void
  onOpenPreview?: (previewId: string, url?: string) => void
  onTopUp?: () => void
  onApprove: (id: string, reason?: string) => Promise<void>
  onApproveAlways?: (id: string, reason?: string) => Promise<void>
  onDeny: (id: string, reason?: string) => Promise<void>
  onAnswerQuestion: (id: string, answer: string) => Promise<void>
  onSkipQuestion: (id: string) => Promise<void>
  onRetry: () => Promise<void>
}) {
  const isFr = locale?.startsWith('fr') ?? false

  const visibleItems = useMemo(
    () =>
      items.filter((entry) => {
        if (!showInlineTasks && entry.kind === 'task_list') return false
        if (!showInlineRetries && entry.kind === 'retry') return false
        if (entry.kind === 'interrupted' && (!isLatestTurn || isTurnRunning)) return false
        return true
      }),
    [isLatestTurn, isTurnRunning, items, showInlineRetries, showInlineTasks],
  )

  const wasTurnInterrupted = useMemo(
    () => items.some((entry) => entry.kind === 'interrupted'),
    [items],
  )

  const hasExecutionLoop = useMemo(
    () =>
      visibleItems.some(
        (entry) => entry.kind === 'tool_call' || entry.kind === 'subagent',
      ),
    [visibleItems],
  )

  const preToolStreamSig = useMemo(() => {
    if (!isTurnRunning || hasExecutionLoop) return ''
    return visibleItems
      .map((entry) => {
        if (entry.kind === 'assistant_message') {
          return `a:${entry.id}:${String(entry.content.length)}:${entry.streaming ? '1' : '0'}`
        }
        if (entry.kind === 'reasoning') {
          const len = state.reasoningBlocks[entry.reasoningId]?.text.length ?? 0
          return `r:${entry.reasoningId}:${String(len)}`
        }
        return entry.kind
      })
      .join('|')
  }, [hasExecutionLoop, isTurnRunning, state.reasoningBlocks, visibleItems])

  const [stalledForSig, setStalledForSig] = useState('')
  const stalledAfterOpening = Boolean(preToolStreamSig) && stalledForSig === preToolStreamSig

  useEffect(() => {
    if (!isTurnRunning || hasExecutionLoop || !preToolStreamSig) return
    const sig = preToolStreamSig
    const timer = window.setTimeout(() => {
      setStalledForSig(sig)
    }, 340)
    return () => {
      window.clearTimeout(timer)
    }
  }, [hasExecutionLoop, isTurnRunning, preToolStreamSig])

  const rollupData = useMemo(() => {
    const hasPendingForegroundApproval = visibleItems.some((entry) => {
      if (entry.kind !== 'approval') return false
      const ap = state.approvals[entry.approvalId]
      return (
        Boolean(ap) &&
        ap?.status === 'pending' &&
        ap.kind !== 'client_tool' &&
        ap.kind !== 'mode_switch'
      )
    })

    const isCompactingLive =
      isTurnRunning &&
      (Boolean(state.contextWindow?.compacting) ||
        visibleItems.some(
          (entry) => entry.kind === 'compaction' && entry.status === 'running',
        ))

    const showPreToolWorking =
      !hasExecutionLoop &&
      isTurnRunning &&
      !hasPendingForegroundApproval &&
      visibleItems.length > 0 &&
      (state.discoveryActive || state.activeTurnHasTodos || stalledAfterOpening)

    if (!hasExecutionLoop && !showPreToolWorking) return null

    const firstWorkIdx = hasExecutionLoop
      ? visibleItems.findIndex(
          (entry) => entry.kind === 'tool_call' || entry.kind === 'subagent',
        )
      : visibleItems.length

    let lastAssistantAfterWorkIdx = -1
    for (let i = visibleItems.length - 1; i > firstWorkIdx; i -= 1) {
      if (visibleItems[i]?.kind === 'assistant_message') {
        lastAssistantAfterWorkIdx = i
        break
      }
    }

    const hasWorkAfterLastAssistant =
      lastAssistantAfterWorkIdx !== -1 &&
      visibleItems
        .slice(lastAssistantAfterWorkIdx + 1)
        .some((entry) => entry.kind === 'tool_call' || entry.kind === 'subagent')

    const hasRunningWorkItem = visibleItems.some((entry) => {
      if (entry.kind === 'tool_call') {
        return state.toolCalls[entry.callId]?.status === 'running'
      }
      if (entry.kind === 'subagent') {
        const subStatus = state.subagents[entry.runId]?.status
        return subStatus === 'running' || subStatus === 'queued'
      }
      return false
    })

    const trailingCandidate =
      lastAssistantAfterWorkIdx !== -1 && !hasWorkAfterLastAssistant
        ? (visibleItems[lastAssistantAfterWorkIdx] as Extract<
            AgentItem,
            { kind: 'assistant_message' }
          >)
        : null

    const isWritingFinalResponse = Boolean(
      isTurnRunning &&
        !hasPendingForegroundApproval &&
        !hasRunningWorkItem &&
        trailingCandidate &&
        lastAssistantAfterWorkIdx === visibleItems.length - 1 &&
        trailingCandidate.streaming &&
        isSubstantiveFinalResponseStream(trailingCandidate.content),
    )

    const finalAssistantItem =
      !hasPendingForegroundApproval &&
      trailingCandidate &&
      (!isTurnRunning || isWritingFinalResponse)
        ? trailingCandidate
        : null

    type RawBlock =
      | { kind: 'item'; item: AgentItem; isFinalResponse?: boolean }
      | {
          kind: 'raw_epoch'
          id: string
          loopItems: AgentItem[]
          generativeOutputs: Array<{ id: string; output: string }>
          epochStartedAt?: string
          epochEndedAt?: string
        }

    const rawBlocks: RawBlock[] = []
    let currentLoopItems: AgentItem[] = []
    let currentGenerative: Array<{ id: string; output: string }> = []
    let currentEpochStartIso: string | undefined = turnStartedAt
    let seenAnyWorkOrMilestone = false

    const flushEpoch = (epochEndIso?: string) => {
      if (currentLoopItems.length === 0) return
      const firstId = currentLoopItems[0]?.id ?? String(rawBlocks.length)
      rawBlocks.push({
        kind: 'raw_epoch',
        id: `turn-epoch-${firstId}`,
        loopItems: currentLoopItems,
        generativeOutputs: currentGenerative,
        epochStartedAt: currentEpochStartIso,
        epochEndedAt: epochEndIso,
      })
      currentLoopItems = []
      currentGenerative = []
      currentEpochStartIso = undefined
    }

    for (let i = 0; i < visibleItems.length; i += 1) {
      const entry = visibleItems[i]!
      if (i < firstWorkIdx && entry.kind === 'assistant_message') {
        rawBlocks.push({ kind: 'item', item: entry })
        continue
      }
      if (finalAssistantItem && i === lastAssistantAfterWorkIdx) {
        flushEpoch(entry.at)
        rawBlocks.push({ kind: 'item', item: finalAssistantItem, isFinalResponse: true })
        continue
      }
      if (entry.kind === 'compaction') {
        flushEpoch(entry.at)
        rawBlocks.push({ kind: 'item', item: entry })
        currentEpochStartIso = entry.endedAt ?? entry.at
        seenAnyWorkOrMilestone = true
        continue
      }
      if (entry.kind === 'preview') {
        flushEpoch(entry.at)
        rawBlocks.push({ kind: 'item', item: entry })
        currentEpochStartIso = entry.at
        seenAnyWorkOrMilestone = true
        continue
      }
      if (entry.kind === 'retry' || entry.kind === 'error' || entry.kind === 'interrupted') {
        flushEpoch(entry.at)
        rawBlocks.push({ kind: 'item', item: entry })
        currentEpochStartIso = entry.at
        continue
      }
      if (entry.kind === 'approval') {
        const ap = state.approvals[entry.approvalId]
        if (!ap || ap.kind === 'client_tool' || ap.kind === 'mode_switch') {
          continue
        }
        if (isPlanApproval(ap) || ap.kind === 'question' || ap.status === 'pending') {
          flushEpoch(ap.requestedAt ?? entry.at)
          rawBlocks.push({ kind: 'item', item: entry })
          currentEpochStartIso = ap.resolvedAt ?? ap.requestedAt ?? entry.at
          seenAnyWorkOrMilestone = true
          continue
        }
        if (currentLoopItems.length === 0 && !currentEpochStartIso) {
          currentEpochStartIso = ap.requestedAt ?? entry.at
        }
        currentLoopItems.push(entry)
        seenAnyWorkOrMilestone = true
        continue
      }

      if (entry.kind === 'tool_call') {
        const call = state.toolCalls[entry.callId]
        if (call?.output && hasStructuredGenerativeOutput(call.output)) {
          currentGenerative.push({ id: call.id, output: call.output })
        }
        if (currentLoopItems.length === 0 && !currentEpochStartIso) {
          currentEpochStartIso = call?.executedAt ?? call?.startedAt ?? entry.at
        }
      } else if (currentLoopItems.length === 0 && !currentEpochStartIso) {
        currentEpochStartIso = entry.at
      }

      currentLoopItems.push(entry)
      seenAnyWorkOrMilestone = true
    }

    flushEpoch(isTurnRunning ? undefined : turnEndedAt)

    const lastRawBlock = rawBlocks.at(-1)
    const lastMilestoneIsRunningCompaction =
      lastRawBlock?.kind === 'item' &&
      lastRawBlock.item.kind === 'compaction' &&
      lastRawBlock.item.status === 'running'

    if (
      isTurnRunning &&
      !hasPendingForegroundApproval &&
      !finalAssistantItem &&
      !lastMilestoneIsRunningCompaction &&
      lastRawBlock?.kind !== 'raw_epoch' &&
      (showPreToolWorking || seenAnyWorkOrMilestone)
    ) {
      rawBlocks.push({
        kind: 'raw_epoch',
        id: `turn-epoch-live-${String(rawBlocks.length)}`,
        loopItems: [],
        generativeOutputs: [],
        epochStartedAt: currentEpochStartIso ?? turnStartedAt,
      })
    }

    let lastEpochBlockIdx = -1
    for (let i = rawBlocks.length - 1; i >= 0; i -= 1) {
      if (rawBlocks[i]?.kind === 'raw_epoch') {
        lastEpochBlockIdx = i
        break
      }
    }

    const blocks = rawBlocks.map((block, blockIdx) => {
      if (block.kind === 'item') return block

      const isActiveTailEpoch =
        blockIdx === lastEpochBlockIdx &&
        isTurnRunning &&
        !hasPendingForegroundApproval &&
        (!finalAssistantItem || isWritingFinalResponse)

      const turnCalls: TideToolCallRecord[] = []
      const fileMutationCalls: TideToolCallRecord[] = []
      const nonEditCalls: TideToolCallRecord[] = []
      let reasoningCount = 0
      let subagentCount = 0
      let hasToolError = false
      let hasRunningInsideLoop = false
      let activeLabel = ''
      let lastWorkLabel = ''

      for (const entry of block.loopItems) {
        if (entry.kind === 'tool_call') {
          const call = state.toolCalls[entry.callId]
          if (!call) continue
          turnCalls.push(call)
          if (call.status === 'errored') hasToolError = true
          const desc = describeToolAction(call, locale)
          const liveCallLabel = resolveCallLiveLabel(call, locale)
          lastWorkLabel = liveCallLabel
          if (call.status === 'running') {
            hasRunningInsideLoop = true
            activeLabel = liveCallLabel
          }
          if (desc.isFileMutation && call.status === 'completed') {
            fileMutationCalls.push(call)
          } else {
            nonEditCalls.push(call)
          }
        } else if (entry.kind === 'subagent') {
          subagentCount += 1
          const sub = state.subagents[entry.runId]
          if (sub) {
            const subLabel = `${sub.agent}: ${sub.task}`
            lastWorkLabel = subLabel
            if (sub.status === 'running' || sub.status === 'queued') {
              hasRunningInsideLoop = true
              activeLabel = subLabel
            }
            if (sub.status === 'failed') hasToolError = true
          }
        } else if (entry.kind === 'reasoning') {
          reasoningCount += 1
          const blockState = state.reasoningBlocks[entry.reasoningId]
          if (blockState?.streaming) {
            hasRunningInsideLoop = true
            if (!activeLabel && !lastWorkLabel) {
              activeLabel = isFr ? 'Réflexion en cours…' : 'Thinking…'
            }
          }
        }
      }

      if (isActiveTailEpoch && isWritingFinalResponse) {
        hasRunningInsideLoop = true
        activeLabel = isFr ? 'Rédaction en cours…' : 'Writing response…'
      }

      if (isActiveTailEpoch && isCompactingLive) {
        hasRunningInsideLoop = true
        activeLabel = isFr ? 'Compactage du contexte…' : 'Compacting context…'
      }

      const rollupRunning = Boolean(
        isActiveTailEpoch &&
          (showPreToolWorking ||
            hasRunningInsideLoop ||
            isWritingFinalResponse ||
            !finalAssistantItem),
      )

      const files = buildDiffEntriesFromCalls(fileMutationCalls, locale, state.changedFiles)
      const stepCount =
        turnCalls.length + subagentCount || block.loopItems.length
      const activitySummary =
        turnCalls.length > 0 || reasoningCount > 0
          ? summarizeWorkGroup(
              nonEditCalls.length > 0 ? nonEditCalls : turnCalls,
              reasoningCount,
              locale,
            )
          : undefined
      const clusters = groupLoopTraceClusters(block.loopItems, state, locale)
      const resolvedActiveLabel =
        activeLabel ||
        lastWorkLabel ||
        (rollupRunning
          ? state.discoveryActive
            ? isFr
              ? 'Recherche d’outils…'
              : 'Discovering tools…'
            : isFr
              ? 'Réflexion en cours…'
              : 'Thinking…'
          : undefined)

      const durationSec = computeTurnActiveDurationSec(
        block.loopItems,
        state,
        block.epochStartedAt,
        block.epochEndedAt,
        rollupRunning,
      )
      const { liveOriginMs, liveFrozenSec } = computeTurnLiveTiming(
        block.loopItems,
        state,
        block.epochStartedAt,
        rollupRunning,
      )

      return {
        kind: 'rollup' as const,
        id: block.id,
        showRollup: block.loopItems.length > 0 || rollupRunning,
        clusters,
        generativeOutputs: block.generativeOutputs,
        files,
        stepCount,
        durationSec,
        liveOriginMs,
        liveFrozenSec,
        activitySummary,
        activeLabel: resolvedActiveLabel,
        hasToolError,
        rollupRunning,
        isLastEpoch: blockIdx === lastEpochBlockIdx,
      }
    })

    return { blocks }
  }, [
    hasExecutionLoop,
    isFr,
    isTurnRunning,
    locale,
    stalledAfterOpening,
    state,
    turnEndedAt,
    turnStartedAt,
    visibleItems,
  ])

  if (visibleItems.length === 0) return null

  if (!rollupData) {
    const lastAssistantIdx = visibleItems.findLastIndex(
      (entry) => entry.kind === 'assistant_message',
    )
    return (
      <div className="flex flex-col gap-3">
        {visibleItems.map((entry, idx) => (
          <TideAgentTurnItem
            key={entry.id}
            item={entry}
            state={state}
            store={store}
            locale={locale}
            showMessageActions={!isTurnRunning && idx === lastAssistantIdx}
            planApproveTargetMode={planApproveTargetMode}
            onOpenPlan={onOpenPlan}
            onOpenPreview={onOpenPreview}
            onTopUp={onTopUp}
            onApprove={onApprove}
            onApproveAlways={onApproveAlways}
            onDeny={onDeny}
            onAnswerQuestion={onAnswerQuestion}
            onSkipQuestion={onSkipQuestion}
            onRetry={onRetry}
          />
        ))}
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-3">
      {rollupData.blocks.map((block) => {
        if (block.kind === 'item') {
          if (block.isFinalResponse) {
            return (
              <div
                key={block.item.id}
                data-slot="turn-final-response"
                className="animate-in fade-in duration-200 motion-reduce:animate-none"
              >
                <TideAgentTurnItem
                  item={block.item}
                  state={state}
                  store={store}
                  locale={locale}
                  showMessageActions={!isTurnRunning}
                  planApproveTargetMode={planApproveTargetMode}
                  onOpenPlan={onOpenPlan}
                  onOpenPreview={onOpenPreview}
                  onTopUp={onTopUp}
                  onApprove={onApprove}
                  onApproveAlways={onApproveAlways}
                  onDeny={onDeny}
                  onAnswerQuestion={onAnswerQuestion}
                  onSkipQuestion={onSkipQuestion}
                  onRetry={onRetry}
                />
              </div>
            )
          }

          return (
            <TideAgentTurnItem
              key={block.item.id}
              item={block.item}
              state={state}
              store={store}
              locale={locale}
              planApproveTargetMode={planApproveTargetMode}
              onOpenPlan={onOpenPlan}
              onOpenPreview={onOpenPreview}
              onTopUp={onTopUp}
              onApprove={onApprove}
              onApproveAlways={onApproveAlways}
              onDeny={onDeny}
              onAnswerQuestion={onAnswerQuestion}
              onSkipQuestion={onSkipQuestion}
              onRetry={onRetry}
            />
          )
        }

        if (!block.showRollup) return null

        return (
          <div key={block.id} className="flex flex-col gap-3">
            <AgentTurnRollup
              running={block.rollupRunning}
              hasError={block.hasToolError}
              interrupted={block.isLastEpoch && wasTurnInterrupted}
              activeLabel={block.activeLabel}
              activitySummary={block.activitySummary}
              stepCount={block.stepCount}
              durationSec={block.durationSec}
              liveOriginMs={block.liveOriginMs}
              liveFrozenSec={block.liveFrozenSec}
              files={block.files}
              defaultOpen={false}
              locale={locale}
            >
              {block.clusters.length > 0 ? (
                <div className="flex flex-col gap-1.5">
                  {block.clusters.map((cluster) => {
                    if (cluster.kind === 'work_group') {
                      const summary =
                        cluster.calls.length > 0 || cluster.reasoningCount > 0
                          ? summarizeWorkGroup(
                              cluster.calls,
                              cluster.reasoningCount,
                              locale,
                            )
                          : isFr
                            ? 'Contexte compacté'
                            : 'Context compacted'
                      return (
                        <AgentWorkGroup
                          key={cluster.id}
                          summary={summary}
                          steps={cluster.steps}
                          locale={locale}
                        />
                      )
                    }
                    if (cluster.kind === 'diff_group') {
                      const files = buildDiffEntriesFromCalls(
                        cluster.calls,
                        locale,
                        state.changedFiles,
                      )
                      return (
                        <AgentDiffGroup
                          key={cluster.id}
                          files={files}
                          defaultOpenFiles={false}
                          locale={locale}
                        />
                      )
                    }
                    if (cluster.item.kind === 'assistant_message') {
                      return (
                        <AgentIntermediateNote
                          key={cluster.item.id}
                          content={cluster.item.content}
                          streaming={cluster.item.streaming}
                          agentBadge={cluster.item.from?.agent}
                        />
                      )
                    }
                    if (cluster.item.kind === 'tool_call') {
                      const call = state.toolCalls[cluster.item.callId]
                      if (call) {
                        return (
                          <AgentActionRow
                            key={cluster.item.id}
                            step={buildActionStepFromCall(call, locale)}
                          />
                        )
                      }
                    }
                    return (
                      <TideAgentTurnItem
                        key={cluster.item.id}
                        item={cluster.item}
                        state={state}
                        store={store}
                        locale={locale}
                        planApproveTargetMode={planApproveTargetMode}
                        onOpenPlan={onOpenPlan}
                        onOpenPreview={onOpenPreview}
                        onTopUp={onTopUp}
                        onApprove={onApprove}
                        onApproveAlways={onApproveAlways}
                        onDeny={onDeny}
                        onAnswerQuestion={onAnswerQuestion}
                        onSkipQuestion={onSkipQuestion}
                        onRetry={onRetry}
                      />
                    )
                  })}
                </div>
              ) : undefined}
            </AgentTurnRollup>
            {block.generativeOutputs.map((gen) => (
              <TideToolOutput key={`gen-${gen.id}`} output={gen.output} />
            ))}
          </div>
        )
      })}
    </div>
  )
}

/**
 * Standalone chronological TideRT conversation thread with grouped agentic activity runs
 * and collapsed-by-default file modification cards.
 */
export function TideConversationThread({
  store,
  locale,
  showInlineTasks = false,
  showInlineRetries = false,
  planApproveTargetMode,
  onOpenPlan,
  onOpenPreview,
  onTopUp,
  emptyLabel = 'No runtime events yet. Send a message to start a /v1 conversation.',
}: {
  store?: TideRuntimeStore
  locale?: string
  showInlineTasks?: boolean
  showInlineRetries?: boolean
  planApproveTargetMode?: string
  onOpenPlan?: (planId: string) => void
  onOpenPreview?: (previewId: string, url?: string) => void
  onTopUp?: () => void
  emptyLabel?: string
}) {
  const {
    store: activeStore,
    state,
    editUserMessage,
    approve,
    approveAlways,
    deny,
    answerQuestion,
    skipQuestion,
    retryLastMessage,
  } = useTideRuntime(store)
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null)
  const [editingDraft, setEditingDraft] = useState('')
  const [submittingEditId, setSubmittingEditId] = useState<string | null>(null)
  const isFr = locale?.startsWith('fr') ?? false

  const visibleTimeline = useMemo(
    () =>
      state.timeline.filter((entry) => {
        if (!showInlineTasks && entry.kind === 'task_list') return false
        if (!showInlineRetries && entry.kind === 'retry') return false
        return true
      }),
    [showInlineRetries, showInlineTasks, state.timeline],
  )

  const segments = useMemo(() => {
    const out: Array<
      | { kind: 'user'; item: Extract<TideTimelineItem, { kind: 'user_message' }> }
      | {
          kind: 'agent'
          id: string
          items: AgentItem[]
          turnStartedAt?: string
          turnEndedAt?: string
        }
    > = []
    let bucket: AgentItem[] = []
    let activeUser: Extract<TideTimelineItem, { kind: 'user_message' }> | null = null

    const flush = (key: string) => {
      if (bucket.length === 0) return
      out.push({
        kind: 'agent',
        id: `turn-${key}`,
        items: bucket,
        turnStartedAt: activeUser?.turnStartedAt ?? activeUser?.at,
        turnEndedAt: activeUser?.turnEndedAt,
      })
      bucket = []
    }

    for (const item of visibleTimeline) {
      if (item.kind === 'user_message') {
        flush(item.id)
        activeUser = item
        out.push({ kind: 'user', item })
      } else {
        bucket.push(item)
      }
    }
    flush('tail')
    return out
  }, [visibleTimeline])

  const lastItem = visibleTimeline.at(-1)
  const showThinkingDots =
    state.status === 'running' &&
    (!lastItem || lastItem.kind === 'user_message') &&
    !state.streamingMessageId &&
    !state.activeReasoningId

  const widgets = Object.values(state.widgets)

  if (state.timeline.length === 0 && state.status === 'idle') {
    return (
      <div className="flex flex-col items-center justify-center gap-2.5 py-12 text-center">
        <div className="grid size-9 place-items-center rounded-xl bg-muted/50 text-muted-foreground ring-1 ring-border/50">
          <MessageSquare className="size-4" aria-hidden />
        </div>
        <p className="max-w-xs text-xs leading-relaxed text-muted-foreground">{emptyLabel}</p>
      </div>
    )
  }

  return (
    <Conversation>
      <div className="flex flex-col gap-4">
        {segments.map((seg, idx) => {
          if (seg.kind === 'user') {
            const itemSeq = seg.item.seq
            const canEdit = Boolean(
              state.conversationId &&
                state.status !== 'running' &&
                activeStore.getTransport().forkConversation &&
                typeof itemSeq === 'number' &&
                itemSeq > 0,
            )
            const isEditingThis = editingMsgId === seg.item.id && canEdit

            if (isEditingThis && typeof itemSeq === 'number') {
              const submitForkEdit = async () => {
                const trimmed = editingDraft.trim()
                if (!trimmed || submittingEditId) return
                setSubmittingEditId(seg.item.id)
                try {
                  await editUserMessage(itemSeq, trimmed)
                  setEditingMsgId(null)
                } catch {
                  // Keep draft intact if network drops during fork-edit
                } finally {
                  setSubmittingEditId(null)
                }
              }

              return (
                <div key={seg.item.id} className="flex flex-col items-end gap-1.5">
                  <div className="flex w-full max-w-xl flex-col gap-2 rounded-2xl border border-border bg-card p-2.5 shadow-xs">
                    <Textarea
                      autoFocus
                      value={editingDraft}
                      onChange={(event) => setEditingDraft(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Escape') {
                          event.preventDefault()
                          setEditingMsgId(null)
                        } else if (
                          event.key === 'Enter' &&
                          (event.metaKey || event.ctrlKey)
                        ) {
                          event.preventDefault()
                          void submitForkEdit()
                        }
                      }}
                      className="min-h-20"
                      aria-label={isFr ? 'Modifier le message' : 'Edit message'}
                    />
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                        <GitFork className="size-3" aria-hidden />
                        <span>
                          {isFr
                            ? 'Crée une nouvelle branche à partir d’ici'
                            : 'Branches conversation from here'}
                        </span>
                      </span>
                      <div className="flex items-center gap-1.5">
                        <Button
                          variant="ghost"
                          size="xs"
                          disabled={Boolean(submittingEditId)}
                          onClick={() => setEditingMsgId(null)}
                        >
                          <span>{isFr ? 'Annuler' : 'Cancel'}</span>
                        </Button>
                        <Button
                          size="xs"
                          loading={submittingEditId === seg.item.id}
                          disabled={!editingDraft.trim()}
                          onClick={() => void submitForkEdit()}
                        >
                          <span>{isFr ? 'Relancer' : 'Resend'}</span>
                        </Button>
                      </div>
                    </div>
                  </div>
                </div>
              )
            }

            return (
              <div
                key={seg.item.id}
                className="group/user-msg flex flex-col items-end gap-1.5"
              >
                {seg.item.attachments && seg.item.attachments.length > 0 ? (
                  <TideAttachmentStrip
                    attachments={seg.item.attachments}
                    conversationId={state.conversationId}
                    store={activeStore}
                  />
                ) : null}
                <div className="flex max-w-full items-center gap-1">
                  {canEdit ? (
                    <div className="opacity-0 transition-opacity group-focus-within/user-msg:opacity-100 group-hover/user-msg:opacity-100">
                      <Button
                        variant="ghost"
                        size="icon-xs"
                        aria-label={isFr ? 'Modifier et relancer' : 'Edit and resend'}
                        title={isFr ? 'Modifier et relancer' : 'Edit and resend'}
                        onClick={() => {
                          setEditingDraft(seg.item.content)
                          setEditingMsgId(seg.item.id)
                        }}
                      >
                        <Pencil aria-hidden />
                      </Button>
                    </div>
                  ) : null}
                  <ConversationBubble align="end" variant="secondary">
                    <ConversationContent>{seg.item.content}</ConversationContent>
                  </ConversationBubble>
                </div>
              </div>
            )
          }

          return (
            <TideAgentTurnItems
              key={seg.id}
              items={seg.items}
              state={state}
              store={activeStore}
              locale={locale}
              showInlineTasks={showInlineTasks}
              showInlineRetries={showInlineRetries}
              isLatestTurn={idx === segments.length - 1}
              isTurnRunning={state.status === 'running' && idx === segments.length - 1}
              turnStartedAt={seg.turnStartedAt}
              turnEndedAt={seg.turnEndedAt}
              planApproveTargetMode={planApproveTargetMode}
              onOpenPlan={onOpenPlan}
              onOpenPreview={onOpenPreview}
              onTopUp={onTopUp}
              onApprove={approve}
              onApproveAlways={approveAlways}
              onDeny={deny}
              onAnswerQuestion={answerQuestion}
              onSkipQuestion={skipQuestion}
              onRetry={retryLastMessage}
            />
          )
        })}

        {widgets.length > 0 ? (
          <TideWidgetSlot store={activeStore} forwardActionsAsMessages />
        ) : null}

        {showThinkingDots ? (
          <TideTurnLoader
            locale={locale}
            discoveryActive={state.discoveryActive}
            compacting={Boolean(state.contextWindow?.compacting)}
          />
        ) : null}
      </div>
    </Conversation>
  )
}
