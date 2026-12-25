'use client'

import type { ReactNode } from 'react'
import { ArrowRight, X } from 'lucide-react'
import { AnimatePresence, motion, MotionConfig } from 'motion/react'

import { Spinner } from '@/components/ui/spinner'
import { cn } from '@/lib/utils'

const BAR_EASE = [0.16, 1, 0.3, 1] as const

export type ModeSwitchRequest = {
  id: string
  from: string
  to: string
  fromIcon?: ReactNode
  toIcon?: ReactNode
  reason?: string
  durationSec?: number
}

/**
 * Opt-out automatic mode-transition bar docked above the prompt composer.
 *
 * When an autonomous agent invokes `change_mode`, the runtime opens a brief
 * confirmation window (`timeout_ms`) and applies the transition automatically
 * when the draining bar along the bottom edge empties — the user only acts
 * if they want to cancel the transition.
 */
export function ModeSwitchBar({
  request,
  onCancel,
  cancelling = false,
  locale,
  cancelLabel,
  className,
}: {
  request: ModeSwitchRequest | null | undefined
  onCancel: (id: string) => void
  cancelling?: boolean
  locale?: string
  cancelLabel?: string
  className?: string
}) {
  const isFr = locale?.startsWith('fr') ?? false
  const resolvedCancelLabel = cancelLabel ?? (isFr ? 'Annuler' : 'Cancel')

  return (
    <MotionConfig reducedMotion="user">
      <AnimatePresence initial={false} mode="wait">
        {request ? (
          <motion.div
            key={request.id}
            data-slot="mode-switch-bar"
            role="status"
            aria-live="polite"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 6 }}
            transition={{ duration: 0.2, ease: BAR_EASE }}
            className={cn(
              'relative w-full overflow-hidden rounded-xl border border-border/80 bg-card/95 px-3 py-2 text-card-foreground shadow-xs backdrop-blur-md',
              className,
            )}
          >
            <motion.div
              key={`drain-${request.id}`}
              aria-hidden
              data-slot="mode-switch-drain"
              initial={{ scaleX: 1 }}
              animate={{ scaleX: 0 }}
              transition={{
                duration: Math.max(0.4, request.durationSec ?? 10),
                ease: 'linear',
              }}
              className="pointer-events-none absolute inset-x-0 bottom-0 h-0.5 origin-left bg-info/85 rtl:origin-right"
            />

            <div className="flex items-center justify-between gap-2.5">
              <div className="flex min-w-0 flex-1 items-center gap-1.5 text-xs">
                <span className="shrink-0 text-muted-foreground">
                  {isFr ? 'L’agent passe du mode' : 'The agent is switching from'}
                </span>

                <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-muted/75 px-1.5 py-0.5 font-medium text-foreground">
                  {request.fromIcon}
                  <span>{request.from}</span>
                </span>

                <span className="inline-flex shrink-0 items-center text-muted-foreground">
                  <ArrowRight className="size-3 rtl:rotate-180" aria-hidden />
                </span>

                <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-info/15 px-1.5 py-0.5 font-medium text-info">
                  {request.toIcon}
                  <span>{request.to}</span>
                </span>

                {request.reason ? (
                  <span
                    title={request.reason}
                    className="hidden min-w-0 truncate text-muted-foreground sm:inline"
                  >
                    {`· ${request.reason}`}
                  </span>
                ) : null}
              </div>

              <button
                type="button"
                disabled={cancelling}
                onClick={() => onCancel(request.id)}
                data-slot="mode-switch-cancel"
                className="inline-flex h-6 shrink-0 cursor-pointer items-center gap-1 rounded-full bg-destructive/10 px-2.5 text-xs font-medium text-destructive transition-colors outline-none hover:bg-destructive/18 focus-visible:ring-2 focus-visible:ring-destructive/40 disabled:pointer-events-none disabled:opacity-50"
              >
                {cancelling ? (
                  <Spinner className="size-3" />
                ) : (
                  <X className="size-3" aria-hidden />
                )}
                <span>{resolvedCancelLabel}</span>
              </button>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </MotionConfig>
  )
}
