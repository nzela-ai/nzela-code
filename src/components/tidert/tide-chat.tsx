'use client'

import { type ReactNode, useMemo, useRef, useState } from 'react'
import {
  ArrowUpRight,
  ExternalLink,
  GitFork,
  History,
  Paperclip,
  RefreshCw,
  RotateCcw,
} from 'lucide-react'

import { TideComposer } from '@/components/tidert/tide-composer'
import { TideContextMeter } from '@/components/tidert/tide-context-meter'
import {
  TideAgentTurnItems,
  TideAttachmentStrip,
} from '@/components/tidert/tide-conversation'
import { TideMark, type TideMarkAnimation } from '@/components/tidert/tide-mark'
import { useTideRuntime } from '@/components/tidert/tide-provider'
import { TideTurnLoader } from '@/components/tidert/tide-reasoning'
import { TideWidgetSlot } from '@/components/tidert/tide-widget-slot'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  ChatHistory,
  ChatHistoryComposer,
  type ChatHistoryMessage,
  ChatHistoryTrigger,
} from '@/components/ui/chat-history'
import type { TideRuntimeStore } from '@/lib/tidert/client'
import type { TideRuntimeStatus, TideTimelineItem } from '@/lib/tidert/types'

function statusVariant(
  status: TideRuntimeStatus,
): 'blue' | 'amber' | 'destructive' | 'secondary' {
  if (status === 'running') return 'blue'
  if (status === 'waiting_approval') return 'amber'
  if (status === 'error') return 'destructive'
  return 'secondary'
}

function statusLabel(status: TideRuntimeStatus): string {
  if (status === 'running') return 'Streaming'
  if (status === 'waiting_approval') return 'Needs approval'
  if (status === 'error') return 'Error'
  return 'Ready'
}

/**
 * Full batteries-included TideRT chat workspace:
 * - Auto-discovers greeting, quick_prompts, dynamic modes, models, and slash commands from `GET /v1/agents/{agent}`
 * - Morphing `<ChatHistory>` + `<ChatHistoryTrigger>` prompt index
 * - Live `/v1` metadata (`mode`, `context_window`, `fork`, `?include=parts` hydration)
 * - Inline reasoning, live `tool.progress` stdout, unified diffs, sub-agents, approvals, and `QuestionCard`
 */
