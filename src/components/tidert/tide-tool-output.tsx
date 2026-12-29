'use client'

import {
  AgentActionRow,
  AgentDiffGroup,
  type AgentDiffFileEntry,
  type AgentFileChangeKind,
  type AgentWorkStepItem,
} from '@/components/ui/agent-activity'
import { useTideState } from '@/components/tidert/tide-provider'
import { CodeBlock, type DiffLine } from '@/components/ui/code-block'
import { Conversion } from '@/components/ui/conversion'
import { Citation, type CitationSource } from '@/components/ui/inline-citations'
import { ProductCards, type Product } from '@/components/ui/product-cards'
import {
  Weather,
  type WeatherCondition,
  type WeatherDay,
  type WeatherHour,
} from '@/components/ui/weather'
import type { CodeLanguage } from '@/lib/highlight-code'
import type { TideRuntimeStore } from '@/lib/tidert/client'
import { describeToolAction, parseUnifiedDiff } from '@/lib/tidert/reducer'
import type { TideToolCallRecord } from '@/lib/tidert/types'

type StructuredToolPayload =
  | {
      ui: 'code'
      code: string
      filename?: string
      language?: CodeLanguage
    }
  | {
      ui: 'diff'
      diff: DiffLine[]
      filename?: string
      language?: CodeLanguage
    }
  | {
      ui: 'citations'
      text?: string
      sources: CitationSource[]
    }
  | {
      ui: 'products'
      products: Product[]
      locale?: string
    }
  | {
      ui: 'weather'
      title: string
      time?: string
      condition: WeatherCondition
      temperature: number
      precipitation?: number
      humidity?: number
      wind?: number
      defaultUnit?: 'C' | 'F'
      hours?: WeatherHour[]
      days?: WeatherDay[]
    }
  | {
      ui: 'conversion-temperature'
      from: 'c' | 'f'
      to: 'c' | 'f'
      value: number
    }

function inferCodeLanguage(filename?: string): CodeLanguage {
  if (!filename) return 'ts'
  const lower = filename.toLowerCase()
  if (lower.endsWith('.tsx')) return 'tsx'
  if (lower.endsWith('.jsx')) return 'jsx'
  if (lower.endsWith('.js') || lower.endsWith('.mjs')) return 'js'
  if (lower.endsWith('.sh') || lower.endsWith('.yaml') || lower.endsWith('.yml')) return 'sh'
  return 'ts'
}

