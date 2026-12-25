'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Columns2,
  Edit3,
  Eye,
  FileCode2,
  FilePlus2,
  Folder,
  FolderGit2,
  FolderOpen,
  FolderPlus,
  GitBranch,
  GitCommitHorizontal,
  GitCompare,
  Home,
  MessageSquarePlus,
  RefreshCw,
  RotateCcw,
  Rows3,
  Save,
  Search,
  Star,
  Trash2,
  X,
} from 'lucide-react'

import { useTideRuntime } from '@/components/tidert/tide-provider'
import { AgentDiffGroup, type AgentDiffFileEntry } from '@/components/ui/agent-activity'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  CodeBlock,
  type CodeLineHighlight,
  dispatchInsertIntoChat,
} from '@/components/ui/code-block'
import {
  FileTree,
  type FileTreeEntry,
  type FileTreeExpandMode,
} from '@/components/ui/file-tree'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '@/components/ui/input-group'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Popover,
  PopoverContent,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from '@/components/ui/popover'
import { ResizablePane, ResizeHandle, useResizableSize } from '@/components/ui/resizable'
import { ScrollArea } from '@/components/ui/scroll-area'
import { SlidingTabs } from '@/components/ui/sliding-tabs'
import { Textarea } from '@/components/ui/textarea'
import type { CodeLanguage } from '@/lib/highlight-code'
import type { TideRuntimeStore } from '@/lib/tidert/client'
import { parseUnifiedDiff } from '@/lib/tidert/reducer'
import type {
  TideWorkspaceDiffFile,
  TideWorkspaceFileEntry,
  TideWorkspaceInspectResponse,
} from '@/lib/tidert/types'
import { cn } from '@/lib/utils'

export function languageForPath(path?: string): CodeLanguage {
  if (!path) return 'text'
  const base = (path.split('/').at(-1) ?? path).toLowerCase()
  if (base === 'dockerfile' || base === 'makefile' || base.endsWith('.sh') || base.endsWith('.bash') || base.endsWith('.zsh')) {
    return 'sh'
  }
  const ext = base.includes('.') ? (base.split('.').at(-1) ?? '') : ''
  switch (ext) {
    case 'ts':
    case 'mts':
    case 'cts':
      return 'ts'
    case 'tsx':
      return 'tsx'
    case 'js':
    case 'mjs':
    case 'cjs':
      return 'js'
    case 'jsx':
      return 'jsx'
    case 'go':
      return 'go'
    case 'rs':
      return 'rs'
    case 'py':
    case 'pyi':
      return 'py'
    case 'json':
    case 'jsonc':
    case 'jsonl':
      return 'json'
    case 'yaml':
    case 'yml':
    case 'toml':
    case 'ini':
    case 'env':
      return 'yaml'
    case 'sql':
      return 'sql'
    case 'css':
    case 'scss':
    case 'less':
      return 'css'
    case 'html':
    case 'htm':
    case 'xml':
    case 'svg':
      return 'html'
    case 'md':
    case 'mdx':
    case 'markdown':
      return 'md'
    case 'txt':
    case 'log':
      return 'text'
    default:
      return 'ts'
  }
}

export type TideCodeEditorSlotProps = {
  path: string
  language: CodeLanguage
  value: string
  onChange: (next: string) => void
  onSave: () => void
  focusLine?: number | null
  locale?: string
}

/**
 * Standalone workspace file tree wired to `file.changed` SSE events
 * and `GET /v1/conversations/{id}/files?q=...`.
 */
