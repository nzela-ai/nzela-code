'use client'

import { useEffect, useId, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  BarChart3,
  Check,
  Code2,
  Copy,
  Download,
  Eye,
  Maximize2,
  Minimize2,
  RotateCcw,
  Workflow,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { CodeBlock } from '@/components/ui/code-block'
import { Spinner } from '@/components/ui/spinner'
import { cn } from '@/lib/utils'

const ZOOM_STEPS = [75, 90, 100, 110, 125, 150] as const
type ZoomStep = (typeof ZOOM_STEPS)[number]

const ZOOM_SCALE_CLASS: Record<ZoomStep, string> = {
  75: 'scale-75',
  90: 'scale-90',
  100: 'scale-100',
  110: 'scale-110',
  125: 'scale-125',
  150: 'scale-150',
}

const DARK_MERMAID_VARS = {
  darkMode: true,
  background: 'transparent',
  fontFamily: 'ui-sans-serif, system-ui, -apple-system, sans-serif',
  fontSize: '13px',
  primaryColor: '#162032',
  primaryTextColor: '#f1f5f9',
  primaryBorderColor: '#3b82f6',
  secondaryColor: '#1e293b',
  secondaryTextColor: '#e2e8f0',
  secondaryBorderColor: '#475569',
  tertiaryColor: '#0f172a',
  tertiaryTextColor: '#cbd5e1',
  tertiaryBorderColor: '#334155',
  lineColor: '#64748b',
  textColor: '#e2e8f0',
  mainBkg: '#162032',
  nodeBorder: '#3b82f6',
  clusterBkg: '#0f172a',
  clusterBorder: '#334155',
  defaultLinkColor: '#64748b',
  titleColor: '#f8fafc',
  edgeLabelBackground: '#0f172a',
  actorBkg: '#162032',
  actorBorder: '#3b82f6',
  actorTextColor: '#f1f5f9',
  actorLineColor: '#475569',
  signalColor: '#94a3b8',
  signalTextColor: '#f1f5f9',
  labelBoxBkgColor: '#1e293b',
  labelBoxBorderColor: '#334155',
  labelTextColor: '#e2e8f0',
  loopTextColor: '#cbd5e1',
  noteBkgColor: '#1e293b',
  noteTextColor: '#e2e8f0',
  noteBorderColor: '#475569',
  activationBkgColor: '#1d4ed8',
  activationBorderColor: '#60a5fa',
  sequenceNumberColor: '#f8fafc',
}

const LIGHT_MERMAID_VARS = {
  darkMode: false,
  background: 'transparent',
  fontFamily: 'ui-sans-serif, system-ui, -apple-system, sans-serif',
  fontSize: '13px',
  primaryColor: '#eff6ff',
  primaryTextColor: '#0f172a',
  primaryBorderColor: '#2563eb',
  secondaryColor: '#f1f5f9',
  secondaryTextColor: '#1e293b',
  secondaryBorderColor: '#94a3b8',
  tertiaryColor: '#f8fafc',
  tertiaryTextColor: '#334155',
  tertiaryBorderColor: '#cbd5e1',
  lineColor: '#64748b',
  textColor: '#0f172a',
  mainBkg: '#eff6ff',
  nodeBorder: '#2563eb',
  clusterBkg: '#f8fafc',
  clusterBorder: '#cbd5e1',
  defaultLinkColor: '#64748b',
  titleColor: '#0f172a',
  edgeLabelBackground: '#ffffff',
  actorBkg: '#eff6ff',
  actorBorder: '#2563eb',
  actorTextColor: '#0f172a',
  actorLineColor: '#94a3b8',
  signalColor: '#475569',
  signalTextColor: '#0f172a',
  labelBoxBkgColor: '#f1f5f9',
  labelBoxBorderColor: '#cbd5e1',
  labelTextColor: '#0f172a',
  loopTextColor: '#334155',
  noteBkgColor: '#fefce8',
  noteTextColor: '#1e293b',
  noteBorderColor: '#cbd5e1',
  activationBkgColor: '#dbeafe',
  activationBorderColor: '#2563eb',
  sequenceNumberColor: '#ffffff',
}

function useIsDarkTheme(): boolean {
  const [isDark, setIsDark] = useState(() =>
    typeof document !== 'undefined'
      ? document.documentElement.classList.contains('dark')
      : true,
  )

  useEffect(() => {
    if (typeof document === 'undefined') return
    const root = document.documentElement
    const sync = () => setIsDark(root.classList.contains('dark'))
    sync()
    const observer = new MutationObserver(sync)
    observer.observe(root, { attributes: true, attributeFilter: ['class', 'data-theme'] })
    return () => observer.disconnect()
  }, [])

  return isDark
}

export function detectMermaidDiagramKind(code: string): string {
  const firstLine =
    code
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find((l) => Boolean(l) && !l.startsWith('%%')) ?? ''
  const lower = firstLine.toLowerCase()
  if (lower.startsWith('sequencediagram')) return 'Sequence'
  if (lower.startsWith('erdiagram')) return 'ER Diagram'
  if (lower.startsWith('classdiagram')) return 'Class Diagram'
  if (lower.startsWith('statediagram')) return 'State Machine'
  if (lower.startsWith('gantt')) return 'Timeline'
  if (lower.startsWith('timeline')) return 'Timeline'
  if (lower.startsWith('mindmap')) return 'Mindmap'
  if (lower.startsWith('pie')) return 'Distribution'
  if (lower.startsWith('xychart')) return 'Chart'
  if (lower.startsWith('gitgraph')) return 'Git Graph'
  if (lower.startsWith('architecture')) return 'Architecture'
  if (lower.startsWith('quadrantchart')) return 'Quadrant'
  if (lower.startsWith('flowchart') || lower.startsWith('graph')) return 'Flowchart'
  return 'Diagram'
}

/**
 * Repairs common LLM Mermaid syntax quirks (e.g. unquoted parentheses or slashes inside `[label (detail)]`)
 * when raw Mermaid parsing rejects the input.
 */
function sanitizeMermaidSource(source: string): string {
  return source
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim()
      if (!trimmed || trimmed.startsWith('%%')) return line
      return line.replace(
        /\b([A-Za-z0-9_.-]+)\[([^\]"\n]*[()/:][^\]"\n]*)\]/g,
        (_m, id: string, label: string) => `${id}["${label.replaceAll('"', "'")}"]`,
      )
    })
    .join('\n')
}