export function parseStructuredOutput(output?: string): StructuredToolPayload | null {
  if (!output) return null
  const trimmed = output.trim()
  if (!trimmed.startsWith('{')) return null
  try {
    const parsed = JSON.parse(trimmed) as Record<string, unknown>
    if (parsed.ui === 'code' && typeof parsed.code === 'string') {
      return {
        ui: 'code',
        code: parsed.code,
        filename: typeof parsed.filename === 'string' ? parsed.filename : undefined,
        language: (parsed.language as CodeLanguage | undefined) ?? 'ts',
      }
    }
    if (parsed.ui === 'diff' && Array.isArray(parsed.diff)) {
      const normalizedLines: DiffLine[] = (parsed.diff as Array<Record<string, unknown>>).map(
        (entry) => ({
          kind:
            entry.kind === 'add' || entry.kind === 'remove' ? entry.kind : 'context',
          text: String(entry.text ?? entry.code ?? ''),
        }),
      )
      return {
        ui: 'diff',
        diff: normalizedLines,
        filename: typeof parsed.filename === 'string' ? parsed.filename : undefined,
        language: (parsed.language as CodeLanguage | undefined) ?? 'ts',
      }
    }
    if (parsed.ui === 'citations' && Array.isArray(parsed.sources)) {
      const normalizedSources: CitationSource[] = []
      for (const raw of parsed.sources as unknown[]) {
        if (typeof raw === 'string' && raw.trim()) {
          const url = raw.trim()
          let host = 'Source'
          try {
            host = new URL(url).hostname.replace(/^www\./, '') || 'Source'
          } catch {
            // keep fallback
          }
          normalizedSources.push({ name: host, title: url, url })
        } else if (raw && typeof raw === 'object') {
          const entry = raw as Record<string, unknown>
          const url = typeof entry.url === 'string' ? entry.url.trim() : ''
          const title =
            typeof entry.title === 'string' && entry.title.trim()
              ? entry.title.trim()
              : url || 'Source'
          let fallbackHost = 'Source'
          if (url) {
            try {
              fallbackHost = new URL(url).hostname.replace(/^www\./, '') || 'Source'
            } catch {
              // keep fallback
            }
          }
          const name =
            typeof entry.name === 'string' && entry.name.trim()
              ? entry.name.trim()
              : fallbackHost !== 'Source'
                ? fallbackHost
                : title
          const description =
            typeof entry.description === 'string'
              ? entry.description
              : typeof entry.snippet === 'string'
                ? entry.snippet
                : undefined
          const date = typeof entry.date === 'string' ? entry.date : undefined
          if (url || title) {
            normalizedSources.push({
              name,
              title,
              url: url || '#',
              description,
              date,
            })
          }
        }
      }
      if (normalizedSources.length === 0) return null
      return {
        ui: 'citations',
        text: typeof parsed.text === 'string' ? parsed.text : undefined,
        sources: normalizedSources,
      }
    }
    if (parsed.ui === 'products' && Array.isArray(parsed.products)) {
      const validProducts = (parsed.products as unknown[]).filter(
        (p): p is Product =>
          Boolean(
            p &&
              typeof p === 'object' &&
              typeof (p as Record<string, unknown>).name === 'string' &&
              typeof (p as Record<string, unknown>).price === 'number',
          ),
      )
      if (validProducts.length === 0) return null
      return {
        ui: 'products',
        products: validProducts,
        locale: typeof parsed.locale === 'string' ? parsed.locale : undefined,
      }
    }
    if (
      parsed.ui === 'weather' &&
      typeof parsed.title === 'string' &&
      typeof parsed.temperature === 'number' &&
      typeof parsed.condition === 'string'
    ) {
      return {
        ui: 'weather',
        title: parsed.title,
        time: typeof parsed.time === 'string' ? parsed.time : undefined,
        condition: parsed.condition as WeatherCondition,
        temperature: parsed.temperature,
        precipitation:
          typeof parsed.precipitation === 'number' ? parsed.precipitation : undefined,
        humidity: typeof parsed.humidity === 'number' ? parsed.humidity : undefined,
        wind: typeof parsed.wind === 'number' ? parsed.wind : undefined,
        defaultUnit: parsed.defaultUnit === 'F' ? 'F' : 'C',
        hours: Array.isArray(parsed.hours) ? (parsed.hours as WeatherHour[]) : undefined,
        days: Array.isArray(parsed.days) ? (parsed.days as WeatherDay[]) : undefined,
      }
    }
    if (
      parsed.ui === 'conversion-temperature' &&
      typeof parsed.value === 'number' &&
      (parsed.from === 'c' || parsed.from === 'f') &&
      (parsed.to === 'c' || parsed.to === 'f')
    ) {
      return {
        ui: 'conversion-temperature',
        from: parsed.from,
        to: parsed.to,
        value: parsed.value,
      }
    }
    return null
  } catch {
    return null
  }
}

export function hasStructuredGenerativeOutput(output?: string): boolean {
  return parseStructuredOutput(output) !== null
}

