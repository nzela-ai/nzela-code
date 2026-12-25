'use client'

import { type KeyboardEvent, useMemo, useRef, useState } from 'react'
import {
  ChevronRight,
  File,
  FileCode2,
  FileCog,
  FileImage,
  FileJson,
  FileText,
  Folder,
  FolderOpen,
} from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'

export type FileTreeChangeStatus = 'created' | 'modified' | 'deleted'

export type FileTreeEntry = {
  path: string
  isDir?: boolean
  size?: number
  status?: FileTreeChangeStatus
}

export type FileTreeFolderNode = {
  kind: 'folder'
  name: string
  path: string
  children: FileTreeNode[]
  fileCount: number
  aggregateStatus?: FileTreeChangeStatus
}

export type FileTreeFileNode = {
  kind: 'file'
  name: string
  path: string
  size?: number
  status?: FileTreeChangeStatus
}

export type FileTreeNode = FileTreeFolderNode | FileTreeFileNode

const COLLATOR = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })

function mergeChangeStatus(
  current: FileTreeChangeStatus | undefined,
  next: FileTreeChangeStatus | undefined,
): FileTreeChangeStatus | undefined {
  if (!next) return current
  if (!current) return next
  if (current === 'modified' || next === 'modified') return 'modified'
  if (current === 'created' || next === 'created') return 'created'
  return 'deleted'
}

type MutableFolder = {
  name: string
  path: string
  folders: Map<string, MutableFolder>
  files: Map<string, FileTreeFileNode>
}

function finalizeFolder(folder: MutableFolder): FileTreeFolderNode {
  const childFolders = [...folder.folders.values()]
    .map(finalizeFolder)
    .sort((a, b) => COLLATOR.compare(a.name, b.name))
  const childFiles = [...folder.files.values()].sort((a, b) => COLLATOR.compare(a.name, b.name))

  let fileCount = childFiles.length
  let aggregateStatus: FileTreeChangeStatus | undefined
  for (const f of childFiles) {
    aggregateStatus = mergeChangeStatus(aggregateStatus, f.status)
  }
  for (const sub of childFolders) {
    fileCount += sub.fileCount
    aggregateStatus = mergeChangeStatus(aggregateStatus, sub.aggregateStatus)
  }

  return {
    kind: 'folder',
    name: folder.name,
    path: folder.path,
    children: [...childFolders, ...childFiles],
    fileCount,
    aggregateStatus,
  }
}

/**
 * Converts a flat list of slash-separated relative paths into a sorted
 * folders-first hierarchical tree structure.
 */
export function buildFileTree(entries: readonly FileTreeEntry[]): FileTreeNode[] {
  const root: MutableFolder = {
    name: '',
    path: '',
    folders: new Map(),
    files: new Map(),
  }

  for (const entry of entries) {
    const normalized = entry.path.replaceAll('\\', '/').replace(/^\/+|\/+$/g, '').trim()
    if (!normalized) continue
    const segments = normalized.split('/').filter(Boolean)
    if (segments.length === 0) continue

    let cursor = root
    const folderLimit = entry.isDir ? segments.length : segments.length - 1

    for (let i = 0; i < folderLimit; i += 1) {
      const seg = segments[i]!
      const folderPath = cursor.path ? `${cursor.path}/${seg}` : seg
      let next = cursor.folders.get(seg)
      if (!next) {
        next = { name: seg, path: folderPath, folders: new Map(), files: new Map() }
        cursor.folders.set(seg, next)
      }
      cursor = next
    }

    if (!entry.isDir) {
      const fileName = segments.at(-1)!
      cursor.files.set(fileName, {
        kind: 'file',
        name: fileName,
        path: normalized,
        size: entry.size,
        status: entry.status,
      })
    }
  }

  return finalizeFolder(root).children
}

function FileTypeIcon({ name, active }: { name: string; active: boolean }) {
  const lower = name.toLowerCase()
  const iconClass = cn(
    'size-3.25 shrink-0 transition-colors',
    active ? 'text-foreground' : 'text-muted-foreground',
  )

  if (lower.endsWith('.json') || lower.endsWith('.jsonc')) {
    return <FileJson className={iconClass} aria-hidden />
  }
  if (lower.endsWith('.md') || lower.endsWith('.mdx') || lower.endsWith('.txt')) {
    return <FileText className={iconClass} aria-hidden />
  }
  if (
    lower.endsWith('.yaml') ||
    lower.endsWith('.yml') ||
    lower.endsWith('.toml') ||
    lower.endsWith('.env') ||
    lower.endsWith('.config.js') ||
    lower.endsWith('.config.ts') ||
    lower.endsWith('.config.mjs')
  ) {
    return <FileCog className={iconClass} aria-hidden />
  }
  if (
    lower.endsWith('.png') ||
    lower.endsWith('.jpg') ||
    lower.endsWith('.jpeg') ||
    lower.endsWith('.svg') ||
    lower.endsWith('.webp') ||
    lower.endsWith('.gif')
  ) {
    return <FileImage className={iconClass} aria-hidden />
  }
  if (
    lower.endsWith('.ts') ||
    lower.endsWith('.tsx') ||
    lower.endsWith('.js') ||
    lower.endsWith('.jsx') ||
    lower.endsWith('.mjs') ||
    lower.endsWith('.cjs') ||
    lower.endsWith('.go') ||
    lower.endsWith('.py') ||
    lower.endsWith('.rs') ||
    lower.endsWith('.css') ||
    lower.endsWith('.html') ||
    lower.endsWith('.sh')
  ) {
    return <FileCode2 className={iconClass} aria-hidden />
  }
  return <File className={iconClass} aria-hidden />
}