export function TideChat({
  store,
  suggestions,
  greeting,
  title,
  mark,
  showHeader = false,
  showEffortPicker = true,
  showTaskBar = true,
  showConnectionBar = true,
  fullHeight = false,
  emptyAnimation = 'lattice',
  emptySlot,
  planApproveTargetMode,
  onOpenPlan,
  onTopUp,
  locale,
  placeholder,
}: {
  store?: TideRuntimeStore
  suggestions?: Array<{ label: string; prompt: string }>
  greeting?: string
  title?: string
  mark?: ReactNode
  showHeader?: boolean
  showEffortPicker?: boolean
  showTaskBar?: boolean
  showConnectionBar?: boolean
  fullHeight?: boolean
  emptyAnimation?: TideMarkAnimation
  emptySlot?: ReactNode
  planApproveTargetMode?: string
  onOpenPlan?: (planId: string) => void
  onTopUp?: () => void
  locale?: string
  placeholder?: string
}) {
  const {
    store: activeStore,
    state,
    sendMessage,
    reload,
    reset,
    fork,
    editUserMessage,
    approve,
    approveAlways,
    deny,
    answerQuestion,
    skipQuestion,
    retryLastMessage,
  } = useTideRuntime(store)
  const [reloading, setReloading] = useState(false)
  const [forking, setForking] = useState(false)
  const [dragActive, setDragActive] = useState(false)
  const dragDepthRef = useRef(0)

  const resolvedSuggestions = useMemo(() => {
    if (suggestions && suggestions.length > 0) return suggestions
    const quick = state.agentInterface?.quick_prompts
    if (!quick || quick.length === 0) return []
    return quick.map((item) => ({ label: item.label, prompt: item.message }))
  }, [suggestions, state.agentInterface?.quick_prompts])

  const isFr = locale?.startsWith('fr') ?? false
  const greetingText =
    greeting !== undefined
      ? greeting
      : (state.agentInterface?.greeting ??
        (isFr ? 'Sur quoi travaille-t-on ?' : 'What are we building?'))
  const markLabel = title ?? state.agentInfo?.name ?? (state.agent || 'TideRT')

  const historyMessages = useMemo<ChatHistoryMessage[]>(() => {
    const out: ChatHistoryMessage[] = []
    let currentAgentItems: Array<Exclude<TideTimelineItem, { kind: 'user_message' }>> = []
    let currentUserTurn: Extract<TideTimelineItem, { kind: 'user_message' }> | null = null

    const flushAgentGroup = (groupKey: string) => {
      if (currentAgentItems.length === 0) return
      const snapshot = currentAgentItems
      const userRef = currentUserTurn
      currentAgentItems = []
      out.push({
        id: `agent-group-${groupKey}`,
        from: 'agent',
        content: (
          <TideAgentTurnItems
            items={snapshot}
            state={state}
            store={activeStore}
            locale={locale}
            showInlineTasks={showInlineTasks}
            showInlineRetries={showInlineRetries}
            isLatestTurn={false}
            turnStartedAt={userRef?.turnStartedAt ?? userRef?.at}
            turnEndedAt={userRef?.turnEndedAt}
            planApproveTargetMode={planApproveTargetMode}
            onOpenPlan={onOpenPlan}
            onTopUp={onTopUp}
            onApprove={approve}
            onApproveAlways={approveAlways}
            onDeny={deny}
            onAnswerQuestion={answerQuestion}
            onSkipQuestion={skipQuestion}
            onRetry={retryLastMessage}
          />
        ),
      })
    }

    const showInlineTasks = !showTaskBar
    const showInlineRetries = !showConnectionBar
    const visibleTimeline = state.timeline.filter((entry) => {
      if (!showInlineTasks && entry.kind === 'task_list') return false
      if (!showInlineRetries && entry.kind === 'retry') return false
      return true
    })

    for (const item of visibleTimeline) {
      if (item.kind === 'user_message') {
        flushAgentGroup(item.id)
        currentUserTurn = item
        const itemSeq = item.seq
        const canEditThisMessage = Boolean(
          state.conversationId &&
            state.status !== 'running' &&
            activeStore.getTransport().forkConversation &&
            typeof itemSeq === 'number' &&
            itemSeq > 0,
        )
        out.push({
          id: item.id,
          from: 'user',
          content: item.content,
          rawText: item.content,
          onEdit:
            canEditThisMessage && typeof itemSeq === 'number'
              ? async (nextText) => {
                  await editUserMessage(itemSeq, nextText)
                }
              : undefined,
          editLabels: isFr
            ? {
                edit: 'Modifier et relancer',
                copy: 'Copier le message',
                copied: 'Copié',
                cancel: 'Annuler',
                submit: 'Relancer',
                branchHint: 'Crée une nouvelle branche à partir d’ici',
              }
            : {
                edit: 'Edit and resend',
                copy: 'Copy message',
                copied: 'Copied',
                cancel: 'Cancel',
                submit: 'Resend',
                branchHint: 'Branches conversation from here',
              },
          attachments:
            item.attachments && item.attachments.length > 0 ? (
              <TideAttachmentStrip
                attachments={item.attachments}
                conversationId={state.conversationId}
                store={activeStore}
              />
            ) : undefined,
        })
      } else {
        currentAgentItems.push(item)
      }
    }

    const lastItem = visibleTimeline.at(-1)
    const waitingFirstEvent =
      state.status === 'running' &&
      (!lastItem || lastItem.kind === 'user_message') &&
      !state.streamingMessageId &&
      !state.activeReasoningId

    if (currentAgentItems.length > 0 || waitingFirstEvent) {
      const snapshot = currentAgentItems
      const userRef = currentUserTurn
      const widgets = Object.values(state.widgets)
      const previews = Object.values(state.previews)
      currentAgentItems = []
      out.push({
        id: `agent-group-tail-${String(state.turnCount)}`,
        from: 'agent',
        content: (
          <div className="flex flex-col gap-3">
            {snapshot.length > 0 ? (
              <TideAgentTurnItems
                items={snapshot}
                state={state}
                store={activeStore}
                locale={locale}
                showInlineTasks={showInlineTasks}
                showInlineRetries={showInlineRetries}
                isLatestTurn
                isTurnRunning={state.status === 'running'}
                turnStartedAt={userRef?.turnStartedAt ?? userRef?.at}
                turnEndedAt={userRef?.turnEndedAt}
                planApproveTargetMode={planApproveTargetMode}
                onOpenPlan={onOpenPlan}
                onTopUp={onTopUp}
                onApprove={approve}
                onApproveAlways={approveAlways}
                onDeny={deny}
                onAnswerQuestion={answerQuestion}
                onSkipQuestion={skipQuestion}
                onRetry={retryLastMessage}
              />
            ) : null}
            {widgets.length > 0 ? (
              <TideWidgetSlot store={activeStore} forwardActionsAsMessages />
            ) : null}
            {previews.map((preview) => (
              <div
                key={preview.id}
                data-slot="tide-preview-banner"
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card px-3.5 py-2.5 text-xs"
              >
                <div className="flex items-center gap-2">
                  <Badge variant="blue" size="sm">
                    {preview.status ?? 'preview'}
                  </Badge>
                  <span className="font-mono text-foreground">{preview.url ?? preview.id}</span>
                </div>
                {preview.url ? (
                  <a
                    href={preview.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-foreground underline-offset-4 hover:underline"
                  >
                    <span>{locale?.startsWith('fr') ? 'Ouvrir l’aperçu' : 'Open preview'}</span>
                    <ExternalLink className="size-3.5" aria-hidden />
                  </a>
                ) : null}
              </div>
            ))}
            {waitingFirstEvent ? (
              <TideTurnLoader
                locale={locale}
                discoveryActive={state.discoveryActive}
                compacting={Boolean(state.contextWindow?.compacting)}
              />
            ) : null}
          </div>
        ),
      })
    }

    return out
  }, [
    activeStore,
    answerQuestion,
    approve,
    approveAlways,
    deny,
    editUserMessage,
    isFr,
    locale,
    onOpenPlan,
    onTopUp,
    planApproveTargetMode,
    retryLastMessage,
    showConnectionBar,
    showTaskBar,
    skipQuestion,
    state,
  ])

  const isEmptySession = historyMessages.length === 0 && state.status === 'idle'
  const hasUserPrompts = historyMessages.some((msg) => msg.from === 'user')

  const handleReload = async () => {
    if (!state.conversationId) return
    setReloading(true)
    try {
      await reload()
    } catch {
      // Transient reload error handled via connection status bar
    } finally {
      setReloading(false)
    }
  }

  const handleFork = async () => {
    if (!state.conversationId) return
    setForking(true)
    try {
      await fork()
    } catch {
      // Transient fork error; preserve current conversation state
    } finally {
      setForking(false)
    }
  }

  const canFork = Boolean(state.conversationId && activeStore.getTransport().forkConversation)

  return (
    <div
      onDragEnter={(event) => {
        if (!event.dataTransfer.types.includes('Files')) return
        event.preventDefault()
        dragDepthRef.current += 1
        setDragActive(true)
      }}
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes('Files')) return
        event.preventDefault()
      }}
      onDragLeave={(event) => {
        if (!event.dataTransfer.types.includes('Files')) return
        dragDepthRef.current = Math.max(0, dragDepthRef.current - 1)
        if (dragDepthRef.current === 0) setDragActive(false)
      }}
      onDrop={(event) => {
        if (!event.dataTransfer.files || event.dataTransfer.files.length === 0) return
        event.preventDefault()
        dragDepthRef.current = 0
        setDragActive(false)
        const droppedFiles = [...event.dataTransfer.files]
        if (droppedFiles.length > 0 && typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('tidecode:attach-files', {
              detail: { files: droppedFiles },
            }),
          )
        }
      }}
      className={
        fullHeight
          ? 'relative flex size-full min-h-0 flex-col overflow-hidden bg-transparent'
          : 'relative flex flex-col overflow-hidden rounded-2xl border border-border bg-background'
      }
    >
      {dragActive ? (
        <div
          data-slot="chat-drop-overlay"
          className="pointer-events-none absolute inset-2 z-50 flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-info/70 bg-background/85 backdrop-blur-sm"
        >
          <div className="grid size-10 place-items-center rounded-xl bg-info/15 text-info">
            <Paperclip className="size-4" aria-hidden />
          </div>
          <p className="text-xs font-medium text-foreground">
            {isFr
              ? 'Déposez vos fichiers ou captures d’écran pour les joindre au message'
              : 'Drop files or screenshots to attach them to your prompt'}
          </p>
        </div>
      ) : null}
      {showHeader ? (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border bg-background/75 px-4 py-2 backdrop-blur-md">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-foreground">
              {state.title || state.agentInfo?.name || state.agent}
            </span>
            {state.status !== 'idle' ? (
              <Badge variant={statusVariant(state.status)} size="sm">
                {statusLabel(state.status)}
              </Badge>
            ) : null}
            <TideContextMeter store={activeStore} hideWhenEmpty />
          </div>

          <div className="flex items-center gap-1.5">
            {canFork ? (
              <Button
                variant="ghost"
                size="xs"
                loading={forking}
                onClick={() => void handleFork()}
                title="Fork conversation at current point"
              >
                <GitFork aria-hidden />
                <span>Fork</span>
              </Button>
            ) : null}
            {state.conversationId ? (
              <Button
                variant="ghost"
                size="xs"
                loading={reloading}
                onClick={() => void handleReload()}
              >
                <History aria-hidden />
                <span>Hydrate</span>
              </Button>
            ) : null}
            <Button
              variant="ghost"
              size="xs"
              onClick={() => {
                reset()
              }}
            >
              {state.timeline.length > 0 ? (
                <RotateCcw aria-hidden />
              ) : (
                <RefreshCw aria-hidden />
              )}
              <span>New</span>
            </Button>
          </div>
        </div>
      ) : null}

      <div className={fullHeight ? 'relative min-h-0 flex-1 w-full' : 'relative h-144 sm:h-176 w-full'}>
        {isEmptySession ? (
          <div className="pointer-events-none absolute inset-x-0 top-0 bottom-28 z-10 flex flex-col items-center justify-center overflow-y-auto px-4 py-4 text-center sm:bottom-32 sm:px-6">
            <div className="pointer-events-auto flex max-w-lg flex-col items-center gap-3 sm:gap-4">
              <div className="grid h-13 min-w-13 place-items-center rounded-2xl bg-card px-2.5 shadow-xs ring-1 ring-border/70">
                {mark ?? (
                  <TideMark
                    animation={emptyAnimation}
                    className="size-8"
                    label={markLabel}
                  />
                )}
              </div>

              {(title || greetingText) ? (
                <div className="flex flex-col gap-1">
                  {title ? (
                    <h2 className="text-sm font-semibold tracking-tight text-foreground sm:text-base">
                      {title}
                    </h2>
                  ) : null}
                  {greetingText ? (
                    <p className="text-sm font-medium tracking-tight text-foreground/85">
                      {greetingText}
                    </p>
                  ) : null}
                </div>
              ) : null}

              {emptySlot}

              {resolvedSuggestions.length > 0 ? (
                <div className="flex flex-wrap items-center justify-center gap-1.5 pt-0.5 sm:gap-2 sm:pt-1">
                  {resolvedSuggestions.map((item) => (
                    <Button
                      key={item.label}
                      variant="outline"
                      size="xs"
                      onClick={() => {
                        void sendMessage(item.prompt)
                      }}
                    >
                      <span>{item.label}</span>
                      <ArrowUpRight aria-hidden />
                    </Button>
                  ))}
                </div>
              ) : null}
            </div>
          </div>
        ) : null}

        <ChatHistory
          messages={historyMessages}
          following={
            state.status === 'running' ||
            state.status === 'waiting_approval' ||
            Boolean(state.contextWindow?.compacting)
          }
          className="size-full"
        >
          <ChatHistoryComposer>
            <TideComposer
              store={activeStore}
              locale={locale}
              showEffortPicker={showEffortPicker}
              showTaskBar={showTaskBar}
              showConnectionBar={showConnectionBar}
              placeholder={placeholder}
              tool={
                hasUserPrompts
                  ? {
                      label: 'Jump to previous prompt',
                      render: <ChatHistoryTrigger />,
                    }
                  : undefined
              }
            />
          </ChatHistoryComposer>
        </ChatHistory>
      </div>
    </div>
  )
}
