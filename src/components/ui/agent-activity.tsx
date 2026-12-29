'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertCircle,
  Ban,
  Bookmark,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  FileCode2,
  FileDiff,
  FileJson,
  FileText,
  GitBranch,
  Globe,
  Layers,
  MessageSquareText,
  Minimize2,
  Search,
  Terminal,
  Wrench,
} from 'lucide-react'

import { CodeBlock, type DiffLine } from '@/components/ui/code-block'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Markdown } from '@/components/ui/markdown'
import { TextShimmer } from '@/components/ui/text-shimmer'
import type { CodeLanguage } from '@/lib/highlight-code'
import { cn } from '@/lib/utils'

export type AgentActionCategory =
  | 'read'
  | 'edit'
  | 'search'
  | 'command'
  | 'vcs'
  | 'web'
  | 'memory'
  | 'compaction'
  | 'external'

export type AgentWorkStepItem =
  | {
      kind: 'action'
      id: string
      category: AgentActionCategory
      verb: string
      runningVerb: string
      target: string
      detail?: string
      command?: string
      status: 'running' | 'completed' | 'errored' | 'cancelled'
      durationSec?: number
      argsJson?: string
      output?: string
      progressOutput?: string
      error?: string
    }
  | {
      kind: 'thought'
      id: string
      text: string
      streaming?: boolean
      durationSec?: number
    }

export type AgentFileChangeKind = 'created' | 'modified' | 'deleted'

export type AgentDiffFileEntry = {
  path: string
  changeKind?: AgentFileChangeKind
  language?: CodeLanguage
  additions: number
  deletions: number
  hunks: Array<{
    oldStart: number
    newStart: number
    lines: DiffLine[]
  }>
}

export function summarizeFileChanges(
  files: readonly AgentDiffFileEntry[],
  locale?: string,
): {
  label: string
  additions: number
  deletions: number
  created: number
  modified: number
  deleted: number
} {
  const isFr = locale?.startsWith('fr') ?? false
  let created = 0
  let modified = 0
  let deleted = 0
  let additions = 0
  let deletions = 0

  for (const file of files) {
    additions += file.additions
    deletions += file.deletions
    const kind = file.changeKind ?? 'modified'
    if (kind === 'created') created += 1
    else if (kind === 'deleted') deleted += 1
    else modified += 1
  }

  let label = ''
  if (files.length === 0) {
    label = ''
  } else if (created === 0 && deleted === 0) {
    label = isFr
      ? `${String(modified)} fichier${modified > 1 ? 's' : ''} modifié${modified > 1 ? 's' : ''}`
      : `${String(modified)} file${modified > 1 ? 's' : ''} modified`
  } else if (modified === 0 && deleted === 0) {
    label = isFr
      ? `${String(created)} fichier${created > 1 ? 's' : ''} créé${created > 1 ? 's' : ''}`
      : `${String(created)} file${created > 1 ? 's' : ''} created`
  } else if (created === 0 && modified === 0) {
    label = isFr
      ? `${String(deleted)} fichier${deleted > 1 ? 's' : ''} supprimé${deleted > 1 ? 's' : ''}`
      : `${String(deleted)} file${deleted > 1 ? 's' : ''} deleted`
  } else {
    const parts: string[] = []
    if (created > 0) {
      parts.push(isFr ? `${String(created)} créé${created > 1 ? 's' : ''}` : `${String(created)} created`)
    }
    if (modified > 0) {
      parts.push(
        isFr ? `${String(modified)} modifié${modified > 1 ? 's' : ''}` : `${String(modified)} modified`,
      )
    }
    if (deleted > 0) {
      parts.push(
        isFr ? `${String(deleted)} supprimé${deleted > 1 ? 's' : ''}` : `${String(deleted)} deleted`,
      )
    }
    label = parts.join(' · ')
  }

  return { label, additions, deletions, created, modified, deleted }
}

function inferCodeLanguage(path?: string): CodeLanguage {
  if (!path) return 'ts'
  const lower = path.toLowerCase()
  if (lower.endsWith('.tsx')) return 'tsx'
  if (lower.endsWith('.jsx')) return 'jsx'
  if (lower.endsWith('.js') || lower.endsWith('.mjs') || lower.endsWith('.cjs')) return 'js'
  if (lower.endsWith('.sh') || lower.endsWith('.yaml') || lower.endsWith('.yml')) return 'sh'
  return 'ts'
}