export function TideFileTree({
  store,
  selectedPath,
  onSelectFile,
  defaultExpandDepth = 0,
  locale,
}: {
  store?: TideRuntimeStore
  selectedPath?: string | null
  onSelectFile?: (path: string) => void
  defaultExpandDepth?: number
  locale?: string
}) {
  const {
    state,
    canInspectLocalWorkdir,
    refreshWorkspaceFiles,
    createWorkspaceFile,
    createWorkspaceFolder,
  } = useTideRuntime(store)
  const [query, setQuery] = useState('')
  const [refreshing, setRefreshing] = useState(false)
  const [createKind, setCreateKind] = useState<'file' | 'folder' | null>(null)
  const [newPath, setNewPath] = useState('')
  const [creating, setCreating] = useState(false)
  const [expandControl, setExpandControl] = useState<{
    mode: FileTreeExpandMode
    version: number
  }>({ mode: 'default', version: 0 })
  const isFr = locale?.startsWith('fr') ?? false
  const canBrowsePreSession = Boolean(!state.conversationId && state.workdir && canInspectLocalWorkdir())
  const hasWorkspaceSource = Boolean(state.conversationId || canBrowsePreSession)

  useEffect(() => {
    if (state.conversationId) {
      void refreshWorkspaceFiles(state.conversationId)
    } else if (canBrowsePreSession) {
      void refreshWorkspaceFiles()
    }
  }, [canBrowsePreSession, refreshWorkspaceFiles, state.conversationId, state.workdir])

  const filtered = useMemo<TideWorkspaceFileEntry[]>(() => {
    const q = query.trim().toLowerCase()
    if (!q) return state.workspaceFiles
    return state.workspaceFiles.filter((item) => item.path.toLowerCase().includes(q))
  }, [query, state.workspaceFiles])

  const treeEntries = useMemo<FileTreeEntry[]>(
    () =>
      filtered.map((entry) => ({
        path: entry.path,
        isDir: entry.is_dir,
        size: entry.size,
        status: entry.lastAction ?? state.changedFiles[entry.path],
      })),
    [filtered, state.changedFiles],
  )

  const hasFolders = useMemo(
    () => state.workspaceFiles.some((entry) => entry.is_dir || entry.path.includes('/')),
    [state.workspaceFiles],
  )

  const allCollapsed =
    expandControl.mode === 'none' ||
    (expandControl.mode === 'default' && defaultExpandDepth <= 0)

  const handleToggleAllFolders = () => {
    setExpandControl((prev) => {
      const currentlyCollapsed =
        prev.mode === 'none' || (prev.mode === 'default' && defaultExpandDepth <= 0)
      return {
        mode: currentlyCollapsed ? 'all' : 'none',
        version: prev.version + 1,
      }
    })
  }

  const handleRefresh = async () => {
    if (!state.conversationId) return
    setRefreshing(true)
    try {
      await refreshWorkspaceFiles(state.conversationId, query.trim() || undefined)
    } finally {
      setRefreshing(false)
    }
  }

  const handleCreateSubmit = async () => {
    const cleaned = newPath.trim().replace(/^\/+/, '')
    if (!cleaned || !state.conversationId || !createKind) return
    setCreating(true)
    try {
      if (createKind === 'file') {
        await createWorkspaceFile(cleaned, '')
        onSelectFile?.(cleaned)
      } else {
        await createWorkspaceFolder(cleaned)
      }
      setNewPath('')
      setCreateKind(null)
    } finally {
      setCreating(false)
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <div className="flex items-center gap-0.5">
        <InputGroup className="flex-1">
          <InputGroupAddon>
            <Search className="size-3.5 text-muted-foreground" aria-hidden />
          </InputGroupAddon>
          <InputGroupInput
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={isFr ? 'Filtrer les fichiers...' : 'Filter files...'}
            aria-label="Filter workspace files"
          />
          {query ? (
            <InputGroupAddon align="inline-end">
              <InputGroupButton
                size="icon-xs"
                aria-label="Clear filter"
                onClick={() => setQuery('')}
              >
                <X aria-hidden />
              </InputGroupButton>
            </InputGroupAddon>
          ) : null}
        </InputGroup>

        <Popover
          open={createKind === 'file'}
          onOpenChange={(open) => {
            setCreateKind(open ? 'file' : null)
            if (!open) setNewPath('')
          }}
        >
          <PopoverTrigger
            render={
              <Button
                variant="ghost"
                size="icon-xs"
                disabled={!state.conversationId}
                aria-label={isFr ? 'Nouveau fichier' : 'New file'}
                title={isFr ? 'Nouveau fichier' : 'New file'}
              />
            }
          >
            <FilePlus2 aria-hidden />
          </PopoverTrigger>
          <PopoverContent align="end">
            <div className="flex w-64 flex-col gap-2.5">
              <PopoverHeader>
                <PopoverTitle>
                  {isFr ? 'Nouveau fichier' : 'New workspace file'}
                </PopoverTitle>
              </PopoverHeader>
              <Input
                value={newPath}
                onChange={(event) => setNewPath(event.target.value)}
                placeholder="src/utils/helper.ts"
                aria-label={isFr ? 'Chemin du fichier' : 'File path'}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault()
                    void handleCreateSubmit()
                  }
                }}
              />
              <div className="flex items-center justify-end gap-1.5">
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={() => {
                    setCreateKind(null)
                    setNewPath('')
                  }}
                >
                  <span>{isFr ? 'Annuler' : 'Cancel'}</span>
                </Button>
                <Button
                  size="xs"
                  loading={creating}
                  disabled={!newPath.trim()}
                  onClick={() => void handleCreateSubmit()}
                >
                  <span>{isFr ? 'Créer' : 'Create'}</span>
                </Button>
              </div>
            </div>
          </PopoverContent>
        </Popover>

        <Popover
          open={createKind === 'folder'}
          onOpenChange={(open) => {
            setCreateKind(open ? 'folder' : null)
            if (!open) setNewPath('')
          }}
        >
          <PopoverTrigger
            render={
              <Button
                variant="ghost"
                size="icon-xs"
                disabled={!state.conversationId}
                aria-label={isFr ? 'Nouveau dossier' : 'New folder'}
                title={isFr ? 'Nouveau dossier' : 'New folder'}
              />
            }
          >
            <FolderPlus aria-hidden />
          </PopoverTrigger>
          <PopoverContent align="end">
            <div className="flex w-64 flex-col gap-2.5">
              <PopoverHeader>
                <PopoverTitle>
                  {isFr ? 'Nouveau dossier' : 'New workspace folder'}
                </PopoverTitle>
              </PopoverHeader>
              <Input
                value={newPath}
                onChange={(event) => setNewPath(event.target.value)}
                placeholder="src/features"
                aria-label={isFr ? 'Chemin du dossier' : 'Folder path'}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault()
                    void handleCreateSubmit()
                  }
                }}
              />
              <div className="flex items-center justify-end gap-1.5">
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={() => {
                    setCreateKind(null)
                    setNewPath('')
                  }}
                >
                  <span>{isFr ? 'Annuler' : 'Cancel'}</span>
                </Button>
                <Button
                  size="xs"
                  loading={creating}
                  disabled={!newPath.trim()}
                  onClick={() => void handleCreateSubmit()}
                >
                  <span>{isFr ? 'Créer' : 'Create'}</span>
                </Button>
              </div>
            </div>
          </PopoverContent>
        </Popover>

        {hasFolders ? (
          <Button
            variant="ghost"
            size="icon-xs"
            disabled={!hasWorkspaceSource}
            onClick={handleToggleAllFolders}
            aria-label={allCollapsed ? 'Expand all folders' : 'Collapse all folders'}
            title={
              allCollapsed
                ? isFr
                  ? 'Tout déplier'
                  : 'Expand all folders'
                : isFr
                  ? 'Tout replier'
                  : 'Collapse all folders'
            }
          >
            {allCollapsed ? <ChevronsUpDown aria-hidden /> : <ChevronsDownUp aria-hidden />}
          </Button>
        ) : null}
        <Button
          variant="ghost"
          size="icon-xs"
          loading={refreshing}
          disabled={!hasWorkspaceSource}
          onClick={() => void handleRefresh()}
          aria-label="Refresh workspace files"
          title={isFr ? 'Actualiser les fichiers' : 'Refresh workspace files'}
        >
          <RefreshCw aria-hidden />
        </Button>
      </div>

      {treeEntries.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 px-3 py-10 text-center">
          <div className="grid size-8 place-items-center rounded-xl bg-muted/50 text-muted-foreground ring-1 ring-border/50">
            <FolderOpen className="size-3.5" aria-hidden />
          </div>
          <p className="max-w-52 text-xs leading-relaxed text-muted-foreground">
            {hasWorkspaceSource
              ? isFr
                ? 'Aucun fichier correspondant.'
                : 'No matching workspace files.'
              : isFr
                ? 'Sélectionnez un dépôt ou démarrez une session pour parcourir les fichiers.'
                : 'Select a repository or start a session to browse workspace files.'}
          </p>
        </div>
      ) : (
        <ScrollArea className="min-h-0 flex-1">
          <div className="pr-1">
            <FileTree
              entries={treeEntries}
              selectedPath={selectedPath}
              onSelectFile={onSelectFile}
              defaultExpandDepth={defaultExpandDepth}
              expandMode={expandControl.mode}
              expandVersion={expandControl.version}
              forceExpandAll={Boolean(query.trim())}
            />
          </div>
        </ScrollArea>
      )}
    </div>
  )
}

/**
 * Standalone workspace file viewer and editor wired to
 * `GET / PUT /v1/conversations/{id}/files/content?path=...`.
 */
