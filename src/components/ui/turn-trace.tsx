'use client'

import { type CSSProperties, useMemo, useState } from 'react'
import {
  AlertTriangle,
  Ban,
  Brain,
  Check,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Clock,
  Copy,
  GitBranch,
  RotateCcw,
  Search,
  ShieldAlert,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '@/components/ui/input-group'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Spinner } from '@/components/ui/spinner'
import { cn } from '@/lib/utils'

export type TurnTraceStepKind =
  | 'reasoning'
  | 'llm'
  | 'tool'
  | 'subagent'
  | 'approval'
  | 'retry'

export type TurnTraceStepStatus = 'running' | 'waiting' | 'done' | 'error'

export type TurnTraceStep = {
  id: string
  kind: TurnTraceStepKind
  name: string
  detail?: string
  status: TurnTraceStepStatus
  startOffsetSec: number
  durationSec?: number
  tokensIn?: number
  tokensOut?: number
  tokens?: number
  input?: string
  output?: string
  error?: string
}

export type TurnTraceStatus = 'running' | 'waiting' | 'done' | 'interrupted' | 'error'

export type TurnTraceEntry = {
  id: string
  index: number
  prompt?: string
  status: TurnTraceStatus
  durationSec?: number
  visualSpanSec: number
  toolCount: number
  subagentCount: number
  errorCount: number
  tokensIn?: number
  tokensOut?: number
  llmCalls?: number
  steps: TurnTraceStep[]
}

export type TurnTraceSummary = {
  turnCount: number
  totalDurationSec: number
  totalTokens: number
  inputTokens?: number
  outputTokens?: number
  llmCalls?: number
  toolCount: number
  subagentCount: number
  stepCount: number
  errorCount: number
}

export function formatTraceDuration(sec?: number): string {
  if (sec === undefined || !Number.isFinite(sec) || sec <= 0) return '0.0s'
  if (sec < 1) return `${String(Math.max(1, Math.round(sec * 1000)))}ms`
  if (sec < 60) return `${sec.toFixed(1)}s`
  const mins = Math.floor(sec / 60)
  const rem = Math.round(sec % 60)
  return `${String(mins)}m ${String(rem).padStart(2, '0')}s`
}

export function formatTraceTokens(tokens?: number): string {
  if (!tokens || !Number.isFinite(tokens) || tokens <= 0) return '0'
  if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(2)}M`
  if (tokens >= 1_000) return `${(tokens / 1_000).toFixed(1)}k`
  return String(Math.round(tokens))
}

function StepKindIcon({
  kind,
  status,
}: {
  kind: TurnTraceStepKind
  status: TurnTraceStepStatus
}) {
  if (status === 'running') {
    return <Spinner variant="bars" className="size-3 shrink-0" />
  }
  if (status === 'error') {
    return <AlertTriangle className="size-3 shrink-0 text-destructive" aria-hidden />
  }
  switch (kind) {
    case 'reasoning':
      return <Brain className="size-3 shrink-0 text-ctx-instructions" aria-hidden />
    case 'llm':
      return <Sparkles className="size-3 shrink-0 text-info" aria-hidden />
    case 'subagent':
      return <GitBranch className="size-3 shrink-0 text-ctx-tools" aria-hidden />
    case 'approval':
      return <ShieldAlert className="size-3 shrink-0 text-warning" aria-hidden />
    case 'retry':
      return <RotateCcw className="size-3 shrink-0 text-warning" aria-hidden />
    case 'tool':
    default:
      return <Wrench className="size-3 shrink-0 text-success" aria-hidden />
  }
}

function stepBarClass(kind: TurnTraceStepKind, status: TurnTraceStepStatus): string {
  if (status === 'error') return 'bg-destructive'
  if (status === 'waiting') return 'bg-warning/80'
  switch (kind) {
    case 'reasoning':
      return 'bg-ctx-instructions/85'
    case 'llm':
      return 'bg-info/85'
    case 'subagent':
      return 'bg-ctx-tools/85'
    case 'approval':
    case 'retry':
      return 'bg-warning/85'
    case 'tool':
    default:
      return 'bg-success/85'
  }
}

function CopySnippetButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false)

  return (
    <Button
      variant="ghost"
      size="icon-xs"
      aria-label={label}
      title={label}
      onClick={() => {
        if (typeof navigator === 'undefined' || !navigator.clipboard) return
        void navigator.clipboard.writeText(text).then(() => {
          setCopied(true)
          window.setTimeout(() => setCopied(false), 1400)
        })
      }}
    >
      {copied ? <Check className="size-3 text-success" aria-hidden /> : <Copy aria-hidden />}
    </Button>
  )
}

function stepMatchesQuery(step: TurnTraceStep, needle: string): boolean {
  if (!needle) return true
  if (step.name.toLowerCase().includes(needle)) return true
  if (step.detail?.toLowerCase().includes(needle)) return true
  if (step.error?.toLowerCase().includes(needle)) return true
  if (step.input?.toLowerCase().includes(needle)) return true
  if (step.output?.toLowerCase().includes(needle)) return true
  return false
}

function turnMatchesQuery(turn: TurnTraceEntry, needle: string): boolean {
  if (!needle) return true
  if (`turn ${String(turn.index)}`.includes(needle)) return true
  if (`#${String(turn.index)}`.includes(needle)) return true
  if (turn.prompt?.toLowerCase().includes(needle)) return true
  return turn.steps.some((step) => stepMatchesQuery(step, needle))
}