function splitDirAndBase(path: string): { dir: string; base: string } {
  const clean = path.replaceAll('\\', '/').replace(/^\.\//, '')
  const idx = clean.lastIndexOf('/')
  if (idx === -1) return { dir: '', base: clean }
  return { dir: clean.slice(0, idx + 1), base: clean.slice(idx + 1) }
}

function ActionCategoryIcon({
  category,
  status,
}: {
  category: AgentActionCategory
  status: 'running' | 'completed' | 'errored' | 'cancelled'
}) {
  if (status === 'errored') {
    return <AlertCircle className="size-3.5 shrink-0 text-destructive" aria-hidden />
  }
  if (status === 'cancelled') {
    return <Ban className="size-3.5 shrink-0 text-muted-foreground/65" aria-hidden />
  }
  const cls = 'size-3.5 shrink-0 text-muted-foreground'
  switch (category) {
    case 'read':
      return <FileText className={cls} aria-hidden />
    case 'edit':
      return <FileDiff className={cls} aria-hidden />
    case 'search':
      return <Search className={cls} aria-hidden />
    case 'command':
      return <Terminal className={cls} aria-hidden />
    case 'vcs':
      return <GitBranch className={cls} aria-hidden />
    case 'web':
      return <Globe className={cls} aria-hidden />
    case 'memory':
      return <Bookmark className={cls} aria-hidden />
    case 'compaction':
      return <Minimize2 className={cls} aria-hidden />
    case 'external':
      return <Wrench className={cls} aria-hidden />
  }
}

function DiffFileIcon({ path }: { path: string }) {
  const lower = path.toLowerCase()
  const cls = 'size-3.5 shrink-0 text-muted-foreground'
  if (lower.endsWith('.json')) return <FileJson className={cls} aria-hidden />
  if (lower.endsWith('.md') || lower.endsWith('.txt')) return <FileText className={cls} aria-hidden />
  return <FileCode2 className={cls} aria-hidden />
}

function formatDurationShort(sec?: number): string | null {
  if (sec === undefined || !Number.isFinite(sec) || sec < 0.05) return null
  if (sec < 10) return `${sec.toFixed(1)}s`
  if (sec < 60) return `${String(Math.round(sec))}s`
  const totalRounded = Math.round(sec)
  const mins = Math.floor(totalRounded / 60)
  const rem = totalRounded - mins * 60
  return rem > 0 ? `${String(mins)}m ${String(rem)}s` : `${String(mins)}m`
}

function formatLiveElapsed(sec: number): string {
  const total = Math.max(0, Math.floor(sec))
  if (total < 60) return `${String(total)}s`
  const mins = Math.floor(total / 60)
  const rem = total - mins * 60
  return `${String(mins)}m ${String(rem).padStart(2, '0')}s`
}

function LiveTurnTimer({
  originMs,
  frozenSec,
}: {
  originMs?: number
  frozenSec?: number
}) {
  const [nowMs, setNowMs] = useState(() => Date.now())

  useEffect(() => {
    if (frozenSec !== undefined || originMs === undefined) return
    setNowMs(Date.now())
    const timerId = window.setInterval(() => {
      setNowMs(Date.now())
    }, 1000)
    return () => {
      window.clearInterval(timerId)
    }
  }, [frozenSec, originMs])

  const sec =
    frozenSec !== undefined
      ? frozenSec
      : originMs !== undefined
        ? Math.max(0, (nowMs - originMs) / 1000)
        : undefined

  if (sec === undefined || !Number.isFinite(sec)) return null

  return (
    <span
      data-slot="turn-live-timer"
      className="shrink-0 font-normal text-muted-foreground tabular-nums"
    >
      {`· ${formatLiveElapsed(sec)}`}
    </span>
  )
}

/**
 * Single compact coding-agent action step (`Read src/token.mjs`, `Ran npm test`).
 * Collapsed by default; clicking unfolds command output or diagnostic details.
 */
export function AgentActionRow({
  step,
  defaultOpen = false,
}: {
  step: Extract<AgentWorkStepItem, { kind: 'action' }>
  defaultOpen?: boolean
}) {
  const [open, setOpen] = useState(defaultOpen || step.status === 'errored')
  const liveOutput = step.status === 'running' ? step.progressOutput : (step.output ?? step.progressOutput)
  const hasInspectable =
    Boolean(liveOutput && liveOutput.trim()) ||
    Boolean(step.error) ||
    Boolean(step.command) ||
    (step.category === 'external' && Boolean(step.argsJson))
  const durLabel = formatDurationShort(step.durationSec)
  const verbLabel = step.status === 'running' ? step.runningVerb : step.verb

  if (!hasInspectable) {
    return (
      <div className="flex min-w-0 items-center gap-2 rounded-lg px-2 py-1 text-xs text-muted-foreground">
        <ActionCategoryIcon category={step.category} status={step.status} />
        <span className="shrink-0 text-muted-foreground">
          {step.status === 'running' ? (
            <TextShimmer duration={1.3}>{verbLabel}</TextShimmer>
          ) : (
            verbLabel
          )}
        </span>
        {step.target ? (
          <span className="truncate font-mono text-foreground/85">{step.target}</span>
        ) : null}
        {step.detail ? (
          <span className="shrink-0 text-muted-foreground/75">{step.detail}</span>
        ) : null}
        {durLabel ? (
          <span className="ms-auto shrink-0 text-[11px] text-muted-foreground/60 tabular-nums">
            {durLabel}
          </span>
        ) : null}
      </div>
    )
  }

  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <CollapsibleTrigger className="group flex w-full min-w-0 cursor-pointer items-center gap-2 rounded-lg px-2 py-1 text-left text-xs transition-colors outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring/50">
        <ActionCategoryIcon category={step.category} status={step.status} />
        <span
          className={cn(
            'shrink-0',
            step.status === 'errored' ? 'font-medium text-destructive' : 'text-muted-foreground',
          )}
        >
          {step.status === 'running' ? (
            <TextShimmer duration={1.3}>{verbLabel}</TextShimmer>
          ) : (
            verbLabel
          )}
        </span>
        {step.target ? (
          <span className="truncate font-mono text-foreground/90">{step.target}</span>
        ) : null}
        {step.detail ? (
          <span className="hidden shrink-0 text-muted-foreground/75 sm:inline">{step.detail}</span>
        ) : null}

        <span className="ms-auto flex shrink-0 items-center gap-1.5">
          {durLabel ? (
            <span className="text-[11px] text-muted-foreground/60 tabular-nums">{durLabel}</span>
          ) : null}
          {hasInspectable ? (
            <ChevronRight
              className={cn(
                'size-3.5 text-muted-foreground/65 transition-transform duration-150',
                open && 'rotate-90',
              )}
              aria-hidden
            />
          ) : null}
        </span>
      </CollapsibleTrigger>

      {hasInspectable ? (
        <CollapsibleContent className="mt-1 pl-6">
          <div className="flex flex-col gap-1.5">
            {step.error ? (
              <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {step.error}
              </div>
            ) : null}
            {liveOutput && liveOutput.trim() ? (
              <CodeBlock
                filename={
                  step.command
                    ? `$ ${step.command.slice(0, 56)}`
                    : (step.target || step.verb)
                }
                language={step.category === 'command' || step.category === 'vcs' ? 'sh' : 'ts'}
                lineNumbers={false}
                download={false}
                code={liveOutput.length > 4000 ? `${liveOutput.slice(0, 4000)}\n…` : liveOutput}
              />
            ) : step.argsJson ? (
              <CodeBlock
                filename={step.verb}
                language="ts"
                lineNumbers={false}
                download={false}
                code={step.argsJson}
              />
            ) : null}
          </div>
        </CollapsibleContent>
      ) : null}
    </Collapsible>
  )
}