export function buildActionStepFromCall(
  call: TideToolCallRecord,
  locale?: string,
): Extract<AgentWorkStepItem, { kind: 'action' }> {
  const desc = describeToolAction(call, locale)
  const durationSec =
    call.status === 'running'
      ? undefined
      : typeof call.durationMs === 'number'
        ? call.durationMs / 1000
        : (() => {
            const startMs = Date.parse(call.executedAt ?? call.startedAt)
            const endMs = call.endedAt ? Date.parse(call.endedAt) : NaN
            return Number.isFinite(startMs) && Number.isFinite(endMs) && endMs >= startMs
              ? (endMs - startMs) / 1000
              : undefined
          })()
  const hasArgs = Object.keys(call.arguments).length > 0
  let detail = desc.detail
  if (!detail && desc.isFileMutation && call.diff) {
    const parsed = parseUnifiedDiff(call.diff)
    let adds = 0
    let dels = 0
    for (const block of parsed) {
      for (const line of block.lines) {
        if (line.kind === 'add') adds += 1
        else if (line.kind === 'remove') dels += 1
      }
    }
    if (adds > 0 || dels > 0) {
      detail = `+${String(adds)} -${String(dels)}`
    }
  }

  return {
    kind: 'action',
    id: call.id,
    category: desc.category,
    verb: desc.verb,
    runningVerb: desc.runningVerb,
    target: desc.target,
    detail,
    command: desc.command,
    status: call.status,
    durationSec,
    argsJson: hasArgs ? JSON.stringify(call.arguments, null, 2) : undefined,
    output: call.output,
    progressOutput: call.progressOutput,
    error: call.error,
  }
}

