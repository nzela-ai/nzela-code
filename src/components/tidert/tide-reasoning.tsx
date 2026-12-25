'use client'

import { useEffect, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { AnimatePresence, motion, MotionConfig } from 'motion/react'

import { useTideState } from '@/components/tidert/tide-provider'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Orb, type OrbVariant } from '@/components/ui/orb'
import { TextShimmer } from '@/components/ui/text-shimmer'
import type { TideRuntimeStore } from '@/lib/tidert/client'
import type { TideReasoningRecord } from '@/lib/tidert/types'
import { cn } from '@/lib/utils'

const LOADER_EASE = [0.16, 1, 0.3, 1] as const
const LOADER_STAGE_MS = 1850

const EN_WAITING_STAGES = [
  'Thinking',
  'Analyzing context',
  'Preparing response',
] as const

const FR_WAITING_STAGES = [
  'Réflexion',
  'Analyse du contexte',
  'Préparation de la réponse',
] as const

/**
 * Pre-response turn loader modeled directly on `<ReasoningSteps />`:
 * pairs the animated lattice `<Orb />` (`S3` -> `S2`) with `<TextShimmer />`
 * while waiting for the first runtime token, reasoning chunk, or tool call.
 */
export function TideTurnLoader({
  locale,
  discoveryActive = false,
  compacting = false,
  className,
}: {
  locale?: string
  discoveryActive?: boolean
  compacting?: boolean
  className?: string
}) {
  const isFr = locale?.startsWith('fr') ?? false
  const stages = isFr ? FR_WAITING_STAGES : EN_WAITING_STAGES
  const [step, setStep] = useState(0)

  useEffect(() => {
    if (discoveryActive || compacting) return
    if (step >= stages.length - 1) return
    const timer = window.setTimeout(() => {
      setStep((current) => Math.min(stages.length - 1, current + 1))
    }, LOADER_STAGE_MS)
    return () => window.clearTimeout(timer)
  }, [compacting, discoveryActive, stages.length, step])

  const activeStep = discoveryActive || compacting ? 1 : step
  const variant: OrbVariant = activeStep === 0 ? 'S3' : 'S2'
  const label = compacting
    ? isFr
      ? 'Compactage du contexte'
      : 'Compacting context'
    : discoveryActive
      ? isFr
        ? 'Recherche d’outils'
        : 'Discovering tools'
      : (stages[step] ?? stages[0])

  return (
    <MotionConfig reducedMotion="user">
      <div
        data-slot="tide-turn-loader"
        role="status"
        aria-live="polite"
        className={cn('flex items-center gap-1.5 py-1', className)}
      >
        <motion.span
          initial={{ opacity: 0, scale: 0.6 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.15, ease: LOADER_EASE }}
          className="flex size-5 shrink-0 items-center justify-center text-muted-foreground"
        >
          <Orb key={variant} variant={variant} label={label} />
        </motion.span>

        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={label}
            initial={{ opacity: 0, y: 6, filter: 'blur(2px)' }}
            animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
            exit={{ opacity: 0, y: -6, filter: 'blur(2px)' }}
            transition={{ duration: 0.15, ease: LOADER_EASE }}
            className="text-sm font-medium"
          >
            <TextShimmer duration={0.7}>{label}</TextShimmer>
          </motion.div>
        </AnimatePresence>
      </div>
    </MotionConfig>
  )
}

function formatElapsedSeconds(startedAt: string, endedAt?: string): string | null {
  const startMs = Date.parse(startedAt)
  const endMs = endedAt ? Date.parse(endedAt) : Date.now()
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) return null
  const secs = Math.max(1, Math.round((endMs - startMs) / 1000))
  return `${String(secs)}s`
}

export function TideReasoningItem({
  block,
  defaultOpen,
  locale,
}: {
  block: TideReasoningRecord
  defaultOpen?: boolean
  locale?: string
}) {
  const [open, setOpen] = useState(defaultOpen ?? block.streaming)
  const isFr = locale?.startsWith('fr') ?? false
  const duration = !block.streaming ? formatElapsedSeconds(block.startedAt, block.endedAt) : null
  const streamingLabel = isFr ? 'Réflexion' : 'Thinking'

  return (
    <div data-slot="tide-reasoning-item" className="min-w-0">
      <Collapsible open={open} onOpenChange={setOpen}>
        <CollapsibleTrigger className="inline-flex cursor-pointer items-center gap-1 rounded-md py-0.5 text-xs transition-colors outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50">
          {block.streaming ? (
            <>
              <span className="inline-flex text-muted-foreground">
                <Orb variant="S3" size={16} label={streamingLabel} />
              </span>
              <span className="font-medium">
                <TextShimmer duration={0.7}>{streamingLabel}</TextShimmer>
              </span>
            </>
          ) : (
            <>
              <span className="font-medium text-foreground/90">
                {isFr ? 'Réflexion' : 'Thought'}
              </span>
              {duration ? (
                <span className="text-muted-foreground">
                  {isFr ? `pendant ${duration}` : `for ${duration}`}
                </span>
              ) : null}
            </>
          )}
          <ChevronDown
            className={cn(
              'size-3.5 text-muted-foreground transition-transform duration-200',
              open && 'rotate-180',
            )}
            aria-hidden
          />
        </CollapsibleTrigger>

        {block.text.trim() ? (
          <CollapsibleContent>
            <div className="mt-1.5 max-h-48 overflow-y-auto rounded-xl border border-border/70 bg-muted/35 px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap text-muted-foreground">
              {block.text}
            </div>
          </CollapsibleContent>
        ) : null}
      </Collapsible>
    </div>
  )
}

/**
 * Standalone collapsible reasoning view wired to TideRT `thinking.delta` SSE chunks
 * and hydrated `?include=parts` (`type: "thinking"`) blocks.
 */
export function TideReasoning({
  reasoningId,
  store,
  defaultOpen,
  locale,
}: {
  reasoningId?: string
  store?: TideRuntimeStore
  defaultOpen?: boolean
  locale?: string
}) {
  const state = useTideState(store)

  if (reasoningId) {
    const target = state.reasoningBlocks[reasoningId]
    if (!target || (!target.streaming && !target.text.trim())) return null
    return <TideReasoningItem block={target} defaultOpen={defaultOpen} locale={locale} />
  }

  const blocks = Object.values(state.reasoningBlocks).filter(
    (item) => item.streaming || item.text.trim().length > 0,
  )
  if (blocks.length === 0) return null

  return (
    <div className="flex flex-col gap-2">
      {blocks.map((block) => (
        <TideReasoningItem
          key={block.id}
          block={block}
          defaultOpen={defaultOpen}
          locale={locale}
        />
      ))}
    </div>
  )
}
