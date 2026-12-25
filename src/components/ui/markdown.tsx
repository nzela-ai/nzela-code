'use client'

import { type ReactNode, useMemo, useState } from 'react'
import {
  AlertTriangle,
  Check,
  CheckSquare,
  ChevronRight,
  Copy,
  Flame,
  Info,
  Lightbulb,
  MinusSquare,
  Sparkles,
  Square,
} from 'lucide-react'

import { Button } from '@/components/ui/button'
import { CodeBlock, type DiffLine } from '@/components/ui/code-block'
import { Kbd } from '@/components/ui/kbd'
import {
  DataChartBlock,
  MermaidDiagram,
  SvgGraphicBlock,
} from '@/components/ui/mermaid-diagram'
import { Separator } from '@/components/ui/separator'
import { StreamingText } from '@/components/ui/streaming-text'
import { normalizeCodeLanguage } from '@/lib/highlight-code'
import { cn } from '@/lib/utils'

export type TableAlignment = 'left' | 'center' | 'right'
export type CalloutTone = 'note' | 'tip' | 'important' | 'warning' | 'caution'
export type TaskCheckState = 'checked' | 'unchecked' | 'partial'

export type MarkdownHeadingItem = {
  id: string
  level: 1 | 2 | 3 | 4 | 5 | 6
  text: string
}

type ListItemNode = {
  text: string
  checked?: TaskCheckState
  children: ListBlockNode[]
  codeBlocks: Array<{ lang: string; title?: string; code: string }>
}

type ListBlockNode = {
  kind: 'list'
  ordered: boolean
  start: number
  items: ListItemNode[]
}

type BlockNode =
  | {
      kind: 'heading'
      id: string
      level: 1 | 2 | 3 | 4 | 5 | 6
      text: string
    }
  | { kind: 'code'; lang: string; title?: string; code: string }
  | ListBlockNode
  | { kind: 'callout'; tone: CalloutTone; title?: string; body: string }
  | { kind: 'blockquote'; body: string }
  | {
      kind: 'table'
      headers: string[]
      alignments: TableAlignment[]
      rows: string[][]
      rawMarkdown: string
    }
  | { kind: 'details'; summary: string; body: string }
  | { kind: 'hr' }
  | { kind: 'paragraph'; text: string }

function slugifyHeading(raw: string, index: number): string {
  const clean = raw
    .replaceAll(/`([^`]+)`/g, '$1')
    .replaceAll(/[*_~[\]()]/g, '')
    .toLowerCase()
    .normalize('NFD')
    .replaceAll(/[\u0300-\u036f]/g, '')
    .replaceAll(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return clean ? `sec-${clean}-${String(index)}` : `sec-${String(index)}`
}

function stripInlineFormatting(raw: string): string {
  return raw
    .replaceAll(/`([^`]+)`/g, '$1')
    .replaceAll(/\*\*([^*]+)\*\*/g, '$1')
    .replaceAll(/\*([^*]+)\*/g, '$1')
    .replaceAll(/~~([^~]+)~~/g, '$1')
    .replaceAll(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .trim()
}

export function extractMarkdownHeadings(markdown: string): MarkdownHeadingItem[] {
  return parseBlocks(markdown)
    .filter((b): b is Extract<BlockNode, { kind: 'heading' }> => b.kind === 'heading')
    .map((h) => ({
      id: h.id,
      level: h.level,
      text: stripInlineFormatting(h.text),
    }))
}

/**
 * Splits a GFM table row on unescaped `|` characters while respecting inline `` `code | unions` ``.
 */
function parseTableCells(line: string): string[] {
  let trimmed = line.trim()
  if (trimmed.startsWith('|')) trimmed = trimmed.slice(1)
  if (trimmed.endsWith('|') && !trimmed.endsWith('\\|')) trimmed = trimmed.slice(0, -1)

  const cells: string[] = []
  let current = ''
  let inCode = false

  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed[i]!
    if (ch === '\\' && i + 1 < trimmed.length && trimmed[i + 1] === '|') {
      current += '|'
      i += 1
      continue
    }
    if (ch === '`') {
      inCode = !inCode
      current += ch
      continue
    }
    if (ch === '|' && !inCode) {
      cells.push(current.trim())
      current = ''
      continue
    }
    current += ch
  }
  cells.push(current.trim())
  return cells
}

function isTableDivider(line: string): boolean {
  const trimmed = line.trim()
  if (!trimmed.includes('|') && !trimmed.includes('-')) return false
  const cells = parseTableCells(trimmed)
  return cells.length > 0 && cells.every((cell) => /^:?-{2,}:?$/.test(cell))
}

function parseTableAlignments(dividerLine: string, count: number): TableAlignment[] {
  const cells = parseTableCells(dividerLine)
  const out: TableAlignment[] = []
  for (let i = 0; i < count; i += 1) {
    const c = (cells[i] ?? '').trim()
    if (c.startsWith(':') && c.endsWith(':')) out.push('center')
    else if (c.endsWith(':')) out.push('right')
    else out.push('left')
  }
  return out
}