function statusBadgeMeta(status: FileTreeChangeStatus): {
  label: string
  variant: 'green' | 'amber' | 'destructive'
} {
  if (status === 'created') return { label: 'A', variant: 'green' }
  if (status === 'modified') return { label: 'M', variant: 'amber' }
  return { label: 'D', variant: 'destructive' }
}

function formatSize(bytes?: number): string {
  if (bytes === undefined || bytes < 0) return ''
  if (bytes < 1024) return `${String(bytes)} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function isAncestorFolder(folderPath: string, targetPath?: string | null): boolean {
  if (!targetPath) return false
  return targetPath.startsWith(`${folderPath}/`)
}

export type FileTreeExpandMode = 'default' | 'all' | 'none'

/**
 * Accessible hierarchical file explorer primitive (`role="tree"`) with
 * collapsible directories, indent guide rails, file-type icons, change badges,
 * and keyboard arrow navigation.
 */
export function FileTree({
  entries,
  selectedPath,
  onSelectFile,
  defaultExpandDepth = 0,
  expandMode = 'default',
  expandVersion = 0,
  forceExpandAll = false,
  ariaLabel = 'Workspace file explorer',
  className,
}: {
  entries: readonly FileTreeEntry[]
  selectedPath?: string | null
  onSelectFile?: (path: string) => void
  defaultExpandDepth?: number
  expandMode?: FileTreeExpandMode
  expandVersion?: number
  forceExpandAll?: boolean
  ariaLabel?: string
  className?: string
}) {
  const tree = useMemo(() => buildFileTree(entries), [entries])
  const [toggleState, setToggleState] = useState<{
    version: number
    overrides: Record<string, boolean>
  }>({ version: expandVersion, overrides: {} })

  const itemRefs = useRef<Map<string, HTMLButtonElement>>(new Map())

  const overrides = useMemo(
    () => (toggleState.version === expandVersion ? toggleState.overrides : {}),
    [expandVersion, toggleState.overrides, toggleState.version],
  )

  const isFolderOpen = (folderPath: string, depth: number): boolean => {
    if (forceExpandAll) return true
    if (folderPath in overrides) return Boolean(overrides[folderPath])
    if (expandMode === 'all') return true
    if (expandMode === 'none') return false
    return depth < defaultExpandDepth || isAncestorFolder(folderPath, selectedPath)
  }

  const setFolderOpen = (folderPath: string, open: boolean) => {
    setToggleState((prev) => {
      const base = prev.version === expandVersion ? prev.overrides : {}
      return {
        version: expandVersion,
        overrides: { ...base, [folderPath]: open },
      }
    })
  }

  const visibleRows = useMemo(() => {
    const flat: Array<{
      key: string
      kind: 'folder' | 'file'
      path: string
      depth: number
      parentPath: string | null
      open?: boolean
    }> = []

    const walk = (nodes: readonly FileTreeNode[], depth: number, parentPath: string | null) => {
      for (const node of nodes) {
        if (node.kind === 'folder') {
          const open = forceExpandAll
            ? true
            : node.path in overrides
              ? Boolean(overrides[node.path])
              : expandMode === 'all'
                ? true
                : expandMode === 'none'
                  ? false
                  : depth < defaultExpandDepth || isAncestorFolder(node.path, selectedPath)
          flat.push({
            key: `dir:${node.path}`,
            kind: 'folder',
            path: node.path,
            depth,
            parentPath,
            open,
          })
          if (open) {
            walk(node.children, depth + 1, node.path)
          }
        } else {
          flat.push({
            key: `file:${node.path}`,
            kind: 'file',
            path: node.path,
            depth,
            parentPath,
          })
        }
      }
    }

    walk(tree, 0, null)
    return flat
  }, [defaultExpandDepth, expandMode, forceExpandAll, overrides, selectedPath, tree])

  const focusRowByKey = (key: string) => {
    const btn = itemRefs.current.get(key)
    btn?.focus()
  }

  const handleKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    rowKey: string,
  ) => {
    const idx = visibleRows.findIndex((item) => item.key === rowKey)
    if (idx === -1) return
    const current = visibleRows[idx]!

    if (event.key === 'ArrowDown') {
      event.preventDefault()
      const next = visibleRows[idx + 1]
      if (next) focusRowByKey(next.key)
      return
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault()
      const prev = visibleRows[idx - 1]
      if (prev) focusRowByKey(prev.key)
      return
    }
    if (event.key === 'Home') {
      event.preventDefault()
      const first = visibleRows[0]
      if (first) focusRowByKey(first.key)
      return
    }
    if (event.key === 'End') {
      event.preventDefault()
      const last = visibleRows.at(-1)
      if (last) focusRowByKey(last.key)
      return
    }
    if (event.key === 'ArrowRight' && current.kind === 'folder') {
      event.preventDefault()
      if (!current.open) {
        setFolderOpen(current.path, true)
      } else {
        const firstChild = visibleRows[idx + 1]
        if (firstChild && firstChild.parentPath === current.path) {
          focusRowByKey(firstChild.key)
        }
      }
      return
    }
    if (event.key === 'ArrowLeft') {
      event.preventDefault()
      if (current.kind === 'folder' && current.open) {
        setFolderOpen(current.path, false)
      } else if (current.parentPath) {
        focusRowByKey(`dir:${current.parentPath}`)
      }
    }
  }

  const renderNodes = (nodes: readonly FileTreeNode[], depth: number) => (
    <ul role={depth === 0 ? undefined : 'group'} className="flex flex-col gap-0.5">
      {nodes.map((node) => {
        if (node.kind === 'folder') {
          const open = isFolderOpen(node.path, depth)
          const rowKey = `dir:${node.path}`
          const statusMeta = node.aggregateStatus
            ? statusBadgeMeta(node.aggregateStatus)
            : null

          return (
            <li key={rowKey} role="none" className="flex flex-col">
              <button
                ref={(el) => {
                  if (el) itemRefs.current.set(rowKey, el)
                  else itemRefs.current.delete(rowKey)
                }}
                type="button"
                role="treeitem"
                aria-expanded={open}
                aria-selected={false}
                title={`${node.path}/ (${String(node.fileCount)})`}
                onClick={() => setFolderOpen(node.path, !open)}
                onKeyDown={(e) => handleKeyDown(e, rowKey)}
                className="group flex h-6.5 w-full cursor-pointer items-center justify-between gap-1.5 rounded-md px-1.5 text-left text-xs text-foreground/85 transition-colors outline-none hover:bg-muted/70 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
              >
                <span className="flex min-w-0 items-center gap-1.5">
                  <ChevronRight
                    className={cn(
                      'size-3 shrink-0 text-muted-foreground/75 transition-transform duration-150',
                      open && 'rotate-90',
                    )}
                    aria-hidden
                  />
                  {open ? (
                    <FolderOpen className="size-3.25 shrink-0 text-muted-foreground" aria-hidden />
                  ) : (
                    <Folder className="size-3.25 shrink-0 text-muted-foreground" aria-hidden />
                  )}
                  <span className="truncate font-medium">{node.name}</span>
                </span>

                <span className="flex shrink-0 items-center gap-1.5">
                  {!open && statusMeta ? (
                    <Badge variant={statusMeta.variant} size="sm">
                      {statusMeta.label}
                    </Badge>
                  ) : (
                    <span className="text-[11px] text-muted-foreground/60 opacity-0 transition-opacity group-hover:opacity-100 tabular-nums">
                      {node.fileCount}
                    </span>
                  )}
                </span>
              </button>

              {open && node.children.length > 0 ? (
                <div className="ml-3 border-l border-border/60 pl-1.5 pt-0.5">
                  {renderNodes(node.children, depth + 1)}
                </div>
              ) : null}
            </li>
          )
        }

        const active = selectedPath === node.path
        const rowKey = `file:${node.path}`
        const statusMeta = node.status ? statusBadgeMeta(node.status) : null
        const sizeLabel = formatSize(node.size)

        return (
          <li key={rowKey} role="none">
            <button
              ref={(el) => {
                if (el) itemRefs.current.set(rowKey, el)
                else itemRefs.current.delete(rowKey)
              }}
              type="button"
              role="treeitem"
              aria-selected={active}
              title={sizeLabel ? `${node.path} (${sizeLabel})` : node.path}
              onClick={() => onSelectFile?.(node.path)}
              onKeyDown={(e) => handleKeyDown(e, rowKey)}
              className={cn(
                'group flex h-6.5 w-full cursor-pointer items-center justify-between gap-2 rounded-md pr-1.5 pl-5 text-left text-xs transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/50',
                active
                  ? 'bg-accent font-medium text-accent-foreground'
                  : 'text-foreground/80 hover:bg-muted/70 hover:text-foreground',
              )}
            >
              <span className="flex min-w-0 items-center gap-1.5">
                <FileTypeIcon name={node.name} active={active} />
                <span className="truncate font-mono text-xs">{node.name}</span>
              </span>

              {statusMeta ? (
                <Badge variant={statusMeta.variant} size="sm">
                  {statusMeta.label}
                </Badge>
              ) : null}
            </button>
          </li>
        )
      })}
    </ul>
  )

  return (
    <div role="tree" aria-label={ariaLabel} className={cn('select-none', className)}>
      {renderNodes(tree, 0)}
    </div>
  )
}