export function TideFileEditor({
  store,
  path,
  openTabs,
  onSelectTab,
  onCloseTab,
  focusLine = null,
  focusEndLine = null,
  renderCodeEditor,
  editable = true,
  locale,
  onDeleted,
}: {
  store?: TideRuntimeStore
  path: string | null
  openTabs?: string[]
  onSelectTab?: (path: string) => void
  onCloseTab?: (path: string) => void
  focusLine?: number | null
  focusEndLine?: number | null
  renderCodeEditor?: (props: TideCodeEditorSlotProps) => React.ReactNode
  editable?: boolean
  locale?: string
  onDeleted?: (deletedPath: string) => void
}) {
  const {
    state,
    canInspectLocalWorkdir,
    readWorkspaceFile,
    writeWorkspaceFile,
    deleteWorkspacePath,
  } = useTideRuntime(store)
  const [content, setContent] = useState('')
  const [savedContent, setSavedContent] = useState('')
  const [editing, setEditing] = useState(false)
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const isFr = locale?.startsWith('fr') ?? false
  const canReadCurrentFile = Boolean(
    state.conversationId || (state.workdir && canInspectLocalWorkdir()),
  )
  const canMutateFile = editable && Boolean(state.conversationId)
  const isDirty = editing && content !== savedContent

  useEffect(() => {
    if (!path || !canReadCurrentFile) return
    let cancelled = false
    void readWorkspaceFile(path).then((res) => {
      if (!cancelled && res) {
        setContent(res.content)
        setSavedContent(res.content)
        setLoading(false)
      }
    })
    return () => {
      cancelled = true
    }
  }, [canReadCurrentFile, path, readWorkspaceFile, state.changedFiles, state.conversationId, state.workdir])

  const highlightLines = useMemo<CodeLineHighlight | null>(() => {
    if (!focusLine || focusLine <= 0) return null
    return {
      start: focusLine,
      end: focusEndLine && focusEndLine >= focusLine ? focusEndLine : undefined,
    }
  }, [focusEndLine, focusLine])

  if (!path) {
    return (
      <div className="flex h-full min-h-40 flex-col items-center justify-center gap-2 px-4 py-10 text-center">
        <div className="grid size-8 place-items-center rounded-xl bg-muted/50 text-muted-foreground ring-1 ring-border/50">
          <FileCode2 className="size-3.5" aria-hidden />
        </div>
        <p className="max-w-56 text-xs leading-relaxed text-muted-foreground">
          {isFr
            ? 'Sélectionnez un fichier (ou Ctrl+P) pour afficher ou modifier son contenu.'
            : 'Select a file (or press Ctrl+P) to inspect or edit its contents.'}
        </p>
      </div>
    )
  }

  const handleSave = async () => {
    setSaving(true)
    try {
      await writeWorkspaceFile(path, content)
      setSavedContent(content)
      setEditing(false)
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    setDeleting(true)
    try {
      await deleteWorkspacePath(path)
      setConfirmDeleteOpen(false)
      setEditing(false)
      onDeleted?.(path)
    } finally {
      setDeleting(false)
    }
  }

  const segments = path.split('/').filter(Boolean)

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      {openTabs && openTabs.length > 0 ? (
        <div
          data-slot="editor-open-tabs"
          className="flex items-center gap-1 overflow-x-auto border-b border-border/65 pb-1.5"
        >
          {openTabs.map((tabPath) => {
            const active = tabPath === path
            const tabBase = tabPath.split('/').at(-1) ?? tabPath
            const tabChanged = Boolean(state.changedFiles[tabPath])
            return (
              <div
                key={tabPath}
                className="inline-flex shrink-0 items-center gap-0.5"
              >
                <Button
                  variant={active ? 'secondary' : 'ghost'}
                  size="xs"
                  onClick={() => onSelectTab?.(tabPath)}
                  title={tabPath}
                >
                  <span className="font-mono">{tabBase}</span>
                  {(active && isDirty) || tabChanged ? (
                    <span
                      aria-hidden
                      className={cn(
                        'size-1.5 rounded-full',
                        active && isDirty ? 'bg-info' : 'bg-warning',
                      )}
                    />
                  ) : null}
                </Button>
                {onCloseTab ? (
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    aria-label={`Close ${tabBase}`}
                    onClick={() => onCloseTab(tabPath)}
                  >
                    <X aria-hidden />
                  </Button>
                ) : null}
              </div>
            )
          })}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1 truncate font-mono text-xs text-muted-foreground">
          {segments.map((seg, idx) => {
            const isLast = idx === segments.length - 1
            return (
              <span key={`${seg}-${String(idx)}`} className="inline-flex min-w-0 items-center gap-1">
                {idx > 0 ? <ChevronRight className="size-3 shrink-0 opacity-50" aria-hidden /> : null}
                <span className={cn('truncate', isLast && 'font-medium text-foreground')}>
                  {seg}
                </span>
              </span>
            )
          })}
        </div>

        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="xs"
            title={isFr ? 'Référencer ce fichier dans le chat' : 'Mention file in chat'}
            onClick={() => {
              const suffix =
                focusLine && focusLine > 0 ? `:L${String(focusLine)}` : ''
              dispatchInsertIntoChat(`@${path}${suffix} `)
            }}
          >
            <MessageSquarePlus aria-hidden />
            <span>@Chat</span>
          </Button>
          {canMutateFile ? (
            <>
              <Button
                variant="ghost"
                size="xs"
                disabled={loading}
                onClick={() => setEditing((prev) => !prev)}
              >
                {editing ? <Eye aria-hidden /> : <Edit3 aria-hidden />}
                <span>
                  {editing
                    ? isFr
                      ? 'Aperçu'
                      : 'View'
                    : isFr
                      ? 'Modifier'
                      : 'Edit'}
                </span>
              </Button>
              {editing ? (
                <Button size="xs" loading={saving} onClick={() => void handleSave()}>
                  <Save aria-hidden />
                  <span>{isFr ? 'Enregistrer' : 'Save'}</span>
                </Button>
              ) : null}
              <Popover open={confirmDeleteOpen} onOpenChange={setConfirmDeleteOpen}>
                <PopoverTrigger
                  render={
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      aria-label={isFr ? 'Supprimer ce fichier' : 'Delete file'}
                      title={isFr ? 'Supprimer ce fichier' : 'Delete file'}
                    />
                  }
                >
                  <Trash2 aria-hidden />
                </PopoverTrigger>
                <PopoverContent align="end">
                  <div className="flex w-60 flex-col gap-2.5">
                    <PopoverHeader>
                      <PopoverTitle>
                        {isFr ? 'Supprimer ce fichier ?' : 'Delete workspace file?'}
                      </PopoverTitle>
                    </PopoverHeader>
                    <p className="truncate font-mono text-xs text-muted-foreground">{path}</p>
                    <div className="flex items-center justify-end gap-1.5">
                      <Button
                        variant="ghost"
                        size="xs"
                        onClick={() => setConfirmDeleteOpen(false)}
                      >
                        <span>{isFr ? 'Annuler' : 'Cancel'}</span>
                      </Button>
                      <Button
                        variant="destructive"
                        size="xs"
                        loading={deleting}
                        onClick={() => void handleDelete()}
                      >
                        <span>{isFr ? 'Supprimer' : 'Delete'}</span>
                      </Button>
                    </div>
                  </div>
                </PopoverContent>
              </Popover>
            </>
          ) : null}
        </div>
      </div>

      {editing ? (
        renderCodeEditor ? (
          <div className="min-h-0 flex-1 overflow-hidden rounded-xl border border-border/80 bg-card">
            {renderCodeEditor({
              path,
              language: languageForPath(path),
              value: content,
              onChange: setContent,
              onSave: () => {
                void handleSave()
              },
              focusLine,
              locale,
            })}
          </div>
        ) : (
          <Textarea
            value={content}
            onChange={(event) => setContent(event.target.value)}
            className="min-h-64 flex-1"
            aria-label={`Edit ${path}`}
          />
        )
      ) : (
        <div className="min-h-0 flex-1 overflow-auto">
          <CodeBlock
            filename={path}
            language={languageForPath(path)}
            code={content}
            highlightLines={highlightLines}
          />
        </div>
      )}
    </div>
  )
}

/**
 * Standalone workspace diff viewer and reviewer wired to
 * `GET /v1/conversations/{id}/files/diff` and `POST /v1/conversations/{id}/files/review`.
 */
export function TideDiffViewer({
  store,
  hideEmptyHeader = false,
  defaultOpenFiles = false,
  onOpenFile,
  locale,
}: {
  store?: TideRuntimeStore
  hideEmptyHeader?: boolean
  defaultOpenFiles?: boolean
  onOpenFile?: (path: string, line?: number) => void
  locale?: string
}) {
  const {
    state,
    transportMode,
    canInspectLocalWorkdir,
    initLocalGitRepo,
    getWorkspaceDiff,
    reviewWorkspaceFiles,
  } = useTideRuntime(store)
  const isFr = locale?.startsWith('fr') ?? false
  const [diffView, setDiffView] = useState<'unified' | 'split'>('unified')
  const [fileBusyPath, setFileBusyPath] = useState<string | null>(null)
  const [initializingGit, setInitializingGit] = useState(false)
  const [diffSnapshot, setDiffSnapshot] = useState<{
    conversationId: string | null
    files: TideWorkspaceDiffFile[]
    diff: string
  }>({ conversationId: null, files: [], diff: '' })
  const [loading, setLoading] = useState(false)
  const [reviewing, setReviewing] = useState<'approve' | 'reject' | 'commit' | null>(null)
  const [commitPopoverOpen, setCommitPopoverOpen] = useState(false)
  const [commitMessage, setCommitMessage] = useState('')

  const loadedFromServer =
    Boolean(state.conversationId) && diffSnapshot.conversationId === state.conversationId
  const diffFiles = useMemo(
    () => (loadedFromServer ? diffSnapshot.files : []),
    [diffSnapshot.files, loadedFromServer],
  )
  const rawDiff = loadedFromServer ? diffSnapshot.diff : ''

  const load = async () => {
    const activeId = state.conversationId
    if (!activeId) return
    setLoading(true)
    try {
      const res = await getWorkspaceDiff()
      setDiffSnapshot({
        conversationId: activeId,
        files: res.files,
        diff: res.diff ?? '',
      })
    } catch {
      // Ignore transient diff reload failures while offline
    } finally {
      setLoading(false)
    }
  }

  const isTurnStreaming = state.status === 'running'
  const prevDiffConvRef = useRef<string | null>(null)

  useEffect(() => {
    const activeId = state.conversationId
    if (!activeId) {
      prevDiffConvRef.current = null
      return
    }
    const switchedConversation = prevDiffConvRef.current !== activeId
    prevDiffConvRef.current = activeId
    const controller = new AbortController()
    const delayMs = !switchedConversation && isTurnStreaming ? 220 : 0

    const timer = window.setTimeout(() => {
      void getWorkspaceDiff(controller.signal)
        .then((res) => {
          if (!controller.signal.aborted) {
            setDiffSnapshot({
              conversationId: activeId,
              files: res.files,
              diff: res.diff ?? '',
            })
          }
        })
        .catch(() => {
          // Aborted or offline; next workspaceVersion or reconnect will sync
        })
    }, delayMs)

    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [getWorkspaceDiff, isTurnStreaming, state.conversationId, state.workspaceVersion])

  const parsedBlocks = useMemo(() => {
    const pendingEntries = diffFiles.filter((entry) => entry.validation !== 'approved')
    if (pendingEntries.length > 0) {
      const perFile = pendingEntries.flatMap((entry) => {
        const text = entry.diff ?? entry.unified_diff_pending ?? ''
        if (!text.trim()) return []
        return parseUnifiedDiff(text).map((block) => ({
          ...block,
          filename: block.filename ?? entry.path,
        }))
      })
      if (perFile.length > 0) return perFile
    }
    if (rawDiff.trim()) return parseUnifiedDiff(rawDiff)

    if (loadedFromServer && transportMode === 'http') {
      return []
    }

    const toolDiffs = state.toolOrder
      .map((id) => state.toolCalls[id]?.diff ?? '')
      .filter(Boolean)
      .join('\n')
    return parseUnifiedDiff(toolDiffs)
  }, [diffFiles, loadedFromServer, rawDiff, state.toolCalls, state.toolOrder, transportMode])

  const groupedFiles = useMemo<AgentDiffFileEntry[]>(() => {
    const byPath = new Map<string, AgentDiffFileEntry>()
    for (const [index, block] of parsedBlocks.entries()) {
      const path = block.filename ?? `modified-file-${String(index + 1)}`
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
          language: languageForPath(path),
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
        existing.additions += adds
        existing.deletions += dels
        existing.hunks.push({
          oldStart: block.oldStart,
          newStart: block.newStart,
          lines: block.lines,
        })
      }
    }
    return [...byPath.values()]
  }, [parsedBlocks])

  const handleReview = async (
    action: 'approve' | 'reject' | 'commit',
    message?: string,
  ) => {
    setReviewing(action)
    try {
      const targetPaths = diffFiles
        .filter((entry) => entry.validation !== 'approved')
        .map((entry) => entry.path)
        .filter(Boolean)
      await reviewWorkspaceFiles(
        action,
        targetPaths.length > 0 ? targetPaths : undefined,
        message ? { message } : undefined,
      )
      if (action === 'commit') {
        setCommitMessage('')
        setCommitPopoverOpen(false)
      }
      await load()
    } finally {
      setReviewing(null)
    }
  }

  const handleReviewSingleFile = async (
    filePath: string,
    action: 'approve' | 'reject',
  ) => {
    setFileBusyPath(filePath)
    try {
      await reviewWorkspaceFiles(action, [filePath])
      await load()
    } finally {
      setFileBusyPath(null)
    }
  }

  if (groupedFiles.length === 0) {
    const needsGitInit = Boolean(
      state.workdir &&
        state.workspaceGit &&
        !state.workspaceGit.is_repo &&
        canInspectLocalWorkdir(),
    )

    const handleInitGit = async () => {
      if (!state.workdir) return
      setInitializingGit(true)
      try {
        await initLocalGitRepo(state.workdir)
        if (state.conversationId) {
          await load()
        }
      } finally {
        setInitializingGit(false)
      }
    }

    return (
      <div className="flex h-full min-h-0 flex-col gap-3">
        {!hideEmptyHeader ? (
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <GitCompare className="size-3.5 text-muted-foreground" aria-hidden />
              <span className="text-xs font-medium text-foreground">
                {isFr ? '0 fichier modifié' : '0 modified files'}
              </span>
            </div>
            <Button
              variant="ghost"
              size="icon-xs"
              loading={loading}
              disabled={!state.conversationId}
              aria-label="Refresh workspace diff"
              title={isFr ? 'Actualiser les diffs' : 'Refresh workspace diff'}
              onClick={() => void load()}
            >
              <RefreshCw aria-hidden />
            </Button>
          </div>
        ) : null}
        <div className="flex flex-1 flex-col items-center justify-center gap-2.5 px-4 py-12 text-center">
          <div className="grid size-8 place-items-center rounded-xl bg-muted/50 text-muted-foreground ring-1 ring-border/50">
            {needsGitInit ? (
              <GitBranch className="size-3.5" aria-hidden />
            ) : (
              <GitCompare className="size-3.5" aria-hidden />
            )}
          </div>
          {needsGitInit ? (
            <>
              <div className="flex flex-col gap-1">
                <p className="text-xs font-medium text-foreground/85">
                  {isFr
                    ? 'Aucun dépôt Git dans ce dossier'
                    : 'No Git repository in this folder'}
                </p>
                <p className="max-w-64 text-xs leading-relaxed text-muted-foreground">
                  {isFr
                    ? 'Initialisez Git pour suivre les modifications de l’agent, prévisualiser les diffs et annuler en un clic.'
                    : 'Initialize Git to track agent edits, preview unified diffs, and revert changes in one click.'}
                </p>
              </div>
              <Button
                variant="outline"
                size="xs"
                loading={initializingGit}
                onClick={() => void handleInitGit()}
              >
                <GitBranch aria-hidden />
                <span>{isFr ? 'Initialiser Git' : 'Initialize Git'}</span>
              </Button>
            </>
          ) : (
            <div className="flex flex-col gap-1">
              <p className="text-xs font-medium text-foreground/85">
                {isFr ? 'Aucune modification en attente' : 'No pending changes'}
              </p>
              <p className="max-w-60 text-xs leading-relaxed text-muted-foreground">
                {isFr
                  ? 'Les diffs unifiés apparaissent ici automatiquement dès que l’agent édite un fichier.'
                  : 'Unified diffs stream here automatically as the agent edits files.'}
              </p>
            </div>
          )}
        </div>
      </div>
    )
  }

  return (
    <ScrollArea className="h-full min-h-0">
      <div className="pr-1">
        <AgentDiffGroup
          files={groupedFiles}
          defaultOpenFiles={defaultOpenFiles}
          diffView={diffView}
          locale={locale}
          renderFileActions={(file) => (
            <>
              {onOpenFile ? (
                <Button
                  variant="ghost"
                  size="icon-xs"
                  title={isFr ? `Ouvrir ${file.path}` : `Open ${file.path}`}
                  aria-label={`Open ${file.path}`}
                  onClick={() => onOpenFile(file.path, file.hunks[0]?.newStart)}
                >
                  <FileCode2 aria-hidden />
                </Button>
              ) : null}
              {state.conversationId ? (
                <>
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    disabled={fileBusyPath !== null || reviewing !== null}
                    title={isFr ? `Annuler ${file.path}` : `Revert ${file.path}`}
                    aria-label={`Revert ${file.path}`}
                    onClick={() => void handleReviewSingleFile(file.path, 'reject')}
                  >
                    <RotateCcw aria-hidden />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    disabled={fileBusyPath !== null || reviewing !== null}
                    title={isFr ? `Accepter ${file.path}` : `Accept ${file.path}`}
                    aria-label={`Accept ${file.path}`}
                    onClick={() => void handleReviewSingleFile(file.path, 'approve')}
                  >
                    <Check aria-hidden />
                  </Button>
                </>
              ) : null}
            </>
          )}
          headerActions={
            <div className="flex flex-wrap items-center gap-1">
              <Button
                variant="ghost"
                size="icon-xs"
                title={
                  diffView === 'unified'
                    ? isFr
                      ? 'Vue côte à côte (Split)'
                      : 'Switch to Split view'
                    : isFr
                      ? 'Vue unifiée (Unified)'
                      : 'Switch to Unified view'
                }
                aria-label="Toggle split or unified diff view"
                onClick={() =>
                  setDiffView((prev) => (prev === 'unified' ? 'split' : 'unified'))
                }
              >
                {diffView === 'unified' ? <Columns2 aria-hidden /> : <Rows3 aria-hidden />}
              </Button>
              <Button
                variant="ghost"
                size="icon-xs"
                loading={loading}
                disabled={!state.conversationId}
                aria-label="Refresh workspace diff"
                title={isFr ? 'Actualiser les diffs' : 'Refresh workspace diff'}
                onClick={() => void load()}
              >
                <RefreshCw aria-hidden />
              </Button>
              {state.conversationId ? (
                <>
                  <Button
                    variant="secondary"
                    size="xs"
                    loading={reviewing === 'reject'}
                    disabled={reviewing !== null}
                    onClick={() => void handleReview('reject')}
                  >
                    <RotateCcw aria-hidden />
                    <span>Revert</span>
                  </Button>
                  <Button
                    size="xs"
                    loading={reviewing === 'approve'}
                    disabled={reviewing !== null}
                    onClick={() => void handleReview('approve')}
                  >
                    <Check aria-hidden />
                    <span>Accept</span>
                  </Button>
                  <Popover open={commitPopoverOpen} onOpenChange={setCommitPopoverOpen}>
                    <PopoverTrigger
                      render={
                        <Button
                          variant="outline"
                          size="xs"
                          disabled={reviewing !== null}
                        >
                          <GitCommitHorizontal aria-hidden />
                          <span>Commit</span>
                        </Button>
                      }
                    />
                    <PopoverContent align="end" className="w-72">
                      <form
                        className="flex w-full flex-col gap-2"
                        onSubmit={(event) => {
                          event.preventDefault()
                          const msg =
                            commitMessage.trim() ||
                            (isFr ? 'chore: appliquer les changements' : 'chore: apply workspace changes')
                          void handleReview('commit', msg)
                        }}
                      >
                        <PopoverHeader>
                          <PopoverTitle>
                            {isFr ? 'Commit des modifications' : 'Commit workspace changes'}
                          </PopoverTitle>
                        </PopoverHeader>
                        <Input
                          value={commitMessage}
                          onChange={(event) => setCommitMessage(event.target.value)}
                          placeholder={
                            isFr
                              ? 'Message de commit...'
                              : 'Commit message...'
                          }
                          aria-label={isFr ? 'Message de commit' : 'Commit message'}
                        />
                        <div className="flex justify-end gap-1.5">
                          <Button
                            type="submit"
                            size="xs"
                            loading={reviewing === 'commit'}
                          >
                            <GitCommitHorizontal aria-hidden />
                            <span>Commit</span>
                          </Button>
                        </div>
                      </form>
                    </PopoverContent>
                  </Popover>
                </>
              ) : null}
            </div>
          }
        />
      </div>
    </ScrollArea>
  )
}

/**
 * Compact header pill for inspecting or switching the active local `workdir`
 * (with interactive server-side folder browser + live Git branch pill on `/v1`).
 */
export type TideRecentWorkdirEntry = {
  path: string
  pinned?: boolean
  lastUsedAt: number
}

const RECENT_WORKDIRS_KEY = 'tidert.recentWorkdirs'
export const OPEN_WORKDIR_PICKER_EVENT = 'tidert:open-workdir-picker'

export function requestOpenWorkdirPicker(): void {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent(OPEN_WORKDIR_PICKER_EVENT))
}

export function loadTideRecentWorkdirs(): TideRecentWorkdirEntry[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = window.localStorage.getItem(RECENT_WORKDIRS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (item): item is TideRecentWorkdirEntry =>
        Boolean(item && typeof item === 'object' && typeof (item as TideRecentWorkdirEntry).path === 'string' && (item as TideRecentWorkdirEntry).path.trim()),
    )
  } catch {
    return []
  }
}

