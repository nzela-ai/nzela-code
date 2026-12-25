'use client'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export type DeclarativeWidgetNode =
  | {
      type: 'card' | 'section' | 'column' | 'row'
      title?: string
      subtitle?: string
      gap?: 'sm' | 'md' | 'lg'
      children?: DeclarativeWidgetNode[]
    }
  | {
      type: 'text'
      text: string
      tone?: 'default' | 'muted' | 'strong'
    }
  | {
      type: 'badge'
      label: string
      tone?: 'default' | 'info' | 'success' | 'warning' | 'danger'
    }
  | {
      type: 'alert'
      title?: string
      text: string
      tone?: 'info' | 'success' | 'warning' | 'danger'
    }
  | {
      type: 'metric'
      label: string
      value: string | number
      delta?: string
    }
  | {
      type: 'key_value'
      items: Array<{ label: string; value: string | number }>
    }
  | {
      type: 'progress'
      label?: string
      value: number
      max?: number
    }
  | {
      type: 'table'
      columns: string[]
      rows: Array<Array<string | number>>
    }
  | {
      type: 'button'
      label: string
      action: string
      payload?: Record<string, unknown>
      variant?: 'default' | 'secondary' | 'outline' | 'ghost'
    }
  | {
      type: 'divider'
    }

function normalizeNode(raw: unknown): DeclarativeWidgetNode | null {
  if (!raw || typeof raw !== 'object') return null
  const record = raw as Record<string, unknown>
  const rawType = typeof record.type === 'string' ? record.type : 'card'

  if (
    rawType === 'card' ||
    rawType === 'section' ||
    rawType === 'column' ||
    rawType === 'row' ||
    rawType === 'vstack' ||
    rawType === 'hstack'
  ) {
    const mappedType: 'card' | 'section' | 'column' | 'row' =
      rawType === 'hstack' ? 'row' : rawType === 'vstack' ? 'column' : rawType
    const children = Array.isArray(record.children)
      ? record.children
          .map((child) => normalizeNode(child))
          .filter((child): child is DeclarativeWidgetNode => child !== null)
      : []
    return {
      type: mappedType,
      title: typeof record.title === 'string' ? record.title : undefined,
      subtitle: typeof record.subtitle === 'string' ? record.subtitle : undefined,
      children,
    }
  }

  if (rawType === 'text' || rawType === 'markdown' || rawType === 'label') {
    const text =
      typeof record.text === 'string'
        ? record.text
        : typeof record.value === 'string'
          ? record.value
          : ''
    return {
      type: 'text',
      text,
      tone:
        record.tone === 'muted' || record.tone === 'strong' ? record.tone : 'default',
    }
  }

  if (rawType === 'badge') {
    return {
      type: 'badge',
      label:
        typeof record.label === 'string'
          ? record.label
          : typeof record.text === 'string'
            ? record.text
            : '',
      tone:
        record.tone === 'info' ||
        record.tone === 'success' ||
        record.tone === 'warning' ||
        record.tone === 'danger'
          ? record.tone
          : 'default',
    }
  }

  if (rawType === 'alert') {
    return {
      type: 'alert',
      title: typeof record.title === 'string' ? record.title : undefined,
      text: typeof record.text === 'string' ? record.text : '',
      tone:
        record.tone === 'success' ||
        record.tone === 'warning' ||
        record.tone === 'danger'
          ? record.tone
          : 'info',
    }
  }

  if (rawType === 'metric' || rawType === 'stat') {
    return {
      type: 'metric',
      label: typeof record.label === 'string' ? record.label : '',
      value:
        typeof record.value === 'number' || typeof record.value === 'string'
          ? record.value
          : '—',
      delta: typeof record.delta === 'string' ? record.delta : undefined,
    }
  }

  if (rawType === 'key_value' && Array.isArray(record.items)) {
    return {
      type: 'key_value',
      items: record.items
        .filter((it): it is Record<string, unknown> => Boolean(it && typeof it === 'object'))
        .map((it) => ({
          label: typeof it.label === 'string' ? it.label : String(it.key ?? ''),
          value:
            typeof it.value === 'number' || typeof it.value === 'string'
              ? it.value
              : String(it.value ?? ''),
        })),
    }
  }

  if (rawType === 'progress') {
    return {
      type: 'progress',
      label: typeof record.label === 'string' ? record.label : undefined,
      value: typeof record.value === 'number' ? record.value : 0,
      max: typeof record.max === 'number' && record.max > 0 ? record.max : 100,
    }
  }

  if (rawType === 'table' && Array.isArray(record.columns) && Array.isArray(record.rows)) {
    return {
      type: 'table',
      columns: record.columns.map((c) => String(c)),
      rows: record.rows
        .filter(Array.isArray)
        .map((row) => row.map((cell) => (typeof cell === 'number' ? cell : String(cell ?? '')))),
    }
  }

  if (rawType === 'button' && typeof record.label === 'string') {
    return {
      type: 'button',
      label: record.label,
      action: typeof record.action === 'string' ? record.action : record.label,
      payload:
        record.payload && typeof record.payload === 'object'
          ? (record.payload as Record<string, unknown>)
          : undefined,
      variant:
        record.variant === 'default' ||
        record.variant === 'outline' ||
        record.variant === 'ghost'
          ? record.variant
          : 'secondary',
    }
  }

  if (rawType === 'divider') {
    return { type: 'divider' }
  }

  // Generic object fallback: render top-level scalar fields as key-value pairs
  const entries = Object.entries(record).filter(
    ([k, v]) =>
      k !== 'type' &&
      (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean'),
  )
  if (entries.length > 0) {
    return {
      type: 'key_value',
      items: entries.map(([label, value]) => ({ label, value: String(value) })),
    }
  }

  return null
}

function renderNode(
  node: DeclarativeWidgetNode,
  key: string,
  onAction?: (action: string, payload?: Record<string, unknown>) => void,
) {
  switch (node.type) {
    case 'card':
    case 'section':
    case 'column':
    case 'row': {
      const isRow = node.type === 'row'
      const isCard = node.type === 'card'
      return (
        <div
          key={key}
          className={cn(
            'flex min-w-0',
            isRow ? 'flex-wrap items-center gap-2' : 'flex-col gap-2.5',
            isCard && 'rounded-xl border border-border/75 bg-card/85 p-3.5 shadow-2xs',
          )}
        >
          {(node.title || node.subtitle) ? (
            <div className="flex flex-col gap-0.5">
              {node.title ? (
                <span className="text-xs font-semibold text-foreground">{node.title}</span>
              ) : null}
              {node.subtitle ? (
                <span className="text-[11px] text-muted-foreground">{node.subtitle}</span>
              ) : null}
            </div>
          ) : null}
          {node.children?.map((child, idx) =>
            renderNode(child, `${key}-${String(idx)}`, onAction),
          )}
        </div>
      )
    }

    case 'text':
      return (
        <p
          key={key}
          className={cn(
            'text-xs leading-relaxed',
            node.tone === 'muted'
              ? 'text-muted-foreground'
              : node.tone === 'strong'
                ? 'font-semibold text-foreground'
                : 'text-foreground/90',
          )}
        >
          {node.text}
        </p>
      )

    case 'badge':
      return (
        <Badge
          key={key}
          size="sm"
          variant={
            node.tone === 'success'
              ? 'green'
              : node.tone === 'warning'
                ? 'amber'
                : node.tone === 'danger'
                  ? 'destructive'
                  : node.tone === 'info'
                    ? 'blue'
                    : 'secondary'
          }
        >
          {node.label}
        </Badge>
      )

    case 'alert':
      return (
        <div
          key={key}
          className={cn(
            'flex flex-col gap-0.5 rounded-xl border px-3 py-2 text-xs',
            node.tone === 'danger'
              ? 'border-destructive/30 bg-destructive/10 text-destructive'
              : node.tone === 'warning'
                ? 'border-warning/30 bg-warning/10 text-foreground'
                : node.tone === 'success'
                  ? 'border-success/30 bg-success/10 text-foreground'
                  : 'border-info/30 bg-info/10 text-foreground',
          )}
        >
          {node.title ? <span className="font-semibold">{node.title}</span> : null}
          <span>{node.text}</span>
        </div>
      )

    case 'metric':
      return (
        <div
          key={key}
          className="flex min-w-28 flex-1 flex-col gap-0.5 rounded-xl border border-border/70 bg-muted/35 px-3 py-2"
        >
          <span className="text-[11px] text-muted-foreground">{node.label}</span>
          <div className="flex items-baseline gap-1.5">
            <span className="text-base font-semibold tracking-tight text-foreground tabular-nums">
              {node.value}
            </span>
            {node.delta ? (
              <span className="text-[11px] font-medium text-info">{node.delta}</span>
            ) : null}
          </div>
        </div>
      )

    case 'key_value':
      return (
        <dl
          key={key}
          className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1.5 rounded-xl bg-muted/35 px-3 py-2 text-xs"
        >
          {node.items.map((entry) => (
            <div key={entry.label} className="contents">
              <dt className="truncate text-muted-foreground">{entry.label}</dt>
              <dd className="font-medium text-foreground tabular-nums">{entry.value}</dd>
            </div>
          ))}
        </dl>
      )

    case 'progress': {
      const max = node.max && node.max > 0 ? node.max : 100
      const pct = Math.max(0, Math.min(100, Math.round((node.value / max) * 100)))
      return (
        <div key={key} className="flex flex-col gap-1">
          <div className="flex items-center justify-between text-xs">
            <span className="text-muted-foreground">{node.label ?? 'Progress'}</span>
            <span className="font-medium text-foreground tabular-nums">{`${String(pct)}%`}</span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-info transition-all duration-300"
              style={{ width: `${String(pct)}%` }}
            />
          </div>
        </div>
      )
    }

    case 'table':
      return (
        <div
          key={key}
          className="overflow-x-auto rounded-xl border border-border/70"
        >
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-border/70 bg-muted/45">
                {node.columns.map((col) => (
                  <th key={col} className="px-2.5 py-1.5 font-medium text-muted-foreground">
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {node.rows.map((row, rIdx) => (
                <tr key={String(rIdx)} className="border-b border-border/40 last:border-b-0">
                  {row.map((cell, cIdx) => (
                    <td key={String(cIdx)} className="px-2.5 py-1.5 text-foreground">
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )

    case 'button':
      return (
        <Button
          key={key}
          variant={node.variant ?? 'secondary'}
          size="xs"
          disabled={!onAction}
          onClick={() => onAction?.(node.action, node.payload)}
        >
          <span>{node.label}</span>
        </Button>
      )

    case 'divider':
      return <hr key={key} className="border-border/70" />
  }
}

/**
 * Pure, safe, backend-agnostic declarative JSON widget renderer.
 *
 * Accepts either a typed `DeclarativeWidgetNode` tree or an arbitrary JSON
 * `state` payload from an agent runtime (`widget.updated`), normalizing it
 * without unsafe HTML or script evaluation.
 */
export function DeclarativeWidget({
  node,
  state,
  title,
  onAction,
  className,
}: {
  node?: DeclarativeWidgetNode | null
  state?: Record<string, unknown> | null
  title?: string
  onAction?: (action: string, payload?: Record<string, unknown>) => void
  className?: string
}) {
  const resolved = node ?? normalizeNode(state?.root ?? state)
  if (!resolved) return null

  const wrapped: DeclarativeWidgetNode =
    resolved.type === 'card'
      ? title && !resolved.title
        ? { ...resolved, title }
        : resolved
      : {
          type: 'card',
          title,
          children: [resolved],
        }

  return (
    <div data-slot="declarative-widget" className={cn('w-full', className)}>
      {renderNode(wrapped, 'widget-root', onAction)}
    </div>
  )
}