function AgentThoughtRow({
  step,
}: {
  step: Extract<AgentWorkStepItem, { kind: 'thought' }>
}) {
  const [open, setOpen] = useState(false)
  const preview = step.text.trim().replace(/\s+/g, ' ')

  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <CollapsibleTrigger className="flex w-full min-w-0 cursor-pointer items-center gap-2 rounded-lg px-2 py-1 text-left text-xs text-muted-foreground transition-colors outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring/50">
        <ChevronRight
          className={cn(
            'size-3.5 shrink-0 text-muted-foreground/70 transition-transform duration-150',
            open && 'rotate-90',
          )}
          aria-hidden
        />
        <span className="truncate italic text-muted-foreground/85">{preview}</span>
      </CollapsibleTrigger>
      <CollapsibleContent className="mt-1 pl-6">
        <p className="rounded-lg bg-muted/40 px-3 py-2 text-xs leading-relaxed whitespace-pre-wrap text-muted-foreground">
          {step.text.trim()}
        </p>
      </CollapsibleContent>
    </Collapsible>
  )
}

/**
 * Collapsible Cursor / Claude Code / Antigravity activity run grouping consecutive
 * exploration, search, git, shell, and micro-reasoning steps into a single scannable row.
 */
export function AgentWorkGroup({
  summary,
  steps,
  locale,
}: {
  summary: string
  steps: readonly AgentWorkStepItem[]
  locale?: string
}) {
  const isFr = locale?.startsWith('fr') ?? false
  const hasRunning = steps.some(
    (s) => (s.kind === 'action' && s.status === 'running') || (s.kind === 'thought' && s.streaming),
  )
  const hasError = steps.some((s) => s.kind === 'action' && s.status === 'errored')
  const [userOpen, setUserOpen] = useState<boolean | null>(null)

  const open = userOpen ?? (hasRunning || hasError)

  const activeHeadline = useMemo(() => {
    for (let i = steps.length - 1; i >= 0; i -= 1) {
      const s = steps[i]!
      if (s.kind === 'action' && s.status === 'running') {
        return s.target ? `${s.runningVerb} ${s.target}` : s.runningVerb
      }
      if (s.kind === 'thought' && s.streaming) {
        return isFr ? 'Réflexion en cours…' : 'Thinking…'
      }
    }
    return summary
  }, [isFr, steps, summary])

  const totalDurationSec = useMemo(() => {
    let sum = 0
    for (const s of steps) {
      if (s.durationSec && Number.isFinite(s.durationSec)) sum += s.durationSec
    }
    return sum
  }, [steps])

  const actionCount = steps.filter((s) => s.kind === 'action').length
  const durLabel = formatDurationShort(totalDurationSec)

  if (steps.length === 1 && steps[0]?.kind === 'action') {
    return <AgentActionRow step={steps[0]} />
  }

  return (
    <Collapsible
      data-slot="agent-work-group"
      open={open}
      onOpenChange={(next) => setUserOpen(next)}
      className="w-full"
    >
      <CollapsibleTrigger className="group flex w-full min-w-0 cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition-colors outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring/50">
        {hasError && !hasRunning ? (
          <AlertCircle className="size-3.5 shrink-0 text-destructive" aria-hidden />
        ) : (
          <ChevronRight
            className={cn(
              'size-3.5 shrink-0 text-muted-foreground transition-transform duration-150',
              open && 'rotate-90',
            )}
            aria-hidden
          />
        )}

        <Layers className="size-3.5 shrink-0 text-muted-foreground/80" aria-hidden />

        <span className="min-w-0 flex-1 truncate font-medium text-foreground/85">
          {hasRunning ? <TextShimmer duration={1.35}>{activeHeadline}</TextShimmer> : summary}
        </span>

        <span className="flex shrink-0 items-center gap-2 text-[11px] text-muted-foreground/70 tabular-nums">
          {actionCount > 1 ? (
            <span>
              {isFr ? `${String(actionCount)} étapes` : `${String(actionCount)} steps`}
            </span>
          ) : null}
          {durLabel ? <span>{durLabel}</span> : null}
        </span>
      </CollapsibleTrigger>

      <CollapsibleContent className="mt-1">
        <div className="ml-3.5 flex flex-col gap-0.5 border-l border-border/60 pl-2">
          {steps.map((step) =>
            step.kind === 'action' ? (
              <AgentActionRow key={step.id} step={step} />
            ) : (
              <AgentThoughtRow key={step.id} step={step} />
            ),
          )}
        </div>
      </CollapsibleContent>
    </Collapsible>
  )
}