function inferCallChangeKind(
  call: TideToolCallRecord,
  path: string,
  changedFiles?: Record<string, 'created' | 'modified' | 'deleted'>,
): AgentFileChangeKind {
  const rawAction = (call.tool ?? call.name.split('.').at(-1) ?? call.name).toLowerCase()
  const diff = call.diff ?? ''
  if (
    rawAction === 'delete' ||
    rawAction === 'remove' ||
    diff.includes('+++ /dev/null') ||
    diff.includes('deleted file mode')
  ) {
    return 'deleted'
  }
  if (
    rawAction === 'create' ||
    diff.includes('--- /dev/null') ||
    diff.includes('new file mode') ||
    /@@ -0,0 \+\d+/.test(diff)
  ) {
    return 'created'
  }
  const cleanPath = path.replace(/^\.\//, '')
  const recorded = changedFiles?.[path] ?? changedFiles?.[cleanPath]
  if (recorded === 'created' || recorded === 'deleted') {
    return recorded
  }
  return 'modified'
}

function mergeChangeKind(
  prev: AgentFileChangeKind | undefined,
  next: AgentFileChangeKind,
): AgentFileChangeKind {
  if (!prev) return next
  if (next === 'deleted') return 'deleted'
  if (prev === 'created') return 'created'
  return 'modified'
}

export function buildDiffEntriesFromCalls(
  calls: readonly TideToolCallRecord[],
  locale?: string,
  changedFiles?: Record<string, 'created' | 'modified' | 'deleted'>,
): AgentDiffFileEntry[] {
  const byPath = new Map<string, AgentDiffFileEntry>()

  for (const call of calls) {
    const desc = describeToolAction(call, locale)
    const fallbackPath = (
      desc.filePath ??
      (typeof call.arguments.path === 'string' ? call.arguments.path : undefined) ??
      'modified-file'
    ).replace(/^\.\//, '')

    const blocks = call.diff ? parseUnifiedDiff(call.diff) : []
    if (blocks.length === 0) {
      const changeKind = inferCallChangeKind(call, fallbackPath, changedFiles)
      const rawContent =
        typeof call.arguments.content === 'string' ? call.arguments.content : ''
      const contentLines =
        changeKind === 'created' && rawContent ? rawContent.split('\n').length : 0
      const existing = byPath.get(fallbackPath)
      if (!existing) {
        byPath.set(fallbackPath, {
          path: fallbackPath,
          changeKind,
          language: inferCodeLanguage(fallbackPath),
          additions: contentLines,
          deletions: 0,
          hunks: [],
        })
      } else {
        existing.changeKind = mergeChangeKind(existing.changeKind, changeKind)
        existing.additions += contentLines
      }
      continue
    }

    for (const block of blocks) {
      const path = (block.filename ?? fallbackPath).replace(/^\.\//, '')
      const changeKind = inferCallChangeKind(call, path, changedFiles)
      let adds = 0
      let dels = 0
      for (const line of block.lines) {
        if (line.kind === 'add') adds += 1
        else if (line.kind === 'remove') dels += 1
      }
      const existing = byPath.get(path)
      if (!existing) {
        byPath.set(path, {
          path,
          changeKind,
          language: inferCodeLanguage(path),
          additions: adds,
          deletions: dels,
          hunks: [
            {
              oldStart: block.oldStart,
              newStart: block.newStart,
              lines: block.lines,
            },
          ],
        })
      } else {
        existing.changeKind = mergeChangeKind(existing.changeKind, changeKind)
        existing.additions += adds
        existing.deletions += dels
        existing.hunks.push({
          oldStart: block.oldStart,
          newStart: block.newStart,
          lines: block.lines,
        })
      }
    }
  }

  return [...byPath.values()]
}

export function TideToolOutput({ output }: { output?: string }) {
  const structured = parseStructuredOutput(output)
  if (!structured) return null

  switch (structured.ui) {
    case 'code':
      return (
        <CodeBlock
          code={structured.code}
          filename={structured.filename}
          language={structured.language ?? 'ts'}
        />
      )
    case 'diff':
      return (
        <CodeBlock
          diff={structured.diff}
          filename={structured.filename}
          language={structured.language ?? 'ts'}
        />
      )
    case 'citations':
      return (
        <div className="rounded-xl border border-border bg-card p-3 text-sm leading-relaxed text-foreground">
          <span>{structured.text ?? 'Verified runtime sources'}</span>
          <Citation sources={structured.sources} />
        </div>
      )
    case 'products':
      return <ProductCards products={structured.products} locale={structured.locale} />
    case 'weather':
      return (
        <Weather
          title={structured.title}
          time={structured.time}
          condition={structured.condition}
          temperature={structured.temperature}
          precipitation={structured.precipitation ?? 0}
          humidity={structured.humidity ?? 50}
          wind={structured.wind ?? 5}
          defaultUnit={structured.defaultUnit}
          hours={structured.hours ?? []}
          days={structured.days}
        />
      )
    case 'conversion-temperature':
      return (
        <Conversion
          variant="temperature"
          from={structured.from}
          to={structured.to}
          value={structured.value}
        />
      )
  }
}

function StandaloneTideToolCall({
  call,
  defaultInspectOpen = false,
  locale,
}: {
  call: TideToolCallRecord
  defaultInspectOpen?: boolean
  locale?: string
}) {
  const structured = parseStructuredOutput(call.output)
  const desc = describeToolAction(call, locale)

  if (desc.isFileMutation && call.status === 'completed' && !structured) {
    const files = buildDiffEntriesFromCalls([call], locale)
    if (files.some((f) => f.hunks.length > 0)) {
      return <AgentDiffGroup files={files} defaultOpenFiles={defaultInspectOpen} locale={locale} />
    }
  }

  const step = buildActionStepFromCall(call, locale)

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <AgentActionRow step={step} defaultOpen={defaultInspectOpen} />
      {structured ? <TideToolOutput output={call.output} /> : null}
    </div>
  )
}

function StoreTideToolCall({
  callId,
  store,
  defaultInspectOpen,
  locale,
}: {
  callId: string
  store?: TideRuntimeStore
  defaultInspectOpen?: boolean
  locale?: string
}) {
  const state = useTideState(store)
  const call = state.toolCalls[callId]
  if (!call) return null
  return (
    <StandaloneTideToolCall
      call={call}
      defaultInspectOpen={defaultInspectOpen}
      locale={locale}
    />
  )
}

/**
 * Renders a TideRT `tool.call` + `tool.progress` + `tool.result` lifecycle
 * using clean human-readable IDE action verbs, collapsed-by-default file diffs,
 * live streaming stdout, and generative UI outputs.
 */
export function TideToolCall(
  props:
    | { call: TideToolCallRecord; defaultInspectOpen?: boolean; locale?: string }
    | { callId: string; store?: TideRuntimeStore; defaultInspectOpen?: boolean; locale?: string },
) {
  if ('call' in props) {
    return (
      <StandaloneTideToolCall
        call={props.call}
        defaultInspectOpen={props.defaultInspectOpen}
        locale={props.locale}
      />
    )
  }
  return (
    <StoreTideToolCall
      callId={props.callId}
      store={props.store}
      defaultInspectOpen={props.defaultInspectOpen}
      locale={props.locale}
    />
  )
}
