import '@xterm/xterm/css/xterm.css'

import { FitAddon } from '@xterm/addon-fit'
import { Terminal } from '@xterm/xterm'
import {
  ChevronDown,
  Eraser,
  FolderOutput,
  MessageSquarePlus,
  Plus,
  RotateCcw,
  Terminal as TerminalIcon,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { dispatchInsertIntoChat } from '@/components/ui/code-block'
import { ResizablePane, ResizeHandle, useResizableSize } from '@/components/ui/resizable'
import { isTauriDesktop } from '@/lib/platform'
import { cn } from '@/lib/utils'

type TerminalTabItem = {
  key: string
  index: number
  initialCwd?: string
  ptyId?: string
  shell?: string
  cwd?: string
  exited?: boolean
  exitCode?: number | null
  error?: string | null
}

type TerminalHandle = {
  clear: () => void
  focus: () => void
  sendText: (text: string) => void
  extractContextSnippet: () => string
}

function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text)
  let binary = ''
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]!)
  }
  return btoa(binary)
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64)
  const out = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i)
  }
  return out
}

function buildXtermTheme(mode: 'dark' | 'light') {
  if (mode === 'light') {
    return {
      background: '#fafafa',
      foreground: '#18181b',
      cursor: '#18181b',
      cursorAccent: '#fafafa',
      selectionBackground: 'rgba(10, 124, 255, 0.2)',
      black: '#18181b',
      red: '#dc2626',
      green: '#16a34a',
      yellow: '#ca8a04',
      blue: '#2563eb',
      magenta: '#9333ea',
      cyan: '#0891b2',
      white: '#e4e4e7',
      brightBlack: '#71717a',
      brightRed: '#ef4444',
      brightGreen: '#22c55e',
      brightYellow: '#eab308',
      brightBlue: '#3b82f6',
      brightMagenta: '#a855f7',
      brightCyan: '#06b6d4',
      brightWhite: '#09090b',
    }
  }
  return {
    background: '#0c0d10',
    foreground: '#e4e4e7',
    cursor: '#e4e4e7',
    cursorAccent: '#0c0d10',
    selectionBackground: 'rgba(56, 189, 248, 0.24)',
    black: '#18181b',
    red: '#f87171',
    green: '#4ade80',
    yellow: '#facc15',
    blue: '#60a5fa',
    magenta: '#c084fc',
    cyan: '#22d3ee',
    white: '#e4e4e7',
    brightBlack: '#71717a',
    brightRed: '#fca5a5',
    brightGreen: '#86efac',
    brightYellow: '#fde047',
    brightBlue: '#93c5fd',
    brightMagenta: '#d8b4fe',
    brightCyan: '#67e8f9',
    brightWhite: '#fafafa',
  }
}

function shellQuotePath(target: string): string {
  return `'${target.replaceAll("'", "'\\''")}'`
}