/**
 * Grouped file modifications card (Cursor / Claude Code / Antigravity style).
 * Consolidates all edits in a batch by file path, showing `+additions -deletions`
 * with each file's unified diff collapsed by default in the chat stream.
 */
export function AgentDiffGroup({
  files,
  defaultOpenFiles = false,
  diffView = 'unified',
  headerActions,
  renderFileActions,
  locale,
  className,
}: {
  files: readonly AgentDiffFileEntry[]
  defaultOpenFiles?: boolean
  diffView?: 'unified' | 'split'
  headerActions?: React.ReactNode
  renderFileActions?: (file: AgentDiffFileEntry) => React.ReactNode
  locale?: string
  className?: string
}) {
  const isFr = locale?.startsWith('fr') ?? false
  const [toggleState, setToggleState] = useState<{
    mode: 'default' | 'all' | 'none'
    version: number
    overrides: Record<string, boolean>
  }>({ mode: 'default', version: 0, overrides: {} })

  const summary = useMemo(() => summarizeFileChanges(files, locale), [files, locale])

  if (files.length === 0) return null

  const isFileOpen = (path: string): boolean => {
    if (path in toggleState.overrides) return Boolean(toggleState.overrides[path])
    if (toggleState.mode === 'all') return true
    if (toggleState.mode === 'none') return false
    return defaultOpenFiles
  }

  const anyInspectable = files.some((f) => f.hunks.length > 0)
  const anyOpen = files.some((f) => f.hunks.length > 0 && isFileOpen(f.path))

  const toggleAll = () => {
    setToggleState((prev) => ({
      mode: anyOpen ? 'none' : 'all',
      version: prev.version + 1,
      overrides: {},
    }))
  }

  const toggleOne = (path: string, open: boolean) => {
    setToggleState((prev) => ({
      ...prev,
      overrides: { ...prev.overrides, [path]: open },
    }))
  }

  return (
    <div
      data-slot="agent-diff-group"
      className={cn(
        'w-full overflow-hidden rounded-xl border border-border/80 bg-card text-card-foreground',
        className,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 bg-muted/25 px-3 py-2 text-xs">
        <div className="flex items-center gap-2">
          <FileDiff className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
          <span className="font-medium text-foreground">{summary.label}</span>
          {summary.additions > 0 || summary.deletions > 0 ? (
            <span className="flex items-center gap-1.5 font-mono text-[11px] tabular-nums">
              <span className="text-emerald-500">{`+${String(summary.additions)}`}</span>
              <span className="text-rose-500">{`-${String(summary.deletions)}`}</span>
            </span>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {headerActions}
          {anyInspectable ? (
            <button
              type="button"
              onClick={toggleAll}
              title={
                anyOpen
                  ? isFr
                    ? 'Replier tous les diffs'
                    : 'Collapse all diffs'
                  : isFr
                    ? 'Déplier tous les diffs'
                    : 'Expand all diffs'
              }
              className="inline-flex h-6 shrink-0 cursor-pointer items-center gap-1 rounded-md px-2 text-[11px] font-medium whitespace-nowrap text-muted-foreground transition-colors outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
            >
              {anyOpen ? (
                <>
                  <ChevronsDownUp className="size-3" aria-hidden />
                  <span>{isFr ? 'Replier' : 'Collapse'}</span>
                </>
              ) : (
                <>
                  <ChevronsUpDown className="size-3" aria-hidden />
                  <span>{isFr ? 'Voir les diffs' : 'Expand diffs'}</span>
                </>
              )}
            </button>
          ) : null}
        </div>
      </div>

      <div className="divide-y divide-border/50">
        {files.map((file) => {
          const hasHunks = file.hunks.length > 0
          const open = hasHunks && isFileOpen(file.path)
          const { dir, base } = splitDirAndBase(file.path)
          const lang = file.language ?? inferCodeLanguage(file.path)
          const changeKind = file.changeKind ?? 'modified'
          const kindBadge =
            changeKind === 'created' ? 'A' : changeKind === 'deleted' ? 'D' : 'M'
          const kindClass =
            changeKind === 'created'
              ? 'text-emerald-500'
              : changeKind === 'deleted'
                ? 'text-rose-500'
                : 'text-amber-500'

          return (
            <div key={file.path} className="flex flex-col">
              <div className="flex w-full items-center justify-between gap-2 px-3 py-1.5 text-xs transition-colors hover:bg-muted/45">
                <button
                  type="button"
                  disabled={!hasHunks}
                  aria-expanded={hasHunks ? open : undefined}
                  onClick={() => {
                    if (hasHunks) toggleOne(file.path, !open)
                  }}
                  className={cn(
                    'flex min-w-0 flex-1 items-center justify-between gap-2 py-0.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/50',
                    hasHunks ? 'cursor-pointer' : 'cursor-default',
                  )}
                >
                  <span className="flex min-w-0 items-center gap-1.5">
                    {hasHunks ? (
                      <ChevronRight
                        className={cn(
                          'size-3.5 shrink-0 text-muted-foreground/75 transition-transform duration-150',
                          open && 'rotate-90',
                        )}
                        aria-hidden
                      />
                    ) : (
                      <span className="size-3.5 shrink-0" aria-hidden />
                    )}
                    <DiffFileIcon path={file.path} />
                    <span className="truncate font-mono">
                      {dir ? <span className="text-muted-foreground">{dir}</span> : null}
                      <span
                        className={cn(
                          'font-medium text-foreground',
                          changeKind === 'deleted' && 'line-through opacity-75',
                        )}
                      >
                        {base}
                      </span>
                    </span>
                  </span>

                  <span className="flex shrink-0 items-center gap-2 font-mono text-[11px] tabular-nums">
                    {file.additions > 0 || file.deletions > 0 ? (
                      <span className="flex items-center gap-1.5">
                        <span className="text-emerald-500">{`+${String(file.additions)}`}</span>
                        <span className="text-rose-500">{`-${String(file.deletions)}`}</span>
                      </span>
                    ) : null}
                    <span className={cn('font-semibold', kindClass)}>{kindBadge}</span>
                  </span>
                </button>

                {renderFileActions ? (
                  <div className="flex shrink-0 items-center gap-0.5">
                    {renderFileActions(file)}
                  </div>
                ) : null}
              </div>

              {open && hasHunks ? (
                <div className="flex flex-col gap-2 bg-background/40 px-2.5 pb-2.5 pt-0.5">
                  {file.hunks.map((hunk, idx) => (
                    <CodeBlock
                      key={`${file.path}-hunk-${String(idx)}`}
                      diff={hunk.lines}
                      diffView={diffView}
                      oldStart={hunk.oldStart}
                      newStart={hunk.newStart}
                      filename={file.hunks.length > 1 ? `${file.path} (#${String(idx + 1)})` : file.path}
                      language={lang}
                    />
                  ))}
                </div>
              ) : null}
            </div>
          )
        })}
      </div>
    </div>
  )
}

/**
 * Compact intermediate agent narration note rendered inside an unfolded `<AgentTurnRollup />`.
 */
export function AgentIntermediateNote({
  content,
  streaming = false,
  agentBadge,
}: {
  content: string
  streaming?: boolean
  agentBadge?: string
}) {
  return (
    <div className="flex items-start gap-2 rounded-lg bg-muted/30 px-2.5 py-1.5 text-xs text-muted-foreground">
      <MessageSquareText className="mt-0.5 size-3.5 shrink-0 text-muted-foreground/70" aria-hidden />
      <div className="min-w-0 flex-1 [&_p]:text-xs [&_p]:leading-relaxed [&_p]:text-muted-foreground">
        {agentBadge ? (
          <span className="me-1.5 font-mono text-[11px] font-medium text-foreground/75">
            {`[${agentBadge}]`}
          </span>
        ) : null}
        <Markdown content={content} streaming={streaming} />
      </div>
    </div>
  )
}

/**
 * Global turn-level execution rollup (Cursor Composer / Claude Code / Antigravity pattern).
 * Folds an entire agentic loop (thoughts, intermediate narrations, file explorations,
 * shell commands, sub-agents, and file edits) into a single collapsible summary header
 * displaying step count, duration, and consolidated file changes (`created / modified / deleted`
 * + `+additions -deletions`), keeping only the agent's final response directly below it.
 */
export function AgentTurnRollup({
  running = false,
  hasError = false,
  interrupted = false,
  activeLabel,
  activitySummary,
  stepCount,
  durationSec,
  liveOriginMs,
  liveFrozenSec,
  files = [],
  defaultOpen = false,
  locale,
  className,
  children,
}: {
  running?: boolean
  hasError?: boolean
  interrupted?: boolean
  activeLabel?: string
  activitySummary?: string
  stepCount: number
  durationSec?: number
  liveOriginMs?: number
  liveFrozenSec?: number
  files?: readonly AgentDiffFileEntry[]
  defaultOpen?: boolean
  locale?: string
  className?: string
  children?: React.ReactNode
}) {
  const isFr = locale?.startsWith('fr') ?? false
  const [open, setOpen] = useState(defaultOpen)
  const fallbackOriginRef = useRef<number | undefined>(undefined)
  if (running) {
    if (fallbackOriginRef.current === undefined) {
      fallbackOriginRef.current = Date.now()
    }
  } else {
    fallbackOriginRef.current = undefined
  }
  const effectiveOriginMs = liveOriginMs ?? (running ? fallbackOriginRef.current : undefined)
  const fileSummary = useMemo(() => summarizeFileChanges(files, locale), [files, locale])
  const durLabel = formatDurationShort(durationSec)

  const stepLabel =
    stepCount > 0
      ? isFr
        ? `${String(stepCount)} étape${stepCount > 1 ? 's' : ''}`
        : `${String(stepCount)} step${stepCount > 1 ? 's' : ''}`
      : isFr
        ? 'Exécution'
        : 'Execution'

  const settledHeadline = useMemo(() => {
    const parts: string[] = []
    if (interrupted && !running) {
      parts.push(isFr ? 'Interrompu' : 'Stopped')
    }
    if (activitySummary) {
      parts.push(activitySummary)
    }
    if (durLabel) {
      if (parts.length === 0) {
        return isFr ? `Exécuté en ${durLabel}` : `Worked for ${durLabel}`
      }
      parts.push(durLabel)
    }
    if (parts.length === 0) {
      return isFr ? 'Exécution terminée' : 'Completed'
    }
    return parts.join(' · ')
  }, [activitySummary, durLabel, interrupted, isFr, running])

  const liveHeadline =
    activeLabel || activitySummary || (isFr ? 'Exécution en cours…' : 'Working…')

  return (
    <Collapsible
      data-slot="agent-turn-rollup"
      open={open}
      onOpenChange={setOpen}
      className={cn(
        'w-full overflow-hidden rounded-xl border border-border/75 bg-card/70 text-card-foreground',
        className,
      )}
    >
      <CollapsibleTrigger className="group flex w-full min-w-0 cursor-pointer items-center justify-between gap-3 px-3 py-2 text-left text-xs transition-colors outline-none hover:bg-muted/45 focus-visible:ring-2 focus-visible:ring-ring/50">
        <span className="flex min-w-0 flex-1 items-center gap-2">
          {hasError && !running ? (
            <AlertCircle className="size-3.5 shrink-0 text-destructive" aria-hidden />
          ) : (
            <ChevronRight
              className={cn(
                'size-3.5 shrink-0 text-muted-foreground transition-transform duration-150',
                open && 'rotate-90',
              )}
              aria-hidden
            />
          )}

          <span className="flex min-w-0 items-center gap-1.5 text-foreground/90">
            {running ? (
              <>
                <span className="min-w-0 truncate font-medium">
                  <TextShimmer duration={1.35}>{liveHeadline}</TextShimmer>
                </span>
                <LiveTurnTimer originMs={effectiveOriginMs} frozenSec={liveFrozenSec} />
              </>
            ) : (
              <span className="min-w-0 truncate font-medium">{settledHeadline}</span>
            )}
          </span>
        </span>

        <span className="ms-auto flex shrink-0 items-center gap-2">
          {files.length > 0 ? (
            <span className="inline-flex items-center gap-1.5 rounded-md bg-muted/65 px-2 py-0.5 text-[11px]">
              <FileDiff className="size-3 shrink-0 text-muted-foreground" aria-hidden />
              <span className="font-medium text-foreground/90">{fileSummary.label}</span>
              {fileSummary.additions > 0 || fileSummary.deletions > 0 ? (
                <span className="flex items-center gap-1 font-mono tabular-nums">
                  <span className="text-emerald-500">{`+${String(fileSummary.additions)}`}</span>
                  <span className="text-rose-500">{`-${String(fileSummary.deletions)}`}</span>
                </span>
              ) : null}
            </span>
          ) : null}

          {stepCount > 0 ? (
            <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">
              {stepLabel}
            </span>
          ) : null}

          {hasError && !running ? (
            <ChevronRight
              className={cn(
                'size-3.5 shrink-0 text-muted-foreground/70 transition-transform duration-150',
                open && 'rotate-90',
              )}
              aria-hidden
            />
          ) : null}
        </span>
      </CollapsibleTrigger>

      <CollapsibleContent className="collapsible-resize overflow-hidden">
        <div className="flex flex-col gap-2.5 border-t border-border/60 bg-background/35 px-3 py-2.5">
          {children ?? (
            <span className="text-xs text-muted-foreground">
              {isFr ? 'Préparation de la prochaine étape…' : 'Preparing next step…'}
            </span>
          )}
          {files.length > 0 ? (
            <AgentDiffGroup files={files} defaultOpenFiles={false} locale={locale} />
          ) : null}
        </div>
      </CollapsibleContent>
    </Collapsible>
  )
}