function sanitizeSvgMarkup(rawSvg: string): string {
  if (typeof DOMParser === 'undefined') return ''
  try {
    const parser = new DOMParser()
    const doc = parser.parseFromString(rawSvg, 'image/svg+xml')
    const svg = doc.querySelector('svg')
    if (!svg) return ''

    for (const bad of svg.querySelectorAll('script, iframe, object, embed')) {
      bad.remove()
    }
    for (const el of svg.querySelectorAll('*')) {
      const attrs = Array.from(el.attributes)
      for (const attr of attrs) {
        const name = attr.name.toLowerCase()
        const val = attr.value.trim().toLowerCase()
        if (name.startsWith('on') || val.startsWith('javascript:')) {
          el.removeAttribute(attr.name)
        }
      }
    }

    svg.classList.add('max-w-full', 'h-auto')
    return svg.outerHTML
  } catch {
    return ''
  }
}

function downloadSvgBlob(svgMarkup: string, baseName: string) {
  if (!svgMarkup || typeof window === 'undefined') return
  const blob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `${baseName}.svg`
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 250)
}

/**
 * Interactive, theme-synchronized Mermaid diagram renderer (`flowchart`, `sequenceDiagram`,
 * `erDiagram`, `stateDiagram-v2`, `classDiagram`, `mindmap`, `xychart-beta`, `pie`, etc.)
 * with lazy code-splitting, zoom controls, source toggle, `.svg` export, and fullscreen lightbox.
 */
