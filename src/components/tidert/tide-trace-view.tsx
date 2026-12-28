'use client'

import { useEffect, useMemo, useState } from 'react'
import { Activity } from 'lucide-react'

import { computeTurnActiveDurationSec } from '@/components/tidert/tide-conversation'
import { useTideState } from '@/components/tidert/tide-provider'
import {
  type TurnTraceEntry,
  type TurnTraceStatus,
  type TurnTraceStep,
  type TurnTraceSummary,
  TurnTraceView,
} from '@/components/ui/turn-trace'
import type { TideRuntimeStore } from '@/lib/tidert/client'
import { describeToolAction } from '@/lib/tidert/reducer'
import type {
  TideRuntimeState,
  TideSessionUsage,
  TideTimelineItem,
} from '@/lib/tidert/types'

const MAX_IDLE_GAP_SEC = 3

type AgentTimelineItem = Exclude<TideTimelineItem, { kind: 'user_message' }>

function parseMs(iso?: string): number | null {
  if (!iso) return null
  const parsed = Date.parse(iso)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null
}

function summarizePrompt(raw?: string): string | undefined {
  if (!raw) return undefined
  const oneLine = raw.replaceAll(/\s+/g, ' ').trim()
  if (!oneLine) return undefined
  return oneLine.length > 96 ? `${oneLine.slice(0, 95)}…` : oneLine
}

function summarizeReasoningPreview(text?: string): string | undefined {
  if (!text) return undefined
  const oneLine = text.replaceAll(/\s+/g, ' ').trim()
  if (!oneLine) return undefined
  return oneLine.length > 72 ? `${oneLine.slice(0, 71)}…` : oneLine
}

type RawStepEntry = {
  rawStartSec: number
  durationSec: number | undefined
  build: (startOffsetSec: number, durationSec: number | undefined) => TurnTraceStep
}