function parseFenceHeader(info: string): { lang: string; title?: string } {
  const trimmed = info.trim()
  if (!trimmed) return { lang: '' }

  const titleAttr = /(?:title|filename|file)=["']([^"']+)["']/.exec(trimmed)
  const parts = trimmed.split(/\s+/)
  const first = parts[0] ?? ''

  if (first.includes('/') || /\.[a-z0-9]{1,6}$/i.test(first)) {
    const ext = first.split('.').at(-1) ?? ''
    return { lang: ext, title: titleAttr?.[1] ?? first }
  }

  const second = parts[1]
  const secondLooksLikeFile =
    second &&
    !second.includes('=') &&
    (second.includes('/') || /\.[a-z0-9]{1,6}$/i.test(second))

  return {
    lang: first.toLowerCase(),
    title: titleAttr?.[1] ?? (secondLooksLikeFile ? second : undefined),
  }
}

function measureIndent(line: string): number {
  let spaces = 0
  for (const ch of line) {
    if (ch === ' ') spaces += 1
    else if (ch === '\t') spaces += 2
    else break
  }
  return spaces
}

function matchListMarker(line: string): {
  indent: number
  ordered: boolean
  orderNum: number
  checked?: TaskCheckState
  content: string
} | null {
  const indent = measureIndent(line)
  const rest = line.trimStart()

  const ulMatch = /^[-*+]\s+(.*)$/.exec(rest)
  if (ulMatch) {
    let content = ulMatch[1]!
    let checked: TaskCheckState | undefined
    const taskMatch = /^\[([ xX-])\]\s+(.*)$/.exec(content)
    if (taskMatch) {
      const mark = taskMatch[1]!
      checked =
        mark === 'x' || mark === 'X'
          ? 'checked'
          : mark === '-'
            ? 'partial'
            : 'unchecked'
      content = taskMatch[2]!
    }
    return { indent, ordered: false, orderNum: 1, checked, content }
  }

  const olMatch = /^(\d+)[.)]\s+(.*)$/.exec(rest)
  if (olMatch) {
    let content = olMatch[2]!
    let checked: TaskCheckState | undefined
    const taskMatch = /^\[([ xX-])\]\s+(.*)$/.exec(content)
    if (taskMatch) {
      const mark = taskMatch[1]!
      checked =
        mark === 'x' || mark === 'X'
          ? 'checked'
          : mark === '-'
            ? 'partial'
            : 'unchecked'
      content = taskMatch[2]!
    }
    return {
      indent,
      ordered: true,
      orderNum: Number.parseInt(olMatch[1]!, 10) || 1,
      checked,
      content,
    }
  }

  return null
}

