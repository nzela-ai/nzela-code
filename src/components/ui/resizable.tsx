'use client'

import { type ComponentProps, type CSSProperties, useCallback, useEffect, useRef, useState } from 'react'

import { cn } from '@/lib/utils'

export function ResizablePane({
  size,
  orientation = 'horizontal',
  className,
  style,
  ...props
}: ComponentProps<'div'> & {
  size: number
  orientation?: 'horizontal' | 'vertical'
}) {
  return (
    <div
      data-slot="resizable-pane"
      style={{ ...style, '--pane-size': `${String(size)}px` } as CSSProperties}
      className={cn(
        'min-h-0 shrink-0',
        orientation === 'horizontal' ? 'w-(--pane-size)' : 'h-(--pane-size)',
        className,
      )}
      {...props}
    />
  )
}

export function useResizableSize({
  defaultSize,
  min,
  max,
  storageKey,
}: {
  defaultSize: number
  min: number
  max: number
  storageKey?: string
}) {
  const clamp = useCallback(
    (val: number) => Math.round(Math.min(max, Math.max(min, val))),
    [max, min],
  )

  const [size, setSize] = useState<number>(() => {
    if (storageKey && typeof window !== 'undefined') {
      try {
        const raw = window.localStorage.getItem(storageKey)
        if (raw) {
          const parsed = Number(raw)
          if (Number.isFinite(parsed)) {
            return Math.round(Math.min(max, Math.max(min, parsed)))
          }
        }
      } catch {
        // Ignore storage errors in private contexts
      }
    }
    return Math.round(Math.min(max, Math.max(min, defaultSize)))
  })

  const effectiveSize = clamp(size)

  useEffect(() => {
    if (!storageKey || typeof window === 'undefined') return
    try {
      window.localStorage.setItem(storageKey, String(effectiveSize))
    } catch {
      // Ignore storage errors
    }
  }, [effectiveSize, storageKey])

  const adjustBy = useCallback(
    (delta: number) => {
      setSize((prev) => clamp(clamp(prev) + delta))
    },
    [clamp],
  )

  const setClamped = useCallback(
    (next: number) => {
      setSize(clamp(next))
    },
    [clamp],
  )

  const reset = useCallback(() => {
    setSize(clamp(defaultSize))
  }, [clamp, defaultSize])

  return {
    size: effectiveSize,
    setSize: setClamped,
    adjustBy,
    reset,
    min,
    max,
  }
}

export function ResizeHandle({
  orientation = 'horizontal',
  invert = false,
  value,
  min,
  max,
  label,
  withHandle = false,
  onResizeDelta,
  onReset,
  className,
}: {
  /** 'horizontal' resizes left/right columns (vertical bar); 'vertical' resizes top/bottom rows (horizontal bar). */
  orientation?: 'horizontal' | 'vertical'
  /** Set true when dragging left/up should increase the target panel size (e.g. a right-docked panel). */
  invert?: boolean
  value?: number
  min?: number
  max?: number
  label: string
  withHandle?: boolean
  onResizeDelta: (deltaPx: number) => void
  onReset?: () => void
  className?: string
}) {
  const [dragging, setDragging] = useState(false)
  const lastPosRef = useRef<number | null>(null)
  const isHorizontal = orientation === 'horizontal'

  useEffect(() => {
    if (!dragging || typeof document === 'undefined') return
    const prevCursor = document.body.style.cursor
    const prevSelect = document.body.style.userSelect
    document.body.style.cursor = isHorizontal ? 'col-resize' : 'row-resize'
    document.body.style.userSelect = 'none'
    return () => {
      document.body.style.cursor = prevCursor
      document.body.style.userSelect = prevSelect
    }
  }, [dragging, isHorizontal])

  const sign = invert ? -1 : 1

  return (
    <div
      role="separator"
      tabIndex={0}
      aria-label={label}
      aria-orientation={isHorizontal ? 'vertical' : 'horizontal'}
      aria-valuenow={value}
      aria-valuemin={min}
      aria-valuemax={max}
      data-slot="resize-handle"
      data-orientation={orientation}
      data-dragging={dragging ? '' : undefined}
      onDoubleClick={() => {
        onReset?.()
      }}
      onPointerDown={(event) => {
        if (event.button !== 0) return
        event.preventDefault()
        event.currentTarget.setPointerCapture(event.pointerId)
        lastPosRef.current = isHorizontal ? event.clientX : event.clientY
        setDragging(true)
      }}
      onPointerMove={(event) => {
        if (lastPosRef.current === null) return
        const current = isHorizontal ? event.clientX : event.clientY
        const rawDelta = current - lastPosRef.current
        if (rawDelta === 0) return
        lastPosRef.current = current
        const rtlFactor =
          isHorizontal &&
          typeof document !== 'undefined' &&
          document.dir === 'rtl'
            ? -1
            : 1
        onResizeDelta(rawDelta * sign * rtlFactor)
      }}
      onPointerUp={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
          event.currentTarget.releasePointerCapture(event.pointerId)
        }
        lastPosRef.current = null
        setDragging(false)
      }}
      onPointerCancel={() => {
        lastPosRef.current = null
        setDragging(false)
      }}
      onLostPointerCapture={() => {
        lastPosRef.current = null
        setDragging(false)
      }}
      onKeyDown={(event) => {
        const step = event.shiftKey ? 48 : 16
        if (isHorizontal && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
          event.preventDefault()
          const dir = event.key === 'ArrowRight' ? 1 : -1
          onResizeDelta(dir * step * sign)
        } else if (!isHorizontal && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
          event.preventDefault()
          const dir = event.key === 'ArrowDown' ? 1 : -1
          onResizeDelta(dir * step * sign)
        } else if (event.key === 'Enter' && onReset) {
          event.preventDefault()
          onReset()
        }
      }}
      className={cn(
        'group/resize relative z-20 shrink-0 touch-none select-none outline-none',
        isHorizontal
          ? 'w-px cursor-col-resize bg-border/70 after:absolute after:inset-y-0 after:-inset-x-1.5 after:content-[""]'
          : 'h-px w-full cursor-row-resize bg-border/70 after:absolute after:inset-x-0 after:-inset-y-1.5 after:content-[""]',
        'transition-colors duration-150 hover:bg-foreground/40 focus-visible:bg-ring data-dragging:bg-foreground/60',
        className,
      )}
    >
      {withHandle ? (
        <span
          aria-hidden
          className={cn(
            'pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-border transition-colors duration-150 group-hover/resize:bg-foreground/50 group-data-dragging/resize:bg-foreground/75',
            isHorizontal ? 'h-6 w-1' : 'h-1 w-8',
          )}
        />
      ) : null}
    </div>
  )
}
