'use client'

import { type CSSProperties, useState } from 'react'
import { ChevronRight, Gauge, Minimize2, RefreshCw } from 'lucide-react'

import { useTideRuntime } from '@/components/tidert/tide-provider'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import {
  Popover,
  PopoverContent,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from '@/components/ui/popover'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import type { TideRuntimeStore } from '@/lib/tidert/client'
import type { TideContextBreakdown, TideReasoningEffort } from '@/lib/tidert/types'
import { cn } from '@/lib/utils'

function formatTokenCount(tokens: number): string {
  if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(2)}M`
  if (tokens >= 1_000) return `${(tokens / 1_000).toFixed(1)}k`
  return String(tokens)
}

function formatToolSchemaName(raw: string): string {
  const cleaned = raw.trim().replace(/^mcp_/, '').replaceAll('__', '.')
  return cleaned || raw
}

const RING_RADIUS = 8
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS

function CircularContextRing({
  ratio,
  tone,
  spinning = false,
}: {
  ratio: number
  tone: 'emerald' | 'amber' | 'destructive'
  spinning?: boolean
}) {
  const clamped = Math.max(0.1, Math.min(1, ratio))
  const strokeClass =
    tone === 'destructive'
      ? 'stroke-destructive'
      : tone === 'amber'
        ? 'stroke-warning'
        : 'stroke-success'

  return (
    <svg
      width={18}
      height={18}
      viewBox="0 0 20 20"
      aria-hidden
      className={cn('size-[18px] shrink-0', spinning && 'animate-spin')}
    >
      <circle
        cx="10"
        cy="10"
        r={RING_RADIUS}
        strokeWidth="2.4"
        className="fill-none stroke-muted-foreground/45"
      />
      <circle
        cx="10"
        cy="10"
        r={RING_RADIUS}
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeDasharray={RING_CIRCUMFERENCE}
        strokeDashoffset={RING_CIRCUMFERENCE * (1 - clamped)}
        className={cn(
          'origin-center -rotate-90 fill-none transition-[stroke-dashoffset,stroke] duration-300 ease-out',
          strokeClass,
        )}
      />
    </svg>
  )
}

type BreakdownSegment = {
  id: string
  label: string
  sublabel?: string
  tokens: number
  swatchClass: string
  expandableTools?: boolean
}

function buildBreakdownSegments(
  breakdown: TideContextBreakdown,
  isFr: boolean,
): BreakdownSegment[] {
  const core: BreakdownSegment[] = [
    {
      id: 'instructions',
      label: isFr ? 'Instructions système' : 'System prompt',
      tokens: breakdown.instructions ?? 0,
      swatchClass: 'bg-ctx-instructions',
    },
    {
      id: 'tools',
      label: isFr ? 'Définitions d’outils' : 'Tool definitions',
      tokens: breakdown.tools ?? 0,
      swatchClass: 'bg-ctx-tools',
      expandableTools: Boolean(breakdown.tool_list && breakdown.tool_list.length > 0),
    },
    {
      id: 'user',
      label: isFr ? 'Messages utilisateur' : 'User messages',
      sublabel:
        (breakdown.last_user ?? 0) > 0
          ? isFr
            ? `dernier : ${formatTokenCount(breakdown.last_user)}`
            : `last: ${formatTokenCount(breakdown.last_user)}`
          : undefined,
      tokens: breakdown.user ?? 0,
      swatchClass: 'bg-info',
    },
    {
      id: 'assistant',
      label: isFr ? 'Réponses de l’agent' : 'Agent replies',
      tokens: breakdown.assistant ?? 0,
      swatchClass: 'bg-success',
    },
    {
      id: 'tool_calls',
      label: isFr ? 'Appels d’outils' : 'Tool calls',
      tokens: breakdown.tool_calls ?? 0,
      swatchClass: 'bg-warning',
    },
    {
      id: 'tool_results',
      label: isFr ? 'Résultats d’outils' : 'Tool results',
      tokens: breakdown.tool_results ?? 0,
      swatchClass: 'bg-ctx-results',
    },
  ]

  const optional: BreakdownSegment[] = [
    {
      id: 'summary',
      label: isFr ? 'Résumé (compaction)' : 'Compaction summary',
      tokens: breakdown.summary ?? 0,
      swatchClass: 'bg-ctx-memory',
    },
    {
      id: 'recalls',
      label: isFr ? 'Mémoire rappelée' : 'Recalled memory',
      tokens: breakdown.recalls ?? 0,
      swatchClass: 'bg-ctx-memory',
    },
    {
      id: 'media',
      label: isFr ? 'Images & médias' : 'Images & media',
      tokens: breakdown.media ?? 0,
      swatchClass: 'bg-ctx-media',
    },
    {
      id: 'framing',
      label: isFr ? 'Encadrement modèle' : 'Provider framing',
      tokens: breakdown.framing ?? 0,
      swatchClass: 'bg-muted-foreground/55',
    },
  ]

  return [
    ...core.filter((seg) => seg.tokens > 0 || seg.id === 'instructions' || seg.id === 'tools'),
    ...optional.filter((seg) => seg.tokens > 0),
  ]
}

/**
 * Clickable circular `context_window` gauge + detailed `anytok` breakdown popover
 * (`GET /v1/conversations/{id}/context`, `event: context`, and `POST /v1/conversations/{id}/compact`).
 */
export function TideContextMeter({
  store,
  showCompactButton = true,
  hideWhenEmpty = false,
  locale,
}: {
  store?: TideRuntimeStore
  showCompactButton?: boolean
  hideWhenEmpty?: boolean
  locale?: string
}) {
  const { state, refreshContext, compact } = useTideRuntime(store)
  const [open, setOpen] = useState(false)
  const [loadingBreakdown, setLoadingBreakdown] = useState(false)
  const [compacting, setCompacting] = useState(false)
  const [toolsExpanded, setToolsExpanded] = useState(false)

  const isFr = locale?.startsWith('fr') ?? false
  const cw = state.contextWindow
  if (!cw && hideWhenEmpty) return null

  const used = cw?.used_tokens ?? 0
  const windowKnown = cw?.window_known !== false
  const effectiveMax = windowKnown ? (cw?.limit ?? cw?.max_tokens) : undefined
  const modelWindow = windowKnown ? (cw?.max_tokens ?? cw?.limit) : undefined
  const compactAt = windowKnown ? cw?.compact_at : undefined

  const rawRatio =
    windowKnown && cw?.ratio !== undefined && cw.ratio > 0
      ? Math.min(1, cw.ratio)
      : effectiveMax && effectiveMax > 0
        ? Math.min(1, used / effectiveMax)
        : null

  const pct = rawRatio !== null ? Math.min(100, Math.round(rawRatio * 100)) : null
  const visualRingRatio =
    rawRatio !== null
      ? rawRatio
      : used > 0
        ? Math.min(0.82, Math.max(0.14, Math.log10(Math.max(10, used)) / 6))
        : 0.06

  const tone: 'emerald' | 'amber' | 'destructive' =
    pct !== null && pct >= 85
      ? 'destructive'
      : pct !== null && pct >= 65
        ? 'amber'
        : 'emerald'

  const badgeVariant =
    tone === 'destructive' ? 'destructive' : tone === 'amber' ? 'amber' : 'green'

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen)
    if (nextOpen && state.conversationId) {
      setLoadingBreakdown(true)
      void refreshContext(state.conversationId).finally(() => {
        setLoadingBreakdown(false)
      })
    }
  }

  const handleManualRefresh = async () => {
    if (!state.conversationId) return
    setLoadingBreakdown(true)
    try {
      await refreshContext(state.conversationId)
    } finally {
      setLoadingBreakdown(false)
    }
  }

  const handleCompact = async () => {
    if (!state.conversationId) return
    setCompacting(true)
    try {
      await compact()
    } finally {
      setCompacting(false)
    }
  }

  const breakdown = cw?.breakdown ?? null
  const segments = breakdown ? buildBreakdownSegments(breakdown, isFr) : []
  const breakdownSum = segments.reduce((sum, seg) => sum + seg.tokens, 0)
  const breakdownDenom = Math.max(1, breakdownSum || breakdown?.total || used)

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger
        render={
          <Button
            variant="ghost"
            size="sm"
            data-slot="context-meter-trigger"
            aria-label={
              isFr
                ? 'Inspecter la fenêtre de contexte'
                : 'Inspect context window breakdown'
            }
          >
            <CircularContextRing
              ratio={visualRingRatio}
              tone={tone}
              spinning={compacting || Boolean(cw?.compacting)}
            />
            <span className="font-mono tabular-nums">
              {pct !== null
                ? `${String(pct)}%`
                : formatTokenCount(used)}
            </span>
            {pct !== null ? (
              <span className="hidden font-mono text-muted-foreground tabular-nums sm:inline">
                {`· ${formatTokenCount(used)}`}
              </span>
            ) : null}
          </Button>
        }
      />

      <PopoverContent
        align="end"
        data-slot="context-meter-popover"
        className="w-84"
      >
        <PopoverHeader>
          <div className="flex items-center justify-between gap-2">
            <PopoverTitle>
              {isFr ? 'Fenêtre de contexte' : 'Context window'}
            </PopoverTitle>
            <div className="flex items-center gap-1.5">
              {pct !== null ? (
                <Badge variant={badgeVariant} size="sm">
                  {`${(rawRatio! * 100).toFixed(1)}%`}
                </Badge>
              ) : breakdown?.exact ? (
                <Badge variant="green" size="sm">
                  Exact
                </Badge>
              ) : null}
              {state.conversationId ? (
                <Button
                  variant="ghost"
                  size="icon-xs"
                  loading={loadingBreakdown}
                  onClick={() => void handleManualRefresh()}
                  aria-label={isFr ? 'Actualiser la mesure' : 'Refresh context breakdown'}
                >
                  <RefreshCw className="size-3" aria-hidden />
                </Button>
              ) : null}
            </div>
          </div>

          <div className="flex flex-wrap items-baseline justify-between gap-2 pt-0.5 text-xs tabular-nums">
            <div className="flex items-baseline gap-1">
              <span className="text-base font-semibold text-foreground">
                {used.toLocaleString()}
              </span>
              <span className="text-muted-foreground">
                {modelWindow && modelWindow > 0
                  ? `/ ${formatTokenCount(modelWindow)} tokens`
                  : 'tokens'}
              </span>
            </div>

            {compactAt && compactAt > 0 ? (
              <span className="text-[11px] text-muted-foreground">
                {isFr
                  ? `Auto-compact : ${formatTokenCount(compactAt)}`
                  : `Auto-compact: ${formatTokenCount(compactAt)}`}
              </span>
            ) : null}
          </div>

          {segments.length > 0 && breakdownSum > 0 ? (
            <div
              data-slot="context-stacked-bar"
              className="mt-1 flex h-2 w-full gap-0.25 overflow-hidden rounded-full bg-muted"
            >
              {segments
                .filter((seg) => seg.tokens > 0)
                .map((seg) => (
                  <span
                    key={seg.id}
                    title={`${seg.label}: ${seg.tokens.toLocaleString()} tokens`}
                    style={
                      {
                        '--seg-w': `${Math.max(1.2, (seg.tokens / breakdownDenom) * 100).toFixed(2)}%`,
                      } as CSSProperties
                    }
                    className={cn('h-full w-(--seg-w) min-w-0.5 transition-all', seg.swatchClass)}
                  />
                ))}
            </div>
          ) : null}
        </PopoverHeader>

        {breakdown && segments.length > 0 ? (
          <div
            data-slot="context-breakdown-list"
            className="flex flex-col gap-1.5 border-t border-border/60 pt-2.5"
          >
            {segments.map((seg) => {
              const sharePct =
                seg.tokens > 0
                  ? Math.max(1, Math.round((seg.tokens / breakdownDenom) * 100))
                  : 0
              const toolList = seg.expandableTools ? (breakdown.tool_list ?? []) : []

              if (seg.expandableTools) {
                return (
                  <Collapsible
                    key={seg.id}
                    open={toolsExpanded}
                    onOpenChange={setToolsExpanded}
                    data-slot="context-breakdown-row"
                  >
                    <CollapsibleTrigger className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-md px-1 py-0.5 text-left text-xs transition-colors outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring/50">
                      <span className="flex min-w-0 items-center gap-1.5">
                        <span className={cn('size-2 shrink-0 rounded-full', seg.swatchClass)} />
                        <span className="truncate text-foreground/90">{seg.label}</span>
                        <span className="text-[11px] text-muted-foreground">
                          {`(${String(toolList.length)})`}
                        </span>
                        <ChevronRight
                          className={cn(
                            'size-3 shrink-0 text-muted-foreground transition-transform duration-150',
                            toolsExpanded && 'rotate-90',
                          )}
                          aria-hidden
                        />
                      </span>
                      <span className="flex shrink-0 items-center gap-2 font-mono text-[11.5px] tabular-nums">
                        <span className="text-foreground">{formatTokenCount(seg.tokens)}</span>
                        <span className="w-8 text-right text-muted-foreground">
                          {`${String(sharePct)}%`}
                        </span>
                      </span>
                    </CollapsibleTrigger>

                    <CollapsibleContent>
                      <div
                        data-slot="context-tool-list"
                        className="mt-1 ml-3.5 flex max-h-36 flex-col gap-1 overflow-y-auto border-l border-border/70 py-0.5 pr-1 pl-2.5"
                      >
                        {toolList.map((toolEntry, idx) => (
                          <div
                            key={`${toolEntry.name}-${String(idx)}`}
                            className="flex items-center justify-between gap-2 text-[11px]"
                          >
                            <span className="truncate font-mono text-muted-foreground">
                              {formatToolSchemaName(toolEntry.name)}
                            </span>
                            <span className="shrink-0 font-mono text-foreground/85 tabular-nums">
                              {formatTokenCount(toolEntry.tokens)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </CollapsibleContent>
                  </Collapsible>
                )
              }

              return (
                <div
                  key={seg.id}
                  data-slot="context-breakdown-row"
                  className="flex items-center justify-between gap-2 px-1 py-0.5 text-xs"
                >
                  <span className="flex min-w-0 items-center gap-1.5">
                    <span className={cn('size-2 shrink-0 rounded-full', seg.swatchClass)} />
                    <span className="truncate text-foreground/90">{seg.label}</span>
                    {seg.sublabel ? (
                      <span className="truncate text-[11px] text-muted-foreground">
                        {`(${seg.sublabel})`}
                      </span>
                    ) : null}
                  </span>
                  <span className="flex shrink-0 items-center gap-2 font-mono text-[11.5px] tabular-nums">
                    <span className="text-foreground">{formatTokenCount(seg.tokens)}</span>
                    <span className="w-8 text-right text-muted-foreground">
                      {seg.tokens > 0 ? `${String(sharePct)}%` : '0%'}
                    </span>
                  </span>
                </div>
              )
            })}
          </div>
        ) : (
          <p className="border-t border-border/60 pt-2.5 text-xs text-muted-foreground">
            {loadingBreakdown
              ? isFr
                ? 'Calcul exact des parties du contexte en cours…'
                : 'Measuring context parts with model tokenizer…'
              : isFr
                ? 'Le détail par partie s’affichera dès le premier tour mesuré.'
                : 'Part-by-part breakdown appears once the first turn is measured.'}
          </p>
        )}

        {cw?.summary ? (
          <details className="group border-t border-border/60 pt-2 text-xs">
            <summary className="flex cursor-pointer list-none items-center justify-between text-[11px] font-medium text-muted-foreground hover:text-foreground">
              <span>
                {isFr ? 'Voir le résumé de compaction actif' : 'View active compaction summary'}
              </span>
              <span className="text-[10px] text-muted-foreground/70 group-open:rotate-180">▾</span>
            </summary>
            <div className="mt-1.5 max-h-48 overflow-y-auto rounded-md border border-border/50 bg-muted/30 p-2 text-[11px] leading-relaxed whitespace-pre-wrap text-muted-foreground">
              {cw.summary}
            </div>
          </details>
        ) : null}

        {(showCompactButton && state.conversationId) || (cw && cw.compactions > 0) ? (
          <div className="flex items-center justify-between gap-2 border-t border-border/60 pt-2">
            <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
              {cw && cw.compactions > 0 ? (
                <Badge variant="neutral" size="sm">
                  {isFr
                    ? `Compacté ${String(cw.compactions)}×`
                    : `Compacted ${String(cw.compactions)}×`}
                </Badge>
              ) : breakdown?.exact ? (
                <span>
                  {isFr ? 'Mesure exacte · tokenizer' : 'Exact · model tokenizer'}
                </span>
              ) : null}
            </div>

            {showCompactButton && state.conversationId ? (
              <Button
                variant="outline"
                size="xs"
                disabled={state.status === 'running'}
                loading={compacting || Boolean(cw?.compacting)}
                onClick={() => void handleCompact()}
              >
                <Minimize2 aria-hidden />
                <span>{isFr ? 'Compacter' : 'Compact'}</span>
              </Button>
            ) : null}
          </div>
        ) : null}
      </PopoverContent>
    </Popover>
  )
}

const EFFORT_LEVELS: Array<{ value: string; effort: TideReasoningEffort; label: string }> = [
  { value: 'default', effort: '', label: 'Effort: Default' },
  { value: 'low', effort: 'low', label: 'Effort: Low' },
  { value: 'medium', effort: 'medium', label: 'Effort: Medium' },
  { value: 'high', effort: 'high', label: 'Effort: High' },
  { value: 'xhigh', effort: 'xhigh', label: 'Effort: Max' },
]

/**
 * Standalone `reasoning_effort` selector wired to `PATCH /v1/conversations/{id}`.
 */
export function TideReasoningEffortPicker({ store }: { store?: TideRuntimeStore }) {
  const { state, setReasoningEffort } = useTideRuntime(store)
  const currentValue = state.reasoningEffort || 'default'
  const currentLabel =
    EFFORT_LEVELS.find((item) => item.value === currentValue)?.label ?? 'Effort: Default'

  return (
    <div className="inline-flex items-center gap-1.5">
      <Gauge className="size-4 text-muted-foreground" aria-hidden />
      <Select
        value={currentValue}
        disabled={state.status === 'running'}
        onValueChange={(val) => {
          const picked = EFFORT_LEVELS.find((item) => item.value === val)
          void setReasoningEffort(picked ? picked.effort : '')
        }}
      >
        <SelectTrigger size="sm" aria-label="Reasoning effort">
          <SelectValue>{currentLabel}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          {EFFORT_LEVELS.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}