function parseListCluster(
  lines: string[],
  startIdx: number,
  baseIndent: number,
): { node: ListBlockNode; nextIdx: number } {
  const firstMarker = matchListMarker(lines[startIdx] ?? '')!
  const ordered = firstMarker.ordered
  const start = firstMarker.orderNum
  const items: ListItemNode[] = []
  let i = startIdx

  while (i < lines.length) {
    const rawLine = lines[i] ?? ''
    const trimmed = rawLine.trim()

    if (!trimmed) {
      const nextNonEmpty = lines.slice(i + 1).find((l) => l.trim().length > 0)
      if (!nextNonEmpty) {
        i += 1
        break
      }
      const nextMarker = matchListMarker(nextNonEmpty)
      const nextInd = measureIndent(nextNonEmpty)
      if (nextMarker && nextMarker.indent >= baseIndent) {
        i += 1
        continue
      }
      if (nextInd > baseIndent && items.length > 0) {
        i += 1
        continue
      }
      break
    }

    const marker = matchListMarker(rawLine)
    if (marker) {
      if (marker.indent < baseIndent) {
        break
      }
      if (marker.indent > baseIndent && items.length > 0) {
        const sub = parseListCluster(lines, i, marker.indent)
        items.at(-1)!.children.push(sub.node)
        i = sub.nextIdx
        continue
      }
      if (marker.ordered !== ordered && marker.indent === baseIndent) {
        break
      }
      items.push({
        text: marker.content,
        checked: marker.checked,
        children: [],
        codeBlocks: [],
      })
      i += 1
      continue
    }

    const lineIndent = measureIndent(rawLine)
    if (lineIndent > baseIndent && items.length > 0) {
      const fenceMatch = /^(`{3,}|~{3,})\s*(.*)$/.exec(trimmed)
      if (fenceMatch) {
        const fence = fenceMatch[1]!
        const { lang, title } = parseFenceHeader(fenceMatch[2] ?? '')
        const codeLines: string[] = []
        i += 1
        while (i < lines.length) {
          const cur = lines[i] ?? ''
          if (cur.trim().startsWith(fence)) {
            i += 1
            break
          }
          codeLines.push(cur.slice(Math.min(lineIndent, measureIndent(cur))))
          i += 1
        }
        items.at(-1)!.codeBlocks.push({ lang, title, code: codeLines.join('\n') })
        continue
      }

      if (
        /^#{1,6}\s+/.test(trimmed) ||
        /^(-{3,}|\*{3,}|_{3,})$/.test(trimmed) ||
        trimmed.startsWith('>')
      ) {
        break
      }

      items.at(-1)!.text += `\n${trimmed}`
      i += 1
      continue
    }

    break
  }

  return {
    node: { kind: 'list', ordered, start, items },
    nextIdx: i,
  }
}

function parseBlocks(markdown: string): BlockNode[] {
  const lines = markdown.replaceAll('\r\n', '\n').split('\n')
  const blocks: BlockNode[] = []
  let headingSeq = 0
  let i = 0

  while (i < lines.length) {
    const line = lines[i] ?? ''
    const trimmed = line.trim()

    if (!trimmed) {
      i += 1
      continue
    }

    const fenceMatch = /^(`{3,}|~{3,})\s*(.*)$/.exec(trimmed)
    if (fenceMatch) {
      const fence = fenceMatch[1]!
      const { lang, title } = parseFenceHeader(fenceMatch[2] ?? '')
      const codeLines: string[] = []
      i += 1
      while (i < lines.length) {
        const current = lines[i] ?? ''
        if (current.trim().startsWith(fence)) {
          i += 1
          break
        }
        codeLines.push(current)
        i += 1
      }
      blocks.push({ kind: 'code', lang, title, code: codeLines.join('\n') })
      continue
    }

    if (trimmed.toLowerCase().startsWith('<details')) {
      const innerLines: string[] = []
      let summary = 'Details'
      const inlineSummary = /<summary[^>]*>([\s\S]*?)<\/summary>/i.exec(trimmed)
      if (inlineSummary) {
        summary = inlineSummary[1]!.trim()
      }
      i += 1
      while (i < lines.length) {
        const cur = lines[i] ?? ''
        const curTrim = cur.trim()
        if (curTrim.toLowerCase().startsWith('</details')) {
          i += 1
          break
        }
        const sumMatch = /<summary[^>]*>([\s\S]*?)<\/summary>/i.exec(curTrim)
        if (sumMatch) {
          summary = sumMatch[1]!.trim()
        } else {
          innerLines.push(cur)
        }
        i += 1
      }
      blocks.push({
        kind: 'details',
        summary,
        body: innerLines.join('\n').trim(),
      })
      continue
    }

    const headingMatch = /^(#{1,6})\s+(.+)$/.exec(trimmed)
    if (headingMatch) {
      headingSeq += 1
      const level = Math.min(6, headingMatch[1]!.length) as 1 | 2 | 3 | 4 | 5 | 6
      const text = headingMatch[2]!.replace(/\s+#+\s*$/, '').trim()
      blocks.push({
        kind: 'heading',
        id: slugifyHeading(text, headingSeq),
        level,
        text,
      })
      i += 1
      continue
    }

    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push({ kind: 'hr' })
      i += 1
      continue
    }

    if (
      trimmed.includes('|') &&
      i + 1 < lines.length &&
      isTableDivider(lines[i + 1] ?? '')
    ) {
      const tableRawLines: string[] = [lines[i]!, lines[i + 1]!]
      const headers = parseTableCells(trimmed)
      const alignments = parseTableAlignments(lines[i + 1] ?? '', headers.length)
      i += 2
      const rows: string[][] = []
      while (i < lines.length) {
        const rowLine = (lines[i] ?? '').trim()
        if (!rowLine || !rowLine.includes('|')) break
        tableRawLines.push(lines[i]!)
        const parsedCells = parseTableCells(rowLine)
        const normalized = Array.from(
          { length: headers.length },
          (_, colIdx) => parsedCells[colIdx] ?? '',
        )
        rows.push(normalized)
        i += 1
      }
      blocks.push({
        kind: 'table',
        headers,
        alignments,
        rows,
        rawMarkdown: tableRawLines.join('\n'),
      })
      continue
    }

    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = []
      while (i < lines.length) {
        const q = (lines[i] ?? '').trim()
        if (!q.startsWith('>')) break
        quoteLines.push(q.replace(/^>\s?/, ''))
        i += 1
      }
      const firstQuote = (quoteLines[0] ?? '').trim()
      const alertMatch =
        /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*(.*)$/i.exec(firstQuote)
      if (alertMatch) {
        const tone = alertMatch[1]!.toLowerCase() as CalloutTone
        const customTitle = alertMatch[2]?.trim() || undefined
        const restBody = quoteLines.slice(1).join('\n').trim()
        blocks.push({
          kind: 'callout',
          tone,
          title: customTitle,
          body: restBody || customTitle || '',
        })
      } else {
        blocks.push({ kind: 'blockquote', body: quoteLines.join('\n') })
      }
      continue
    }

    const listMarker = matchListMarker(line)
    if (listMarker) {
      const parsed = parseListCluster(lines, i, listMarker.indent)
      blocks.push(parsed.node)
      i = parsed.nextIdx
      continue
    }

    const paraLines: string[] = [line]
    i += 1
    while (i < lines.length) {
      const next = lines[i] ?? ''
      const nextTrimmed = next.trim()
      if (
        !nextTrimmed ||
        /^(`{3,}|~{3,})/.test(nextTrimmed) ||
        nextTrimmed.toLowerCase().startsWith('<details') ||
        /^#{1,6}\s+/.test(nextTrimmed) ||
        /^(-{3,}|\*{3,}|_{3,})$/.test(nextTrimmed) ||
        nextTrimmed.startsWith('>') ||
        Boolean(matchListMarker(next)) ||
        (nextTrimmed.includes('|') &&
          i + 1 < lines.length &&
          isTableDivider(lines[i + 1] ?? ''))
      ) {
        break
      }
      paraLines.push(next)
      i += 1
    }
    blocks.push({ kind: 'paragraph', text: paraLines.join('\n') })
  }

  return blocks
}

const SOURCE_FILE_REF_RE =
  /^([A-Za-z0-9_./-]+\.(?:tsx?|jsx?|mjs|cjs|go|rs|py|json|ya?ml|toml|sql|css|scss|html?|md|sh|vue|svelte|c|cc|cpp|h|hpp|java|kt|swift|rb|php)|(?:[\w.-]+\/)*(?:Dockerfile|Makefile|Cargo\.toml|package\.json|go\.mod))(?::L?(\d+)(?:-L?(\d+))?|#L(\d+)(?:-L?(\d+))?)?$/

function parseWorkspaceFileReference(raw: string): {
  path: string
  line?: number
  endLine?: number
} | null {
  const trimmed = raw.trim().replace(/^\.\//, '')
  if (!trimmed || trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return null
  }
  const withoutScheme = trimmed.startsWith('file://')
    ? trimmed.slice('file://'.length)
    : trimmed
  const match = SOURCE_FILE_REF_RE.exec(withoutScheme)
  if (!match) return null
  const filePath = match[1]!
  const lineStr = match[2] ?? match[4]
  const endLineStr = match[3] ?? match[5]
  const line = lineStr ? Number.parseInt(lineStr, 10) : undefined
  const endLine = endLineStr ? Number.parseInt(endLineStr, 10) : undefined
  return {
    path: filePath,
    ...(line && line > 0 ? { line } : {}),
    ...(endLine && endLine > 0 ? { endLine } : {}),
  }
}

function dispatchOpenWorkspaceFile(ref: {
  path: string
  line?: number
  endLine?: number
}): boolean {
  if (typeof window === 'undefined') return false
  const ev = new CustomEvent('tidecode:open-file', {
    detail: ref,
    cancelable: true,
  })
  window.dispatchEvent(ev)
  return ev.defaultPrevented
}

const INLINE_TOKEN_RE =
  /(`[^`\n]+`|\*\*(?=\S)[\s\S]*?(?<=\S)\*\*|(?<![A-Za-z0-9])__(?=\S)[\s\S]*?(?<=\S)__(?![A-Za-z0-9])|~~(?=\S)[^~\n]+?(?<=\S)~~|<kbd>[^<\n]+<\/kbd>|!\[[^\]]*\]\([^)\n]+\)|\[[^\]]+\]\([^)\s]+\)|\*(?=\S)[^*\n]+?(?<=\S)\*|(?<![A-Za-z0-9])_(?=\S)[^_\n]+?(?<=\S)_(?![A-Za-z0-9]))/g

function renderInline(text: string): ReactNode[] {
  const out: ReactNode[] = []
  let lastIndex = 0
  let keyCounter = 0

  for (const match of text.matchAll(INLINE_TOKEN_RE)) {
    const idx = match.index ?? 0
    if (idx > lastIndex) {
      out.push(text.slice(lastIndex, idx))
    }
    const token = match[0]
    keyCounter += 1
    const key = `inl-${String(keyCounter)}`

    if (token.startsWith('`') && token.endsWith('`')) {
      const inner = token.slice(1, -1)
      const fileRef = parseWorkspaceFileReference(inner)
      if (fileRef) {
        out.push(
          <button
            key={key}
            type="button"
            data-slot="markdown-file-link"
            title={`Open ${fileRef.path}${fileRef.line ? `:${String(fileRef.line)}` : ''}`}
            onClick={() => {
              dispatchOpenWorkspaceFile(fileRef)
            }}
            className="inline-flex cursor-pointer items-center rounded-md border border-info/30 bg-info/10 px-1.5 py-0.5 font-mono text-[0.875em] text-info transition-colors hover:border-info/55 hover:bg-info/18"
          >
            {inner}
          </button>,
        )
      } else {
        out.push(
          <code
            key={key}
            className="rounded-md border border-border/65 bg-muted/70 px-1.5 py-0.5 font-mono text-[0.875em] text-foreground"
          >
            {inner}
          </code>,
        )
      }
    } else if (
      (token.startsWith('**') && token.endsWith('**')) ||
      (token.startsWith('__') && token.endsWith('__'))
    ) {
      out.push(
        <strong key={key} className="font-semibold text-foreground">
          {renderInline(token.slice(2, -2))}
        </strong>,
      )
    } else if (token.startsWith('~~') && token.endsWith('~~')) {
      out.push(
        <del key={key} className="text-muted-foreground line-through">
          {renderInline(token.slice(2, -2))}
        </del>,
      )
    } else if (token.toLowerCase().startsWith('<kbd>')) {
      out.push(<Kbd key={key}>{token.slice(5, -6)}</Kbd>)
    } else if (
      (token.startsWith('*') && token.endsWith('*')) ||
      (token.startsWith('_') && token.endsWith('_'))
    ) {
      out.push(
        <em key={key} className="italic">
          {renderInline(token.slice(1, -1))}
        </em>,
      )
    } else if (token.startsWith('![')) {
      const imgMatch = /^!\[([^\]]*)\]\(([^)\s]+)\)$/.exec(token)
      if (imgMatch) {
        out.push(
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={key}
            src={imgMatch[2]}
            alt={imgMatch[1] ?? ''}
            loading="lazy"
            className="my-1.5 max-h-96 max-w-full rounded-xl border border-border/80 object-contain"
          />,
        )
      } else {
        out.push(token)
      }
    } else if (token.startsWith('[')) {
      const linkMatch = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(token)
      if (linkMatch) {
        const href = linkMatch[2]!
        const isExternal = /^https?:\/\//i.test(href)
        const isFileRef = !isExternal && !href.startsWith('#') && !href.startsWith('mailto:')
        const parsedHrefRef = isFileRef ? parseWorkspaceFileReference(href) : null
        if (parsedHrefRef) {
          out.push(
            <button
              key={key}
              type="button"
              data-slot="markdown-file-link"
              title={href}
              onClick={() => {
                dispatchOpenWorkspaceFile(parsedHrefRef)
              }}
              className="inline-flex cursor-pointer items-center rounded-md border border-info/30 bg-info/10 px-1.5 py-0.5 font-mono text-[0.875em] text-info transition-colors hover:border-info/55 hover:bg-info/18"
            >
              {linkMatch[1]}
            </button>,
          )
        } else if (isFileRef && !href.startsWith('file://') && !href.startsWith('/')) {
          out.push(
            <code
              key={key}
              title={href}
              className="rounded-md border border-info/30 bg-info/10 px-1.5 py-0.5 font-mono text-[0.875em] text-info"
            >
              {linkMatch[1]}
            </code>,
          )
        } else {
          out.push(
            <a
              key={key}
              href={href}
              target={isExternal ? '_blank' : undefined}
              rel={isExternal ? 'noreferrer' : undefined}
              className="font-medium text-info underline decoration-info/45 underline-offset-4 transition-colors hover:decoration-info"
            >
              {renderInline(linkMatch[1]!)}
            </a>,
          )
        }
      } else {
        out.push(token)
      }
    } else {
      out.push(token)
    }

    lastIndex = idx + token.length
  }

  if (lastIndex < text.length) {
    out.push(text.slice(lastIndex))
  }

  return out
}