const UUID_DIR_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function isNamedProjectPath(target?: string): boolean {
  if (!target) return false
  const clean = target.trim().replace(/\/+$/, '')
  if (!clean || clean.includes('/.tide-data/')) return false
  const base = clean.split('/').at(-1) ?? ''
  return Boolean(base && !UUID_DIR_RE.test(base))
}

function saveRecentWorkdirs(entries: TideRecentWorkdirEntry[]) {
  if (typeof window === 'undefined') return
  try {
    const filtered = entries.filter((item) => isNamedProjectPath(item.path))
    window.localStorage.setItem(RECENT_WORKDIRS_KEY, JSON.stringify(filtered.slice(0, 14)))
  } catch {
    // Ignore storage quota issues
  }
}

export function TideWorkdirPicker({
  store,
  locale,
  onPickDirectory,
  onWorkdirChange,
}: {
  store?: TideRuntimeStore
  locale?: string
  onPickDirectory?: () => Promise<string | null>
  onWorkdirChange?: (workdir: string) => void
}) {
  const {
    state,
    setWorkdir,
    canInspectLocalWorkdir,
    inspectLocalWorkspace,
    initLocalGitRepo,
  } = useTideRuntime(store)
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState(state.workdir ?? '')
  const [inspected, setInspected] = useState<TideWorkspaceInspectResponse | null>(null)
  const [browsing, setBrowsing] = useState(false)
  const [initializingGit, setInitializingGit] = useState(false)
  const [recentOverride, setRecentOverride] = useState<
    TideRecentWorkdirEntry[] | null
  >(null)

  const isFr = locale?.startsWith('fr') ?? false
  const allowFolderBrowser = canInspectLocalWorkdir()

  useEffect(() => {
    const clean = state.workdir?.trim()
    if (!clean) return
    const prev = loadTideRecentWorkdirs()
    const existing = prev.find((item) => item.path === clean)
    const next: TideRecentWorkdirEntry[] = [
      { path: clean, pinned: existing?.pinned, lastUsedAt: Date.now() },
      ...prev.filter((item) => item.path !== clean),
    ].sort(
      (a, b) =>
        Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) ||
        b.lastUsedAt - a.lastUsedAt,
    )
    saveRecentWorkdirs(next)
  }, [state.workdir])

  const recentWorkdirs = useMemo(() => {
    const base = (recentOverride ?? loadTideRecentWorkdirs()).filter((item) =>
      isNamedProjectPath(item.path),
    )
    const clean = state.workdir?.trim()
    if (
      !clean ||
      !isNamedProjectPath(clean) ||
      base.some((item) => item.path === clean)
    ) {
      return base
    }
    return [
      { path: clean, lastUsedAt: Number.MAX_SAFE_INTEGER },
      ...base,
    ].sort(
      (a, b) =>
        Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) ||
        b.lastUsedAt - a.lastUsedAt,
    )
  }, [recentOverride, state.workdir])

  const recordRecentWorkdir = useCallback((targetPath: string) => {
    const clean = targetPath.trim()
    if (!clean) return
    setRecentOverride((prev) => {
      const current = prev ?? loadTideRecentWorkdirs()
      const existing = current.find((item) => item.path === clean)
      const next: TideRecentWorkdirEntry[] = [
        { path: clean, pinned: existing?.pinned, lastUsedAt: Date.now() },
        ...current.filter((item) => item.path !== clean),
      ].sort(
        (a, b) =>
          Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) ||
          b.lastUsedAt - a.lastUsedAt,
      )
      saveRecentWorkdirs(next)
      return next
    })
  }, [])

  const togglePinRecent = (targetPath: string) => {
    setRecentOverride((prev) => {
      const current = prev ?? recentWorkdirs
      const next = current
        .map((item) =>
          item.path === targetPath ? { ...item, pinned: !item.pinned } : item,
        )
        .sort(
          (a, b) =>
            Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) ||
            b.lastUsedAt - a.lastUsedAt,
        )
      saveRecentWorkdirs(next)
      return next
    })
  }

  const removeRecent = (targetPath: string) => {
    setRecentOverride((prev) => {
      const current = prev ?? recentWorkdirs
      const next = current.filter((item) => item.path !== targetPath)
      saveRecentWorkdirs(next)
      return next
    })
  }

  useEffect(() => {
    if (state.workdir && allowFolderBrowser && !state.workspaceGit) {
      void inspectLocalWorkspace(state.workdir)
    }
  }, [allowFolderBrowser, inspectLocalWorkspace, state.workdir, state.workspaceGit])

  const browseDirectory = useCallback(
    async (targetPath?: string) => {
      if (!allowFolderBrowser) return
      setBrowsing(true)
      try {
        const res = await inspectLocalWorkspace(targetPath?.trim() || undefined)
        if (res) {
          setInspected(res)
          setDraft(res.workdir)
        }
      } finally {
        setBrowsing(false)
      }
    },
    [allowFolderBrowser, inspectLocalWorkspace],
  )

  useEffect(() => {
    const onRequestOpen = () => {
      setDraft(state.workdir ?? '')
      if (allowFolderBrowser) {
        void browseDirectory(state.workdir)
      }
      setOpen(true)
    }
    window.addEventListener(OPEN_WORKDIR_PICKER_EVENT, onRequestOpen)
    return () => window.removeEventListener(OPEN_WORKDIR_PICKER_EVENT, onRequestOpen)
  }, [allowFolderBrowser, browseDirectory, state.workdir])

  const applyPath = (next: string) => {
    const trimmed = next.trim()
    if (trimmed) recordRecentWorkdir(trimmed)
    setWorkdir(trimmed)
    onWorkdirChange?.(trimmed)
    setOpen(false)
  }

  const handleBrowseNative = async () => {
    if (!onPickDirectory) return
    const chosen = await onPickDirectory()
    if (chosen) {
      setDraft(chosen)
      applyPath(chosen)
    }
  }

  const folderLabel = state.workdir
    ? (state.workdir.replace(/\/+$/, '').split('/').at(-1) || state.workdir)
    : isFr
      ? 'Espace isolé'
      : 'Isolated workspace'

  const gitBranch = state.workspaceGit?.is_repo ? state.workspaceGit.branch : undefined
  const gitHead = state.workspaceGit?.head

  return (
    <div className="inline-flex min-w-0 items-center gap-1">
      <Popover
        open={open}
        onOpenChange={(nextOpen) => {
          if (nextOpen) {
            setDraft(state.workdir ?? '')
            if (allowFolderBrowser) {
              void browseDirectory(state.workdir)
            }
          }
          setOpen(nextOpen)
        }}
      >
        <PopoverTrigger
          render={
            <Button
              variant="ghost"
              size="sm"
              title={
                state.workdir ||
                (isFr ? 'Espace de session isolé' : 'Isolated session workspace')
              }
            >
              <FolderGit2 aria-hidden />
              <span className="max-w-24 truncate sm:max-w-44">{folderLabel}</span>
              <ChevronDown className="size-3.5 opacity-60" aria-hidden />
            </Button>
          }
        />
        <PopoverContent align="start" className="w-84">
          <PopoverHeader>
            <PopoverTitle>
              {isFr ? 'Dépôt / Répertoire de travail' : 'Working directory'}
            </PopoverTitle>
            <p className="text-xs text-muted-foreground">
              {isFr
                ? 'Sélectionnez un dépôt local pour les nouvelles sessions, ou laissez vide pour un espace isolé.'
                : 'Bind new sessions to a local repository path, or leave empty for an isolated workspace.'}
            </p>
          </PopoverHeader>

          <div className="flex flex-col gap-2.5 pt-1">
            {recentWorkdirs.length > 0 ? (
              <div className="flex flex-col gap-1">
                <span className="text-[11px] font-medium text-muted-foreground">
                  {isFr ? 'Projets récents' : 'Recent projects'}
                </span>
                <div className="flex max-h-28 flex-col gap-0.5 overflow-y-auto rounded-lg border border-border/65 bg-muted/20 p-1">
                  {recentWorkdirs.map((entry) => {
                    const name = entry.path.replace(/\/+$/, '').split('/').at(-1) || entry.path
                    const isCurrent = entry.path === state.workdir
                    return (
                      <div
                        key={entry.path}
                        className="flex items-center justify-between gap-0.5"
                      >
                        <Button
                          variant={isCurrent ? 'secondary' : 'ghost'}
                          size="xs"
                          onClick={() => applyPath(entry.path)}
                          title={entry.path}
                          className="min-w-0 flex-1 justify-start"
                        >
                          <FolderGit2 className="text-info" aria-hidden />
                          <span className="truncate">{name}</span>
                        </Button>
                        <div className="flex shrink-0 items-center gap-0.5">
                          <Button
                            variant="ghost"
                            size="icon-xs"
                            onClick={() => togglePinRecent(entry.path)}
                            aria-label={entry.pinned ? 'Unpin project' : 'Pin project'}
                          >
                            <Star
                              className={cn(
                                entry.pinned ? 'text-warning' : 'text-muted-foreground/60',
                              )}
                              aria-hidden
                            />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon-xs"
                            onClick={() => removeRecent(entry.path)}
                            aria-label="Remove from recent projects"
                          >
                            <X aria-hidden />
                          </Button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            ) : null}

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="tide-workdir-input">
                {isFr ? 'Chemin du dépôt' : 'Repository path'}
              </Label>
              <InputGroup>
                <InputGroupAddon>
                  <FolderGit2 className="size-3.5 text-muted-foreground" aria-hidden />
                </InputGroupAddon>
                <InputGroupInput
                  id="tide-workdir-input"
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') applyPath(draft)
                  }}
                  placeholder="/path/to/repository"
                />
                {draft ? (
                  <InputGroupAddon align="inline-end">
                    <InputGroupButton
                      size="icon-xs"
                      aria-label={isFr ? 'Effacer le chemin' : 'Clear path'}
                      onClick={() => setDraft('')}
                    >
                      <X aria-hidden />
                    </InputGroupButton>
                  </InputGroupAddon>
                ) : null}
              </InputGroup>
            </div>

            {allowFolderBrowser && inspected ? (
              <div
                data-slot="workdir-folder-browser"
                className="flex flex-col gap-1.5"
              >
                <div className="flex items-center justify-between gap-1">
                  <div className="flex items-center gap-1">
                    {inspected.home ? (
                      <Button
                        variant="ghost"
                        size="xs"
                        disabled={browsing || inspected.workdir === inspected.home}
                        onClick={() => void browseDirectory(inspected.home)}
                        title={inspected.home}
                      >
                        <Home aria-hidden />
                        <span>~</span>
                      </Button>
                    ) : null}
                    <Button
                      variant="ghost"
                      size="xs"
                      disabled={browsing || !inspected.parent}
                      onClick={() =>
                        inspected.parent ? void browseDirectory(inspected.parent) : undefined
                      }
                      title={
                        inspected.parent ||
                        (isFr ? 'Dossier parent' : 'Parent directory')
                      }
                    >
                      <ArrowUp aria-hidden />
                      <span>..</span>
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      loading={browsing}
                      aria-label={isFr ? 'Actualiser les dossiers' : 'Refresh folders'}
                      onClick={() => void browseDirectory(draft || inspected.workdir)}
                    >
                      <RefreshCw aria-hidden />
                    </Button>
                  </div>

                  {inspected.git?.is_repo && inspected.git.branch ? (
                    <span className="inline-flex max-w-32 items-center gap-1 truncate rounded-md bg-muted/65 px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground">
                      <GitBranch className="size-2.5 shrink-0 text-info" aria-hidden />
                      <span className="truncate">{inspected.git.branch}</span>
                    </span>
                  ) : null}
                </div>

                <div className="overflow-hidden rounded-lg border border-border/70 bg-muted/20">
                  <ScrollArea className="h-44">
                    <div className="flex flex-col gap-0.5 p-1">
                      {inspected.directories.length === 0 ? (
                        <p className="px-2 py-6 text-center text-xs text-muted-foreground">
                          {isFr ? 'Aucun sous-dossier' : 'No subdirectories'}
                        </p>
                      ) : (
                        inspected.directories.map((dir) => (
                          <Button
                            key={dir.path}
                            variant="ghost"
                            size="xs"
                            className="w-full justify-start"
                            onClick={() => void browseDirectory(dir.path)}
                            onDoubleClick={() => applyPath(dir.path)}
                          >
                            {dir.is_git_repo ? (
                              <FolderGit2 className="size-3.5 text-info" aria-hidden />
                            ) : (
                              <Folder className="size-3.5 text-muted-foreground" aria-hidden />
                            )}
                            <span className="min-w-0 flex-1 truncate text-start">
                              {dir.name}
                            </span>
                            {dir.is_git_repo ? (
                              <span className="shrink-0 font-mono text-[10px] text-info">
                                git
                              </span>
                            ) : null}
                          </Button>
                        ))
                      )}
                    </div>
                  </ScrollArea>
                </div>
              </div>
            ) : null}

            <div className="flex items-center justify-between gap-2 pt-0.5">
              <div className="flex items-center gap-1.5">
                {onPickDirectory ? (
                  <Button
                    variant="outline"
                    size="xs"
                    onClick={() => void handleBrowseNative()}
                  >
                    <span>{isFr ? 'Parcourir...' : 'Browse...'}</span>
                  </Button>
                ) : null}
                {state.workdir ? (
                  <Button
                    variant="ghost"
                    size="xs"
                    onClick={() => {
                      setDraft('')
                      applyPath('')
                    }}
                  >
                    <span>{isFr ? 'Espace isolé' : 'Use isolated'}</span>
                  </Button>
                ) : null}
              </div>
              <Button size="xs" onClick={() => applyPath(draft)}>
                <span>{isFr ? 'Ouvrir ce dossier' : 'Select folder'}</span>
              </Button>
            </div>
          </div>
        </PopoverContent>
      </Popover>

      {gitBranch ? (
        <span
          data-slot="workdir-git-branch"
          title={gitHead ? `${gitBranch} (${gitHead})` : gitBranch}
          className="hidden shrink-0 items-center gap-1 rounded-md bg-muted/60 px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground sm:inline-flex"
        >
          <GitBranch className="size-2.5 text-info" aria-hidden />
          <span className="max-w-28 truncate">{gitBranch}</span>
        </span>
      ) : state.workdir &&
        allowFolderBrowser &&
        state.workspaceGit &&
        !state.workspaceGit.is_repo ? (
        <Button
          variant="ghost"
          size="xs"
          loading={initializingGit}
          data-slot="workdir-git-init"
          title={
            isFr
              ? 'Initialiser un dépôt Git dans ce dossier'
              : 'Initialize a Git repository in this folder'
          }
          onClick={() => {
            if (!state.workdir) return
            setInitializingGit(true)
            void initLocalGitRepo(state.workdir).finally(() =>
              setInitializingGit(false),
            )
          }}
          className="hidden sm:inline-flex"
        >
          <GitBranch className="size-2.5 text-muted-foreground" aria-hidden />
          <span>{isFr ? 'Init Git' : 'Git init'}</span>
        </Button>
      ) : null}
    </div>
  )
}

/**
 * Complete standalone Workspace & Diff studio panel combining `<TideFileTree>`,
 * `<TideFileEditor>`, and `<TideDiffViewer>`. Supports both uncontrolled usage
 * and controlled `tab` / `selectedPath` props (for example when driven by
 * `useTideClientTool('open_file', ...)` or `useTideClientTool('open_diff', ...)`).
 */
export function TideWorkspacePanel({
  store,
  variant = 'plain',
  showTabs = true,
  defaultTab = 'diff',
  tab: controlledTab,
  onTabChange,
  selectedPath: controlledSelectedPath,
  onSelectedPathChange,
  focusLine = null,
  focusEndLine = null,
  renderCodeEditor,
  locale,
  className,
}: {
  store?: TideRuntimeStore
  variant?: 'plain' | 'card'
  showTabs?: boolean
  defaultTab?: 'files' | 'diff'
  tab?: 'files' | 'diff'
  onTabChange?: (tab: 'files' | 'diff') => void
  selectedPath?: string | null
  onSelectedPathChange?: (path: string, line?: number) => void
  focusLine?: number | null
  focusEndLine?: number | null
  renderCodeEditor?: (props: TideCodeEditorSlotProps) => React.ReactNode
  locale?: string
  className?: string
}) {
  const { state } = useTideRuntime(store)
  const [internalTab, setInternalTab] = useState<'files' | 'diff'>(defaultTab)
  const [internalSelectedFile, setInternalSelectedFile] = useState<string | null>(null)
  const [openTabs, setOpenTabs] = useState<string[]>([])
  const panelRef = useRef<HTMLDivElement>(null)
  const [isWidePanel, setIsWidePanel] = useState(false)

  const treeWidth = useResizableSize({
    defaultSize: 220,
    min: 150,
    max: 420,
    storageKey: 'tidert.workspace.treeWidth',
  })
  const treeHeight = useResizableSize({
    defaultSize: 185,
    min: 110,
    max: 420,
    storageKey: 'tidert.workspace.treeHeight',
  })

  useEffect(() => {
    const node = panelRef.current
    if (!node || typeof ResizeObserver === 'undefined') return
    const update = () => {
      setIsWidePanel(node.clientWidth >= 560)
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  const tab = controlledTab ?? internalTab
  const handleTabChange = (nextTab: 'files' | 'diff') => {
    setInternalTab(nextTab)
    onTabChange?.(nextTab)
  }

  const activeSelection =
    controlledSelectedPath !== undefined ? controlledSelectedPath : internalSelectedFile

  const resolvedSelectedFile = activeSelection ?? null

  if (resolvedSelectedFile && !openTabs.includes(resolvedSelectedFile)) {
    setOpenTabs((prev) =>
      prev.includes(resolvedSelectedFile) ? prev : [...prev.slice(-9), resolvedSelectedFile],
    )
  }

  const handleSelectFile = (path: string, line?: number) => {
    setInternalSelectedFile(path)
    if (path && !openTabs.includes(path)) {
      setOpenTabs((prev) => [...prev.slice(-9), path])
    }
    onSelectedPathChange?.(path, line)
  }

  const handleCloseTab = (closedPath: string) => {
    const remaining = openTabs.filter((p) => p !== closedPath)
    setOpenTabs(remaining)
    if (resolvedSelectedFile === closedPath) {
      const next = remaining.at(-1) ?? ''
      setInternalSelectedFile(next || null)
      onSelectedPathChange?.(next)
    }
  }

  const changedCount = Object.keys(state.changedFiles).length
  const fileCount = state.workspaceFiles.filter((item) => !item.is_dir).length

  return (
    <div
      ref={panelRef}
      className={cn(
        '@container flex h-full min-h-80 flex-col gap-2.5',
        variant === 'card' && 'rounded-2xl border border-border bg-card p-3.5',
        className,
      )}
    >
      {showTabs ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <SlidingTabs
            value={tab}
            onChange={handleTabChange}
            tabs={[
              {
                id: 'diff',
                label: changedCount > 0 ? `Diff (${String(changedCount)})` : 'Diff',
              },
              {
                id: 'files',
                label: fileCount > 0 ? `Files (${String(fileCount)})` : 'Files',
              },
            ]}
          />

          {changedCount > 0 ? (
            <Badge variant="amber" size="sm">
              {`${String(changedCount)} modified`}
            </Badge>
          ) : null}
        </div>
      ) : null}

      <div className="min-h-0 flex-1">
        {tab === 'diff' ? (
          <TideDiffViewer
            store={store}
            hideEmptyHeader
            locale={locale}
            onOpenFile={(filePath, line) => {
              handleTabChange('files')
              handleSelectFile(filePath, line)
            }}
          />
        ) : isWidePanel ? (
          <div className="flex h-full min-h-72 gap-2.5">
            <ResizablePane size={treeWidth.size} orientation="horizontal">
              <TideFileTree
                store={store}
                selectedPath={resolvedSelectedFile}
                onSelectFile={(p) => handleSelectFile(p)}
                locale={locale}
              />
            </ResizablePane>
            <ResizeHandle
              orientation="horizontal"
              withHandle
              label="Resize file explorer width"
              value={treeWidth.size}
              min={treeWidth.min}
              max={treeWidth.max}
              onResizeDelta={treeWidth.adjustBy}
              onReset={treeWidth.reset}
            />
            <div className="min-h-0 min-w-0 flex-1">
              <TideFileEditor
                store={store}
                path={resolvedSelectedFile}
                openTabs={openTabs}
                onSelectTab={(p) => handleSelectFile(p)}
                onCloseTab={handleCloseTab}
                focusLine={focusLine}
                focusEndLine={focusEndLine}
                renderCodeEditor={renderCodeEditor}
                locale={locale}
                onDeleted={(deletedPath) => {
                  handleCloseTab(deletedPath)
                }}
              />
            </div>
          </div>
        ) : (
          <div className="flex h-full min-h-72 flex-col gap-2.5">
            <ResizablePane size={treeHeight.size} orientation="vertical">
              <TideFileTree
                store={store}
                selectedPath={resolvedSelectedFile}
                onSelectFile={(p) => handleSelectFile(p)}
                locale={locale}
              />
            </ResizablePane>
            <ResizeHandle
              orientation="vertical"
              withHandle
              label="Resize file explorer height"
              value={treeHeight.size}
              min={treeHeight.min}
              max={treeHeight.max}
              onResizeDelta={treeHeight.adjustBy}
              onReset={treeHeight.reset}
            />
            <div className="min-h-0 min-w-0 flex-1">
              <TideFileEditor
                store={store}
                path={resolvedSelectedFile}
                openTabs={openTabs}
                onSelectTab={(p) => handleSelectFile(p)}
                onCloseTab={handleCloseTab}
                focusLine={focusLine}
                focusEndLine={focusEndLine}
                renderCodeEditor={renderCodeEditor}
                locale={locale}
                onDeleted={(deletedPath) => {
                  handleCloseTab(deletedPath)
                }}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
