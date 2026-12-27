import { useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/utils'

const VIEW_W = 30
const VIEW_H = 20
const ROWS = 6
const SAMPLES = 72
const STROKE_W = 1.05
const PAD_X = 0.6
const TOP_BASE = VIEW_H * 0.22
const BOTTOM_BASE = VIEW_H * 0.82
const SPAN_Y = BOTTOM_BASE - TOP_BASE
const INNER_W = VIEW_W - PAD_X * 2
const CLEARANCE = STROKE_W * 0.85

const STATIC_PATHS: readonly [string, string, string, string, string, string] = [
  'M0.60 4.40 L3.00 4.40 L5.40 4.40 L7.80 4.37 L8.04 4.36 M19.56 2.96 L21.48 3.77 L22.92 4.14 L25.32 4.37 L27.72 4.40 L29.40 4.40',
  'M0.60 6.80 L3.00 6.67 L4.68 6.35 L6.12 5.88 M10.68 4.86 L11.64 4.63 L12.36 4.32 L13.32 3.74 L15.00 2.56 L15.48 2.30 L15.96 2.13 L16.44 2.06 L16.92 2.09 L17.40 2.24 L17.88 2.48 L18.60 3.01 L20.76 4.97 L21.48 5.52 L22.20 5.96 L23.16 6.36 L24.36 6.63 L26.76 6.79 L29.16 6.80 L29.40 6.80',
  'M0.60 9.20 L2.28 9.05 L3.24 8.80 L3.96 8.49 L4.68 8.05 L5.88 7.07 L7.08 6.02 L7.56 5.68 L8.04 5.42 L8.52 5.26 L9.00 5.22 L9.48 5.29 L9.96 5.47 L10.68 5.89 L12.36 7.08 L13.08 7.49 L13.80 7.77 L14.52 7.92 L15.72 7.97 L18.12 7.72 L18.60 7.68 M24.60 8.54 L26.76 9.02 L29.16 9.19 L29.40 9.20',
  'M0.60 11.60 L3.00 11.52 L5.40 11.16 L7.80 10.56 L9.96 10.22 L10.92 10.18 M16.68 9.83 L17.40 9.49 L19.80 7.92 L20.28 7.68 L20.76 7.52 L21.24 7.46 L21.72 7.52 L22.20 7.67 L22.68 7.93 L23.40 8.46 L25.32 10.13 L26.04 10.64 L26.76 11.03 L27.72 11.36 L29.40 11.60',
  'M0.60 14.00 L3.00 13.99 L5.40 13.90 L6.84 13.66 L7.80 13.34 L8.52 12.97 L9.48 12.32 L11.64 10.49 L12.36 10.00 L12.84 9.76 L13.32 9.62 L13.80 9.58 L14.28 9.64 L14.76 9.80 L15.48 10.17 L17.64 11.58 L18.60 12.03 L19.80 12.34 L22.20 12.72 L24.60 13.37 L27.00 13.86 L29.40 14.00',
  'M0.60 16.40 L3.00 16.40 L5.40 16.35 L7.32 16.14 L8.76 15.76 L11.16 14.71 L12.36 14.24 L13.08 14.07 L13.80 14.03 L14.52 14.12 L15.48 14.41 L17.88 15.49 L19.32 15.98 L21.48 16.31 L23.88 16.39 L26.28 16.40 L28.68 16.40 L29.40 16.40',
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
