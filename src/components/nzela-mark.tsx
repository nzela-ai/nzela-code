import { useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/utils'

const VIEW_W = 24
const VIEW_H = 18
const ROWS = 5
const SAMPLES = 48
const STROKE_W = 1.4
const PAD_X = 1
const TOP_PAD = VIEW_H * 0.45
const BOTTOM_PAD = VIEW_H * 0.09
const USABLE_H = VIEW_H - TOP_PAD - BOTTOM_PAD
const INNER_W = VIEW_W - PAD_X * 2

const STATIC_PATHS: readonly [string, string, string, string, string] = [
  'M1.00 8.10 L1.46 8.09 L1.92 8.05 L2.38 8.00 L2.83 7.98 L3.29 7.96 L3.75 7.96 L4.21 7.95 L4.67 7.91 L5.13 7.64 L5.58 7.06 L6.04 6.46 L6.50 5.90 L6.96 5.40 L7.42 5.01 L7.88 4.73 L8.33 4.55 L8.79 4.47 L9.25 4.45 L9.71 4.47 L10.17 4.50 L10.63 4.51 L11.08 4.50 L11.54 4.46 L12.00 4.36 L12.46 4.19 L12.92 3.87 L13.38 3.58 L13.83 3.35 L14.29 3.18 L14.75 3.09 L15.21 3.10 L15.67 3.23 L16.13 3.48 L16.58 3.84 L17.04 4.32 L17.50 4.89 L17.96 5.51 L18.42 6.14 L18.88 6.65 L19.33 7.00 L19.79 7.31 L20.25 7.57 L20.71 7.77 L21.17 7.92 L21.63 8.01 L22.08 8.06 L22.54 8.09 L23.00 8.10',
  'M1.00 10.17 L1.46 10.16 L1.92 10.12 L2.38 10.08 L2.83 10.04 L3.29 9.99 L3.75 9.91 L4.21 9.75 L4.67 9.51 L5.13 9.07 L5.58 8.49 L6.04 7.89 L6.50 7.32 L6.96 6.83 L7.42 6.44 L7.88 6.16 L8.33 5.98 L8.79 5.90 L9.25 5.88 L9.71 5.90 L10.17 5.92 L10.63 5.94 L11.08 5.93 L11.54 5.88 L12.00 5.79 L12.46 5.62 L12.92 5.30 L13.38 5.01 L13.83 4.77 L14.29 4.60 L14.75 4.52 L15.21 4.53 L15.67 4.66 L16.13 4.91 L16.58 5.27 L17.04 5.75 L17.50 6.32 L17.96 6.94 L18.42 7.57 L18.88 8.17 L19.33 8.71 L19.79 9.16 L20.25 9.52 L20.71 9.77 L21.17 9.95 L21.63 10.06 L22.08 10.13 L22.54 10.16 L23.00 10.17',
  'M1.00 12.24 L1.46 12.23 L1.92 12.20 L2.38 12.17 L2.83 12.10 L3.29 11.98 L3.75 11.76 L4.21 11.44 L4.67 11.01 L5.13 10.50 L5.58 9.91 L6.04 9.31 L6.50 8.75 L6.96 8.26 L7.42 7.87 L7.88 7.59 L8.33 7.41 L8.79 7.33 L9.25 7.31 L9.71 7.33 L10.17 7.35 L10.63 7.37 L11.08 7.35 L11.54 7.31 L12.00 7.22 L12.46 7.08 L12.92 6.90 L13.38 6.69 L13.83 6.47 L14.29 6.27 L14.75 6.14 L15.21 6.11 L15.67 6.23 L16.13 6.50 L16.58 6.93 L17.04 7.52 L17.50 8.20 L17.96 8.91 L18.42 9.63 L18.88 10.28 L19.33 10.83 L19.79 11.27 L20.25 11.61 L20.71 11.85 L21.17 12.02 L21.63 12.13 L22.08 12.20 L22.54 12.23 L23.00 12.24',
  'M1.00 14.31 L1.46 14.31 L1.92 14.29 L2.38 14.26 L2.83 14.17 L3.29 13.99 L3.75 13.72 L4.21 13.33 L4.67 12.85 L5.13 12.29 L5.58 11.69 L6.04 11.08 L6.50 10.50 L6.96 9.98 L7.42 9.54 L7.88 9.20 L8.33 8.96 L8.79 8.83 L9.25 8.81 L9.71 8.88 L10.17 9.03 L10.63 9.23 L11.08 9.43 L11.54 9.62 L12.00 9.76 L12.46 9.82 L12.92 9.78 L13.38 9.67 L13.83 9.52 L14.29 9.36 L14.75 9.26 L15.21 9.26 L15.67 9.40 L16.13 9.69 L16.58 10.11 L17.04 10.65 L17.50 11.24 L17.96 11.84 L18.42 12.40 L18.88 12.89 L19.33 13.29 L19.79 13.60 L20.25 13.84 L20.71 14.02 L21.17 14.15 L21.63 14.24 L22.08 14.29 L22.54 14.31 L23.00 14.31',
  'M1.00 16.38 L1.46 16.38 L1.92 16.38 L2.38 16.36 L2.83 16.26 L3.29 16.10 L3.75 15.86 L4.21 15.56 L4.67 15.19 L5.13 14.79 L5.58 14.35 L6.04 13.91 L6.50 13.47 L6.96 13.05 L7.42 12.68 L7.88 12.38 L8.33 12.17 L8.79 12.07 L9.25 12.08 L9.71 12.21 L10.17 12.44 L10.63 12.71 L11.08 13.00 L11.54 13.25 L12.00 13.42 L12.46 13.50 L12.92 13.49 L13.38 13.40 L13.83 13.28 L14.29 13.17 L14.75 13.13 L15.21 13.17 L15.67 13.33 L16.13 13.59 L16.58 13.93 L17.04 14.30 L17.50 14.69 L17.96 15.05 L18.42 15.36 L18.88 15.62 L19.33 15.83 L19.79 15.99 L20.25 16.13 L20.71 16.24 L21.17 16.32 L21.63 16.37 L22.08 16.38 L22.54 16.38 L23.00 16.38',
]

const ROW_OPACITIES = [0.44, 0.58, 1, 0.86, 1] as const

function computeAnimatedWavePaths(t: number): [string, string, string, string, string] {
  const peaks = [
    {
      rowNorm: 0.36,
      rowSigmaNorm: 0.42,
      cx: 0.65 + 0.085 * Math.sin(t * 1.45),
      sigma: 0.125,
      ampNorm: 0.35 * (0.86 + 0.16 * Math.cos(t * 2.1)),
    },
    {
      rowNorm: 0.66,
      rowSigmaNorm: 0.42,
      cx: 0.31 - 0.075 * Math.sin(t * 1.45 + 0.9),
      sigma: 0.118,
      ampNorm: 0.28 * (0.86 + 0.16 * Math.sin(t * 1.9 + 0.6)),
    },
    {
      rowNorm: 0.85,
      rowSigmaNorm: 0.35,
      cx: 0.5 + 0.11 * Math.cos(t * 1.15),
      sigma: 0.165,
      ampNorm: 0.11 * (0.8 + 0.25 * Math.sin(t * 2.6)),
    },
  ]

  const yGrid: Float64Array[] = []
  for (let r = 0; r < ROWS; r++) {
    const depth = r / (ROWS - 1)
    const baseY = TOP_PAD + depth * USABLE_H
    const rowY = new Float64Array(SAMPLES + 1)
    for (let c = 0; c <= SAMPLES; c++) {
      const nx = c / SAMPLES
      const centerEnv = Math.sin(Math.PI * Math.min(1, Math.max(0, (nx - 0.02) / 0.96)))
      const env = Math.pow(Math.max(0, centerEnv), 0.85)

      let lift =
        (Math.sin(nx * 13 + t * 2.4 + r * 0.6) * 0.024 +
          Math.cos(nx * 23 - t * 1.8 + r * 0.95) * 0.013) *
        VIEW_H *
        env

      for (const pk of peaks) {
        const dr = (r - pk.rowNorm * (ROWS - 1)) / Math.max(1, (ROWS - 1) * pk.rowSigmaNorm)
        if (Math.abs(dr) > 3.0) continue
        const dx = (nx - pk.cx) / pk.sigma
        if (Math.abs(dx) > 3.6) continue
        const rowFalloff = Math.exp(-0.5 * dr * dr)
        lift += pk.ampNorm * VIEW_H * rowFalloff * Math.exp(-0.5 * dx * dx) * env
      }

      rowY[c] = baseY - Math.max(0, lift)
    }
    yGrid.push(rowY)
  }

  const minGap = STROKE_W * 1.02
  for (let c = 0; c <= SAMPLES; c++) {
    for (let r = ROWS - 2; r >= 0; r--) {
      if (yGrid[r]![c]! > yGrid[r + 1]![c]! - minGap) {
        yGrid[r]![c] = yGrid[r + 1]![c]! - minGap
      }
    }
  }

  const out: string[] = []
  for (let r = 0; r < ROWS; r++) {
    const parts: string[] = []
    const rowY = yGrid[r]!
    for (let c = 0; c <= SAMPLES; c++) {
      const x = PAD_X + (c / SAMPLES) * INNER_W
      parts.push(`${c === 0 ? 'M' : 'L'}${x.toFixed(2)} ${rowY[c]!.toFixed(2)}`)
    }
    out.push(parts.join(' '))
  }
  return out as [string, string, string, string, string]
}

export function NzelaMark({
  className,
  label,
  animated = false,
  hoverAnimate = false,
}: {
  className?: string
  label?: string
  animated?: boolean
  hoverAnimate?: boolean
}) {
  const [hovered, setHovered] = useState(false)
  const pathRefs = useRef<Array<SVGPathElement | null>>([])
  const isAnimating = animated || (hoverAnimate && hovered)

  useEffect(() => {
    if (!isAnimating || typeof window === 'undefined') {
      for (let r = 0; r < ROWS; r++) {
        pathRefs.current[r]?.setAttribute('d', STATIC_PATHS[r]!)
      }
      return
    }

    const reduced =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduced) return

    let raf = 0
    const t0 = performance.now()
    const tick = (now: number) => {
      const elapsed = 1.85 + (now - t0) * 0.0014
      const next = computeAnimatedWavePaths(elapsed)
      for (let r = 0; r < ROWS; r++) {
        pathRefs.current[r]?.setAttribute('d', next[r]!)
      }
      raf = window.requestAnimationFrame(tick)
    }
    raf = window.requestAnimationFrame(tick)
    return () => {
      if (raf) window.cancelAnimationFrame(raf)
    }
  }, [isAnimating])

  return (
    <svg
      viewBox="0 0 24 18"
      fill="none"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      onPointerEnter={hoverAnimate ? () => setHovered(true) : undefined}
      onPointerLeave={hoverAnimate ? () => setHovered(false) : undefined}
      className={cn('h-4.5 w-6 shrink-0 text-current', className)}
    >
      {STATIC_PATHS.map((d, r) => (
        <path
          key={r}
          ref={(el) => {
            pathRefs.current[r] = el
          }}
          d={d}
          stroke={r === 2 ? '#3d9cff' : 'currentColor'}
          strokeOpacity={ROW_OPACITIES[r]}
          strokeWidth={STROKE_W}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}
    </svg>
  )
}