function TerminalTabViewport({
  tab,
  active,
  theme,
  onRegisterHandle,
  onSessionUpdate,
}: {
  tab: TerminalTabItem
  active: boolean
  theme: 'dark' | 'light'
  onRegisterHandle: (key: string, handle: TerminalHandle | null) => void
  onSessionUpdate: (key: string, patch: Partial<TerminalTabItem>) => void
}) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const termRef = useRef<Terminal | null>(null)
  const fitRef = useRef<FitAddon | null>(null)
  const ptyIdRef = useRef<string | null>(null)
  const ptyBackendRef = useRef<'http' | 'tauri'>('http')
  const inputQueueRef = useRef<string>('')
  const flushingRef = useRef(false)
  const onSessionUpdateRef = useRef(onSessionUpdate)

  useEffect(() => {
    onSessionUpdateRef.current = onSessionUpdate
  }, [onSessionUpdate])

  const flushInputQueue = useCallback(async () => {
    if (flushingRef.current) return
    flushingRef.current = true
    try {
      while (inputQueueRef.current.length > 0 && ptyIdRef.current) {
        const chunk = inputQueueRef.current
        inputQueueRef.current = ''
        const b64 = utf8ToBase64(chunk)
        if (ptyBackendRef.current === 'tauri') {
          const { invoke } = await import('@tauri-apps/api/core')
          await invoke('desktop_pty_write', {
            id: ptyIdRef.current,
            b64,
          }).catch(() => {})
        } else {
          await fetch('/api/auth/terminal/input', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              id: ptyIdRef.current,
              b64,
            }),
          }).catch(() => {})
        }
      }
    } finally {
      flushingRef.current = false
    }
  }, [])

  const enqueueInput = useCallback(
    (data: string) => {
      if (!ptyIdRef.current || !data) return
      inputQueueRef.current += data
      void flushInputQueue()
    },
    [flushInputQueue],
  )

  useEffect(() => {
    const host = containerRef.current
    if (!host) return

    let disposed = false
    let eventSource: EventSource | null = null
    let unlistenTauriPty: (() => void) | null = null

    const term = new Terminal({
      cursorBlink: true,
      cursorStyle: 'bar',
      fontSize: 12.5,
      lineHeight: 1.35,
      fontFamily:
        '"Geist Mono", "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
      scrollback: 5000,
      convertEol: false,
      allowProposedApi: true,
      theme: buildXtermTheme(theme),
    })
    const fitAddon = new FitAddon()
    term.loadAddon(fitAddon)
    term.open(host)

    try {
      fitAddon.fit()
    } catch {
      // Ignore hidden initial fit
    }

    termRef.current = term
    fitRef.current = fitAddon

    onRegisterHandle(tab.key, {
      clear: () => term.clear(),
      focus: () => term.focus(),
      sendText: (text: string) => enqueueInput(text),
      extractContextSnippet: () => {
        if (term.hasSelection()) {
          const selected = term.getSelection().trim()
          if (selected) return selected
        }
        const buf = term.buffer.active
        const total = buf.length
        const collected: string[] = []
        for (let i = total - 1; i >= 0 && collected.length < 35; i -= 1) {
          const line = buf.getLine(i)?.translateToString(true) ?? ''
          if (line.trim() || collected.length > 0) {
            collected.push(line)
          }
        }
        return collected.reverse().join('\n').trim()
      },
    })

    const dataSub = term.onData((data) => {
      enqueueInput(data)
    })

    const sendResize = (cols: number, rows: number) => {
      if (!ptyIdRef.current) return
      if (ptyBackendRef.current === 'tauri') {
        void import('@tauri-apps/api/core')
          .then(({ invoke }) =>
            invoke('desktop_pty_resize', {
              id: ptyIdRef.current,
              cols,
              rows,
            }),
          )
          .catch(() => {})
        return
      }
      void fetch('/api/auth/terminal/resize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: ptyIdRef.current, cols, rows }),
      }).catch(() => {})
    }

    const resizeSub = term.onResize(({ cols, rows }) => {
      sendResize(cols, rows)
    })

    const ro = new ResizeObserver(() => {
      if (disposed || host.clientWidth === 0 || host.clientHeight === 0) return
      try {
        fitAddon.fit()
      } catch {
        // Ignore transient layout error
      }
    })
    ro.observe(host)

    void (async () => {
      try {
        if (isTauriDesktop()) {
          ptyBackendRef.current = 'tauri'
          const [{ invoke }, { listen }] = await Promise.all([
            import('@tauri-apps/api/core'),
            import('@tauri-apps/api/event'),
          ])

          const pendingEvents: Array<{
            id: string
            type: 'data' | 'exit'
            b64?: string
            code?: number
          }> = []
          let targetId: string | null = null

          const handleNativePtyEvent = (payload: {
            id: string
            type: 'data' | 'exit'
            b64?: string
            code?: number
          }) => {
            if (disposed || payload.id !== targetId) return
            if (payload.type === 'data' && payload.b64) {
              term.write(base64ToBytes(payload.b64))
            } else if (payload.type === 'exit') {
              const code = typeof payload.code === 'number' ? payload.code : 0
              term.writeln(
                `\r\n\x1b[90m[process exited with code ${String(code)}]\x1b[0m`,
              )
              onSessionUpdateRef.current(tab.key, {
                exited: true,
                exitCode: code,
              })
            }
          }

          const stopListen = await listen<{
            id: string
            type: 'data' | 'exit'
            b64?: string
            code?: number
          }>('desktop-pty-event', (evt) => {
            if (!targetId) {
              pendingEvents.push(evt.payload)
              return
            }
            handleNativePtyEvent(evt.payload)
          })

          if (disposed) {
            stopListen()
            return
          }
          unlistenTauriPty = stopListen

          const created = await invoke<{
            id: string
            cwd: string
            shell: string
          }>('desktop_pty_open', {
            cwd: tab.initialCwd || null,
            cols: term.cols || 100,
            rows: term.rows || 24,
          })

          if (disposed) {
            stopListen()
            void invoke('desktop_pty_close', { id: created.id }).catch(() => {})
            return
          }

          targetId = created.id
          ptyIdRef.current = created.id
          onSessionUpdateRef.current(tab.key, {
            ptyId: created.id,
            cwd: created.cwd,
            shell: created.shell,
            error: null,
          })
          for (const buffered of pendingEvents.splice(0)) {
            handleNativePtyEvent(buffered)
          }

          requestAnimationFrame(() => {
            if (disposed) return
            try {
              fitAddon.fit()
              sendResize(term.cols, term.rows)
            } catch {
              // Ignore fit error
            }
          })
          return
        }

        ptyBackendRef.current = 'http'
        const res = await fetch('/api/auth/terminal', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            cwd: tab.initialCwd,
            cols: term.cols || 100,
            rows: term.rows || 24,
          }),
        })
        if (!res.ok) {
          const detail = await res.text().catch(() => '')
          throw new Error(detail || `HTTP ${String(res.status)}`)
        }
        const created = (await res.json()) as {
          id: string
          cwd: string
          shell: string
        }
        if (disposed) {
          void fetch(`/api/auth/terminal?id=${encodeURIComponent(created.id)}`, {
            method: 'DELETE',
          }).catch(() => {})
          return
        }
        ptyIdRef.current = created.id
        onSessionUpdateRef.current(tab.key, {
          ptyId: created.id,
          cwd: created.cwd,
          shell: created.shell,
          error: null,
        })

        eventSource = new EventSource(
          `/api/auth/terminal/stream?id=${encodeURIComponent(created.id)}`,
        )
        eventSource.onmessage = (msg) => {
          if (disposed) return
          try {
            const payload = JSON.parse(msg.data) as {
              type: 'data' | 'exit'
              b64?: string
              code?: number
            }
            if (payload.type === 'data' && payload.b64) {
              term.write(base64ToBytes(payload.b64))
            } else if (payload.type === 'exit') {
              const code = typeof payload.code === 'number' ? payload.code : 0
              term.writeln(
                `\r\n\x1b[90m[process exited with code ${String(code)}]\x1b[0m`,
              )
              onSessionUpdateRef.current(tab.key, {
                exited: true,
                exitCode: code,
              })
              eventSource?.close()
            }
          } catch {
            // Ignore malformed chunk
          }
        }

        eventSource.onerror = () => {
          if (disposed) return
          void fetch(`/api/auth/terminal/status?id=${encodeURIComponent(created.id)}`)
            .then(async (statusRes) => {
              if (disposed) return
              if (statusRes.status === 404) {
                eventSource?.close()
                term.writeln(
                  '\r\n\x1b[90m[terminal session disconnected — click Restart to open a fresh shell]\x1b[0m',
                )
                onSessionUpdateRef.current(tab.key, {
                  exited: true,
                  exitCode: 1,
                })
                return
              }
              if (statusRes.ok) {
                const info = (await statusRes.json()) as {
                  active?: boolean
                  exitCode?: number | null
                }
                if (info.active === false) {
                  eventSource?.close()
                  onSessionUpdateRef.current(tab.key, {
                    exited: true,
                    exitCode: typeof info.exitCode === 'number' ? info.exitCode : 0,
                  })
                }
              }
            })
            .catch(() => {
              // Broker temporarily unreachable; let EventSource retry automatically
            })
        }

        requestAnimationFrame(() => {
          if (disposed) return
          try {
            fitAddon.fit()
            sendResize(term.cols, term.rows)
          } catch {
            // Ignore fit error
          }
        })
      } catch (err) {
        if (disposed) return
        const message =
          err instanceof Error ? err.message : 'Unable to start local PTY'
        term.writeln(`\x1b[31mFailed to launch local PTY: ${message}\x1b[0m`)
        onSessionUpdateRef.current(tab.key, { error: message })
      }
    })()

    return () => {
      disposed = true
      onRegisterHandle(tab.key, null)
      ro.disconnect()
      dataSub.dispose()
      resizeSub.dispose()
      eventSource?.close()
      unlistenTauriPty?.()
      unlistenTauriPty = null
      const activePtyId = ptyIdRef.current
      const activeBackend = ptyBackendRef.current
      ptyIdRef.current = null
      if (activePtyId) {
        if (activeBackend === 'tauri') {
          void import('@tauri-apps/api/core')
            .then(({ invoke }) => invoke('desktop_pty_close', { id: activePtyId }))
            .catch(() => {})
        } else {
          void fetch(`/api/auth/terminal?id=${encodeURIComponent(activePtyId)}`, {
            method: 'DELETE',
          }).catch(() => {})
        }
      }
      term.dispose()
      termRef.current = null
      fitRef.current = null
    }
    // Mount once per tab key; theme and active visibility handled by separate effects.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab.key])

  useEffect(() => {
    if (termRef.current) {
      termRef.current.options.theme = buildXtermTheme(theme)
    }
  }, [theme])

  useEffect(() => {
    if (!active) return
    const raf = requestAnimationFrame(() => {
      try {
        fitRef.current?.fit()
        termRef.current?.focus()
      } catch {
        // Ignore transient fit failure
      }
    })
    return () => cancelAnimationFrame(raf)
  }, [active])

  return (
    <div
      ref={containerRef}
      className={cn(
        'h-full w-full overflow-hidden px-2 py-1',
        !active && 'hidden',
      )}
    />
  )
}