export function buildTurnTraceFromState(
  state: TideRuntimeState,
  nowMs: number,
  locale?: string,
): {
  turns: TurnTraceEntry[]
  summary: TurnTraceSummary
} {
  const isFr = locale?.startsWith('fr') ?? false

  type RawBucket = {
    id: string
    prompt?: string
    turnStartedAt?: string
    turnEndedAt?: string
    turnUsage?: TideSessionUsage
    items: AgentTimelineItem[]
  }

  const buckets: RawBucket[] = []
  let activeBucket: RawBucket | null = null

  for (const item of state.timeline) {
    if (item.kind === 'user_message') {
      activeBucket = {
        id: `turn-${item.id}`,
        prompt: summarizePrompt(item.content),
        turnStartedAt: item.turnStartedAt ?? item.at,
        turnEndedAt: item.turnEndedAt,
        turnUsage: item.turnUsage,
        items: [],
      }
      buckets.push(activeBucket)
      continue
    }

    if (item.kind === 'task_list' || item.kind === 'preview') continue

    if (!activeBucket) {
      activeBucket = {
        id: `turn-init-${item.id}`,
        prompt: state.agentInfo?.name || state.agent,
        turnStartedAt: item.at,
        items: [],
      }
      buckets.push(activeBucket)
    }
    activeBucket.items.push(item)
  }

  // Fallback for synthetic states where toolOrder/subagentOrder were populated outside timeline
  if (
    buckets.length === 0 &&
    (state.toolOrder.length > 0 || state.subagentOrder.length > 0)
  ) {
    const syntheticItems: AgentTimelineItem[] = [
      ...state.toolOrder.map(
        (callId): AgentTimelineItem => ({
          id: `synthetic-tool-${callId}`,
          kind: 'tool_call',
          callId,
          at: state.toolCalls[callId]?.startedAt ?? '',
        }),
      ),
      ...state.subagentOrder.map(
        (runId): AgentTimelineItem => ({
          id: `synthetic-sub-${runId}`,
          kind: 'subagent',
          runId,
          at: state.subagents[runId]?.startedAt ?? '',
        }),
      ),
    ]
    buckets.push({
      id: `turn-${state.conversationId ?? state.agent}`,
      prompt: state.title || state.agentInfo?.name || state.agent,
      items: syntheticItems,
    })
  }

  const turns: TurnTraceEntry[] = []
  let cumulativeDurationSec = 0
  let cumulativeTools = 0
  let cumulativeSubagents = 0
  let cumulativeSteps = 0
  let cumulativeErrors = 0
  let subagentTokensInTotal = 0
  let subagentTokensOutTotal = 0

  for (let idx = 0; idx < buckets.length; idx += 1) {
    const bucket = buckets[idx]!
    const isLatest = idx === buckets.length - 1
    const isTurnRunning =
      isLatest &&
      (state.status === 'running' || state.status === 'waiting_approval')

    const candidateStarts: number[] = []
    const startedMs = parseMs(bucket.turnStartedAt)
    if (startedMs !== null) candidateStarts.push(startedMs)

    for (const item of bucket.items) {
      const itemMs = parseMs(item.at)
      if (itemMs !== null) candidateStarts.push(itemMs)
      if (item.kind === 'tool_call') {
        const call = state.toolCalls[item.callId]
        const ms = parseMs(call?.executedAt ?? call?.startedAt)
        if (ms !== null) candidateStarts.push(ms)
      } else if (item.kind === 'subagent') {
        const sub = state.subagents[item.runId]
        const ms = parseMs(sub?.startedAt)
        if (ms !== null) candidateStarts.push(ms)
      } else if (item.kind === 'reasoning') {
        const block = state.reasoningBlocks[item.reasoningId]
        const ms = parseMs(block?.startedAt)
        if (ms !== null) candidateStarts.push(ms)
      }
    }

    const originMs =
      candidateStarts.length > 0 ? Math.min(...candidateStarts) : null

    const rawSteps: RawStepEntry[] = []
    let turnTools = 0
    let turnSubagents = 0
    let turnErrors = 0
    let turnWasInterrupted = false
    let turnHasWaitingApproval = false
    let turnSubIn = 0
    let turnSubOut = 0

    for (const item of bucket.items) {
      if (item.kind === 'interrupted') {
        turnWasInterrupted = true
        continue
      }

      if (item.kind === 'reasoning') {
        const block = state.reasoningBlocks[item.reasoningId]
        if (!block) continue
        const sMs = parseMs(block.startedAt ?? item.at)
        const eMs = parseMs(block.endedAt)
        const rawStartSec =
          sMs !== null && originMs !== null ? Math.max(0, (sMs - originMs) / 1000) : 0
        const durationSec = block.streaming
          ? sMs !== null && nowMs > sMs
            ? Math.max(0.05, (nowMs - sMs) / 1000)
            : undefined
          : sMs !== null && eMs !== null && eMs >= sMs
            ? Math.max(0.05, (eMs - sMs) / 1000)
            : 0.25

        rawSteps.push({
          rawStartSec,
          durationSec,
          build: (startOffsetSec, dur) => ({
            id: `reasoning-${block.id}`,
            kind: 'reasoning',
            name: isFr ? 'Raisonnement' : 'Reasoning',
            detail: summarizeReasoningPreview(block.text),
            status: block.streaming ? 'running' : 'done',
            startOffsetSec,
            durationSec: dur,
            output: block.text || undefined,
          }),
        })
        continue
      }

      if (item.kind === 'tool_call') {
        const call = state.toolCalls[item.callId]
        if (!call || call.isInternalDiscovery) continue
        turnTools += 1
        const errored = call.status === 'errored'
        if (errored) turnErrors += 1

        const sMs = parseMs(call.executedAt ?? call.startedAt ?? item.at)
        const eMs = parseMs(call.endedAt)
        const rawStartSec =
          sMs !== null && originMs !== null ? Math.max(0, (sMs - originMs) / 1000) : 0
        const durationSec =
          call.status === 'running'
            ? sMs !== null && nowMs > sMs
              ? Math.max(0.05, (nowMs - sMs) / 1000)
              : undefined
            : typeof call.durationMs === 'number'
              ? Math.max(0.005, call.durationMs / 1000)
              : eMs !== null && sMs !== null && eMs >= sMs
                ? Math.max(0.005, (eMs - sMs) / 1000)
                : 0.08

        const desc = describeToolAction(call, locale)
        rawSteps.push({
          rawStartSec,
          durationSec,
          build: (startOffsetSec, dur) => ({
            id: `tool-${call.id}`,
            kind: 'tool',
            name: desc.summary,
            detail: desc.detail,
            status:
              call.status === 'running'
                ? 'running'
                : errored
                  ? 'error'
                  : 'done',
            startOffsetSec,
            durationSec: dur,
            tokens: call.liveTokens,
            input:
              Object.keys(call.arguments).length > 0
                ? JSON.stringify(call.arguments, null, 2)
                : undefined,
            output: call.output ?? call.progressOutput,
            error: call.error,
          }),
        })
        continue
      }

      if (item.kind === 'subagent') {
        const sub = state.subagents[item.runId]
        if (!sub) continue
        turnSubagents += 1
        const failed = sub.status === 'failed'
        if (failed) turnErrors += 1
        turnSubIn += sub.usage.input_tokens || 0
        turnSubOut += sub.usage.output_tokens || 0

        const sMs = parseMs(sub.startedAt ?? item.at)
        const eMs = parseMs(sub.endedAt)
        const rawStartSec =
          sMs !== null && originMs !== null ? Math.max(0, (sMs - originMs) / 1000) : 0
        const durationSec =
          sub.status === 'running'
            ? sMs !== null && nowMs > sMs
              ? Math.max(0.1, (nowMs - sMs) / 1000)
              : undefined
            : eMs !== null && sMs !== null && eMs >= sMs
              ? Math.max(0.1, (eMs - sMs) / 1000)
              : sub.durationMs > 0
                ? Math.max(0.1, sub.durationMs / 1000)
                : 0.25

        rawSteps.push({
          rawStartSec,
          durationSec,
          build: (startOffsetSec, dur) => ({
            id: `subagent-${sub.run}`,
            kind: 'subagent',
            name: sub.agent,
            detail: sub.task,
            status:
              sub.status === 'running'
                ? 'running'
                : failed
                  ? 'error'
                  : 'done',
            startOffsetSec,
            durationSec: dur,
            tokensIn: sub.usage.input_tokens || undefined,
            tokensOut: sub.usage.output_tokens || undefined,
            output: sub.result,
            error: sub.error,
          }),
        })
        continue
      }

      if (item.kind === 'approval') {
        const ap = state.approvals[item.approvalId]
        if (!ap || ap.kind === 'client_tool') continue
        const pending = ap.status === 'pending'
        if (pending) turnHasWaitingApproval = true
        const denied = ap.status === 'denied'

        const sMs = parseMs(ap.requestedAt ?? item.at)
        const eMs = parseMs(ap.resolvedAt)
        const rawStartSec =
          sMs !== null && originMs !== null ? Math.max(0, (sMs - originMs) / 1000) : 0
        const durationSec =
          eMs !== null && sMs !== null && eMs >= sMs
            ? Math.min(2.5, Math.max(0.05, (eMs - sMs) / 1000))
            : 0.2

        const label =
          ap.kind === 'question'
            ? isFr
              ? 'Question utilisateur'
              : 'User question'
            : ap.kind === 'mode_switch'
              ? isFr
                ? `Mode ${ap.fromMode ?? ''} → ${ap.toMode ?? ''}`.trim()
                : `Switch ${ap.fromMode ?? ''} → ${ap.toMode ?? ''}`.trim()
              : isFr
                ? 'Approbation outil'
                : 'Tool approval'

        rawSteps.push({
          rawStartSec,
          durationSec,
          build: (startOffsetSec, dur) => ({
            id: `approval-${ap.id}`,
            kind: 'approval',
            name: label,
            detail: ap.question ?? ap.tool ?? ap.reason,
            status: pending ? 'waiting' : denied ? 'error' : 'done',
            startOffsetSec,
            durationSec: dur,
            output: ap.reason,
          }),
        })
        continue
      }

      if (item.kind === 'compaction') {
        const sMs = parseMs(item.at)
        const eMs = parseMs(item.endedAt)
        const rawStartSec =
          sMs !== null && originMs !== null ? Math.max(0, (sMs - originMs) / 1000) : 0
        const durationSec =
          eMs !== null && sMs !== null && eMs >= sMs
            ? Math.max(0.05, (eMs - sMs) / 1000)
            : item.status === 'running'
              ? undefined
              : 0.2
        const freedLabel =
          item.tokensFreed && item.tokensFreed > 0
            ? `-${item.tokensFreed >= 1000 ? `${(item.tokensFreed / 1000).toFixed(1)}k` : String(item.tokensFreed)} tok`
            : undefined
        rawSteps.push({
          rawStartSec,
          durationSec,
          build: (startOffsetSec, dur) => ({
            id: item.id,
            kind: 'tool',
            name: isFr ? 'Compactage du contexte' : 'Context compaction',
            detail: freedLabel ?? item.strategy,
            status: item.status === 'running' ? 'running' : 'done',
            startOffsetSec,
            durationSec: dur,
          }),
        })
        continue
      }

      if (item.kind === 'retry') {
        turnErrors += 1
        const sMs = parseMs(item.at)
        const rawStartSec =
          sMs !== null && originMs !== null ? Math.max(0, (sMs - originMs) / 1000) : 0
        rawSteps.push({
          rawStartSec,
          durationSec: Math.max(0.1, item.retryInMs / 1000),
          build: (startOffsetSec, dur) => ({
            id: item.id,
            kind: 'retry',
            name: `Retry ${String(item.attempt)}/${String(item.max)}`,
            detail: item.code,
            status: 'error',
            startOffsetSec,
            durationSec: dur,
            error: item.message,
          }),
        })
        continue
      }

      if (item.kind === 'error') {
        turnErrors += 1
        const sMs = parseMs(item.at)
        const rawStartSec =
          sMs !== null && originMs !== null ? Math.max(0, (sMs - originMs) / 1000) : 0
        rawSteps.push({
          rawStartSec,
          durationSec: 0.15,
          build: (startOffsetSec, dur) => ({
            id: item.id,
            kind: 'retry',
            name: item.code || (isFr ? 'Erreur runtime' : 'Runtime error'),
            status: 'error',
            startOffsetSec,
            durationSec: dur,
            error: item.message,
          }),
        })
        continue
      }

      if (item.kind === 'assistant_message') {
        if (!item.content.trim() && !item.streaming) continue
        const sMs = parseMs(item.at)
        const rawStartSec =
          sMs !== null && originMs !== null ? Math.max(0, (sMs - originMs) / 1000) : 0
        const modelShort = state.model ? state.model.split('/').at(-1) : undefined
        rawSteps.push({
          rawStartSec,
          durationSec: item.streaming ? undefined : 0.25,
          build: (startOffsetSec, dur) => ({
            id: `llm-${item.id}`,
            kind: 'llm',
            name: isFr ? 'Réponse modèle' : 'Model response',
            detail: item.from?.agent ?? modelShort,
            status: item.streaming ? 'running' : 'done',
            startOffsetSec,
            durationSec: dur,
            output: item.content || undefined,
          }),
        })
      }
    }

    if (rawSteps.length === 0 && !isTurnRunning && !bucket.prompt) {
      continue
    }

    if (rawSteps.length === 0 && isTurnRunning) {
      const liveSec =
        originMs !== null && nowMs > originMs
          ? Math.max(0.1, (nowMs - originMs) / 1000)
          : 0.2
      rawSteps.push({
        rawStartSec: 0,
        durationSec: liveSec,
        build: (startOffsetSec, dur) => ({
          id: `${bucket.id}-working`,
          kind: 'llm',
          name: isFr ? 'Inférence en cours…' : 'Model inference…',
          detail: state.model?.split('/').at(-1),
          status: 'running',
          startOffsetSec,
          durationSec: dur,
        }),
      })
    }

    rawSteps.sort((a, b) => a.rawStartSec - b.rawStartSec)

    const steps: TurnTraceStep[] = []
    let visualLatestSec = 0.2
    let gapCompressionOffset = 0
    let prevRawEnd = 0

    for (const raw of rawSteps) {
      const gap = raw.rawStartSec - prevRawEnd
      if (gap > MAX_IDLE_GAP_SEC) {
        gapCompressionOffset += gap - 0.8
      }
      const startOffsetSec = Math.max(0, raw.rawStartSec - gapCompressionOffset)
      const dur = raw.durationSec
      const rawEnd =
        dur !== undefined ? raw.rawStartSec + dur : raw.rawStartSec + 0.3
      if (rawEnd > prevRawEnd) prevRawEnd = rawEnd
      const visualEnd =
        dur !== undefined ? startOffsetSec + dur : startOffsetSec + 0.35
      if (visualEnd > visualLatestSec) visualLatestSec = visualEnd
      steps.push(raw.build(startOffsetSec, dur))
    }

    const settledActiveSec = computeTurnActiveDurationSec(
      bucket.items,
      state,
      bucket.turnStartedAt,
      bucket.turnEndedAt,
      isTurnRunning,
    )

    const liveElapsedSec =
      isTurnRunning && originMs !== null && nowMs > originMs
        ? Math.max(visualLatestSec, (nowMs - originMs) / 1000)
        : undefined

    const resolvedTurnDuration =
      liveElapsedSec ?? settledActiveSec ?? (steps.length > 0 ? visualLatestSec : 0)

    const turnStatus: TurnTraceStatus = isTurnRunning
      ? turnHasWaitingApproval || state.status === 'waiting_approval'
        ? 'waiting'
        : 'running'
      : turnErrors > 0
        ? 'error'
        : turnWasInterrupted
          ? 'interrupted'
          : 'done'

    const turnTokensIn =
      (bucket.turnUsage?.inputTokens ?? 0) + turnSubIn || undefined
    const turnTokensOut =
      (bucket.turnUsage?.outputTokens ?? 0) + turnSubOut || undefined

    cumulativeDurationSec += resolvedTurnDuration
    cumulativeTools += turnTools
    cumulativeSubagents += turnSubagents
    cumulativeSteps += steps.length
    cumulativeErrors += turnErrors
    subagentTokensInTotal += turnSubIn
    subagentTokensOutTotal += turnSubOut

    turns.push({
      id: bucket.id,
      index: turns.length + 1,
      prompt: bucket.prompt,
      status: turnStatus,
      durationSec: resolvedTurnDuration,
      visualSpanSec: Math.max(visualLatestSec, resolvedTurnDuration || 0.2),
      toolCount: turnTools,
      subagentCount: turnSubagents,
      errorCount: turnErrors,
      tokensIn: turnTokensIn,
      tokensOut: turnTokensOut,
      llmCalls: bucket.turnUsage?.llmCalls,
      steps,
    })
  }

  const totalInputTokens = state.usage.inputTokens + subagentTokensInTotal
  const totalOutputTokens = state.usage.outputTokens + subagentTokensOutTotal
  const measuredSessionTokens = totalInputTokens + totalOutputTokens
  const fallbackContextTokens = state.contextWindow?.used_tokens ?? 0

  return {
    turns,
    summary: {
      turnCount: turns.length,
      totalDurationSec: cumulativeDurationSec,
      totalTokens:
        measuredSessionTokens > 0 ? measuredSessionTokens : fallbackContextTokens,
      inputTokens: totalInputTokens > 0 ? totalInputTokens : undefined,
      outputTokens: totalOutputTokens > 0 ? totalOutputTokens : undefined,
      llmCalls: state.usage.llmCalls > 0 ? state.usage.llmCalls : undefined,
      toolCount: cumulativeTools,
      subagentCount: cumulativeSubagents,
      stepCount: cumulativeSteps,
      errorCount: cumulativeErrors,
    },
  }
}

