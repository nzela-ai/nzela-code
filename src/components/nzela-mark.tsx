import { useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/utils'

const VIEW_W = 30
const VIEW_H = 20
const ROWS = 6
const SAMPLES = 72
const STROKE_W = 1.05
const PAD_X = 0.6
const TOP_BASE = VIEW_H * 0.3
const BOTTOM_BASE = VIEW_H * 0.9
const SPAN_Y = BOTTOM_BASE - TOP_BASE
const INNER_W = VIEW_W - PAD_X * 2
const CLEARANCE = STROKE_W * 0.85

const STATIC_PATHS: readonly [string, string, string, string, string, string] = [
  'M0.60 6.00 L3.00 6.00 L5.40 6.00 L7.80 5.97 L8.04 5.96 M19.56 4.56 L20.04 4.79 L20.52 5.00 L21.00 5.20 L21.48 5.37 L21.96 5.52 L22.44 5.64 L23.16 5.78 L24.12 5.90 L25.56 5.97 L27.48 6.00 L29.40 6.00',
  'M0.60 8.40 L1.80 8.37 L2.76 8.30 L3.72 8.17 L4.44 8.01 L5.16 7.81 L5.88 7.57 L6.12 7.48 M10.68 6.46 L11.40 6.30 L12.12 6.04 L12.84 5.66 L13.56 5.17 L14.28 4.65 L14.76 4.31 L15.24 4.02 L15.72 3.81 L16.20 3.68 L16.56 3.66 L16.92 3.69 L17.40 3.84 L17.88 4.08 L18.36 4.42 L19.08 5.03 L19.80 5.71 L20.52 6.37 L21.24 6.95 L21.96 7.43 L22.68 7.78 L23.40 8.03 L24.36 8.23 L25.56 8.35 L27.24 8.39 L29.40 8.40',
  'M0.60 10.80 L1.80 10.72 L2.76 10.54 L3.48 10.31 L4.20 9.95 L4.92 9.47 L5.64 8.88 L6.36 8.24 L7.08 7.62 L7.56 7.28 L8.04 7.02 L8.52 6.86 L9.00 6.82 L9.48 6.89 L9.96 7.07 L10.44 7.33 L11.16 7.83 L11.88 8.35 L12.60 8.83 L13.32 9.20 L14.04 9.43 L14.76 9.55 L15.72 9.57 L16.92 9.46 L18.12 9.32 L18.60 9.28 M24.60 10.14 L25.32 10.34 L26.04 10.50 L27.00 10.65 L28.20 10.76 L29.40 10.80',
  'M0.60 13.20 L2.52 13.15 L3.96 13.02 L5.16 12.82 L6.36 12.53 L7.56 12.22 L8.76 11.97 L9.96 11.82 L10.92 11.78 M16.68 11.43 L17.40 11.09 L18.12 10.65 L18.84 10.15 L19.56 9.66 L20.04 9.39 L20.52 9.19 L21.00 9.08 L21.36 9.07 L21.72 9.12 L22.20 9.27 L22.68 9.53 L23.16 9.87 L23.88 10.48 L24.60 11.13 L25.32 11.73 L26.04 12.24 L26.76 12.63 L27.48 12.89 L28.44 13.10 L29.40 13.20',
  'M0.60 15.60 L3.72 15.58 L5.40 15.50 L6.36 15.37 L7.32 15.12 L8.04 14.83 L8.76 14.43 L9.48 13.92 L10.20 13.32 L10.92 12.70 L11.64 12.09 L12.36 11.60 L12.84 11.36 L13.32 11.22 L13.80 11.18 L14.28 11.24 L14.76 11.40 L15.24 11.63 L15.96 12.08 L16.68 12.57 L17.40 13.04 L18.12 13.43 L18.84 13.71 L19.80 13.94 L21.24 14.15 L22.44 14.37 L23.64 14.68 L24.84 15.03 L26.04 15.31 L27.48 15.51 L29.40 15.60',
  'M0.60 18.00 L4.44 17.98 L6.12 17.90 L7.32 17.74 L8.28 17.52 L9.24 17.19 L10.20 16.77 L11.16 16.31 L11.88 16.00 L12.60 15.77 L13.32 15.64 L13.80 15.63 L14.28 15.67 L15.00 15.84 L15.72 16.11 L16.68 16.54 L17.64 16.99 L18.60 17.36 L19.56 17.64 L20.76 17.84 L22.44 17.96 L25.08 18.00 L29.40 18.00',
]

const ROW_OPACITIES = [0.38, 0.52, 0.95, 0.72, 0.86, 1] as const

function computeAnimatedWavePaths(
  t: number,
): [string, string, string, string, string, string] {
  const peaks = [
    {
      rowNorm: 0.16,
      rowSigma: 0.13,
      cx: 0.56 + 0.14 * Math.sin(t * 1.15),
      sigma: 0.11,
      ampNorm: 0.25 * (0.85 + 0.18 * Math.cos(t * 1.8)),
    },
    {
      rowNorm: 0.38,
      rowSigma: 0.13,
      cx: 0.29 + 0.13 * Math.cos(t * 1.3 + 0.7),
      sigma: 0.1,
      ampNorm: 0.24 * (0.85 + 0.18 * Math.sin(t * 1.7)),
    },
    {
      rowNorm: 0.6,
      rowSigma: 0.13,
      cx: 0.71 - 0.14 * Math.sin(t * 1.25 + 1.4),
      sigma: 0.105,
      ampNorm: 0.25 * (0.85 + 0.18 * Math.cos(t * 1.9 + 1.1)),
    },
    {
      rowNorm: 0.84,
      rowSigma: 0.14,
      cx: 0.46 + 0.12 * Math.sin(t * 1.4 + 2.2),
      sigma: 0.11,
      ampNorm: 0.23 * (0.85 + 0.18 * Math.sin(t * 2.1 + 0.4)),
    },
  ]

  const yGrid: Float64Array[] = []
  for (let r = 0; r < ROWS; r++) {
    const depth = r / (ROWS - 1)
    const baseY = TOP_BASE + depth * SPAN_Y
    const rowY = new Float64Array(SAMPLES + 1)
    for (let c = 0; c <= SAMPLES; c++) {
      const nx = c / SAMPLES
      const env = Math.pow(Math.sin(Math.PI * nx), 0.7)
      let lift = Math.sin(nx * 12 + t * 2.2 + r * 0.85) * (VIEW_H * 0.011) * env
      for (const pk of peaks) {
        const dr = (depth - pk.rowNorm) / pk.rowSigma
        if (Math.abs(dr) > 2.6) continue
        const dx = (nx - pk.cx) / pk.sigma
        if (Math.abs(dx) > 3.4) continue
        lift += pk.ampNorm * VIEW_H * Math.exp(-0.5 * dr * dr) * Math.exp(-0.5 * dx * dx) * env
      }
      rowY[c] = baseY - Math.max(0, lift)
    }
    yGrid.push(rowY)
  }

  const horizonMinY = new Float64Array(SAMPLES + 1).fill(Infinity)
  const out = new Array<string>(ROWS)

  for (let r = ROWS - 1; r >= 0; r--) {
    const rowY = yGrid[r]!
    const segs: string[] = []
    let cur: string[] = []
    for (let c = 0; c <= SAMPLES; c++) {
      const y = rowY[c]!
      const vis = r === ROWS - 1 || y <= horizonMinY[c]! - CLEARANCE
      if (vis) {
        const x = PAD_X + (c / SAMPLES) * INNER_W
        cur.push(`${cur.length === 0 ? 'M' : 'L'}${x.toFixed(2)} ${y.toFixed(2)}`)
      } else if (cur.length > 0) {
        if (cur.length >= 2) segs.push(cur.join(' '))
        cur = []
      }
    }
    if (cur.length >= 2) segs.push(cur.join(' '))
    for (let c = 0; c <= SAMPLES; c++) {
      if (rowY[c]! < horizonMinY[c]!) horizonMinY[c] = rowY[c]!
    }
    out[r] = segs.join(' ')
  }

  return out as [string, string, string, string, string, string]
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
      const elapsed = (now - t0) * 0.0014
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
      viewBox="0 0 30 20"
      fill="none"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      onPointerEnter={hoverAnimate ? () => setHovered(true) : undefined}
      onPointerLeave={hoverAnimate ? () => setHovered(false) : undefined}
      className={cn('h-4.5 w-[27px] shrink-0 text-current', className)}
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