function parseUnifiedDiffFence(
  code: string,
  fallbackTitle?: string,
): {
  lines: DiffLine[]
  filename?: string
  oldStart: number
  newStart: number
} | null {
  const rawLines = code.split('\n')
  const out: DiffLine[] = []
  let filename = fallbackTitle
  let oldStart = 1
  let newStart = 1
  let sawDiffMarker = false

  for (const line of rawLines) {
    if (line.startsWith('diff --git ') || line.startsWith('index ')) {
      sawDiffMarker = true
      continue
    }
    if (line.startsWith('--- ')) {
      sawDiffMarker = true
      continue
    }
    if (line.startsWith('+++ ')) {
      sawDiffMarker = true
      const pathPart = line.slice(4).trim().replace(/^[ab]\//, '')
      if (pathPart && pathPart !== '/dev/null') filename = pathPart
      continue
    }
    const hunkMatch = /^@@\s+-(\d+)(?:,\d+)?\s+\+(\d+)(?:,\d+)?\s+@@/.exec(line)
    if (hunkMatch) {
      sawDiffMarker = true
      if (out.length === 0) {
        oldStart = Number.parseInt(hunkMatch[1]!, 10) || 1
        newStart = Number.parseInt(hunkMatch[2]!, 10) || 1
      }
      continue
    }
    if (line.startsWith('+')) {
      sawDiffMarker = true
      out.push({ kind: 'add', text: line.slice(1) })
    } else if (line.startsWith('-')) {
      sawDiffMarker = true
      out.push({ kind: 'remove', text: line.slice(1) })
    } else if (line.startsWith(' ')) {
      out.push({ kind: 'context', text: line.slice(1) })
    } else if (line.length > 0 || out.length > 0) {
      out.push({ kind: 'context', text: line })
    }
  }

  if (!sawDiffMarker || out.length === 0) return null
  return { lines: out, filename, oldStart, newStart }
}

const CALLOUT_META: Record<
  CalloutTone,
  {
    defaultTitle: string
    containerClass: string
    iconClass: string
    Icon: typeof Info
  }
> = {
  note: {
    defaultTitle: 'Note',
    containerClass: 'border-info/35 bg-info/8',
    iconClass: 'text-info',
    Icon: Info,
  },
  tip: {
    defaultTitle: 'Tip',
    containerClass: 'border-success/35 bg-success/8',
    iconClass: 'text-success',
    Icon: Lightbulb,
  },
  important: {
    defaultTitle: 'Important',
    containerClass: 'border-primary/35 bg-primary/8',
    iconClass: 'text-primary',
    Icon: Sparkles,
  },
  warning: {
    defaultTitle: 'Warning',
    containerClass: 'border-warning/35 bg-warning/8',
    iconClass: 'text-warning',
    Icon: AlertTriangle,
  },
  caution: {
    defaultTitle: 'Caution',
    containerClass: 'border-destructive/35 bg-destructive/8',
    iconClass: 'text-destructive',
    Icon: Flame,
  },
}

function MarkdownTableCard({
  headers,
  alignments,
  rows,
  rawMarkdown,
}: {
  headers: string[]
  alignments: TableAlignment[]
  rows: string[][]
  rawMarkdown: string
}) {
  const [copied, setCopied] = useState(false)

  const alignClass = (colIdx: number) => {
    const align = alignments[colIdx] ?? 'left'
    if (align === 'center') return 'text-center'
    if (align === 'right') return 'text-end tabular-nums'
    return 'text-start'
  }

  const handleCopy = () => {
    if (typeof navigator === 'undefined' || !navigator.clipboard) return
    void navigator.clipboard.writeText(rawMarkdown).then(() => {
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1400)
    })
  }

  return (
    <div
      data-slot="markdown-table"
      className="group/table relative overflow-hidden rounded-xl border border-border/80 bg-card/70 shadow-2xs"
    >
      {rows.length >= 2 ? (
        <div className="absolute top-1.5 end-1.5 z-10 opacity-0 transition-opacity group-hover/table:opacity-100 focus-within:opacity-100">
          <Button
            variant="secondary"
            size="icon-xs"
            aria-label="Copy table Markdown"
            title="Copy table Markdown"
            onClick={handleCopy}
          >
            {copied ? (
              <Check className="size-3 text-success" aria-hidden />
            ) : (
              <Copy aria-hidden />
            )}
          </Button>
        </div>
      ) : null}

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className="border-b border-border/80 bg-muted/45">
              {headers.map((header, hIdx) => (
                <th
                  key={`h-${String(hIdx)}`}
                  className={cn(
                    'px-3 py-2 font-semibold whitespace-nowrap text-foreground',
                    alignClass(hIdx),
                  )}
                >
                  {renderInline(header)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border/55">
            {rows.map((row, rIdx) => (
              <tr
                key={`r-${String(rIdx)}`}
                className="transition-colors hover:bg-muted/25"
              >
                {row.map((cell, cIdx) => (
                  <td
                    key={`c-${String(rIdx)}-${String(cIdx)}`}
                    className={cn(
                      'px-3 py-2 align-top leading-relaxed text-foreground/90',
                      alignClass(cIdx),
                    )}
                  >
                    {renderInline(cell)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function MarkdownDetailsBlock({
  summary,
  body,
}: {
  summary: string
  body: string
}) {
  const [open, setOpen] = useState(false)

  return (
    <div
      data-slot="markdown-details"
      className="overflow-hidden rounded-xl border border-border/80 bg-card/60"
    >
      <Button
        variant="ghost"
        size="sm"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="w-full justify-start"
      >
        <ChevronRight
          className={cn(
            'size-3.5 shrink-0 text-muted-foreground transition-transform duration-150',
            open && 'rotate-90',
          )}
          aria-hidden
        />
        <span className="truncate font-medium text-foreground">
          {renderInline(summary)}
        </span>
      </Button>
      {open && body ? (
        <div className="border-t border-border/65 px-3.5 py-2.5">
          <Markdown content={body} />
        </div>
      ) : null}
    </div>
  )
}

function renderCodeFence(
  block: { lang: string; title?: string; code: string },
  key: string,
  streaming: boolean,
) {
  const lower = block.lang.trim().toLowerCase()
  const trimmedCode = block.code.trim()

  if (lower === 'mermaid' || lower === 'mmd') {
    return (
      <MermaidDiagram
        key={key}
        code={block.code}
        title={block.title}
        streaming={streaming}
      />
    )
  }

  if (lower === 'chart' || lower === 'json-chart' || lower === 'tidert-chart') {
    return <DataChartBlock key={key} specJson={block.code} />
  }

  if (
    lower === 'svg' ||
    ((lower === '' || lower === 'xml' || lower === 'html') &&
      trimmedCode.startsWith('<svg') &&
      trimmedCode.endsWith('</svg>'))
  ) {
    return (
      <SvgGraphicBlock
        key={key}
        svgCode={block.code}
        title={block.title || 'SVG Graphic'}
      />
    )
  }

  if (
    lower === 'diff' ||
    lower === 'patch' ||
    (lower === '' &&
      (trimmedCode.startsWith('--- a/') || trimmedCode.startsWith('diff --git ')))
  ) {
    const parsedDiff = parseUnifiedDiffFence(block.code, block.title)
    if (parsedDiff) {
      const ext = parsedDiff.filename?.split('.').at(-1)
      return (
        <CodeBlock
          key={key}
          diff={parsedDiff.lines}
          oldStart={parsedDiff.oldStart}
          newStart={parsedDiff.newStart}
          filename={parsedDiff.filename || 'patch.diff'}
          language={normalizeCodeLanguage(ext)}
          download={false}
        />
      )
    }
  }

  return (
    <CodeBlock
      key={key}
      language={normalizeCodeLanguage(lower)}
      filename={block.title || lower || undefined}
      lineNumbers={block.code.includes('\n')}
      download={false}
      code={block.code}
    />
  )
}

function renderListNode(
  list: ListBlockNode,
  keyPrefix: string,
  streaming: boolean,
  depth = 0,
): ReactNode {
  const hasTasks = list.items.some((item) => item.checked !== undefined)

  if (list.ordered) {
    return (
      <ol
        key={keyPrefix}
        start={list.start}
        className={cn(
          'flex flex-col gap-1.5',
          depth === 0 ? 'ps-5' : 'mt-1.5 ps-4',
        )}
      >
        {list.items.map((item, idx) => {
          const itemKey = `${keyPrefix}-${String(idx)}`
          return (
            <li
              key={itemKey}
              className="list-decimal leading-relaxed text-foreground/95 marker:font-mono marker:text-xs marker:font-medium marker:text-muted-foreground"
            >
              <div className="flex flex-col gap-1.5">
                <span
                  className={cn(
                    'whitespace-pre-wrap',
                    item.checked === 'checked' && 'text-muted-foreground line-through',
                  )}
                >
                  {renderInline(item.text)}
                </span>
                {item.codeBlocks.map((cb, cIdx) =>
                  renderCodeFence(cb, `${itemKey}-cb-${String(cIdx)}`, streaming),
                )}
                {item.children.map((sub, sIdx) =>
                  renderListNode(sub, `${itemKey}-sub-${String(sIdx)}`, streaming, depth + 1),
                )}
              </div>
            </li>
          )
        })}
      </ol>
    )
  }

  return (
    <ul
      key={keyPrefix}
      className={cn(
        'flex flex-col gap-1.5',
        hasTasks ? (depth === 0 ? 'ps-0.5' : 'mt-1.5 ps-3.5') : depth === 0 ? 'ps-4' : 'mt-1.5 ps-4',
      )}
    >
      {list.items.map((item, idx) => {
        const itemKey = `${keyPrefix}-${String(idx)}`
        if (item.checked !== undefined) {
          return (
            <li key={itemKey} className="list-none leading-relaxed">
              <div className="flex items-start gap-2">
                {item.checked === 'checked' ? (
                  <CheckSquare
                    className="mt-0.5 size-3.5 shrink-0 text-success"
                    aria-hidden
                  />
                ) : item.checked === 'partial' ? (
                  <MinusSquare
                    className="mt-0.5 size-3.5 shrink-0 text-info"
                    aria-hidden
                  />
                ) : (
                  <Square
                    className="mt-0.5 size-3.5 shrink-0 text-muted-foreground"
                    aria-hidden
                  />
                )}
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <span
                    className={cn(
                      'whitespace-pre-wrap text-foreground/95',
                      item.checked === 'checked' && 'text-muted-foreground line-through',
                    )}
                  >
                    {renderInline(item.text)}
                  </span>
                  {item.codeBlocks.map((cb, cIdx) =>
                    renderCodeFence(cb, `${itemKey}-cb-${String(cIdx)}`, streaming),
                  )}
                  {item.children.map((sub, sIdx) =>
                    renderListNode(sub, `${itemKey}-sub-${String(sIdx)}`, streaming, depth + 1),
                  )}
                </div>
              </div>
            </li>
          )
        }

        return (
          <li
            key={itemKey}
            className="list-disc leading-relaxed text-foreground/95 marker:text-muted-foreground"
          >
            <div className="flex flex-col gap-1.5">
              <span className="whitespace-pre-wrap">{renderInline(item.text)}</span>
              {item.codeBlocks.map((cb, cIdx) =>
                renderCodeFence(cb, `${itemKey}-cb-${String(cIdx)}`, streaming),
              )}
              {item.children.map((sub, sIdx) =>
                renderListNode(sub, `${itemKey}-sub-${String(sIdx)}`, streaming, depth + 1),
              )}
            </div>
          </li>
        )
      })}
    </ul>
  )
}

export function Markdown({
  content,
  streaming = false,
  size = 'default',
  className,
}: {
  content: string
  streaming?: boolean
  size?: 'default' | 'compact'
  className?: string
}) {
  const blocks = useMemo(() => parseBlocks(content), [content])

  if (
    streaming &&
    !content.includes('```') &&
    !content.includes('\n#') &&
    !content.includes('\n|') &&
    !content.includes('\n>')
  ) {
    return (
      <div
        className={cn(
          size === 'compact' ? 'text-[13px]' : 'text-[14.5px]',
          'leading-relaxed whitespace-pre-wrap text-foreground',
          className,
        )}
      >
        <StreamingText>{content}</StreamingText>
      </div>
    )
  }

  return (
    <div
      data-slot="markdown"
      className={cn(
        'flex flex-col leading-relaxed text-foreground',
        size === 'compact' ? 'gap-2.5 text-[13px]' : 'gap-3 text-[14.5px]',
        className,
      )}
    >
      {blocks.map((block, index) => {
        const key = `${block.kind}-${String(index)}`
        switch (block.kind) {
          case 'heading': {
            const styles = {
              1: 'border-b border-border/65 pb-1.5 pt-1 text-[17px] font-semibold tracking-tight text-foreground',
              2: 'border-b border-border/45 pb-1 pt-1.5 text-[15.5px] font-semibold tracking-tight text-foreground',
              3: 'pt-1 text-[14.5px] font-semibold text-foreground',
              4: 'pt-0.5 text-xs font-semibold tracking-wide text-foreground/90 uppercase',
              5: 'pt-0.5 text-xs font-medium text-muted-foreground uppercase',
              6: 'pt-0.5 text-xs font-medium text-muted-foreground',
            } as const
            return (
              <div
                key={key}
                id={block.id}
                data-heading-id={block.id}
                className={cn('scroll-mt-3', styles[block.level])}
              >
                {renderInline(block.text)}
              </div>
            )
          }

          case 'code':
            return renderCodeFence(block, key, streaming)

          case 'list':
            return renderListNode(block, key, streaming)

          case 'callout': {
            const meta = CALLOUT_META[block.tone]
            const Icon = meta.Icon
            return (
              <div
                key={key}
                data-slot="markdown-callout"
                data-tone={block.tone}
                className={cn(
                  'flex flex-col gap-1.5 rounded-xl border px-3.5 py-2.5',
                  meta.containerClass,
                )}
              >
                <div className={cn('flex items-center gap-1.5 text-xs font-semibold', meta.iconClass)}>
                  <Icon className="size-3.5 shrink-0" aria-hidden />
                  <span>{block.title || meta.defaultTitle}</span>
                </div>
                {block.body ? (
                  <div className="text-xs leading-relaxed text-foreground/90">
                    <Markdown content={block.body} size="compact" />
                  </div>
                ) : null}
              </div>
            )
          }

          case 'blockquote':
            return (
              <blockquote
                key={key}
                className="rounded-e-lg border-s-2 border-info/45 bg-muted/25 py-1.5 ps-3 pe-2.5 text-muted-foreground"
              >
                <Markdown content={block.body} size="compact" />
              </blockquote>
            )

          case 'table':
            return (
              <MarkdownTableCard
                key={key}
                headers={block.headers}
                alignments={block.alignments}
                rows={block.rows}
                rawMarkdown={block.rawMarkdown}
              />
            )

          case 'details':
            return (
              <MarkdownDetailsBlock
                key={key}
                summary={block.summary}
                body={block.body}
              />
            )

          case 'hr':
            return <Separator key={key} />

          case 'paragraph':
            return (
              <p key={key} className="whitespace-pre-wrap text-foreground/95">
                {renderInline(block.text)}
              </p>
            )
        }
      })}
    </div>
  )
}
