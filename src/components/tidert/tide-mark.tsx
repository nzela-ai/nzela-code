import type { CSSProperties } from 'react'

import { cn } from '@/lib/utils'

export type TideMarkAnimation = 'none' | 'lattice' | 'wave'

type LatticePoint = {
  id: string
  cx: number
  cy: number
  r: number
  fill: string
  delayMs: number
}

const LATTICE_CYCLE_MS = 2100

function buildLatticePoints(): LatticePoint[] {
  const raw: Array<{ id: string; cx: number; cy: number; r: number; fill: string }> = [
    // Top horizontal bar (7 dots across x = 12.5 .. 51.5 at y = 16.5)
    { id: 't0', cx: 12.5, cy: 16.5, r: 2.7, fill: 'var(--tide-mark-top)' },
    { id: 't1', cx: 19.0, cy: 16.5, r: 2.7, fill: 'var(--tide-mark-top)' },
    { id: 't2', cx: 25.5, cy: 16.5, r: 2.7, fill: 'var(--tide-mark-top)' },
    { id: 't3', cx: 32.0, cy: 16.5, r: 2.7, fill: 'var(--tide-mark-top)' },
    { id: 't4', cx: 38.5, cy: 16.5, r: 2.7, fill: 'var(--tide-mark-top)' },
    { id: 't5', cx: 45.0, cy: 16.5, r: 2.7, fill: 'var(--tide-mark-top)' },
    { id: 't6', cx: 51.5, cy: 16.5, r: 2.7, fill: 'var(--tide-mark-top)' },
    // Left wing (2 dots at y = 31.5)
    {
      id: 'wl0',
      cx: 12.5,
      cy: 31.5,
      r: 2.65,
      fill: 'color-mix(in oklab, var(--tide-mark-wing) 55%, var(--tide-mark-top))',
    },
    {
      id: 'wl1',
      cx: 19.0,
      cy: 31.5,
      r: 2.65,
      fill: 'color-mix(in oklab, var(--tide-mark-wing) 55%, var(--tide-mark-top))',
    },
    // Center vertical blue stem (4 dots down x = 32.0)
    { id: 's0', cx: 32.0, cy: 31.5, r: 2.8, fill: 'var(--tide-mark-stem)' },
    { id: 's1', cx: 32.0, cy: 38.0, r: 2.8, fill: 'var(--tide-mark-stem)' },
    { id: 's2', cx: 32.0, cy: 44.5, r: 2.8, fill: 'var(--tide-mark-stem)' },
    { id: 's3', cx: 32.0, cy: 51.0, r: 2.8, fill: 'var(--tide-mark-stem)' },
    // Right wing (2 dots at y = 31.5)
    {
      id: 'wr0',
      cx: 45.0,
      cy: 31.5,
      r: 2.65,
      fill: 'color-mix(in oklab, var(--tide-mark-wing) 55%, var(--tide-mark-top))',
    },
    {
      id: 'wr1',
      cx: 51.5,
      cy: 31.5,
      r: 2.65,
      fill: 'color-mix(in oklab, var(--tide-mark-wing) 55%, var(--tide-mark-top))',
    },
    // Signature teal accent dot
    { id: 'dot', cx: 49.0, cy: 46.5, r: 3.45, fill: 'var(--tide-mark-dot)' },
  ]

  // Diagonal phase wave matching `<Orb variant="S2" />`
  return raw.map((pt) => {
    const nx = (pt.cx - 12.5) / 39
    const ny = (pt.cy - 16.5) / 34.5
    const phase = (nx + ny) / 2
    return {
      ...pt,
      delayMs: Math.round(phase * (LATTICE_CYCLE_MS * 0.72)),
    }
  })
}

const LATTICE_POINTS = buildLatticePoints()

/**
 * Official TideRT geometric brand mark (`tide-mark-light.svg` / `tide-mark-dark.svg`).
 * Supports optional `<Orb />`-inspired idle animations (`lattice` dot constellation or
 * `wave` capsule phase sweep) for empty conversation states.
 */
export function TideMark({
  className,
  label,
  animation = 'none',
}: {
  className?: string
  label?: string
  animation?: TideMarkAnimation
}) {
  if (animation === 'lattice') {
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="4 6 56 56"
        role={label ? 'img' : undefined}
        aria-label={label}
        aria-hidden={label ? undefined : true}
        data-slot="tide-mark"
        data-animation="lattice"
        className={cn('size-5 shrink-0', className)}
      >
        {LATTICE_POINTS.map((pt) => (
          <circle
            key={pt.id}
            cx={pt.cx}
            cy={pt.cy}
            r={pt.r}
            fill={pt.fill}
            className="tide-mark-lattice-dot"
            style={{ '--tide-delay': `${String(pt.delayMs)}ms` } as CSSProperties}
          />
        ))}
      </svg>
    )
  }

  const isWave = animation === 'wave'

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="4 6 56 56"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      data-slot="tide-mark"
      data-animation={animation}
      className={cn('size-5 shrink-0', className)}
    >
      <rect
        x="8"
        y="12"
        width="48"
        height="9"
        rx="4.5"
        fill="var(--tide-mark-top)"
        className={isWave ? 'tide-mark-wave-part' : undefined}
        style={isWave ? ({ '--tide-delay': '0ms' } as CSSProperties) : undefined}
      />
      <rect
        x="8"
        y="27"
        width="14"
        height="9"
        rx="4.5"
        fill={
          isWave
            ? 'color-mix(in oklab, var(--tide-mark-wing) 65%, var(--tide-mark-top))'
            : 'var(--tide-mark-wing)'
        }
        className={isWave ? 'tide-mark-wave-part' : undefined}
        style={isWave ? ({ '--tide-delay': '220ms' } as CSSProperties) : undefined}
      />
      <rect
        x="27.5"
        y="27"
        width="9"
        height="28"
        rx="4.5"
        fill="var(--tide-mark-stem)"
        className={isWave ? 'tide-mark-wave-part' : undefined}
        style={isWave ? ({ '--tide-delay': '440ms' } as CSSProperties) : undefined}
      />
      <rect
        x="42"
        y="27"
        width="14"
        height="9"
        rx="4.5"
        fill={
          isWave
            ? 'color-mix(in oklab, var(--tide-mark-wing) 65%, var(--tide-mark-top))'
            : 'var(--tide-mark-wing)'
        }
        className={isWave ? 'tide-mark-wave-part' : undefined}
        style={isWave ? ({ '--tide-delay': '660ms' } as CSSProperties) : undefined}
      />
      <circle
        cx="49"
        cy="46"
        r="4.5"
        fill="var(--tide-mark-dot)"
        className={isWave ? 'tide-mark-wave-dot' : undefined}
        style={isWave ? ({ '--tide-delay': '880ms' } as CSSProperties) : undefined}
      />
    </svg>
  )
}