/**
 * Multi-turn execution telemetry view wired onto TideRT `/v1`:
 * - Displays cumulative session totals across all turns at the top
 * - Groups reasoning, tool calls, approvals, sub-agents, and model steps by Turn
 * - Keeps the active/latest turn expanded and collapses prior turns for scannability
 */
export function TideTraceWaterfall({
  store,
  hideWhenEmpty = false,
  locale,
}: {
  store?: TideRuntimeStore
  hideWhenEmpty?: boolean
  locale?: string
}) {
  const state = useTideState(store)
  const isFr = locale?.startsWith('fr') ?? false
  const isLive = state.status === 'running'
  const [nowMs, setNowMs] = useState(() => Date.now())

  useEffect(() => {
    if (!isLive) return
    const timer = window.setInterval(() => {
      setNowMs(Date.now())
    }, 250)
    return () => window.clearInterval(timer)
  }, [isLive])

  const { turns, summary } = useMemo(
    () => buildTurnTraceFromState(state, nowMs, locale),
    [locale, nowMs, state],
  )

  if (turns.length === 0) {
    if (hideWhenEmpty) return null
    return (
      <div className="flex h-full min-h-48 flex-col items-center justify-center gap-2 px-4 py-12 text-center">
        <div className="grid size-8 place-items-center rounded-xl bg-muted/50 text-muted-foreground ring-1 ring-border/50">
          <Activity className="size-3.5" aria-hidden />
        </div>
        <div className="flex flex-col gap-1">
          <p className="text-xs font-medium text-foreground/85">
            {isFr ? 'Aucune trace d’exécution' : 'No execution traces yet'}
          </p>
          <p className="max-w-56 text-xs leading-relaxed text-muted-foreground">
            {isFr
              ? 'Les turns, appels d’outils, sous-agents et totaux cumulés s’affichent ici en temps réel.'
              : 'Per-turn waterfalls, tool timings, sub-agents, and cumulative totals appear here in real time.'}
          </p>
        </div>
      </div>
    )
  }

  return <TurnTraceView turns={turns} summary={summary} locale={locale} />
}
