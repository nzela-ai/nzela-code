import {
  Command,
  FileCode2,
  FolderGit2,
  GitBranch,
  GitCompare,
  Globe,
  Layers,
  ListChecks,
  MessageSquare,
  Minimize2,
  Moon,
  PanelLeft,
  PanelRight,
  Search,
  Settings,
  SlidersHorizontal,
  SquarePen,
  Sun,
  Terminal,
  Workflow,
} from 'lucide-react'
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react'

import { useTideRuntime } from '@/components/tidert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { dispatchInsertIntoChat } from '@/components/ui/code-block'
import { Kbd } from '@/components/ui/kbd'
import { cn } from '@/lib/utils'

export type StudioPaletteMode = 'files' | 'commands'

type StoredRecentWorkdir = {
  path: string
  pinned?: boolean
  lastUsedAt: number
}

function readRecentWorkdirs(): StoredRecentWorkdir[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = window.localStorage.getItem('tidert.recentWorkdirs')
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (item): item is StoredRecentWorkdir =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as StoredRecentWorkdir).path === 'string',
    )
  } catch {
    return []
  }
}

function parseFileQueryWithLine(raw: string): {
  query: string
  line: number | null
  endLine: number | null
} {
  const trimmed = raw.trim()
  const match =
    /^(.*?)(?::L?(\d+)(?:-L?(\d+))?|#L(\d+)(?:-L?(\d+))?)$/i.exec(trimmed)
  if (!match) {
    return { query: trimmed, line: null, endLine: null }
  }
  const lineStr = match[2] ?? match[4]
  const endStr = match[3] ?? match[5]
  const line = lineStr ? Number.parseInt(lineStr, 10) : null
  const endLine = endStr ? Number.parseInt(endStr, 10) : null
  return {
    query: (match[1] ?? '').trim(),
    line: line && Number.isFinite(line) && line > 0 ? line : null,
    endLine:
      endLine && Number.isFinite(endLine) && line && endLine >= line
        ? endLine
        : null,
  }
}

function fuzzyScore(candidate: string, query: string): number {
  if (!query) return 1
  const lower = candidate.toLowerCase()
  const q = query.toLowerCase()
  const base = (lower.split('/').at(-1) ?? lower)
  if (base === q) return 1000
  if (base.startsWith(q)) return 750 - Math.min(100, base.length)
  const baseIdx = base.indexOf(q)
  if (baseIdx !== -1) return 520 - baseIdx * 4
  const fullIdx = lower.indexOf(q)
  if (fullIdx !== -1) return 360 - Math.min(120, fullIdx * 2)

  // Ordered subsequence match across path characters
  let qi = 0
  let streak = 0
  let score = 80
  for (let i = 0; i < lower.length && qi < q.length; i += 1) {
    if (lower[i] === q[qi]) {
      qi += 1
      streak += 1
      score += 8 + streak * 4
    } else {
      streak = 0
    }
  }
  return qi === q.length ? score : -1
}

type CommandEntry = {
  id: string
  group: string
  label: string
  subtitle?: string
  shortcut?: string
  badge?: string
  icon: ReactNode
  run: () => void
}

export function StudioCommandPalette({
  open,
  mode,
  onOpenChange,
  onModeChange,
  onOpenFile,
  onToggleTerminal,
  onToggleLeft,
  onToggleRight,
  onSelectRightTab,
  onSwitchWorkdir,
  onToggleTheme,
  onToggleLocale,
  onOpenSettings,
  theme,
  locale,
}: {
  open: boolean
  mode: StudioPaletteMode
  onOpenChange: (next: boolean) => void
  onModeChange: (next: StudioPaletteMode) => void
  onOpenFile: (path: string, line?: number | null, endLine?: number | null) => void
  onToggleTerminal: () => void
  onToggleLeft: () => void
  onToggleRight: () => void
  onSelectRightTab: (tab: 'diff' | 'files' | 'agents' | 'trace' | 'plan') => void
  onSwitchWorkdir: (workdir: string) => void
  onToggleTheme: () => void
  onToggleLocale: () => void
  onOpenSettings: () => void
  theme: 'dark' | 'light'
  locale?: string
}) {
  const {
    state,
    reset,
    setMode,
    setModel,
    compact,
    fork,
    selectConversation,
    refreshWorkspaceFiles,
  } = useTideRuntime()

  const isFr = locale?.startsWith('fr') ?? false
  const inputRef = useRef<HTMLInputElement | null>(null)
  const listRef = useRef<HTMLDivElement | null>(null)
  const [rawInput, setRawInput] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)

  useEffect(() => {
    if (!open) return
    setRawInput('')
    setActiveIndex(0)
    if (state.workspaceFiles.length === 0) {
      void refreshWorkspaceFiles()
    }
    const raf = requestAnimationFrame(() => {
      inputRef.current?.focus()
    })
    return () => cancelAnimationFrame(raf)
  }, [open, mode, refreshWorkspaceFiles, state.workspaceFiles.length])

  const isPrefixCommand = mode === 'files' && rawInput.trimStart().startsWith('>')
  const effectiveMode: StudioPaletteMode = isPrefixCommand ? 'commands' : mode
  const effectiveQuery = isPrefixCommand
    ? rawInput.trimStart().slice(1).trim()
    : rawInput

  const parsedFileSearch = useMemo(
    () => parseFileQueryWithLine(effectiveQuery),
    [effectiveQuery],
  )

  const fileMatches = useMemo(() => {
    if (effectiveMode !== 'files') return []
    const q = parsedFileSearch.query
    const entries = state.workspaceFiles.filter((item) => !item.is_dir)
    const scored: Array<{
      path: string
      changeKind?: string
      score: number
    }> = []

    for (const entry of entries) {
      const s = fuzzyScore(entry.path, q)
      if (s < 0) continue
      const change = state.changedFiles[entry.path]
      const bonus = change ? 45 : 0
      scored.push({
        path: entry.path,
        changeKind: change,
        score: s + bonus,
      })
    }

    // Also include changedFiles not yet in workspaceFiles snapshot
    for (const [changedPath, info] of Object.entries(state.changedFiles)) {
      if (scored.some((item) => item.path === changedPath)) continue
      const s = fuzzyScore(changedPath, q)
      if (s >= 0) {
        scored.push({
          path: changedPath,
          changeKind: info,
          score: s + 60,
        })
      }
    }

    scored.sort((a, b) => b.score - a.score || a.path.localeCompare(b.path))
    return scored.slice(0, 60)
  }, [
    effectiveMode,
    parsedFileSearch.query,
    state.changedFiles,
    state.workspaceFiles,
  ])

  const commandEntries = useMemo<CommandEntry[]>(() => {
    const closeAnd = (fn: () => void) => () => {
      onOpenChange(false)
      fn()
    }

    const items: CommandEntry[] = [
      {
        id: 'nav:files-palette',
        group: isFr ? 'Navigation' : 'Navigation',
        label: isFr ? 'Aller au fichier...' : 'Go to File...',
        subtitle: isFr
          ? 'Recherche floue dans le dépôt (ex: App.tsx:120)'
          : 'Fuzzy jump to workspace file (e.g. App.tsx:120)',
        shortcut: 'Ctrl+P',
        icon: <FileCode2 className="size-3.5 text-info" aria-hidden />,
        run: () => {
          onModeChange('files')
          setRawInput('')
          setActiveIndex(0)
        },
      },
      {
        id: 'nav:terminal',
        group: isFr ? 'Navigation' : 'Navigation',
        label: isFr
          ? 'Afficher / masquer le terminal intégré'
          : 'Toggle Integrated Terminal',
        shortcut: 'Ctrl+`',
        icon: <Terminal className="size-3.5 text-info" aria-hidden />,
        run: closeAnd(onToggleTerminal),
      },
      {
        id: 'nav:diff',
        group: isFr ? 'Navigation' : 'Navigation',
        label: isFr ? 'Ouvrir la vue Diff' : 'Open Diff View',
        badge:
          Object.keys(state.changedFiles).length > 0
            ? String(Object.keys(state.changedFiles).length)
            : undefined,
        icon: <GitCompare className="size-3.5" aria-hidden />,
        run: closeAnd(() => onSelectRightTab('diff')),
      },
      {
        id: 'nav:files-tab',
        group: isFr ? 'Navigation' : 'Navigation',
        label: isFr ? 'Ouvrir l’explorateur de fichiers' : 'Open Files Explorer',
        icon: <Layers className="size-3.5" aria-hidden />,
        run: closeAnd(() => onSelectRightTab('files')),
      },
      {
        id: 'nav:plan-tab',
        group: isFr ? 'Navigation' : 'Navigation',
        label: isFr ? 'Ouvrir le panneau Plan' : 'Open Plan Panel',
        icon: <ListChecks className="size-3.5" aria-hidden />,
        run: closeAnd(() => onSelectRightTab('plan')),
      },
      {
        id: 'nav:trace-tab',
        group: isFr ? 'Navigation' : 'Navigation',
        label: isFr ? 'Ouvrir la vue Trace' : 'Open Trace Waterfall',
        icon: <Workflow className="size-3.5" aria-hidden />,
        run: closeAnd(() => onSelectRightTab('trace')),
      },
      {
        id: 'nav:left',
        group: isFr ? 'Navigation' : 'Navigation',
        label: isFr
          ? 'Afficher / masquer l’historique'
          : 'Toggle Conversations Sidebar',
        shortcut: 'Ctrl+B',
        icon: <PanelLeft className="size-3.5" aria-hidden />,
        run: closeAnd(onToggleLeft),
      },
      {
        id: 'nav:right',
        group: isFr ? 'Navigation' : 'Navigation',
        label: isFr
          ? 'Afficher / masquer le Studio droit'
          : 'Toggle Workspace Studio',
        shortcut: 'Ctrl+J',
        icon: <PanelRight className="size-3.5" aria-hidden />,
        run: closeAnd(onToggleRight),
      },
      {
        id: 'session:new',
        group: isFr ? 'Session' : 'Session',
        label: isFr ? 'Nouvelle session' : 'New Session',
        shortcut: 'Ctrl+Shift+O',
        icon: <SquarePen className="size-3.5 text-info" aria-hidden />,
        run: closeAnd(() => reset(state.agent)),
      },
    ]

    if (state.conversationId) {
      items.push(
        {
          id: 'session:compact',
          group: isFr ? 'Session' : 'Session',
          label: isFr ? 'Compacter le contexte' : 'Compact Context Window',
          icon: <Minimize2 className="size-3.5" aria-hidden />,
          run: closeAnd(() => {
            void compact()
          }),
        },
        {
          id: 'session:fork',
          group: isFr ? 'Session' : 'Session',
          label: isFr ? 'Dupliquer (Fork) la session' : 'Fork Current Session',
          icon: <GitBranch className="size-3.5" aria-hidden />,
          run: closeAnd(() => {
            void fork()
          }),
        },
      )
    }

    const modes = state.agentInterface?.modes ?? []
    for (const m of modes) {
      const active = state.mode === m.id
      items.push({
        id: `mode:${m.id}`,
        group: isFr ? 'Mode Agent (Shift+Tab)' : 'Agent Mode (Shift+Tab)',
        label: `${isFr ? 'Mode' : 'Switch to'} ${m.label || m.id}`,
        subtitle: m.description,
        badge: active ? (isFr ? 'Actif' : 'Active') : undefined,
        icon: <SlidersHorizontal className="size-3.5 text-info" aria-hidden />,
        run: closeAnd(() => setMode(m.id)),
      })
    }

    const models = state.agentInterface?.models ?? []
    for (const mdl of models) {
      const active = state.model === mdl.id
      const shortName = mdl.id.split('/').at(-1) ?? mdl.id
      items.push({
        id: `model:${mdl.id}`,
        group: isFr ? 'Modèle' : 'Model',
        label: `${isFr ? 'Modèle' : 'Use model'}: ${shortName}`,
        badge: active ? (isFr ? 'Actif' : 'Active') : undefined,
        icon: <Command className="size-3.5" aria-hidden />,
        run: closeAnd(() => setModel(mdl.id)),
      })
    }

    const recents = readRecentWorkdirs()
    for (const proj of recents.slice(0, 6)) {
      const repoName = proj.path.replace(/\/+$/, '').split('/').at(-1) || proj.path
      const isCurrent = proj.path === state.workdir
      items.push({
        id: `workdir:${proj.path}`,
        group: isFr ? 'Projets récents' : 'Recent Projects',
        label: `${isFr ? 'Ouvrir le dépôt' : 'Switch repository'}: ${repoName}`,
        subtitle: proj.path,
        badge: isCurrent ? (isFr ? 'Actuel' : 'Current') : undefined,
        icon: <FolderGit2 className="size-3.5 text-info" aria-hidden />,
        run: closeAnd(() => onSwitchWorkdir(proj.path)),
      })
    }

    for (const conv of state.conversations.slice(0, 6)) {
      const active = conv.id === state.conversationId
      items.push({
        id: `conv:${conv.id}`,
        group: isFr ? 'Sessions récentes' : 'Recent Sessions',
        label: conv.title || conv.id,
        badge: active ? (isFr ? 'Ouverte' : 'Current') : undefined,
        icon: <MessageSquare className="size-3.5" aria-hidden />,
        run: closeAnd(() => {
          void selectConversation(conv.id)
        }),
      })
    }

    items.push(
      {
        id: 'pref:theme',
        group: isFr ? 'Préférences' : 'Preferences',
        label:
          theme === 'dark'
            ? isFr
              ? 'Passer au thème clair'
              : 'Switch to Light Theme'
            : isFr
              ? 'Passer au thème sombre'
              : 'Switch to Dark Theme',
        icon:
          theme === 'dark' ? (
            <Sun className="size-3.5" aria-hidden />
          ) : (
            <Moon className="size-3.5" aria-hidden />
          ),
        run: closeAnd(onToggleTheme),
      },
      {
        id: 'pref:locale',
        group: isFr ? 'Préférences' : 'Preferences',
        label: isFr ? 'Switch language to English' : 'Passer l’interface en Français',
        icon: <Globe className="size-3.5" aria-hidden />,
        run: closeAnd(onToggleLocale),
      },
      {
        id: 'pref:settings',
        group: isFr ? 'Préférences' : 'Preferences',
        label: isFr ? 'Ouvrir les paramètres' : 'Open Settings',
        shortcut: 'Ctrl+,',
        icon: <Settings className="size-3.5" aria-hidden />,
        run: closeAnd(onOpenSettings),
      },
    )

    return items
  }, [
    compact,
    fork,
    isFr,
    onModeChange,
    onOpenChange,
    onOpenSettings,
    onSelectRightTab,
    onSwitchWorkdir,
    onToggleLeft,
    onToggleLocale,
    onToggleRight,
    onToggleTerminal,
    onToggleTheme,
    reset,
    selectConversation,
    setMode,
    setModel,
    state.agent,
    state.agentInterface?.models,
    state.agentInterface?.modes,
    state.changedFiles,
    state.conversationId,
    state.conversations,
    state.mode,
    state.model,
    state.workdir,
    theme,
  ])

  const filteredCommands = useMemo(() => {
    if (effectiveMode !== 'commands') return []
    const q = effectiveQuery.trim()
    if (!q) return commandEntries
    return commandEntries
      .map((entry) => ({
        entry,
        score: Math.max(
          fuzzyScore(`${entry.group} ${entry.label}`, q),
          entry.subtitle ? fuzzyScore(entry.subtitle, q) : -1,
        ),
      }))
      .filter((item) => item.score >= 0)
      .sort((a, b) => b.score - a.score)
      .map((item) => item.entry)
  }, [commandEntries, effectiveMode, effectiveQuery])

  const totalCount =
    effectiveMode === 'files' ? fileMatches.length : filteredCommands.length
  const safeIndex = totalCount > 0 ? Math.min(activeIndex, totalCount - 1) : 0

  useEffect(() => {
    const container = listRef.current
    if (!container) return
    const activeEl = container.querySelector<HTMLElement>(
      `[data-palette-idx="${String(safeIndex)}"]`,
    )
    activeEl?.scrollIntoView({ block: 'nearest' })
  }, [safeIndex])

  if (!open) return null

  const executeFileSelection = (index: number, insertInChat: boolean) => {
    const hit = fileMatches[index]
    if (!hit) return
    const { line, endLine } = parsedFileSearch
    onOpenChange(false)
    if (insertInChat) {
      const suffix = line
        ? endLine && endLine > line
          ? `:L${String(line)}-L${String(endLine)}`
          : `:L${String(line)}`
        : ''
      dispatchInsertIntoChat(`@${hit.path}${suffix} `)
      return
    }
    onOpenFile(hit.path, line, endLine)
  }

  const executeCurrent = (altKey: boolean) => {
    if (effectiveMode === 'files') {
      executeFileSelection(safeIndex, altKey)
    } else {
      const cmd = filteredCommands[safeIndex]
      cmd?.run()
    }
  }

  return (
    <div
      data-slot="studio-command-palette-backdrop"
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/45 px-3 pt-[11vh] backdrop-blur-[2px]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onOpenChange(false)
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={
          effectiveMode === 'files'
            ? isFr
              ? 'Recherche rapide de fichiers'
              : 'Quick open file'
            : isFr
              ? 'Palette de commandes'
              : 'Command palette'
        }
        className="flex w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-border/80 bg-popover text-popover-foreground shadow-2xl"
      >
        {/* Top Search & Mode Switcher */}
        <div className="flex items-center gap-2 border-b border-border/70 px-3 py-2.5">
          <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          <input
            ref={inputRef}
            type="text"
            value={rawInput}
            onChange={(event) => {
              setRawInput(event.target.value)
              setActiveIndex(0)
            }}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.preventDefault()
                onOpenChange(false)
                return
              }
              if (event.key === 'Tab') {
                event.preventDefault()
                onModeChange(effectiveMode === 'files' ? 'commands' : 'files')
                setRawInput('')
                setActiveIndex(0)
                return
              }
              if (event.key === 'ArrowDown') {
                event.preventDefault()
                if (totalCount > 0) {
                  setActiveIndex((prev) => (prev + 1) % totalCount)
                }
                return
              }
              if (event.key === 'ArrowUp') {
                event.preventDefault()
                if (totalCount > 0) {
                  setActiveIndex((prev) => (prev - 1 + totalCount) % totalCount)
                }
                return
              }
              if (event.key === 'Enter') {
                event.preventDefault()
                executeCurrent(event.altKey)
              }
            }}
            placeholder={
              effectiveMode === 'files'
                ? isFr
                  ? 'Rechercher un fichier (ex: App.tsx:80) ou > pour une commande...'
                  : 'Search files by name (e.g. App.tsx:80) or type > for commands...'
                : isFr
                  ? 'Tapez une commande, un mode, un modèle ou un projet...'
                  : 'Type a command, mode, model, or recent project...'
            }
            className="min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground/70"
          />

          <div className="flex shrink-0 items-center gap-1">
            <Button
              variant={effectiveMode === 'files' ? 'secondary' : 'ghost'}
              size="xs"
              onClick={() => {
                onModeChange('files')
                setRawInput('')
                setActiveIndex(0)
                inputRef.current?.focus()
              }}
            >
              <span>{isFr ? 'Fichiers' : 'Files'}</span>
            </Button>
            <Button
              variant={effectiveMode === 'commands' ? 'secondary' : 'ghost'}
              size="xs"
              onClick={() => {
                onModeChange('commands')
                setRawInput('')
                setActiveIndex(0)
                inputRef.current?.focus()
              }}
            >
              <span>{isFr ? 'Commandes' : 'Commands'}</span>
            </Button>
          </div>
        </div>

        {/* Results List */}
        <div
          ref={listRef}
          className="max-h-[52vh] overflow-y-auto p-1.5"
        >
          {effectiveMode === 'files' ? (
            fileMatches.length === 0 ? (
              <div className="px-3 py-8 text-center text-xs text-muted-foreground">
                {isFr
                  ? 'Aucun fichier correspondant dans le dépôt actif.'
                  : 'No matching files in the current workspace.'}
              </div>
            ) : (
              <div className="flex flex-col gap-0.5">
                {fileMatches.map((hit, idx) => {
                  const selected = idx === safeIndex
                  const parts = hit.path.split('/')
                  const base = parts.at(-1) ?? hit.path
                  const dir = parts.length > 1 ? parts.slice(0, -1).join('/') : ''
                  return (
                    <div
                      key={hit.path}
                      data-palette-idx={idx}
                      role="option"
                      aria-selected={selected}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={(event) => executeFileSelection(idx, event.altKey)}
                      className={cn(
                        'flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs transition-colors',
                        selected
                          ? 'bg-secondary text-foreground'
                          : 'text-foreground/90 hover:bg-muted/50',
                      )}
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <FileCode2
                          className="size-3.5 shrink-0 text-muted-foreground"
                          aria-hidden
                        />
                        <span className="truncate font-mono font-medium">
                          {base}
                        </span>
                        {dir ? (
                          <span className="truncate font-mono text-[11px] text-muted-foreground">
                            {dir}
                          </span>
                        ) : null}
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        {parsedFileSearch.line && selected ? (
                          <Badge variant="blue" size="sm">
                            {`:L${String(parsedFileSearch.line)}`}
                          </Badge>
                        ) : null}
                        {hit.changeKind ? (
                          <Badge
                            variant={
                              hit.changeKind === 'created'
                                ? 'green'
                                : hit.changeKind === 'deleted'
                                  ? 'destructive'
                                  : 'amber'
                            }
                            size="sm"
                          >
                            {hit.changeKind === 'created'
                              ? 'A'
                              : hit.changeKind === 'deleted'
                                ? 'D'
                                : 'M'}
                          </Badge>
                        ) : null}
                      </div>
                    </div>
                  )
                })}
              </div>
            )
          ) : filteredCommands.length === 0 ? (
            <div className="px-3 py-8 text-center text-xs text-muted-foreground">
              {isFr ? 'Aucune commande trouvée.' : 'No matching commands.'}
            </div>
          ) : (
            <div className="flex flex-col gap-0.5">
              {filteredCommands.map((cmd, idx) => {
                const selected = idx === safeIndex
                const prevGroup =
                  idx > 0 ? filteredCommands[idx - 1]?.group : null
                const showGroupHeader = cmd.group !== prevGroup
                return (
                  <div key={cmd.id} className="flex flex-col">
                    {showGroupHeader ? (
                      <div className="px-2.5 pt-2 pb-1 text-[10px] font-medium tracking-wide text-muted-foreground uppercase">
                        {cmd.group}
                      </div>
                    ) : null}
                    <div
                      data-palette-idx={idx}
                      role="option"
                      aria-selected={selected}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => cmd.run()}
                      className={cn(
                        'flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs transition-colors',
                        selected
                          ? 'bg-secondary text-foreground'
                          : 'text-foreground/90 hover:bg-muted/50',
                      )}
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="shrink-0 text-muted-foreground">
                          {cmd.icon}
                        </span>
                        <div className="flex min-w-0 flex-col">
                          <span className="truncate font-medium">
                            {cmd.label}
                          </span>
                          {cmd.subtitle ? (
                            <span className="truncate text-[11px] text-muted-foreground">
                              {cmd.subtitle}
                            </span>
                          ) : null}
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        {cmd.badge ? (
                          <Badge variant="blue" size="sm">
                            {cmd.badge}
                          </Badge>
                        ) : null}
                        {cmd.shortcut ? <Kbd>{cmd.shortcut}</Kbd> : null}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>

        {/* Footer Keyboard Hints */}
        <div className="flex items-center justify-between gap-2 border-t border-border/65 bg-muted/25 px-3 py-1.5 text-[11px] text-muted-foreground">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <Kbd>Enter</Kbd>
              <span>{isFr ? 'Ouvrir' : 'Select'}</span>
            </span>
            {effectiveMode === 'files' ? (
              <span className="inline-flex items-center gap-1">
                <Kbd>Alt+Enter</Kbd>
                <span>{isFr ? 'Citer @Chat' : 'Mention @Chat'}</span>
              </span>
            ) : null}
            <span className="inline-flex items-center gap-1">
              <Kbd>Tab</Kbd>
              <span>
                {effectiveMode === 'files'
                  ? isFr
                    ? 'Commandes'
                    : 'Commands'
                  : isFr
                    ? 'Fichiers'
                    : 'Files'}
              </span>
            </span>
          </div>
          <span className="inline-flex items-center gap-1">
            <Kbd>Esc</Kbd>
            <span>{isFr ? 'Fermer' : 'Close'}</span>
          </span>
        </div>
      </div>
    </div>
  )
}
