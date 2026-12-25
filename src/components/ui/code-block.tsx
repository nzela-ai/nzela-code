import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'

import { CopyCheck, useReceipt } from '@/components/ui/copy-check'
import {
  Caption,
  createTooltipHandle,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  TooltipViewport,
} from '@/components/ui/tooltip'
import { changeRuns, numberLines, type DiffLine } from '@/lib/diff-lines'
import { highlightCode, type CodeLanguage } from '@/lib/highlight-code'
import { cn } from '@/lib/utils'
import { DownloadIcon, CodeIcon, MessageSquarePlus, Terminal } from "lucide-react"

export type { DiffLine }

export const INK: Record<string, string> = {
  comment: 'text-muted-foreground',
  keyword: 'text-info',
  string: 'text-success',
  number: 'text-warning',
}

export type TooltipHandle = ReturnType<typeof createTooltipHandle<string>>

const EXTENSION: Record<CodeLanguage, string> = {
  ts: 'ts',
  tsx: 'tsx',
  js: 'js',
  jsx: 'jsx',
  json: 'json',
  py: 'py',
  go: 'go',
  rs: 'rs',
  sql: 'sql',
  yaml: 'yaml',
  sh: 'sh',
  css: 'css',
  html: 'html',
  md: 'md',
  text: 'txt',
}

function downloadName(filename: string | undefined, language: CodeLanguage) {
  const name = filename?.split('/').at(-1)?.trim()
  if (name && /\.[^.\s]+$/.test(name)) return name
  return `${name || 'code'}.${EXTENSION[language]}`
}

const ROW = {
  context: { tint: '', mark: '', glyph: '' },
  add: { tint: 'bg-success/8', mark: 'text-success', glyph: '+' },
  remove: { tint: 'bg-destructive/8', mark: 'text-destructive', glyph: '-' },
} as const

const BAR = {
  context: '',
  add: 'bg-success',
  remove:
    'bg-[repeating-linear-gradient(45deg,var(--destructive)_0_2px,transparent_2px_4px)] opacity-80',
} as const

const CONTROL =
  'flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-ring outline-none hover:bg-foreground/5 hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50'

export type CodeLineHighlight = {
  start: number
  end?: number
}

export function dispatchInsertIntoChat(text: string) {
  if (typeof window === 'undefined' || !text.trim()) return
  window.dispatchEvent(
    new CustomEvent('tidecode:insert-chat', {
      detail: { text },
    }),
  )
}

