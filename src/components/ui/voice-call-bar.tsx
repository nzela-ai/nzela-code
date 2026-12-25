'use client'

import { useEffect, useState } from 'react'
import { Mic, MicOff, Phone, PhoneOff } from 'lucide-react'
import { AnimatePresence, motion, MotionConfig } from 'motion/react'

import { Button } from '@/components/ui/button'
import { Orb } from '@/components/ui/orb'
import { cn } from '@/lib/utils'

export type VoiceCallStatus =
  | 'idle'
  | 'connecting'
  | 'listening'
  | 'speaking'
  | 'muted'
  | 'error'

function formatCallDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60)
  const secs = seconds % 60
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
}

/**
 * Pure, backend-agnostic real-time bidirectional voice session bar.
 *
 * Works with any WebRTC, LiveKit, or WebSocket audio transport and renders
 * call status, lattice orb activity, elapsed duration, live transcript preview,
 * microphone mute toggle, and hang-up controls.
 */
export function VoiceCallBar({
  status,
  muted = false,
  transcript,
  roomName,
  error,
  onStart,
  onEnd,
  onToggleMute,
  locale,
  compactTrigger = false,
  className,
}: {
  status: VoiceCallStatus
  muted?: boolean
  transcript?: string
  roomName?: string
  error?: string | null
  onStart?: () => void | Promise<void>
  onEnd?: () => void | Promise<void>
  onToggleMute?: () => void
  locale?: string
  compactTrigger?: boolean
  className?: string
}) {
  const isFr = locale?.startsWith('fr') ?? false
  const isActive =
    status === 'connecting' ||
    status === 'listening' ||
    status === 'speaking' ||
    status === 'muted'
  const [elapsedSec, setElapsedSec] = useState(0)
  const shouldTickTimer = isActive && status !== 'connecting'

  useEffect(() => {
    if (!shouldTickTimer) return
    const startedAt = Date.now()
    const timer = window.setInterval(() => {
      setElapsedSec(Math.max(0, Math.floor((Date.now() - startedAt) / 1000)))
    }, 500)
    return () => {
      window.clearInterval(timer)
      setElapsedSec(0)
    }
  }, [shouldTickTimer])

  if (!isActive && status !== 'error') {
    if (!onStart) return null
    return (
      <Button
        variant={compactTrigger ? 'ghost' : 'outline'}
        size="xs"
        data-slot="voice-call-start"
        onClick={() => {
          void onStart()
        }}
        className={className}
      >
        <Phone aria-hidden />
        <span>{isFr ? 'Session vocale' : 'Voice call'}</span>
      </Button>
    )
  }

  const effectiveStatus = muted && isActive ? 'muted' : status
  const statusLabel =
    effectiveStatus === 'connecting'
      ? isFr
        ? 'Connexion audio...'
        : 'Connecting voice...'
      : effectiveStatus === 'speaking'
        ? isFr
          ? 'L’agent parle'
          : 'Agent speaking'
        : effectiveStatus === 'muted'
          ? isFr
            ? 'Micro coupé'
            : 'Microphone muted'
          : effectiveStatus === 'error'
            ? isFr
              ? 'Erreur vocale'
              : 'Voice error'
            : isFr
              ? 'À l’écoute'
              : 'Listening'

  return (
    <MotionConfig reducedMotion="user">
      <AnimatePresence initial={false}>
        <motion.div
          key="voice-call-bar"
          data-slot="voice-call-bar"
          role="region"
          aria-label={isFr ? 'Session vocale en direct' : 'Live voice session'}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 6 }}
          transition={{ duration: 0.18 }}
          className={cn(
            'flex w-full items-center justify-between gap-3 rounded-xl border border-border/80 bg-card/95 px-3 py-2 text-card-foreground shadow-xs backdrop-blur-md',
            className,
          )}
        >
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <span
              className={cn(
                'inline-flex shrink-0 items-center justify-center',
                effectiveStatus === 'speaking'
                  ? 'text-info'
                  : effectiveStatus === 'error'
                    ? 'text-destructive'
                    : 'text-muted-foreground',
              )}
            >
              {effectiveStatus === 'muted' ? (
                <MicOff className="size-4" aria-hidden />
              ) : (
                <Orb
                  variant={effectiveStatus === 'speaking' ? 'S2' : 'S3'}
                  size={16}
                />
              )}
            </span>

            <div className="flex min-w-0 flex-1 items-center gap-2 text-xs">
              <span className="shrink-0 font-medium text-foreground">
                {statusLabel}
              </span>
              {isActive && status !== 'connecting' ? (
                <span className="shrink-0 font-mono text-[11px] text-muted-foreground tabular-nums">
                  {formatCallDuration(elapsedSec)}
                </span>
              ) : null}
              {roomName && !transcript && !error ? (
                <span className="hidden truncate text-[11px] text-muted-foreground sm:inline">
                  {`· ${roomName}`}
                </span>
              ) : null}
              {error ? (
                <span className="min-w-0 truncate text-destructive">
                  {`· ${error}`}
                </span>
              ) : transcript ? (
                <span className="min-w-0 truncate text-muted-foreground">
                  {`· ${transcript}`}
                </span>
              ) : null}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {isActive && onToggleMute ? (
              <Button
                variant={muted ? 'secondary' : 'ghost'}
                size="xs"
                onClick={onToggleMute}
                aria-pressed={muted}
                aria-label={
                  muted
                    ? isFr
                      ? 'Réactiver le micro'
                      : 'Unmute microphone'
                    : isFr
                      ? 'Couper le micro'
                      : 'Mute microphone'
                }
              >
                {muted ? <MicOff aria-hidden /> : <Mic aria-hidden />}
                <span className="hidden sm:inline">
                  {muted ? (isFr ? 'Muet' : 'Muted') : isFr ? 'Micro' : 'Mic'}
                </span>
              </Button>
            ) : null}

            {onEnd ? (
              <Button
                variant="destructive"
                size="xs"
                onClick={() => {
                  void onEnd()
                }}
              >
                <PhoneOff aria-hidden />
                <span>{isFr ? 'Quitter' : 'End'}</span>
              </Button>
            ) : null}
          </div>
        </motion.div>
      </AnimatePresence>
    </MotionConfig>
  )
}