export function MermaidDiagram({
  code,
  title,
  streaming = false,
  className,
}: {
  code: string
  title?: string
  streaming?: boolean
  className?: string
}) {
  const reactId = useId().replaceAll(/[^a-zA-Z0-9]/g, '')
  const isDark = useIsDarkTheme()
  const kindLabel = useMemo(() => detectMermaidDiagramKind(code), [code])

  const [renderResult, setRenderResult] = useState<{
    svg: string
    error: string | null
    key: string
  }>({ svg: '', error: null, key: '' })
  const [showSource, setShowSource] = useState(false)
  const [zoomIdx, setZoomIdx] = useState(2)
  const [copied, setCopied] = useState(false)
  const [fullscreen, setFullscreen] = useState(false)

  const trimmed = code.trim()
  const requestKey = `${isDark ? 'dark' : 'light'}:${trimmed}`

  useEffect(() => {
    if (!trimmed) return
    let cancelled = false
    const renderDomId = `tide-mmd-${reactId}-${String(Date.now()).slice(-5)}`

    const cleanupOrphan = (id: string) => {
      if (typeof document === 'undefined') return
      document.getElementById(id)?.remove()
      document.getElementById(`d${id}`)?.remove()
    }

    const timer = window.setTimeout(
      () => {
        void (async () => {
          try {
            const mod = await import('mermaid')
            const mermaid = mod.default
            mermaid.initialize({
              startOnLoad: false,
              securityLevel: 'strict',
              suppressErrorRendering: true,
              theme: 'base',
              themeVariables: isDark ? DARK_MERMAID_VARS : LIGHT_MERMAID_VARS,
              flowchart: {
                curve: 'basis',
                padding: 14,
                useMaxWidth: true,
              },
              sequence: {
                useMaxWidth: true,
                actorMargin: 42,
                messageMargin: 32,
                boxMargin: 10,
              },
            })

            let renderedSvg = ''
            try {
              const out = await mermaid.render(renderDomId, trimmed)
              renderedSvg = out.svg
            } catch {
              cleanupOrphan(renderDomId)
              const retryId = `${renderDomId}-san`
              try {
                const repaired = sanitizeMermaidSource(trimmed)
                const out = await mermaid.render(retryId, repaired)
                renderedSvg = out.svg
              } finally {
                cleanupOrphan(retryId)
              }
            } finally {
              cleanupOrphan(renderDomId)
            }

            if (!cancelled && renderedSvg) {
              setRenderResult({ svg: renderedSvg, error: null, key: requestKey })
            }
          } catch (err) {
            cleanupOrphan(renderDomId)
            if (!cancelled && !streaming) {
              setRenderResult((prev) => ({
                svg: prev.key === requestKey ? prev.svg : '',
                error: err instanceof Error ? err.message : 'Invalid Mermaid syntax',
                key: requestKey,
              }))
            }
          }
        })()
      },
      streaming ? 160 : 15,
    )

    return () => {
      cancelled = true
      window.clearTimeout(timer)
      cleanupOrphan(renderDomId)
    }
  }, [isDark, reactId, requestKey, streaming, trimmed])

  const zoom = ZOOM_STEPS[zoomIdx] ?? 100
  const hasSvg = Boolean(renderResult.svg)
  const isRendering = !hasSvg && !renderResult.error

  const handleCopy = () => {
    if (typeof navigator === 'undefined' || !navigator.clipboard) return
    void navigator.clipboard.writeText(trimmed).then(() => {
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1400)
    })
  }

  const renderToolbar = (inModal: boolean) => (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 bg-muted/25 px-3 py-1.5">
      <div className="flex min-w-0 items-center gap-1.5">
        <Workflow className="size-3.5 shrink-0 text-info" aria-hidden />
        <span className="truncate text-xs font-medium text-foreground">
          {title || kindLabel}
        </span>
        {title ? (
          <Badge variant="outline" size="sm">
            {kindLabel}
          </Badge>
        ) : null}
      </div>

      <div className="flex shrink-0 items-center gap-0.5">
        {!showSource && hasSvg ? (
          <>
            <Button
              variant="ghost"
              size="icon-xs"
              disabled={zoomIdx <= 0}
              aria-label="Zoom out"
              title="Zoom out"
              onClick={() => setZoomIdx((i) => Math.max(0, i - 1))}
            >
              <ZoomOut aria-hidden />
            </Button>
            <Button
              variant="ghost"
              size="xs"
              aria-label="Reset zoom"
              title="Reset zoom"
              onClick={() => setZoomIdx(2)}
            >
              <span className="font-mono tabular-nums">{`${String(zoom)}%`}</span>
            </Button>
            <Button
              variant="ghost"
              size="icon-xs"
              disabled={zoomIdx >= ZOOM_STEPS.length - 1}
              aria-label="Zoom in"
              title="Zoom in"
              onClick={() =>
                setZoomIdx((i) => Math.min(ZOOM_STEPS.length - 1, i + 1))
              }
            >
              <ZoomIn aria-hidden />
            </Button>
          </>
        ) : null}

        <Button
          variant={showSource ? 'secondary' : 'ghost'}
          size="xs"
          onClick={() => setShowSource((prev) => !prev)}
        >
          {showSource ? <Eye aria-hidden /> : <Code2 aria-hidden />}
          <span>{showSource ? 'Diagram' : 'Code'}</span>
        </Button>

        {hasSvg ? (
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label="Download SVG"
            title="Download SVG"
            onClick={() =>
              downloadSvgBlob(
                renderResult.svg,
                (title || kindLabel).toLowerCase().replaceAll(/[^a-z0-9]+/g, '-'),
              )
            }
          >
            <Download aria-hidden />
          </Button>
        ) : null}

        <Button
          variant="ghost"
          size="icon-xs"
          aria-label="Copy Mermaid source"
          title="Copy Mermaid source"
          onClick={handleCopy}
        >
          {copied ? (
            <Check className="size-3 text-success" aria-hidden />
          ) : (
            <Copy aria-hidden />
          )}
        </Button>

        <Button
          variant="ghost"
          size="icon-xs"
          aria-label={inModal ? 'Exit fullscreen' : 'Fullscreen diagram'}
          title={inModal ? 'Exit fullscreen' : 'Fullscreen diagram'}
          onClick={() => setFullscreen((prev) => !prev)}
        >
          {inModal ? <Minimize2 aria-hidden /> : <Maximize2 aria-hidden />}
        </Button>
      </div>
    </div>
  )

  const renderViewport = (inModal: boolean) => {
    if (showSource || (!hasSvg && renderResult.error && !streaming)) {
      return (
        <div className="p-2.5">
          {renderResult.error && !showSource ? (
            <p className="mb-2 rounded-lg border border-border/70 bg-muted/40 px-2.5 py-1.5 text-xs text-muted-foreground">
              {`Diagram source (${kindLabel})`}
            </p>
          ) : null}
          <CodeBlock
            language="text"
            filename="mermaid"
            lineNumbers
            download={false}
            code={trimmed}
          />
        </div>
      )
    }

    if (isRendering) {
      return (
        <div className="flex min-h-36 items-center justify-center gap-2 px-4 py-8 text-xs text-muted-foreground">
          <Spinner variant="bars" className="size-3.5 shrink-0" />
          <span>Rendering diagram</span>
        </div>
      )
    }

    return (
      <div
        className={cn(
          'overflow-auto bg-muted/15 p-4',
          inModal ? 'min-h-0 flex-1' : 'max-h-128',
        )}
      >
        <div
          className={cn(
            'flex min-w-fit origin-top justify-center transition-transform duration-150 [&_svg]:h-auto [&_svg]:max-w-full',
            ZOOM_SCALE_CLASS[zoom],
          )}
          dangerouslySetInnerHTML={{ __html: renderResult.svg }}
        />
      </div>
    )
  }

  return (
    <>
      <figure
        data-slot="mermaid-diagram"
        className={cn(
          'overflow-hidden rounded-xl border border-border/80 bg-card text-card-foreground shadow-2xs',
          className,
        )}
      >
        {renderToolbar(false)}
        {renderViewport(false)}
      </figure>

      {fullscreen && typeof document !== 'undefined'
        ? createPortal(
            <div
              role="dialog"
              aria-modal="true"
              aria-label={title || kindLabel}
              className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm sm:p-8"
              onClick={(event) => {
                if (event.target === event.currentTarget) setFullscreen(false)
              }}
            >
              <div className="flex h-full max-h-full w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-border bg-card text-card-foreground shadow-xl">
                {renderToolbar(true)}
                {renderViewport(true)}
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  )
}

/**
 * Sandboxed inline `<svg>` block viewer with zoom, `.svg` export, source toggle, and fullscreen view.
 */
export function SvgGraphicBlock({
  svgCode,
  title = 'Vector Graphic',
  className,
}: {
  svgCode: string
  title?: string
  className?: string
}) {
  const cleanSvg = useMemo(() => sanitizeSvgMarkup(svgCode), [svgCode])
  const [showSource, setShowSource] = useState(false)
  const [zoomIdx, setZoomIdx] = useState(2)
  const [fullscreen, setFullscreen] = useState(false)

  if (!cleanSvg) {
    return (
      <CodeBlock
        language="html"
        filename="graphic.svg"
        lineNumbers
        code={svgCode}
      />
    )
  }

  const zoom = ZOOM_STEPS[zoomIdx] ?? 100

  const renderCard = (inModal: boolean) => (
    <figure
      data-slot="svg-graphic-block"
      className={cn(
        'flex flex-col overflow-hidden rounded-xl border border-border/80 bg-card text-card-foreground shadow-2xs',
        inModal && 'h-full max-h-full w-full max-w-5xl rounded-2xl shadow-xl',
        className,
      )}
    >
      <div className="flex items-center justify-between gap-2 border-b border-border/70 bg-muted/25 px-3 py-1.5">
        <span className="truncate text-xs font-medium text-foreground">{title}</span>
        <div className="flex items-center gap-0.5">
          {!showSource ? (
            <>
              <Button
                variant="ghost"
                size="icon-xs"
                disabled={zoomIdx <= 0}
                aria-label="Zoom out"
                onClick={() => setZoomIdx((i) => Math.max(0, i - 1))}
              >
                <ZoomOut aria-hidden />
              </Button>
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label="Reset zoom"
                onClick={() => setZoomIdx(2)}
              >
                <RotateCcw aria-hidden />
              </Button>
              <Button
                variant="ghost"
                size="icon-xs"
                disabled={zoomIdx >= ZOOM_STEPS.length - 1}
                aria-label="Zoom in"
                onClick={() =>
                  setZoomIdx((i) => Math.min(ZOOM_STEPS.length - 1, i + 1))
                }
              >
                <ZoomIn aria-hidden />
              </Button>
            </>
          ) : null}
          <Button
            variant={showSource ? 'secondary' : 'ghost'}
            size="xs"
            onClick={() => setShowSource((p) => !p)}
          >
            {showSource ? <Eye aria-hidden /> : <Code2 aria-hidden />}
            <span>{showSource ? 'Preview' : 'SVG'}</span>
          </Button>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label="Download SVG"
            onClick={() => downloadSvgBlob(cleanSvg, 'diagram')}
          >
            <Download aria-hidden />
          </Button>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={inModal ? 'Close fullscreen' : 'Fullscreen'}
            onClick={() => setFullscreen((p) => !p)}
          >
            {inModal ? <X aria-hidden /> : <Maximize2 aria-hidden />}
          </Button>
        </div>
      </div>

      {showSource ? (
        <div className="p-2.5">
          <CodeBlock language="html" filename="graphic.svg" code={svgCode} />
        </div>
      ) : (
        <div
          className={cn(
            'overflow-auto p-4',
            inModal ? 'min-h-0 flex-1' : 'max-h-112',
          )}
        >
          <div
            className={cn(
              'flex origin-top justify-center transition-transform duration-150 [&_svg]:h-auto [&_svg]:max-w-full',
              ZOOM_SCALE_CLASS[zoom],
            )}
            dangerouslySetInnerHTML={{ __html: cleanSvg }}
          />
        </div>
      )}
    </figure>
  )

  return (
    <>
      {renderCard(false)}
      {fullscreen && typeof document !== 'undefined'
        ? createPortal(
            <div
              role="dialog"
              aria-modal="true"
              className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm sm:p-8"
              onClick={(e) => {
                if (e.target === e.currentTarget) setFullscreen(false)
              }}
            >
              {renderCard(true)}
            </div>,
            document.body,
          )
        : null}
    </>
  )
}

export type DataChartSpec = {
  type?: 'bar' | 'horizontal-bar' | 'line' | 'area' | 'donut' | 'pie'
  title?: string
  subtitle?: string
  unit?: string
  labels?: string[]
  series?: Array<{ name: string; values: number[] }>
  data?: Array<{ label: string; value: number }>
}

const SERIES_STROKES = [
  'var(--info)',
  'var(--success)',
  'var(--warning)',
  'var(--primary)',
  'var(--destructive)',
]

const SERIES_DOT_BG = [
  'bg-info',
  'bg-success',
  'bg-warning',
  'bg-primary',
  'bg-destructive',
]

function normalizeChartSpec(raw: string): DataChartSpec | null {
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>
    if (!parsed || typeof parsed !== 'object') return null
    const typeRaw = typeof parsed.type === 'string' ? parsed.type.toLowerCase() : 'bar'
    const type: DataChartSpec['type'] =
      typeRaw === 'line' ||
      typeRaw === 'area' ||
      typeRaw === 'donut' ||
      typeRaw === 'pie' ||
      typeRaw === 'horizontal-bar'
        ? typeRaw
        : 'bar'

    let labels: string[] = Array.isArray(parsed.labels)
      ? parsed.labels.map(String)
      : []
    let series: Array<{ name: string; values: number[] }> = []

    if (Array.isArray(parsed.series)) {
      series = parsed.series
        .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
        .map((s, idx) => ({
          name: typeof s.name === 'string' ? s.name : `Series ${String(idx + 1)}`,
          values: Array.isArray(s.values) ? s.values.map((v) => Number(v) || 0) : [],
        }))
    } else if (Array.isArray(parsed.data)) {
      const rows = parsed.data.filter(
        (d): d is Record<string, unknown> => Boolean(d && typeof d === 'object'),
      )
      labels = rows.map((r, i) =>
        typeof r.label === 'string'
          ? r.label
          : typeof r.name === 'string'
            ? r.name
            : `#${String(i + 1)}`,
      )
      series = [
        {
          name: typeof parsed.title === 'string' ? parsed.title : 'Value',
          values: rows.map((r) => Number(r.value ?? r.count ?? 0) || 0),
        },
      ]
    }

    if (labels.length === 0 || series.length === 0) return null
    return {
      type,
      title: typeof parsed.title === 'string' ? parsed.title : undefined,
      subtitle: typeof parsed.subtitle === 'string' ? parsed.subtitle : undefined,
      unit: typeof parsed.unit === 'string' ? parsed.unit : '',
      labels,
      series,
    }
  } catch {
    return null
  }
}