export function StudioTerminalDrawer({
  open,
  onClose,
  workdir,
  theme,
  locale,
}: {
  open: boolean
  onClose: () => void
  workdir?: string
  theme: 'dark' | 'light'
  locale?: string
}) {
  const isFr = locale?.startsWith('fr') ?? false
  const drawerPane = useResizableSize({
    defaultSize: 236,
    min: 132,
    max: 540,
    storageKey: 'tidecode.layout.terminalHeight',
  })

  const nextCounterRef = useRef(1)
  const handlesRef = useRef<Record<string, TerminalHandle | null>>({})
  const [tabs, setTabs] = useState<TerminalTabItem[]>([])
  const [activeKey, setActiveKey] = useState<string | null>(null)

  const createNewTab = useCallback(
    (cwdOverride?: string) => {
      const idx = nextCounterRef.current
      nextCounterRef.current += 1
      const key = `term-${String(idx)}-${String(Date.now())}`
      const item: TerminalTabItem = {
        key,
        index: idx,
        initialCwd: cwdOverride ?? workdir,
      }
      setTabs((prev) => [...prev, item])
      setActiveKey(key)
    },
    [workdir],
  )

  if (open && tabs.length === 0) {
    const idx = nextCounterRef.current
    nextCounterRef.current += 1
    const key = `term-${String(idx)}`
    setTabs([{ key, index: idx, initialCwd: workdir }])
    setActiveKey(key)
  }

  const effectiveActiveKey = useMemo(() => {
    if (activeKey && tabs.some((t) => t.key === activeKey)) return activeKey
    return tabs.at(-1)?.key ?? null
  }, [activeKey, tabs])

  const activeTab = useMemo(
    () => tabs.find((t) => t.key === effectiveActiveKey) ?? null,
    [effectiveActiveKey, tabs],
  )

  const registerHandle = useCallback(
    (key: string, handle: TerminalHandle | null) => {
      if (handle) {
        handlesRef.current[key] = handle
      } else {
        delete handlesRef.current[key]
      }
    },
    [],
  )

  const updateTabSession = useCallback(
    (key: string, patch: Partial<TerminalTabItem>) => {
      setTabs((prev) =>
        prev.map((item) => (item.key === key ? { ...item, ...patch } : item)),
      )
    },
    [],
  )

  const closeTab = (key: string) => {
    setTabs((prev) => {
      const remaining = prev.filter((item) => item.key !== key)
      if (remaining.length === 0) {
        onClose()
      } else if (effectiveActiveKey === key) {
        setActiveKey(remaining.at(-1)?.key ?? null)
      }
      return remaining
    })
  }

  const restartActiveTab = () => {
    if (!activeTab) return
    const targetCwd = workdir || activeTab.cwd || activeTab.initialCwd
    const idx = activeTab.index
    const replacementKey = `term-${String(idx)}-${String(Date.now())}`
    setTabs((prev) =>
      prev.map((item) =>
        item.key === activeTab.key
          ? {
              key: replacementKey,
              index: idx,
              initialCwd: targetCwd,
            }
          : item,
      ),
    )
    setActiveKey(replacementKey)
  }

  const handleSendToChat = () => {
    if (!effectiveActiveKey) return
    const handle = handlesRef.current[effectiveActiveKey]
    const snippet = handle?.extractContextSnippet() ?? ''
    if (!snippet) return
    dispatchInsertIntoChat(`\n\`\`\`sh\n${snippet}\n\`\`\`\n`)
  }

  const handleCdToWorkdir = () => {
    if (!effectiveActiveKey || !workdir) return
    const handle = handlesRef.current[effectiveActiveKey]
    handle?.sendText(`cd ${shellQuotePath(workdir)}\r`)
    handle?.focus()
    updateTabSession(effectiveActiveKey, { cwd: workdir })
  }

  if (!open) return null

  const showCdSync =
    Boolean(workdir) &&
    Boolean(activeTab?.cwd) &&
    activeTab?.cwd !== workdir &&
    !activeTab?.exited

  return (
    <div
      data-slot="studio-terminal-drawer"
      className="flex shrink-0 flex-col border-t border-border/75 bg-card"
    >
      <ResizeHandle
        orientation="vertical"
        invert
        label="Resize integrated terminal"
        value={drawerPane.size}
        min={drawerPane.min}
        max={drawerPane.max}
        onResizeDelta={drawerPane.adjustBy}
        onReset={drawerPane.reset}
      />

      <ResizablePane
        size={drawerPane.size}
        orientation="vertical"
        className="flex flex-col overflow-hidden"
      >
        {/* Terminal Header & Multi-Tab Strip */}
        <div className="flex h-8.5 shrink-0 items-center justify-between gap-2 border-b border-border/65 bg-muted/30 px-2">
          <div className="flex min-w-0 items-center gap-1 overflow-x-auto">
            {tabs.map((tab) => {
              const isCurrent = tab.key === effectiveActiveKey
              const shellLabel = tab.shell || 'shell'
              return (
                <div
                  key={tab.key}
                  className="inline-flex shrink-0 items-center gap-0.5"
                >
                  <Button
                    variant={isCurrent ? 'secondary' : 'ghost'}
                    size="xs"
                    onClick={() => setActiveKey(tab.key)}
                    title={tab.cwd ? `${shellLabel} — ${tab.cwd}` : shellLabel}
                  >
                    <TerminalIcon aria-hidden />
                    <span>{`${shellLabel} ${String(tab.index)}`}</span>
                    {tab.exited ? (
                      <Badge variant="secondary" size="sm">
                        {String(tab.exitCode ?? 0)}
                      </Badge>
                    ) : null}
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    aria-label={`Close terminal ${String(tab.index)}`}
                    onClick={() => closeTab(tab.key)}
                  >
                    <X aria-hidden />
                  </Button>
                </div>
              )
            })}

            <Button
              variant="ghost"
              size="icon-xs"
              onClick={() => createNewTab(workdir)}
              aria-label={isFr ? 'Nouveau terminal' : 'New terminal'}
              title={isFr ? 'Nouveau terminal' : 'New terminal'}
            >
              <Plus aria-hidden />
            </Button>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            {activeTab?.cwd ? (
              <span className="hidden max-w-44 truncate font-mono text-[11px] text-muted-foreground md:inline">
                {activeTab.cwd.replace(/\/+$/, '').split('/').at(-1) || activeTab.cwd}
              </span>
            ) : null}

            {showCdSync ? (
              <Button
                variant="ghost"
                size="xs"
                onClick={handleCdToWorkdir}
                title={
                  isFr
                    ? `Aller dans ${workdir ?? ''}`
                    : `cd into ${workdir ?? ''}`
                }
              >
                <FolderOutput aria-hidden />
                <span>cd</span>
              </Button>
            ) : null}

            {activeTab?.exited ? (
              <Button
                variant="secondary"
                size="xs"
                onClick={restartActiveTab}
              >
                <RotateCcw aria-hidden />
                <span>{isFr ? 'Relancer' : 'Restart'}</span>
              </Button>
            ) : null}

            <Button
              variant="ghost"
              size="xs"
              onClick={handleSendToChat}
              title={
                isFr
                  ? 'Envoyer la sélection ou les dernières lignes au chat'
                  : 'Send selection or recent output to chat'
              }
            >
              <MessageSquarePlus aria-hidden />
              <span className="hidden sm:inline">
                {isFr ? 'Vers Chat' : 'To Chat'}
              </span>
            </Button>

            <Button
              variant="ghost"
              size="icon-xs"
              onClick={() => {
                if (effectiveActiveKey) {
                  handlesRef.current[effectiveActiveKey]?.clear()
                  handlesRef.current[effectiveActiveKey]?.focus()
                }
              }}
              aria-label={isFr ? 'Effacer le terminal' : 'Clear terminal'}
              title={isFr ? 'Effacer' : 'Clear'}
            >
              <Eraser aria-hidden />
            </Button>

            <Button
              variant="ghost"
              size="icon-xs"
              onClick={onClose}
              aria-label={isFr ? 'Masquer le terminal (Ctrl+`)' : 'Hide terminal (Ctrl+`)'}
              title={isFr ? 'Masquer (Ctrl+`)' : 'Hide (Ctrl+`)'}
            >
              <ChevronDown aria-hidden />
            </Button>
          </div>
        </div>

        {/* Active + Background Terminal Viewports */}
        <div
          className={cn(
            'min-h-0 flex-1 overflow-hidden',
            theme === 'light' ? 'bg-[#fafafa]' : 'bg-[#0c0d10]',
          )}
        >
          {tabs.map((tab) => (
            <TerminalTabViewport
              key={tab.key}
              tab={tab}
              active={tab.key === effectiveActiveKey}
              theme={theme}
              onRegisterHandle={registerHandle}
              onSessionUpdate={updateTabSession}
            />
          ))}
        </div>
      </ResizablePane>
    </div>
  )
}

export default StudioTerminalDrawer