export function CodeBlock({
  code: given,
  diff,
  showDiff = true,
  diffView = 'unified',
  oldStart = 1,
  newStart = 1,
  filename,
  language = 'ts',
  lineNumbers = true,
  highlightLines = null,
  enableLineSelection = true,
  className,
  actions,
  copyText,
  download = true,
}: {

  code?: string

  diff?: readonly DiffLine[]
  showDiff?: boolean
  diffView?: 'unified' | 'split'

  oldStart?: number
  newStart?: number
  filename?: string
  language?: CodeLanguage
  lineNumbers?: boolean
  highlightLines?: CodeLineHighlight | null
  enableLineSelection?: boolean
  className?: string

  actions?: (tip: TooltipHandle) => ReactNode

  copyText?: string

  download?: boolean | string
}) {
  const code =
    given ??
    (diff ?? [])
      .filter((line) => line.kind !== 'remove')
      .map((line) => line.text)
      .join('\n')
  const diffing = diff !== undefined && showDiff

  const lines = useMemo(() => highlightCode(code.replace(/\n$/, ''), language), [code, language])
  const [copied, showCopied] = useReceipt()
  const [selectedRange, setSelectedRange] = useState<{
    anchor: number
    head: number
  } | null>(null)
  const containerRef = useRef<HTMLElement>(null)

  const activeRange = useMemo<{ start: number; end: number } | null>(() => {
    if (selectedRange) {
      return {
        start: Math.min(selectedRange.anchor, selectedRange.head),
        end: Math.max(selectedRange.anchor, selectedRange.head),
      }
    }
    if (highlightLines && highlightLines.start > 0) {
      const end =
        highlightLines.end && highlightLines.end >= highlightLines.start
          ? highlightLines.end
          : highlightLines.start
      return { start: highlightLines.start, end }
    }
    return null
  }, [highlightLines, selectedRange])

  useEffect(() => {
    if (!highlightLines || highlightLines.start <= 0) return
    const root = containerRef.current
    if (!root) return
    const rowEl = root.querySelector<HTMLElement>(
      `[data-code-line="${String(highlightLines.start)}"]`,
    )
    rowEl?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [filename, highlightLines])

  const cleanRefPath = useMemo(() => {
    if (!filename) return null
    return filename.replace(/\s+\(#\d+\)$/, '').trim() || null
  }, [filename])

  const handleLineGutterClick = (lineNo: number, shiftKey: boolean) => {
    if (!enableLineSelection) return
    setSelectedRange((prev) => {
      if (shiftKey && prev) {
        return { anchor: prev.anchor, head: lineNo }
      }
      if (prev && prev.anchor === lineNo && prev.head === lineNo) {
        return null
      }
      return { anchor: lineNo, head: lineNo }
    })
  }

  const handleAddSelectionToChat = () => {
    if (!cleanRefPath || !activeRange) return
    const refTag =
      activeRange.start === activeRange.end
        ? `@${cleanRefPath}:L${String(activeRange.start)} `
        : `@${cleanRefPath}:L${String(activeRange.start)}-L${String(activeRange.end)} `
    dispatchInsertIntoChat(refTag)
  }

  const [tip] = useState(() => createTooltipHandle<string>())

  const copy = async () => {

    try {
      await navigator.clipboard.writeText(copyText ?? code)
    } catch {
      return
    }
    showCopied()
  }

  const [downloaded, showDownloaded] = useReceipt()
  const save = () => {
    const text = copyText ?? code

    const file = new Blob([text.endsWith('\n') ? text : `${text}\n`], {
      type: 'text/plain;charset=utf-8',
    })
    const url = URL.createObjectURL(file)
    const link = document.createElement('a')
    link.href = url
    link.download = typeof download === 'string' ? download : downloadName(filename, language)
    link.click()

    window.setTimeout(() => URL.revokeObjectURL(url))
    showDownloaded()
  }

  return (
    <figure
      ref={containerRef}
      data-slot="code-block"
      className={cn('overflow-hidden rounded-xl border bg-card text-card-foreground', className)}
    >

      <figcaption className="flex items-center gap-2 border-b px-3 py-1.5">
        {language === 'sh' ? (
          <TerminalGlyph size={15} stroke={1.8} aria-hidden className="shrink-0 text-muted-foreground" />
        ) : (
          <CodeGlyph size={15} stroke={1.8} aria-hidden className="shrink-0 text-muted-foreground" />
        )}

        <span dir="auto" className="truncate font-mono text-xs text-foreground">
          {filename}
        </span>

        <div className="ms-auto flex shrink-0 items-center gap-0.5">
          {cleanRefPath && activeRange ? (
            <button
              type="button"
              onClick={handleAddSelectionToChat}
              title="Reference selected lines in chat"
              className="me-1 inline-flex h-6 cursor-pointer items-center gap-1 rounded-md bg-info/12 px-2 font-mono text-[11px] font-medium text-info transition-colors hover:bg-info/20"
            >
              <MessageSquarePlus className="size-3" aria-hidden />
              <span>
                {activeRange.start === activeRange.end
                  ? `Add L${String(activeRange.start)}`
                  : `Add L${String(activeRange.start)}-${String(activeRange.end)}`}
              </span>
            </button>
          ) : null}
          {diffing ? <DiffCount lines={diff} /> : null}
          {actions?.(tip)}
          {download === false ? null : (
            <TooltipTrigger
              handle={tip}
              payload={downloaded ? 'Downloaded' : 'Download'}
              type="button"
              aria-label={filename ? `Download ${filename}` : 'Download this code'}
              onClick={save}
              closeOnClick={false}
              className={CONTROL}
            >
              <DownloadIcon data-slot="download-icon" size={16} strokeWidth={1.8} aria-hidden />
            </TooltipTrigger>
          )}

          <TooltipTrigger
            handle={tip}
            payload={copied ? 'Copied' : 'Copy'}
            type="button"
            aria-label={filename ? `Copy ${filename}` : 'Copy this code'}
            data-sound="copy"
            onClick={copy}

            closeOnClick={false}
            className={CONTROL}
          >

            <CopyCheck copied={copied} size={16} />
          </TooltipTrigger>
        </div>

        <Tooltip handle={tip}>
          {({ payload }) => (
            <TooltipContent>

              <TooltipViewport>
                <Caption>{payload ?? ''}</Caption>
              </TooltipViewport>
            </TooltipContent>
          )}
        </Tooltip>
      </figcaption>

      {diffing ? (
        diffView === 'split' ? (
          <SplitDiffBody
            lines={diff}
            language={language}
            oldStart={oldStart}
            newStart={newStart}
            filename={cleanRefPath ?? undefined}
          />
        ) : (
          <DiffBody
            lines={diff}
            language={language}
            oldStart={oldStart}
            newStart={newStart}
            filename={cleanRefPath ?? undefined}
          />
        )
      ) : (

        <div dir="ltr" className="flex">

          {lineNumbers ? (
            <div
              aria-hidden
              className="box-content min-w-[2ch] shrink-0 border-r py-2.5 pr-1.5 pl-2 text-right font-code text-[0.8125rem] leading-6 text-muted-foreground/70 select-none"
            >
              {lines.map((_, number) => {
                const lineNo = number + (diff ? newStart : 1)
                const isHighlighted =
                  activeRange !== null &&
                  lineNo >= activeRange.start &&
                  lineNo <= activeRange.end
                return (
                  <div
                    key={number}
                    data-code-line={lineNo}
                    onClick={(event) => handleLineGutterClick(lineNo, event.shiftKey)}
                    title={
                      enableLineSelection
                        ? 'Click to select line (Shift+Click for range)'
                        : undefined
                    }
                    className={cn(
                      'rounded-xs px-1',
                      enableLineSelection && 'cursor-pointer hover:text-foreground',
                      isHighlighted && 'bg-info/18 font-medium text-info',
                    )}
                  >
                    {lineNo}
                  </div>
                )
              })}
            </div>
          ) : null}

          <pre className="min-w-0 flex-1 overflow-x-auto py-2.5 pr-4 pl-2.5 font-code text-[0.8125rem] leading-6">

            <code className="block w-max min-w-full font-code">
              {lines.map((runs, number) => {
                const lineNo = number + (diff ? newStart : 1)
                const isHighlighted =
                  activeRange !== null &&
                  lineNo >= activeRange.start &&
                  lineNo <= activeRange.end
                return (
                  <div
                    key={number}
                    className={cn(
                      '-mx-2.5 px-2.5',
                      isHighlighted && 'bg-info/12 ring-1 ring-inset ring-info/25',
                    )}
                  >
                    {runs.map((run, index) => (
                      <span key={index} className={run.token ? INK[run.token] : undefined}>
                        {run.text}
                      </span>
                    ))}

                    {'\n'}
                  </div>
                )
              })}
            </code>
          </pre>
        </div>
      )}
    </figure>
  )
}

function DiffCount({ lines }: { lines: readonly DiffLine[] }) {
  const added = lines.filter((line) => line.kind === 'add').length
  const removed = lines.filter((line) => line.kind === 'remove').length
  return (
    <>
      <span aria-hidden className="me-1.5 flex h-7 items-center gap-1.5 font-mono text-xs">
        <span dir="ltr" className="text-success">
          +{added}
        </span>
        <span dir="ltr" className="text-destructive">
          -{removed}
        </span>
      </span>
      <span className="sr-only">
        {added} added, {removed} removed
      </span>
    </>
  )
}

function DiffBody({
  lines,
  language,
  oldStart,
  newStart,
  filename,
}: {
  lines: readonly DiffLine[]
  language: CodeLanguage
  oldStart: number
  newStart: number
  filename?: string
}) {
  const rows = useMemo(() => numberLines(lines, oldStart, newStart), [lines, oldStart, newStart])
  const runs = useMemo(() => changeRuns(lines), [lines])

  const painted = useMemo(
    () => highlightCode(lines.map((line) => line.text).join('\n'), language),
    [lines, language],
  )

  return (

    <div dir="ltr" className="flex [--diff-line:1.5rem]">

      <div aria-hidden className="w-1.5 shrink-0 py-2">
        {runs.map(({ kind, count }, index) => (
          <div
            key={index}
            style={{ height: `calc(${count} * var(--diff-line))` }}
            className={cn('bg-clip-content py-px pl-0.5', BAR[kind])}
          />
        ))}
      </div>

      <div
        aria-hidden
        className="shrink-0 py-2 font-code text-[0.8125rem] leading-6 text-muted-foreground/70 select-none"
      >
        {rows.map((row, index) => {
          const targetLine = Number(row.new || row.old || 0)
          return (
            <div
              key={index}
              onClick={() => {
                if (filename && targetLine > 0) {
                  dispatchInsertIntoChat(`@${filename}:L${String(targetLine)} `)
                }
              }}
              title={
                filename && targetLine > 0
                  ? `Reference @${filename}:L${String(targetLine)} in chat`
                  : undefined
              }
              className={cn(
                'flex',
                ROW[row.kind].tint,
                filename && targetLine > 0 && 'cursor-pointer hover:text-foreground',
              )}
            >
              <span className="flex gap-2 border-r pr-2 pl-2.5">
                <span className="min-w-[2ch] text-right">{row.old}</span>
                <span className="min-w-[2ch] text-right">{row.new}</span>
              </span>
              <span className={cn('min-w-[1ch] px-2.5', ROW[row.kind].mark)}>
                {ROW[row.kind].glyph}
              </span>
            </div>
          )
        })}
      </div>

      <pre className="min-w-0 flex-1 overflow-x-auto py-2 font-code text-[0.8125rem] leading-6">

        <code className="block w-max min-w-full font-code">
          {rows.map((row, index) => (
            <div
              key={index}
              className={cn(
                'pr-4 pl-0.5',
                ROW[row.kind].tint,
                row.kind === 'context' && 'text-muted-foreground',
              )}
            >

              {row.kind === 'context' ? null : (
                <span className="sr-only select-none">
                  {row.kind === 'add' ? 'Added: ' : 'Removed: '}
                </span>
              )}
              {painted[index]?.map((run, at) => (
                <span
                  key={at}
                  className={run.token && row.kind !== 'context' ? INK[run.token] : undefined}
                >
                  {run.text}
                </span>
              ))}
              {'\n'}
            </div>
          ))}
        </code>
      </pre>
    </div>
  )
}

type SplitPairRow = {
  left: { lineNo: string; text: string; kind: 'context' | 'remove' | 'empty'; idx: number }
  right: { lineNo: string; text: string; kind: 'context' | 'add' | 'empty'; idx: number }
}

function SplitDiffBody({
  lines,
  language,
  oldStart,
  newStart,
  filename,
}: {
  lines: readonly DiffLine[]
  language: CodeLanguage
  oldStart: number
  newStart: number
  filename?: string
}) {
  const numbered = useMemo(
    () => numberLines(lines, oldStart, newStart),
    [lines, oldStart, newStart],
  )
  const painted = useMemo(
    () => highlightCode(lines.map((line) => line.text).join('\n'), language),
    [lines, language],
  )

  const pairs = useMemo<SplitPairRow[]>(() => {
    const out: SplitPairRow[] = []
    let i = 0
    while (i < numbered.length) {
      const cur = numbered[i]!
      if (cur.kind === 'context') {
        out.push({
          left: { lineNo: String(cur.old), text: cur.text, kind: 'context', idx: i },
          right: { lineNo: String(cur.new), text: cur.text, kind: 'context', idx: i },
        })
        i += 1
        continue
      }
      const removes: Array<{ lineNo: string; text: string; idx: number }> = []
      const adds: Array<{ lineNo: string; text: string; idx: number }> = []
      while (i < numbered.length && numbered[i]!.kind === 'remove') {
        removes.push({
          lineNo: String(numbered[i]!.old),
          text: numbered[i]!.text,
          idx: i,
        })
        i += 1
      }
      while (i < numbered.length && numbered[i]!.kind === 'add') {
        adds.push({
          lineNo: String(numbered[i]!.new),
          text: numbered[i]!.text,
          idx: i,
        })
        i += 1
      }
      const maxLen = Math.max(removes.length, adds.length)
      for (let k = 0; k < maxLen; k += 1) {
        const rem = removes[k]
        const add = adds[k]
        out.push({
          left: rem
            ? { ...rem, kind: 'remove' }
            : { lineNo: '', text: '', kind: 'empty', idx: -1 },
          right: add
            ? { ...add, kind: 'add' }
            : { lineNo: '', text: '', kind: 'empty', idx: -1 },
        })
      }
    }
    return out
  }, [numbered])

  return (
    <div dir="ltr" className="grid grid-cols-2 divide-x divide-border/70 overflow-x-auto font-code text-[0.78rem] leading-6">
      <div className="min-w-0 overflow-x-auto py-2">
        {pairs.map((pair, pIdx) => (
          <div
            key={`L-${String(pIdx)}`}
            onClick={() => {
              const ln = Number(pair.left.lineNo || 0)
              if (filename && ln > 0) {
                dispatchInsertIntoChat(`@${filename}:L${String(ln)} `)
              }
            }}
            className={cn(
              'flex min-w-max items-baseline pr-3',
              pair.left.kind === 'remove' && 'bg-destructive/10',
              pair.left.kind === 'empty' && 'bg-muted/25 select-none',
              filename && pair.left.lineNo && 'cursor-pointer',
            )}
          >
            <span className="w-9 shrink-0 border-r border-border/50 pr-1.5 pl-2 text-right text-muted-foreground/65 select-none">
              {pair.left.lineNo}
            </span>
            <span className="w-4 shrink-0 text-center text-destructive select-none">
              {pair.left.kind === 'remove' ? '-' : ''}
            </span>
            <span className={cn('whitespace-pre', pair.left.kind === 'context' && 'text-muted-foreground')}>
              {pair.left.idx >= 0
                ? painted[pair.left.idx]?.map((run, rAt) => (
                    <span
                      key={rAt}
                      className={
                        run.token && pair.left.kind !== 'context' ? INK[run.token] : undefined
                      }
                    >
                      {run.text}
                    </span>
                  ))
                : '\u00A0'}
            </span>
          </div>
        ))}
      </div>

      <div className="min-w-0 overflow-x-auto py-2">
        {pairs.map((pair, pIdx) => (
          <div
            key={`R-${String(pIdx)}`}
            onClick={() => {
              const ln = Number(pair.right.lineNo || 0)
              if (filename && ln > 0) {
                dispatchInsertIntoChat(`@${filename}:L${String(ln)} `)
              }
            }}
            className={cn(
              'flex min-w-max items-baseline pr-3',
              pair.right.kind === 'add' && 'bg-success/10',
              pair.right.kind === 'empty' && 'bg-muted/25 select-none',
              filename && pair.right.lineNo && 'cursor-pointer',
            )}
          >
            <span className="w-9 shrink-0 border-r border-border/50 pr-1.5 pl-2 text-right text-muted-foreground/65 select-none">
              {pair.right.lineNo}
            </span>
            <span className="w-4 shrink-0 text-center text-success select-none">
              {pair.right.kind === 'add' ? '+' : ''}
            </span>
            <span className={cn('whitespace-pre', pair.right.kind === 'context' && 'text-muted-foreground')}>
              {pair.right.idx >= 0
                ? painted[pair.right.idx]?.map((run, rAt) => (
                    <span
                      key={rAt}
                      className={
                        run.token && pair.right.kind !== 'context' ? INK[run.token] : undefined
                      }
                    >
                      {run.text}
                    </span>
                  ))
                : '\u00A0'}
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}

type PlaceholderGlyphProps = Omit<
  import('react').ComponentPropsWithoutRef<'svg'>,
  'stroke' | 'strokeWidth' | 'children'
> & {
  stroke?: number
  size?: number
}

function CodeGlyph({ stroke = 2, ...props }: PlaceholderGlyphProps) {
  return <CodeIcon strokeWidth={stroke} {...props} />
}

function TerminalGlyph({ stroke = 2, ...props }: PlaceholderGlyphProps) {
  return <Terminal strokeWidth={stroke} {...props} />
}