function formatChartVal(value: number, unit = ''): string {
  const formatted =
    Math.abs(value) >= 1_000_000
      ? `${(value / 1_000_000).toFixed(1)}M`
      : Math.abs(value) >= 10_000
        ? `${(value / 1_000).toFixed(1)}k`
        : Number.isInteger(value)
          ? String(value)
          : value.toFixed(2)
  return unit ? `${formatted}${unit}` : formatted
}

/**
 * Declarative vector SVG chart renderer (`bar`, `horizontal-bar`, `line`, `area`, `donut`/`pie`)
 * for ```chart JSON blocks inside architectural plans, benchmarks, and artifacts.
 */
export function DataChartBlock({
  specJson,
  className,
}: {
  specJson: string
  className?: string
}) {
  const spec = useMemo(() => normalizeChartSpec(specJson), [specJson])
  const [hoverIdx, setHoverIdx] = useState<number | null>(null)
  const [showJson, setShowJson] = useState(false)

  if (!spec || !spec.labels || !spec.series) {
    return (
      <CodeBlock
        language="json"
        filename="chart.json"
        lineNumbers
        download={false}
        code={specJson}
      />
    )
  }

  const labels = spec.labels
  const series = spec.series
  const unit = spec.unit ?? ''
  const allValues = series.flatMap((s) => s.values)
  const maxVal = Math.max(1, ...allValues)

  return (
    <figure
      data-slot="data-chart-block"
      className={cn(
        'flex flex-col overflow-hidden rounded-xl border border-border/80 bg-card text-card-foreground shadow-2xs',
        className,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 bg-muted/25 px-3 py-2">
        <div className="flex min-w-0 flex-col">
          <div className="flex items-center gap-1.5">
            <BarChart3 className="size-3.5 shrink-0 text-info" aria-hidden />
            <span className="truncate text-xs font-semibold text-foreground">
              {spec.title || 'Metrics Chart'}
            </span>
          </div>
          {spec.subtitle ? (
            <span className="truncate text-[11px] text-muted-foreground">
              {spec.subtitle}
            </span>
          ) : null}
        </div>

        <div className="flex items-center gap-2">
          {series.length > 1 ? (
            <div className="flex flex-wrap items-center gap-2">
              {series.map((s, idx) => (
                <span
                  key={s.name}
                  className="inline-flex items-center gap-1 text-[11px] text-muted-foreground"
                >
                  <span
                    aria-hidden
                    className={cn(
                      'size-2 rounded-full',
                      SERIES_DOT_BG[idx % SERIES_DOT_BG.length],
                    )}
                  />
                  <span>{s.name}</span>
                </span>
              ))}
            </div>
          ) : null}

          <Button
            variant={showJson ? 'secondary' : 'ghost'}
            size="xs"
            onClick={() => setShowJson((p) => !p)}
          >
            {showJson ? <Eye aria-hidden /> : <Code2 aria-hidden />}
            <span>{showJson ? 'Chart' : 'JSON'}</span>
          </Button>
        </div>
      </div>

      {showJson ? (
        <div className="p-2.5">
          <CodeBlock language="json" filename="chart.json" download={false} code={specJson} />
        </div>
      ) : spec.type === 'donut' || spec.type === 'pie' ? (
        <div className="flex flex-wrap items-center justify-center gap-6 p-4">
          {(() => {
            const vals = series[0]!.values
            const total = Math.max(
              0.0001,
              vals.reduce((acc, v) => acc + Math.max(0, v), 0),
            )
            const r = 52
            const c = 2 * Math.PI * r
            let accRatio = 0
            return (
              <>
                <svg viewBox="0 0 140 140" className="size-36 shrink-0">
                  {vals.map((v, idx) => {
                    const ratio = Math.max(0, v) / total
                    const dash = ratio * c
                    const offset = -accRatio * c
                    accRatio += ratio
                    return (
                      <circle
                        key={labels[idx] ?? idx}
                        cx={70}
                        cy={70}
                        r={r}
                        fill="none"
                        stroke={SERIES_STROKES[idx % SERIES_STROKES.length]}
                        strokeWidth={spec.type === 'pie' ? 52 : 18}
                        strokeDasharray={`${String(dash)} ${String(c - dash)}`}
                        strokeDashoffset={offset}
                        transform="rotate(-90 70 70)"
                      />
                    )
                  })}
                  {spec.type === 'donut' ? (
                    <text
                      x={70}
                      y={74}
                      textAnchor="middle"
                      fill="currentColor"
                      className="font-mono text-xs font-semibold"
                    >
                      {formatChartVal(total, unit)}
                    </text>
                  ) : null}
                </svg>
                <div className="flex flex-col gap-1.5 text-xs">
                  {labels.map((label, idx) => {
                    const val = vals[idx] ?? 0
                    const pct = Math.round((Math.max(0, val) / total) * 100)
                    return (
                      <div key={label} className="flex items-center justify-between gap-4">
                        <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                          <span
                            className={cn(
                              'size-2 rounded-full',
                              SERIES_DOT_BG[idx % SERIES_DOT_BG.length],
                            )}
                          />
                          <span className="text-foreground">{label}</span>
                        </span>
                        <span className="font-mono text-muted-foreground tabular-nums">
                          {`${formatChartVal(val, unit)} (${String(pct)}%)`}
                        </span>
                      </div>
                    )
                  })}
                </div>
              </>
            )
          })()}
        </div>
      ) : (
        <div className="flex flex-col gap-2 p-3.5">
          <svg viewBox="0 0 520 190" className="h-auto w-full overflow-visible">
            {[0, 0.25, 0.5, 0.75, 1].map((tick) => {
              const y = 152 - tick * 128
              return (
                <g key={String(tick)}>
                  <line
                    x1={46}
                    x2={508}
                    y1={y}
                    y2={y}
                    stroke="var(--border)"
                    strokeDasharray={tick === 0 ? undefined : '3 3'}
                    strokeWidth={1}
                  />
                  <text
                    x={40}
                    y={y + 3}
                    textAnchor="end"
                    fill="var(--muted-foreground)"
                    fontSize={10}
                    fontFamily="ui-monospace, monospace"
                  >
                    {formatChartVal(maxVal * tick, unit)}
                  </text>
                </g>
              )
            })}

            {spec.type === 'line' || spec.type === 'area'
              ? series.map((s, sIdx) => {
                  const color = SERIES_STROKES[sIdx % SERIES_STROKES.length]!
                  const stepX =
                    labels.length > 1 ? 444 / (labels.length - 1) : 0
                  const pts = labels.map((_, idx) => {
                    const v = s.values[idx] ?? 0
                    const x = labels.length > 1 ? 56 + idx * stepX : 278
                    const y = 152 - (Math.max(0, v) / maxVal) * 128
                    return { x, y, v }
                  })
                  const lineD = pts
                    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${String(p.x)} ${String(p.y)}`)
                    .join(' ')
                  const areaD =
                    pts.length > 0
                      ? `${lineD} L ${String(pts.at(-1)!.x)} 152 L ${String(pts[0]!.x)} 152 Z`
                      : ''
                  return (
                    <g key={s.name}>
                      {spec.type === 'area' && areaD ? (
                        <path d={areaD} fill={color} fillOpacity={0.14} />
                      ) : null}
                      <path
                        d={lineD}
                        fill="none"
                        stroke={color}
                        strokeWidth={2.25}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      {pts.map((p, idx) => (
                        <circle
                          key={`${s.name}-${String(idx)}`}
                          cx={p.x}
                          cy={p.y}
                          r={hoverIdx === idx ? 4.5 : 3}
                          fill={color}
                          onMouseEnter={() => setHoverIdx(idx)}
                          onMouseLeave={() => setHoverIdx(null)}
                        />
                      ))}
                    </g>
                  )
                })
              : labels.map((label, idx) => {
                  const groupW = 452 / Math.max(1, labels.length)
                  const barW = Math.min(
                    32,
                    Math.max(6, (groupW * 0.68) / Math.max(1, series.length)),
                  )
                  const groupStart =
                    52 +
                    idx * groupW +
                    (groupW - barW * series.length - (series.length - 1) * 3) / 2

                  return (
                    <g
                      key={label}
                      onMouseEnter={() => setHoverIdx(idx)}
                      onMouseLeave={() => setHoverIdx(null)}
                    >
                      {series.map((s, sIdx) => {
                        const v = Math.max(0, s.values[idx] ?? 0)
                        const h = Math.max(2, (v / maxVal) * 128)
                        const x = groupStart + sIdx * (barW + 3)
                        const y = 152 - h
                        return (
                          <rect
                            key={`${s.name}-${label}`}
                            x={x}
                            y={y}
                            width={barW}
                            height={h}
                            rx={3}
                            fill={SERIES_STROKES[sIdx % SERIES_STROKES.length]}
                            fillOpacity={hoverIdx === null || hoverIdx === idx ? 0.92 : 0.45}
                          />
                        )
                      })}
                    </g>
                  )
                })}

            {labels.map((label, idx) => {
              const x =
                spec.type === 'line' || spec.type === 'area'
                  ? labels.length > 1
                    ? 56 + idx * (444 / (labels.length - 1))
                    : 278
                  : 52 + (idx + 0.5) * (452 / Math.max(1, labels.length))
              const short = label.length > 12 ? `${label.slice(0, 11)}…` : label
              return (
                <text
                  key={`lbl-${label}-${String(idx)}`}
                  x={x}
                  y={172}
                  textAnchor="middle"
                  fill="var(--muted-foreground)"
                  fontSize={10}
                >
                  {short}
                </text>
              )
            })}
          </svg>

          {hoverIdx !== null && labels[hoverIdx] ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/45 px-2.5 py-1 text-[11px]">
              <span className="font-medium text-foreground">{labels[hoverIdx]}</span>
              <div className="flex items-center gap-3 font-mono tabular-nums">
                {series.map((s) => (
                  <span key={s.name} className="text-muted-foreground">
                    {`${s.name}: `}
                    <strong className="text-foreground">
                      {formatChartVal(s.values[hoverIdx] ?? 0, unit)}
                    </strong>
                  </span>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      )}
    </figure>
  )
}