/**
 * Pure, backend-agnostic multi-turn execution telemetry view:
 * - Cumulative session totals across all turns pinned at the top
 * - Search filter and 1-click expand/collapse all turns
 * - Chronological collapsible Turn cards (latest/active turn expanded by default)
 * - Per-turn 0.0s-origin horizontal waterfall + click-to-inspect step Input/Output
 */
export function TurnTraceView({
  turns,
  summary,
  locale,
  className,
}: {
  turns: readonly TurnTraceEntry[]
  summary: TurnTraceSummary
  locale?: string
  className?: string
}) {
  const isFr = locale?.startsWith('fr') ?? false
  const [query, setQuery] = useState('')
  const [selectedStepId, setSelectedStepId] = useState<string | null>(null)
  const [expandState, setExpandState] = useState<{
    mode: 'default' | 'all' | 'none'
    version: number
    overrides: Record<string, boolean>
  }>({
    mode: 'default',
    version: 0,
    overrides: {},
  })

  const needle = query.trim().toLowerCase()

  const filteredTurns = useMemo(
    () => (needle ? turns.filter((turn) => turnMatchesQuery(turn, needle)) : turns),
    [needle, turns],
  )

  const latestTurnId = turns.at(-1)?.id ?? null

  const isTurnOpen = (turn: TurnTraceEntry): boolean => {
    if (needle) return true
    if (turn.id in expandState.overrides) return Boolean(expandState.overrides[turn.id])
    if (expandState.mode === 'all') return true
    if (expandState.mode === 'none') return false
    return (
      turn.id === latestTurnId ||
      turn.status === 'running' ||
      turn.status === 'waiting'
    )
  }

  const allExpanded =
    turns.length > 0 && turns.every((turn) => isTurnOpen(turn))

  const toggleTurn = (turn: TurnTraceEntry) => {
    const nextOpen = !isTurnOpen(turn)
    setExpandState((prev) => ({
      ...prev,
      overrides: {
        ...prev.overrides,
        [turn.id]: nextOpen,
      },
    }))
  }

  const toggleAllTurns = () => {
    setExpandState((prev) => ({
      mode: allExpanded ? 'none' : 'all',
      version: prev.version + 1,
      overrides: {},
    }))
  }

  const hasTokenBreakdown =
    (summary.inputTokens ?? 0) > 0 || (summary.outputTokens ?? 0) > 0

  return (
    <div
      data-slot="turn-trace-view"
      className={cn('@container flex h-full min-h-0 w-full flex-col gap-2', className)}
    >
      {/* Cumulative Session Totals Across All Turns */}
      <div
        data-slot="turn-trace-totals"
        className="grid shrink-0 grid-cols-5 gap-px overflow-hidden rounded-xl border border-border/80 bg-border/70"
      >
        <div className="flex min-w-0 flex-col gap-0.5 bg-card px-2 py-1.5 @[420px]:px-2.5 @[420px]:py-2">
          <span className="truncate text-[10px] text-muted-foreground @[420px]:text-[11px]">
            Turns
          </span>
          <span className="text-xs font-semibold whitespace-nowrap text-foreground tabular-nums @[420px]:text-sm">
            {String(summary.turnCount)}
          </span>
        </div>

        <div className="flex min-w-0 flex-col gap-0.5 bg-card px-2 py-1.5 @[420px]:px-2.5 @[420px]:py-2">
          <span className="truncate text-[10px] text-muted-foreground @[420px]:text-[11px]">
            {isFr ? 'Durée' : 'Duration'}
          </span>
          <span className="text-xs font-semibold whitespace-nowrap text-foreground tabular-nums @[420px]:text-sm">
            {formatTraceDuration(summary.totalDurationSec)}
          </span>
        </div>

        <div className="flex min-w-0 flex-col gap-0.5 bg-card px-2 py-1.5 @[420px]:px-2.5 @[420px]:py-2">
          <span className="truncate text-[10px] text-muted-foreground @[420px]:text-[11px]">
            Tokens
          </span>
          <div className="flex items-baseline gap-1">
            <span className="text-xs font-semibold whitespace-nowrap text-foreground tabular-nums @[420px]:text-sm">
              {summary.totalTokens > 0 ? formatTraceTokens(summary.totalTokens) : '—'}
            </span>
            {hasTokenBreakdown ? (
              <span
                title={
                  isFr
                    ? `Prompt envoyés : ${formatTraceTokens(summary.inputTokens)} · Réponse reçus : ${formatTraceTokens(summary.outputTokens)}`
                    : `Prompt sent: ${formatTraceTokens(summary.inputTokens)} · Completion received: ${formatTraceTokens(summary.outputTokens)}`
                }
                className="hidden truncate text-[10px] text-muted-foreground tabular-nums @[480px]:inline"
              >
                {`${formatTraceTokens(summary.inputTokens)}↑ ${formatTraceTokens(summary.outputTokens)}↓`}
              </span>
            ) : null}
          </div>
        </div>

        <div className="flex min-w-0 flex-col gap-0.5 bg-card px-2 py-1.5 @[420px]:px-2.5 @[420px]:py-2">
          <span className="truncate text-[10px] text-muted-foreground @[420px]:text-[11px]">
            {isFr ? 'Outils' : 'Tools'}
          </span>
          <div className="flex items-baseline gap-1">
            <span className="text-xs font-semibold whitespace-nowrap text-foreground tabular-nums @[420px]:text-sm">
              {String(summary.toolCount)}
            </span>
            {summary.subagentCount > 0 ? (
              <span className="hidden truncate text-[10px] text-ctx-tools tabular-nums @[420px]:inline">
                {`+${String(summary.subagentCount)} ag.`}
              </span>
            ) : null}
          </div>
        </div>

        <div className="flex min-w-0 flex-col gap-0.5 bg-card px-2 py-1.5 @[420px]:px-2.5 @[420px]:py-2">
          <span className="truncate text-[10px] text-muted-foreground @[420px]:text-[11px]">
            {summary.errorCount > 0
              ? isFr
                ? 'Erreurs'
                : 'Errors'
              : isFr
                ? 'Étapes'
                : 'Steps'}
          </span>
          <span
            className={cn(
              'text-xs font-semibold whitespace-nowrap tabular-nums @[420px]:text-sm',
              summary.errorCount > 0 ? 'text-destructive' : 'text-foreground',
            )}
          >
            {summary.errorCount > 0
              ? String(summary.errorCount)
              : String(summary.stepCount)}
          </span>
        </div>
      </div>

      {/* Filter & Collapse/Expand All Toolbar */}
      <div data-slot="turn-trace-toolbar" className="flex shrink-0 items-center gap-1">
        <InputGroup className="flex-1">
          <InputGroupAddon>
            <Search className="size-3 text-muted-foreground" aria-hidden />
          </InputGroupAddon>
          <InputGroupInput
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && query) {
                setQuery('')
              }
            }}
            placeholder={
              isFr
                ? 'Filtrer les turns, outils ou sorties...'
                : 'Filter turns, tools, or outputs...'
            }
            aria-label={isFr ? 'Filtrer les traces' : 'Filter execution traces'}
          />
          {query ? (
            <InputGroupAddon align="inline-end">
              <InputGroupButton
                size="icon-xs"
                aria-label={isFr ? 'Effacer le filtre' : 'Clear filter'}
                onClick={() => setQuery('')}
              >
                <X aria-hidden />
              </InputGroupButton>
            </InputGroupAddon>
          ) : null}
        </InputGroup>

        {turns.length > 1 ? (
          <Button
            variant="ghost"
            size="icon-xs"
            onClick={toggleAllTurns}
            aria-label={
              allExpanded
                ? isFr
                  ? 'Replier tous les turns'
                  : 'Collapse all turns'
                : isFr
                  ? 'Déplier tous les turns'
                  : 'Expand all turns'
            }
            title={
              allExpanded
                ? isFr
                  ? 'Replier tous les turns'
                  : 'Collapse all turns'
                : isFr
                  ? 'Déplier tous les turns'
                  : 'Expand all turns'
            }
          >
            {allExpanded ? (
              <ChevronsDownUp aria-hidden />
            ) : (
              <ChevronsUpDown aria-hidden />
            )}
          </Button>
        ) : null}
      </div>

      {/* Turn-Grouped Accordion Waterfall */}
      {filteredTurns.length === 0 ? (
        <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-border/70 px-4 py-8 text-center text-xs text-muted-foreground">
          {isFr ? 'Aucun turn correspondant.' : 'No matching turns.'}
        </div>
      ) : (
        <ScrollArea className="min-h-0 flex-1">
          <div className="flex flex-col gap-2 pr-1">
            {filteredTurns.map((turn) => {
              const open = isTurnOpen(turn)
              const spanDomain = Math.max(0.1, turn.visualSpanSec)
              const visibleSteps = needle
                ? turn.steps.filter(
                    (step) =>
                      stepMatchesQuery(step, needle) ||
                      Boolean(turn.prompt?.toLowerCase().includes(needle)),
                  )
                : turn.steps
              const turnTokens = (turn.tokensIn ?? 0) + (turn.tokensOut ?? 0)

              return (
                <div
                  key={turn.id}
                  data-slot="turn-trace-card"
                  data-turn-index={turn.index}
                  data-open={open || undefined}
                  className="overflow-hidden rounded-xl border border-border/80 bg-card/90"
                >
                  {/* Collapsible Turn Summary Header */}
                  <button
                    type="button"
                    aria-expanded={open}
                    onClick={() => toggleTurn(turn)}
                    className="group flex w-full cursor-pointer items-center justify-between gap-2 px-2.5 py-2 text-start transition-colors outline-none hover:bg-muted/55 focus-visible:ring-2 focus-visible:ring-ring/50"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-1.5">
                      <ChevronRight
                        className={cn(
                          'size-3 shrink-0 text-muted-foreground transition-transform duration-150',
                          open && 'rotate-90',
                        )}
                        aria-hidden
                      />

                      <span className="shrink-0 rounded-md bg-secondary px-1.5 py-0.5 font-mono text-[11px] font-medium text-foreground tabular-nums">
                        {`Turn ${String(turn.index)}`}
                      </span>

                      {turn.status === 'running' ? (
                        <Spinner variant="bars" className="size-3 shrink-0" />
                      ) : turn.status === 'error' ? (
                        <AlertTriangle
                          className="size-3 shrink-0 text-destructive"
                          aria-hidden
                        />
                      ) : turn.status === 'interrupted' ? (
                        <Ban
                          className="size-3 shrink-0 text-muted-foreground"
                          aria-hidden
                        />
                      ) : turn.status === 'waiting' ? (
                        <Clock className="size-3 shrink-0 text-warning" aria-hidden />
                      ) : null}

                      <span className="min-w-0 flex-1 truncate text-xs font-medium text-foreground/90">
                        {turn.prompt ||
                          (isFr ? ' Exécution agentique' : 'Agent execution')}
                      </span>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5 text-[11px] text-muted-foreground tabular-nums">
                      {turn.toolCount > 0 ? (
                        <span>
                          {`${String(turn.toolCount)} ${
                            isFr
                              ? turn.toolCount > 1
                                ? 'outils'
                                : 'outil'
                              : turn.toolCount > 1
                                ? 'tools'
                                : 'tool'
                          }`}
                        </span>
                      ) : null}

                      {turn.subagentCount > 0 ? (
                        <Badge variant="secondary" size="sm">
                          {`${String(turn.subagentCount)} ag.`}
                        </Badge>
                      ) : null}

                      {turn.errorCount > 0 ? (
                        <Badge variant="destructive" size="sm">
                          {`${String(turn.errorCount)} err`}
                        </Badge>
                      ) : null}

                      {turnTokens > 0 ? (
                        <span
                          title={
                            turn.tokensIn !== undefined || turn.tokensOut !== undefined
                              ? `${formatTraceTokens(turn.tokensIn)}↑ ${formatTraceTokens(turn.tokensOut)}↓`
                              : undefined
                          }
                          className="hidden @[440px]:inline"
                        >
                          {`${formatTraceTokens(turnTokens)} tok`}
                        </span>
                      ) : null}

                      <span className="min-w-9 text-end font-mono font-medium whitespace-nowrap text-foreground">
                        {formatTraceDuration(turn.durationSec)}
                      </span>
                    </div>
                  </button>

                  {/* Expanded Per-Turn Waterfall + Inline Step Inspector */}
                  {open ? (
                    <div className="border-t border-border/65 bg-background/40 px-2.5 py-2">
                      {/* Relative 0s -> turnEnd Ruler */}
                      <div className="mb-1.5 flex items-center justify-between gap-2 px-1 text-[10px] text-muted-foreground/75 tabular-nums">
                        <span>
                          {isFr
                            ? `${String(visibleSteps.length)} ${
                                visibleSteps.length > 1 ? 'étapes' : 'étape'
                              }`
                            : `${String(visibleSteps.length)} ${
                                visibleSteps.length > 1 ? 'steps' : 'step'
                              }`}
                        </span>
                        <div className="flex w-24 shrink-0 items-center justify-between @[420px]:w-32 @[540px]:w-44">
                          <span>0s</span>
                          <span>{formatTraceDuration(spanDomain / 2)}</span>
                          <span>{formatTraceDuration(spanDomain)}</span>
                        </div>
                      </div>

                      <div className="flex flex-col gap-0.5">
                        {visibleSteps.map((step) => {
                          const isSelected = selectedStepId === step.id
                          const hasInspectable = Boolean(
                            step.input ||
                              step.output ||
                              step.error ||
                              step.tokensIn ||
                              step.tokensOut ||
                              step.tokens,
                          )

                          const startPct = Math.min(
                            94,
                            Math.max(0, (step.startOffsetSec / spanDomain) * 100),
                          )
                          const effectiveDur =
                            step.durationSec ??
                            Math.max(0.05, spanDomain - step.startOffsetSec)
                          const widthPct = Math.min(
                            100 - startPct,
                            Math.max(4, (effectiveDur / spanDomain) * 100),
                          )

                          const barVars = {
                            '--bar-start': `${startPct.toFixed(2)}%`,
                            '--bar-width': `${widthPct.toFixed(2)}%`,
                          } as CSSProperties

                          return (
                            <div key={step.id} className="flex flex-col">
                              <button
                                type="button"
                                data-slot="turn-trace-step"
                                aria-expanded={hasInspectable ? isSelected : undefined}
                                onClick={() => {
                                  if (!hasInspectable) return
                                  setSelectedStepId((prev) =>
                                    prev === step.id ? null : step.id,
                                  )
                                }}
                                className={cn(
                                  'flex h-7 w-full items-center justify-between gap-2 rounded-md px-1.5 text-start text-xs transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/50',
                                  hasInspectable
                                    ? 'cursor-pointer hover:bg-muted/65'
                                    : 'cursor-default',
                                  isSelected && 'bg-muted/80',
                                )}
                              >
                                <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden">
                                  <StepKindIcon kind={step.kind} status={step.status} />
                                  <span
                                    className={cn(
                                      'font-medium',
                                      step.detail && (step.kind === 'tool' || step.kind === 'subagent')
                                        ? 'max-w-28 shrink-0 truncate @[420px]:max-w-none'
                                        : 'min-w-0 truncate',
                                      step.status === 'error'
                                        ? 'text-destructive'
                                        : 'text-foreground',
                                    )}
                                  >
                                    {step.name}
                                  </span>
                                  {step.detail ? (
                                    <span
                                      className={cn(
                                        'min-w-0 flex-1 truncate font-mono text-[11px] text-muted-foreground',
                                        step.kind === 'tool' || step.kind === 'subagent'
                                          ? 'inline'
                                          : 'hidden @[440px]:inline',
                                      )}
                                    >
                                      {step.detail}
                                    </span>
                                  ) : null}
                                </div>

                                <div className="flex w-24 shrink-0 items-center gap-1.5 @[420px]:w-32 @[540px]:w-44">
                                  <div
                                    style={barVars}
                                    className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-muted"
                                  >
                                    <span
                                      className={cn(
                                        'absolute inset-y-0 start-(--bar-start) w-(--bar-width) rounded-full transition-all',
                                        stepBarClass(step.kind, step.status),
                                        step.status === 'running' && 'animate-pulse',
                                      )}
                                    />
                                  </div>
                                  <span className="w-9 shrink-0 text-end font-mono text-[10px] whitespace-nowrap text-muted-foreground tabular-nums">
                                    {step.status === 'running' &&
                                    step.durationSec === undefined
                                      ? '…'
                                      : formatTraceDuration(step.durationSec)}
                                  </span>
                                </div>
                              </button>

                              {/* Inline Step Payload & Timing Inspector */}
                              {isSelected && hasInspectable ? (
                                <div
                                  data-slot="turn-trace-step-inspector"
                                  className="mx-1.5 my-1 flex flex-col gap-2 rounded-lg border border-border/75 bg-card p-2.5 text-xs"
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground tabular-nums">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span>
                                        {`+${formatTraceDuration(step.startOffsetSec)}`}
                                      </span>
                                      {step.durationSec !== undefined ? (
                                        <span>
                                          {`${isFr ? 'Durée' : 'Duration'}: ${formatTraceDuration(step.durationSec)}`}
                                        </span>
                                      ) : null}
                                      {step.tokensIn || step.tokensOut ? (
                                        <span
                                          title={
                                            isFr
                                              ? 'Prompt envoyés (↑) / Réponse reçus (↓)'
                                              : 'Prompt sent (↑) / Completion received (↓)'
                                          }
                                        >
                                          {`Tokens: ${formatTraceTokens(step.tokensIn)}↑ / ${formatTraceTokens(step.tokensOut)}↓`}
                                        </span>
                                      ) : step.tokens ? (
                                        <span>
                                          {`Tokens: ${formatTraceTokens(step.tokens)}`}
                                        </span>
                                      ) : null}
                                    </div>
                                    {step.detail ? (
                                      <span className="truncate font-mono text-[11px] text-foreground/80">
                                        {step.detail}
                                      </span>
                                    ) : null}
                                  </div>

                                  {step.error ? (
                                    <div className="rounded-md bg-destructive/10 px-2.5 py-1.5 text-xs text-destructive">
                                      {step.error}
                                    </div>
                                  ) : null}

                                  {step.input ? (
                                    <div className="flex flex-col gap-1">
                                      <div className="flex items-center justify-between">
                                        <span className="text-[11px] font-medium text-muted-foreground">
                                          Input
                                        </span>
                                        <CopySnippetButton
                                          text={step.input}
                                          label="Copy input"
                                        />
                                      </div>
                                      <pre className="max-h-36 overflow-auto rounded-md bg-muted/55 p-2 font-mono text-[11px] leading-relaxed whitespace-pre-wrap break-all text-foreground">
                                        {step.input}
                                      </pre>
                                    </div>
                                  ) : null}

                                  {step.output ? (
                                    <div className="flex flex-col gap-1">
                                      <div className="flex items-center justify-between">
                                        <span className="text-[11px] font-medium text-muted-foreground">
                                          Output
                                        </span>
                                        <CopySnippetButton
                                          text={step.output}
                                          label="Copy output"
                                        />
                                      </div>
                                      <pre className="max-h-44 overflow-auto rounded-md bg-muted/55 p-2 font-mono text-[11px] leading-relaxed whitespace-pre-wrap break-all text-foreground">
                                        {step.output}
                                      </pre>
                                    </div>
                                  ) : null}
                                </div>
                              ) : null}
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  ) : null}
                </div>
              )
            })}
          </div>
        </ScrollArea>
      )}
    </div>
  )
}
