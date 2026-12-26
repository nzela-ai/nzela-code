'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  CheckCircle2,
  ExternalLink,
  KeyRound,
  Plug,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  Terminal,
  Trash2,
  Wrench,
} from 'lucide-react'

import { useTideRuntime } from '@/components/tidert/tide-provider'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ConnectorCard, type ConnectorItem } from '@/components/ui/connector-card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { PasswordInput } from '@/components/ui/password-input'
import {
  Popover,
  PopoverContent,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from '@/components/ui/popover'
import { SlidingTabs } from '@/components/ui/sliding-tabs'
import { Textarea } from '@/components/ui/textarea'
import {
  deleteManagedMcpServer,
  fetchAgentMcpToolsByServer,
  fetchLocalGithubCliStatus,
  fetchLocalGithubCliToken,
  installOrUpdateManagedMcpServer,
  launchMcpOAuthInBrowser,
  listManagedMcpServers,
  type LocalGithubCliStatus,
  type ManagedMcpServer,
  MCP_CATALOG_PRESETS,
  type McpCatalogCategory,
  type McpCatalogPreset,
  type McpProbeResult,
  parseMcpJsonServers,
  probeMcpDraft,
  sanitizeMcpServerId,
  testManagedMcpServer,
} from '@/lib/mcp-client'
import { loadInitialConnection } from '@/lib/platform'
import type { TideRuntimeStore } from '@/lib/tidert/client'
import type { TideApprovalRecord, TideConnectorRecord } from '@/lib/tidert/types'
import { cn } from '@/lib/utils'

function toConnectorItem(rec: TideConnectorRecord): ConnectorItem {
  return {
    id: rec.id,
    provider: rec.provider,
    mode: rec.mode,
    required: rec.required,
    status: rec.status,
  }
}

function readDaemonAuth(): { baseUrl: string; token: string; agent: string } {
  const conn = loadInitialConnection()
  return {
    baseUrl: conn.baseUrl || 'http://127.0.0.1:18920/v1',
    token: conn.token || '',
    agent: conn.agent || 'tidecode',
  }
}

function useConnectorsController(store?: TideRuntimeStore) {
  const {
    state,
    loadConnectors,
    connectConnector,
    disconnectConnector,
  } = useTideRuntime(store)

  const [managedServers, setManagedServers] = useState<ManagedMcpServer[]>([])
  const [ghCliStatus, setGhCliStatus] = useState<LocalGithubCliStatus>({ available: false })
  const [loading, setLoading] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [probes, setProbes] = useState<Record<string, McpProbeResult>>({})
  const pendingOAuthRef = useRef<{ id: string; native: boolean } | null>(null)
  const pollTimerRef = useRef<number | null>(null)

  const clearPoll = useCallback(() => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current)
      pollTimerRef.current = null
    }
  }, [])

  const syncDiscoveredAgentTools = useCallback(async (onlyId?: string) => {
    const { baseUrl, token, agent } = readDaemonAuth()
    if (!token) return null
    try {
      const byServer = await fetchAgentMcpToolsByServer(
        baseUrl,
        token,
        state.agent || agent,
      )
      if (onlyId) {
        const hit = byServer[onlyId]
        if (hit) {
          setProbes((prev) => ({ ...prev, [onlyId]: hit }))
          return hit
        }
        return null
      }
      setProbes((prev) => ({ ...prev, ...byServer }))
      return null
    } catch {
      return null
    }
  }, [state.agent])

  const refresh = useCallback(async () => {
    const { baseUrl, token } = readDaemonAuth()
    setLoading(true)
    try {
      const [, managed, ghCli] = await Promise.all([
        loadConnectors().catch(() => []),
        token ? listManagedMcpServers(baseUrl, token).catch(() => []) : Promise.resolve([]),
        token
          ? fetchLocalGithubCliStatus(token).catch(() => ({ available: false }))
          : Promise.resolve({ available: false }),
      ])
      setManagedServers(managed)
      setGhCliStatus(ghCli)
    } finally {
      setLoading(false)
    }
  }, [loadConnectors])

  const runManagedTest = useCallback(
    async (serverId: string, quiet = false) => {
      const { baseUrl, token } = readDaemonAuth()
      if (!quiet) {
        setBusyId(serverId)
        setError(null)
      }
      try {
        const res = await testManagedMcpServer(baseUrl, token, serverId)
        setProbes((prev) => ({ ...prev, [serverId]: res }))
        if (
          res.ok &&
          pendingOAuthRef.current?.id === serverId &&
          !pendingOAuthRef.current.native
        ) {
          pendingOAuthRef.current = null
          clearPoll()
        }
        return res
      } catch (err) {
        if (!quiet) {
          setError(err instanceof Error ? err.message : 'Connection test failed')
        }
        return null
      } finally {
        if (!quiet) setBusyId(null)
      }
    },
    [clearPoll],
  )

  const runNativeTest = useCallback(
    async (connectorId: string, quiet = false) => {
      if (!quiet) {
        setBusyId(connectorId)
        setError(null)
      }
      try {
        const list = await loadConnectors()
        const rec = list.find((c) => c.id === connectorId)
        const hit = await syncDiscoveredAgentTools(connectorId)
        if (hit?.ok) {
          return hit
        }
        if (rec?.status === 'connected') {
          const fallback: McpProbeResult = {
            ok: true,
            tool_count: 0,
            tool_names: [],
          }
          setProbes((prev) => ({ ...prev, [connectorId]: fallback }))
          return fallback
        }
        const disconnectedRes: McpProbeResult = {
          ok: false,
          tool_count: 0,
          tool_names: [],
          error: 'Connector is not authorized yet.',
        }
        if (!quiet) {
          setProbes((prev) => ({ ...prev, [connectorId]: disconnectedRes }))
        }
        return disconnectedRes
      } catch (err) {
        if (!quiet) {
          setError(err instanceof Error ? err.message : 'Verification failed')
        }
        return null
      } finally {
        if (!quiet) setBusyId(null)
      }
    },
    [loadConnectors, syncDiscoveredAgentTools],
  )

  useEffect(() => {
    void refresh()
    return () => clearPoll()
  }, [clearPoll, refresh, state.agent])

  const connectedSignature = useMemo(
    () =>
      state.connectors
        .filter((c) => c.status === 'connected')
        .map((c) => c.id)
        .sort()
        .join(','),
    [state.connectors],
  )

  useEffect(() => {
    if (connectedSignature) {
      void syncDiscoveredAgentTools()
    }
  }, [connectedSignature, syncDiscoveredAgentTools])

  useEffect(() => {
    const onFocus = () => {
      void refresh()
      const pending = pendingOAuthRef.current
      if (!pending) return
      if (pending.native) {
        void loadConnectors().then((list) => {
          const nowConnected = list.some(
            (c) => c.id === pending.id && c.status === 'connected',
          )
          if (nowConnected) {
            pendingOAuthRef.current = null
            clearPoll()
            void syncDiscoveredAgentTools(pending.id)
          }
        })
      } else {
        void runManagedTest(pending.id, true)
      }
    }
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [clearPoll, loadConnectors, refresh, runManagedTest, syncDiscoveredAgentTools])

  const connectPresetOAuth = useCallback(
    async (preset: McpCatalogPreset) => {
      setBusyId(preset.id)
      setError(null)
      try {
        const { baseUrl, token } = readDaemonAuth()
        if (preset.nativeConnector) {
          const launched = await launchMcpOAuthInBrowser({
            kind: 'native',
            targetId: preset.id,
            agentId: state.agent || 'tidecode',
            v1BaseUrl: baseUrl,
            token,
          })
          if (launched.opened) {
            pendingOAuthRef.current = { id: preset.id, native: true }
            clearPoll()
            let attempts = 0
            pollTimerRef.current = window.setInterval(() => {
              attempts += 1
              if (
                attempts > 36 ||
                pendingOAuthRef.current?.id !== preset.id
              ) {
                clearPoll()
                return
              }
              void loadConnectors().then((list) => {
                const nowConnected = list.some(
                  (c) => c.id === preset.id && c.status === 'connected',
                )
                if (nowConnected) {
                  pendingOAuthRef.current = null
                  clearPoll()
                  void syncDiscoveredAgentTools(preset.id)
                }
              })
            }, 2000)
          } else {
            await loadConnectors()
            await syncDiscoveredAgentTools(preset.id)
          }
          return
        }

        if (!preset.url) return
        await installOrUpdateManagedMcpServer(baseUrl, token, {
          server_id: preset.id,
          display_name: preset.name,
          transport: preset.transport,
          url: preset.url,
          auth_type: 'oauth2',
        })
        await refresh()
        await launchMcpOAuthInBrowser({
          kind: 'managed',
          targetId: preset.id,
          v1BaseUrl: baseUrl,
          token,
        })
        pendingOAuthRef.current = { id: preset.id, native: false }
        clearPoll()
        let attempts = 0
        pollTimerRef.current = window.setInterval(() => {
          attempts += 1
          if (attempts > 30 || pendingOAuthRef.current?.id !== preset.id) {
            clearPoll()
            return
          }
          void runManagedTest(preset.id, true)
        }, 2500)
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to start OAuth flow')
      } finally {
        setBusyId(null)
      }
    },
    [
      clearPoll,
      loadConnectors,
      refresh,
      runManagedTest,
      state.agent,
      syncDiscoveredAgentTools,
    ],
  )

  const connectExistingManagedOAuth = useCallback(
    async (serverId: string) => {
      const { baseUrl, token } = readDaemonAuth()
      setBusyId(serverId)
      setError(null)
      try {
        await launchMcpOAuthInBrowser({
          kind: 'managed',
          targetId: serverId,
          v1BaseUrl: baseUrl,
          token,
        })
        pendingOAuthRef.current = { id: serverId, native: false }
        clearPoll()
        let attempts = 0
        pollTimerRef.current = window.setInterval(() => {
          attempts += 1
          if (attempts > 30 || pendingOAuthRef.current?.id !== serverId) {
            clearPoll()
            return
          }
          void runManagedTest(serverId, true)
        }, 2500)
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to start OAuth flow')
      } finally {
        setBusyId(null)
      }
    },
    [clearPoll, runManagedTest],
  )

  const connectPresetDirect = useCallback(
    async (preset: McpCatalogPreset, secretValue?: string) => {
      setBusyId(preset.id)
      setError(null)
      try {
        const trimmed = (secretValue || '').trim()

        if (preset.nativeConnector) {
          const rawToken = trimmed.replace(/^bearer\s+/i, '').trim()
          if (!rawToken) return
          const { baseUrl, token } = readDaemonAuth()
          if (preset.url) {
            const probe = await probeMcpDraft(baseUrl, token, {
              transport: preset.transport,
              url: preset.url,
              headers: { Authorization: `Bearer ${rawToken}` },
            })
            if (probe.ok) {
              setProbes((prev) => ({ ...prev, [preset.id]: probe }))
            } else if (preset.id === 'github') {
              await installOrUpdateManagedMcpServer(baseUrl, token, {
                server_id: 'github_local',
                display_name: 'GitHub MCP',
                transport: 'stdio',
                command: 'npx',
                args: ['-y', '@modelcontextprotocol/server-github'],
                secrets: { GITHUB_PERSONAL_ACCESS_TOKEN: rawToken },
                auth_type: '',
              }).catch(() => null)
            } else {
              setProbes((prev) => ({ ...prev, [preset.id]: probe }))
              setError(probe.error || 'Token rejected by remote MCP server')
              return
            }
          }
          await connectConnector(preset.id, { access_token: rawToken })
          await refresh()
          await syncDiscoveredAgentTools(preset.id)
          return
        }

        const { baseUrl, token } = readDaemonAuth()
        let args = preset.args ? [...preset.args] : undefined
        let secrets: Record<string, string> | undefined

        if (trimmed && preset.secretMode === 'bearer_header') {
          const authVal = /^bearer\s+/i.test(trimmed) ? trimmed : `Bearer ${trimmed}`
          secrets = { [preset.secretKey || 'Authorization']: authVal }
        } else if (trimmed && preset.secretMode === 'env_var' && preset.secretKey) {
          secrets = { [preset.secretKey]: trimmed }
        } else if (trimmed && preset.secretMode === 'arg_append') {
          args = [...(args || []), trimmed]
        }

        await installOrUpdateManagedMcpServer(baseUrl, token, {
          server_id: preset.id,
          display_name: preset.name,
          transport: preset.transport,
          url: preset.url,
          command: preset.command,
          args,
          secrets,
          auth_type: '',
        })
        await refresh()
        await runManagedTest(preset.id, false)
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to install connector')
      } finally {
        setBusyId(null)
      }
    },
    [
      connectConnector,
      loadConnectors,
      refresh,
      runManagedTest,
      syncDiscoveredAgentTools,
    ],
  )

  const connectGithubFromLocalCli = useCallback(async () => {
    const githubPreset = MCP_CATALOG_PRESETS.find((p) => p.id === 'github')
    if (!githubPreset) return
    setBusyId('github')
    setError(null)
    try {
      const { token } = readDaemonAuth()
      const cli = await fetchLocalGithubCliToken(token)
      await connectPresetDirect(githubPreset, cli.token)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to connect local GitHub CLI')
    } finally {
      setBusyId(null)
    }
  }, [connectPresetDirect])

  const disconnectNative = useCallback(
    async (connectorId: string) => {
      setBusyId(connectorId)
      setError(null)
      try {
        await disconnectConnector(connectorId)
        if (connectorId === 'github') {
          const { baseUrl, token } = readDaemonAuth()
          await deleteManagedMcpServer(baseUrl, token, 'github_local').catch(() => {})
        }
        setProbes((prev) => {
          const next = { ...prev }
          delete next[connectorId]
          return next
        })
        await refresh()
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to disconnect')
      } finally {
        setBusyId(null)
      }
    },
    [disconnectConnector, refresh],
  )

  const removeManagedServer = useCallback(
    async (serverId: string) => {
      const { baseUrl, token } = readDaemonAuth()
      setBusyId(serverId)
      setError(null)
      try {
        await deleteManagedMcpServer(baseUrl, token, serverId)
        setProbes((prev) => {
          const next = { ...prev }
          delete next[serverId]
          return next
        })
        await refresh()
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to remove server')
      } finally {
        setBusyId(null)
      }
    },
    [refresh],
  )

  const nativeById = useMemo(() => {
    const map = new Map<string, TideConnectorRecord>()
    for (const c of state.connectors) map.set(c.id, c)
    return map
  }, [state.connectors])

  const managedById = useMemo(() => {
    const map = new Map<string, ManagedMcpServer>()
    for (const s of managedServers) map.set(s.server_id, s)
    return map
  }, [managedServers])

  const activeItems = useMemo(() => {
    const out: Array<{
      id: string
      name: string
      native: boolean
      transportLabel: string
      endpointLabel: string
      supportsOAuth: boolean
    }> = []

    for (const rec of state.connectors) {
      if (rec.status !== 'connected') continue
      const preset = MCP_CATALOG_PRESETS.find((p) => p.id === rec.id)
      out.push({
        id: rec.id,
        name: preset?.name || rec.id,
        native: true,
        transportLabel: 'HTTP MCP',
        endpointLabel: preset?.url || rec.provider || rec.id,
        supportsOAuth: rec.mode === 'oauth2',
      })
    }

    for (const srv of managedServers) {
      if (out.some((x) => x.id === srv.server_id)) continue
      out.push({
        id: srv.server_id,
        name: srv.display_name || srv.server_id,
        native: false,
        transportLabel: srv.transport === 'stdio' ? 'stdio' : 'HTTP MCP',
        endpointLabel:
          srv.url || `${srv.command ?? ''} ${(srv.args ?? []).join(' ')}`.trim(),
        supportsOAuth: srv.auth_type === 'oauth2',
      })
    }

    return out
  }, [managedServers, state.connectors])

  return {
    activeItems,
    nativeById,
    managedById,
    managedServers,
    ghCliStatus,
    loading,
    busyId,
    error,
    setError,
    probes,
    refresh,
    runNativeTest,
    runManagedTest,
    connectPresetOAuth,
    connectExistingManagedOAuth,
    connectPresetDirect,
    connectGithubFromLocalCli,
    disconnectNative,
    removeManagedServer,
  }
}

export function TideConnectorsPanel({
  store,
  locale,
  className,
}: {
  store?: TideRuntimeStore
  locale?: string
  className?: string
}) {
  const isFr = locale?.startsWith('fr') ?? true
  const ctrl = useConnectorsController(store)
  const [viewTab, setViewTab] = useState<'catalog' | 'custom' | 'import'>('catalog')
  const [categoryFilter, setCategoryFilter] = useState<'all' | McpCatalogCategory>('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [expandedKeyId, setExpandedKeyId] = useState<string | null>(null)
  const [secretDrafts, setSecretDrafts] = useState<Record<string, string>>({})

  // Custom MCP draft state
  const [customName, setCustomName] = useState('')
  const [customTransport, setCustomTransport] = useState<'streamable_http' | 'sse' | 'stdio'>(
    'streamable_http',
  )
  const [customUrl, setCustomUrl] = useState('')
  const [customUseOAuth, setCustomUseOAuth] = useState(false)
  const [customBearer, setCustomBearer] = useState('')
  const [customCommand, setCustomCommand] = useState('npx')
  const [customArgs, setCustomArgs] = useState('')
  const [customEnvLines, setCustomEnvLines] = useState('')
  const [customProbe, setCustomProbe] = useState<McpProbeResult | null>(null)
  const [probingCustom, setProbingCustom] = useState(false)

  // JSON import state
  const [importJsonText, setImportJsonText] = useState('')
  const [importNotice, setImportNotice] = useState<string | null>(null)

  const parseEnvBlock = (raw: string): Record<string, string> => {
    const out: Record<string, string> = {}
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim()
      if (!trimmed || trimmed.startsWith('#')) continue
      const eq = trimmed.indexOf('=')
      if (eq > 0) {
        out[trimmed.slice(0, eq).trim()] = trimmed.slice(eq + 1).trim()
      }
    }
    return out
  }

  const handleProbeCustom = async () => {
    const { baseUrl, token } = readDaemonAuth()
    setProbingCustom(true)
    ctrl.setError(null)
    setCustomProbe(null)
    try {
      const isHttp = customTransport !== 'stdio'
      const headers =
        isHttp && customBearer.trim()
          ? {
              Authorization: /^bearer\s+/i.test(customBearer.trim())
                ? customBearer.trim()
                : `Bearer ${customBearer.trim()}`,
            }
          : undefined
      const args = !isHttp
        ? customArgs
            .trim()
            .split(/\s+/)
            .filter(Boolean)
        : undefined
      const res = await probeMcpDraft(baseUrl, token, {
        transport: customTransport,
        url: isHttp ? customUrl.trim() : undefined,
        headers,
        command: !isHttp ? customCommand.trim() : undefined,
        args,
        env: !isHttp ? parseEnvBlock(customEnvLines) : undefined,
      })
      setCustomProbe(res)
    } catch (err) {
      ctrl.setError(err instanceof Error ? err.message : 'Probe failed')
    } finally {
      setProbingCustom(false)
    }
  }

  const handleSaveCustom = async () => {
    const id = sanitizeMcpServerId(customName)
    if (!id) {
      ctrl.setError(
        isFr
          ? 'Donnez un identifiant au serveur MCP (ex. linear, custom).'
          : 'Server name is required.',
      )
      return
    }
    const isHttp = customTransport !== 'stdio'
    if (isHttp && !customUrl.trim()) {
      ctrl.setError(isFr ? 'URL du serveur MCP requise.' : 'MCP server URL is required.')
      return
    }
    if (!isHttp && !customCommand.trim()) {
      ctrl.setError(
        isFr ? 'Commande stdio requise (ex. npx, uvx).' : 'Stdio command is required.',
      )
      return
    }

    const matchingNative = MCP_CATALOG_PRESETS.find((p) => p.id === id && p.nativeConnector)
    if (matchingNative && isHttp) {
      if (customUseOAuth && matchingNative.supportsOAuth) {
        await ctrl.connectPresetOAuth(matchingNative)
      } else if (customBearer.trim()) {
        await ctrl.connectPresetDirect(matchingNative, customBearer.trim())
      }
      setCustomName('')
      setCustomUrl('')
      setCustomBearer('')
      setCustomProbe(null)
      setViewTab('catalog')
      return
    }

    const { baseUrl, token } = readDaemonAuth()
    ctrl.setError(null)
    try {
      const secrets =
        isHttp && !customUseOAuth && customBearer.trim()
          ? {
              Authorization: /^bearer\s+/i.test(customBearer.trim())
                ? customBearer.trim()
                : `Bearer ${customBearer.trim()}`,
            }
          : !isHttp
            ? parseEnvBlock(customEnvLines)
            : undefined

      await installOrUpdateManagedMcpServer(baseUrl, token, {
        server_id: id,
        display_name: customName.trim() || id,
        transport: customTransport,
        url: isHttp ? customUrl.trim() : undefined,
        command: !isHttp ? customCommand.trim() : undefined,
        args: !isHttp ? customArgs.trim().split(/\s+/).filter(Boolean) : undefined,
        secrets,
        auth_type: isHttp && customUseOAuth ? 'oauth2' : '',
      })
      await ctrl.refresh()
      if (isHttp && customUseOAuth) {
        await ctrl.connectExistingManagedOAuth(id)
      } else {
        await ctrl.runManagedTest(id)
      }
      setCustomName('')
      setCustomUrl('')
      setCustomBearer('')
      setCustomArgs('')
      setCustomEnvLines('')
      setCustomProbe(null)
      setViewTab('catalog')
    } catch (err) {
      ctrl.setError(err instanceof Error ? err.message : 'Unable to save MCP server')
    }
  }

  const handleImportJson = async () => {
    const { baseUrl, token } = readDaemonAuth()
    ctrl.setError(null)
    setImportNotice(null)
    try {
      const items = parseMcpJsonServers(importJsonText)
      if (items.length === 0) {
        ctrl.setError(
          isFr
            ? 'Aucun serveur MCP trouvé dans ce JSON (attendu : { "mcpServers": { ... } }).'
            : 'No MCP servers found in JSON (expected { "mcpServers": { ... } }).',
        )
        return
      }
      for (const item of items) {
        const nativePreset = MCP_CATALOG_PRESETS.find(
          (p) => p.id === item.server_id && p.nativeConnector,
        )
        const authHeader =
          item.secrets?.Authorization || item.secrets?.authorization || ''
        if (nativePreset && authHeader) {
          await ctrl.connectPresetDirect(nativePreset, authHeader)
        } else {
          await installOrUpdateManagedMcpServer(baseUrl, token, item)
        }
      }
      await ctrl.refresh()
      setImportJsonText('')
      setImportNotice(
        isFr
          ? `${String(items.length)} serveur(s) MCP importé(s) avec succès.`
          : `Imported ${String(items.length)} MCP server(s).`,
      )
    } catch (err) {
      ctrl.setError(
        err instanceof Error
          ? err.message
          : isFr
            ? 'JSON invalide.'
            : 'Invalid JSON configuration.',
      )
    }
  }

  return (
    <div className={cn('flex flex-col gap-3.5', className)}>
      {ctrl.activeItems.length > 0 ? (
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-foreground">
              {isFr
                ? `Connecteurs actifs (${String(ctrl.activeItems.length)})`
                : `Active connectors (${String(ctrl.activeItems.length)})`}
            </span>
            <Button
              variant="ghost"
              size="xs"
              loading={ctrl.loading}
              onClick={() => void ctrl.refresh()}
            >
              <RefreshCw aria-hidden />
              <span>{isFr ? 'Actualiser' : 'Refresh'}</span>
            </Button>
          </div>

          <div className="flex flex-col gap-2">
            {ctrl.activeItems.map((item) => {
              const probe = ctrl.probes[item.id]
              const isBusy = ctrl.busyId === item.id
              return (
                <div
                  key={item.id}
                  className="flex flex-col gap-2 rounded-xl border border-border/80 bg-card p-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <Plug className="size-4 shrink-0 text-emerald-400" aria-hidden />
                      <span className="truncate text-xs font-semibold text-foreground">
                        {item.name}
                      </span>
                      <Badge variant="secondary" size="sm">
                        {item.transportLabel}
                      </Badge>
                      <Badge variant="green" size="sm">
                        <CheckCircle2 className="size-3" aria-hidden />
                        <span>
                          {probe?.ok && probe.tool_count > 0
                            ? isFr
                              ? `${String(probe.tool_count)} outils`
                              : `${String(probe.tool_count)} tools`
                            : isFr
                              ? 'Connecté'
                              : 'Connected'}
                        </span>
                      </Badge>
                    </div>

                    <div className="flex items-center gap-1">
                      <Button
                        variant="secondary"
                        size="xs"
                        loading={isBusy}
                        onClick={() =>
                          void (item.native
                            ? ctrl.runNativeTest(item.id)
                            : ctrl.runManagedTest(item.id))
                        }
                      >
                        <Wrench aria-hidden />
                        <span>{isFr ? 'Tester' : 'Test'}</span>
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-xs"
                        disabled={isBusy}
                        aria-label={isFr ? 'Déconnecter' : 'Disconnect'}
                        onClick={() =>
                          void (item.native
                            ? ctrl.disconnectNative(item.id)
                            : ctrl.removeManagedServer(item.id))
                        }
                      >
                        <Trash2
                          className="text-muted-foreground hover:text-destructive"
                          aria-hidden
                        />
                      </Button>
                    </div>
                  </div>

                  <div className="truncate font-mono text-[11px] text-muted-foreground">
                    {item.endpointLabel}
                  </div>

                  {probe && !probe.ok && probe.error ? (
                    <p className="rounded-lg bg-destructive/10 px-2.5 py-1.5 text-xs text-destructive">
                      {probe.error}
                    </p>
                  ) : null}

                  {probe?.ok && probe.tool_names.length > 0 ? (
                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {probe.tool_names.slice(0, 10).map((t) => (
                        <span
                          key={t}
                          className="rounded-md border border-border/70 bg-muted/40 px-1.5 py-0.5 font-mono text-[10.5px] text-muted-foreground"
                        >
                          {t}
                        </span>
                      ))}
                      {probe.tool_names.length > 10 ? (
                        <span className="px-1 py-0.5 font-mono text-[10.5px] text-muted-foreground">
                          +{String(probe.tool_names.length - 10)}
                        </span>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              )
            })}
          </div>
        </div>
      ) : null}

      {ctrl.error ? (
        <p className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          {ctrl.error}
        </p>
      ) : null}

      {importNotice ? (
        <p className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-400">
          {importNotice}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <SlidingTabs
          value={viewTab}
          onChange={setViewTab}
          tabs={[
            { id: 'catalog', label: isFr ? 'Catalogue 1-clic' : '1-Click Catalog' },
            { id: 'custom', label: isFr ? '+ Serveur MCP' : '+ Custom MCP' },
            { id: 'import', label: isFr ? 'Importer mcp.json' : 'Import mcp.json' },
          ]}
        />
      </div>

      {viewTab === 'catalog' ? (
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-1">
              {(
                [
                  { id: 'all', fr: 'Tous', en: 'All' },
                  { id: 'productivity', fr: 'Productivité & Gmail', en: 'Productivity & Gmail' },
                  { id: 'code', fr: 'Code', en: 'Code' },
                  { id: 'cloud', fr: 'Cloud & Paiements', en: 'Cloud & Payments' },
                  { id: 'data', fr: 'Données', en: 'Data' },
                  { id: 'docs', fr: 'Docs & Design', en: 'Docs & Design' },
                ] as const
              ).map((cat) => (
                <Button
                  key={cat.id}
                  variant={categoryFilter === cat.id ? 'secondary' : 'ghost'}
                  size="xs"
                  onClick={() => setCategoryFilter(cat.id)}
                >
                  <span>{isFr ? cat.fr : cat.en}</span>
                </Button>
              ))}
            </div>
            <div className="relative w-full sm:w-52">
              <Search
                className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
                aria-hidden
              />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={isFr ? 'Filtrer un connecteur...' : 'Filter connectors...'}
                className="h-7 pl-8 text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {MCP_CATALOG_PRESETS.filter((preset) => {
            if (categoryFilter !== 'all' && preset.category !== categoryFilter) return false
            const q = searchQuery.trim().toLowerCase()
            if (!q) return true
            return (
              preset.name.toLowerCase().includes(q) ||
              preset.id.toLowerCase().includes(q) ||
              preset.descFr.toLowerCase().includes(q) ||
              preset.descEn.toLowerCase().includes(q)
            )
          }).map((preset) => {
            const nativeRec = ctrl.nativeById.get(preset.id)
            const managedRec = ctrl.managedById.get(preset.id)
            const isConnected = preset.nativeConnector
              ? nativeRec?.status === 'connected'
              : Boolean(managedRec)
            const probe = ctrl.probes[preset.id]
            const isBusy = ctrl.busyId === preset.id
            const keyOpen = expandedKeyId === preset.id
            const secretVal = secretDrafts[preset.id] ?? ''

            return (
              <div
                key={preset.id}
                className={cn(
                  'flex flex-col justify-between gap-2.5 rounded-xl border p-3 transition-colors',
                  isConnected
                    ? 'border-emerald-500/35 bg-emerald-500/[0.04]'
                    : 'border-border/75 bg-card/70 hover:border-border',
                )}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-foreground">{preset.name}</span>
                    {isConnected || probe?.ok ? (
                      <Badge variant="green" size="sm">
                        {isFr ? 'Connecté' : 'Connected'}
                      </Badge>
                    ) : preset.supportsOAuth ? (
                      <Badge variant="secondary" size="sm">
                        OAuth 1-clic
                      </Badge>
                    ) : !preset.secretMode ? (
                      <Badge variant="secondary" size="sm">
                        {isFr ? 'Direct' : 'Instant'}
                      </Badge>
                    ) : null}
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                    {isFr ? preset.descFr : preset.descEn}
                  </p>
                </div>

                <div className="flex flex-col gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {preset.supportsLocalGhCli && ctrl.ghCliStatus.available ? (
                      <Button
                        variant={isConnected ? 'secondary' : 'default'}
                        size="xs"
                        loading={isBusy}
                        onClick={() => void ctrl.connectGithubFromLocalCli()}
                      >
                        <Terminal aria-hidden />
                        <span>
                          {ctrl.ghCliStatus.login
                            ? isFr
                              ? `Connecter gh (@${ctrl.ghCliStatus.login})`
                              : `Connect gh (@${ctrl.ghCliStatus.login})`
                            : isFr
                              ? 'Connecter gh CLI'
                              : 'Connect gh CLI'}
                        </span>
                      </Button>
                    ) : null}

                    {preset.supportsOAuth ? (
                      <Button
                        variant={isConnected ? 'secondary' : 'default'}
                        size="xs"
                        loading={isBusy}
                        onClick={() => void ctrl.connectPresetOAuth(preset)}
                      >
                        <ExternalLink aria-hidden />
                        <span>
                          {isConnected
                            ? isFr
                              ? 'Reconnecter OAuth'
                              : 'Reconnect OAuth'
                            : isFr
                              ? 'Connecter OAuth'
                              : 'Connect OAuth'}
                        </span>
                      </Button>
                    ) : null}

                    {!preset.supportsOAuth && !preset.secretMode ? (
                      <Button
                        variant={isConnected ? 'secondary' : 'default'}
                        size="xs"
                        loading={isBusy}
                        onClick={() => void ctrl.connectPresetDirect(preset)}
                      >
                        <Plus aria-hidden />
                        <span>
                          {isConnected
                            ? isFr
                              ? 'Retester'
                              : 'Re-test'
                            : isFr
                              ? 'Activer en 1 clic'
                              : 'Enable 1-click'}
                        </span>
                      </Button>
                    ) : null}

                    {preset.secretMode ? (
                      <Button
                        variant={
                          preset.supportsOAuth ||
                          (preset.supportsLocalGhCli && ctrl.ghCliStatus.available)
                            ? 'ghost'
                            : isConnected
                              ? 'secondary'
                              : 'default'
                        }
                        size="xs"
                        disabled={isBusy}
                        onClick={() =>
                          setExpandedKeyId((prev) => (prev === preset.id ? null : preset.id))
                        }
                      >
                        <KeyRound aria-hidden />
                        <span>
                          {preset.supportsOAuth ||
                          (preset.supportsLocalGhCli && ctrl.ghCliStatus.available)
                            ? isFr
                              ? 'Clé API'
                              : 'API Key'
                            : isFr
                              ? 'Configurer'
                              : 'Configure'}
                        </span>
                      </Button>
                    ) : null}
                  </div>

                  {keyOpen && preset.secretMode ? (
                    <div className="flex flex-col gap-1.5 rounded-lg border border-border/70 bg-background/70 p-2">
                      <Label className="text-[11px] text-muted-foreground">
                        {isFr ? preset.secretLabelFr : preset.secretLabelEn}
                      </Label>
                      <div className="flex items-center gap-1.5">
                        <PasswordInput
                          value={secretVal}
                          onChange={(e) =>
                            setSecretDrafts((prev) => ({ ...prev, [preset.id]: e.target.value }))
                          }
                          placeholder={preset.secretPlaceholder}
                        />
                        <Button
                          size="xs"
                          loading={isBusy}
                          disabled={!secretVal.trim()}
                          onClick={async () => {
                            await ctrl.connectPresetDirect(preset, secretVal)
                            setExpandedKeyId(null)
                          }}
                        >
                          <span>{isFr ? 'Valider' : 'Save'}</span>
                        </Button>
                      </div>
                    </div>
                  ) : null}
                </div>
              </div>
            )
          })}
          </div>
        </div>
      ) : viewTab === 'custom' ? (
        <div className="flex flex-col gap-3 rounded-xl border border-border/80 bg-card p-3.5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <Label>{isFr ? 'Nom du serveur' : 'Server name'}</Label>
              <Input
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                placeholder="ex. linear, stripe, custom"
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label>Transport</Label>
              <SlidingTabs
                value={customTransport}
                onChange={setCustomTransport}
                tabs={[
                  { id: 'streamable_http', label: 'HTTP' },
                  { id: 'sse', label: 'SSE' },
                  { id: 'stdio', label: 'stdio (local)' },
                ]}
              />
            </div>
          </div>

          {customTransport !== 'stdio' ? (
            <>
              <div className="flex flex-col gap-1">
                <Label>URL MCP</Label>
                <Input
                  value={customUrl}
                  onChange={(e) => setCustomUrl(e.target.value)}
                  placeholder="https://mcp.linear.app/mcp"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-foreground">
                  <input
                    type="checkbox"
                    checked={customUseOAuth}
                    onChange={(e) => setCustomUseOAuth(e.target.checked)}
                  />
                  <span>
                    {isFr
                      ? 'Authentification OAuth 2.0 navigateur (PKCE)'
                      : 'Browser OAuth 2.0 authentication (PKCE)'}
                  </span>
                </label>
              </div>
              {!customUseOAuth ? (
                <div className="flex flex-col gap-1">
                  <Label>{isFr ? 'Jeton Bearer (optionnel)' : 'Bearer token (optional)'}</Label>
                  <PasswordInput
                    value={customBearer}
                    onChange={(e) => setCustomBearer(e.target.value)}
                    placeholder="Bearer ... / lin_api_..."
                  />
                </div>
              ) : null}
            </>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-[140px_1fr]">
                <div className="flex flex-col gap-1">
                  <Label>{isFr ? 'Commande' : 'Command'}</Label>
                  <Input
                    value={customCommand}
                    onChange={(e) => setCustomCommand(e.target.value)}
                    placeholder="npx"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <Label>Arguments</Label>
                  <Input
                    value={customArgs}
                    onChange={(e) => setCustomArgs(e.target.value)}
                    placeholder="-y @modelcontextprotocol/server-postgres postgresql://..."
                  />
                </div>
              </div>
              <div className="flex flex-col gap-1">
                <Label>
                  {isFr
                    ? 'Variables secrètes (CLE=VALEUR, une par ligne)'
                    : 'Secret env vars (KEY=VALUE, one per line)'}
                </Label>
                <Textarea
                  rows={3}
                  value={customEnvLines}
                  onChange={(e) => setCustomEnvLines(e.target.value)}
                  placeholder="API_KEY=..."
                />
              </div>
            </>
          )}

          {customProbe ? (
            <div
              className={cn(
                'rounded-lg px-3 py-2 text-xs',
                customProbe.ok
                  ? 'bg-emerald-500/10 text-emerald-400'
                  : 'bg-destructive/10 text-destructive',
              )}
            >
              {customProbe.ok
                ? isFr
                  ? `Connexion réussie : ${String(customProbe.tool_count)} outil(s) MCP découvert(s).`
                  : `Connected: ${String(customProbe.tool_count)} MCP tool(s) discovered.`
                : customProbe.error || (isFr ? 'Échec du test' : 'Probe failed')}
            </div>
          ) : null}

          <div className="flex items-center justify-end gap-2 pt-1">
            {!customUseOAuth ? (
              <Button
                variant="outline"
                size="xs"
                loading={probingCustom}
                onClick={() => void handleProbeCustom()}
              >
                <Wrench aria-hidden />
                <span>{isFr ? 'Tester la connexion' : 'Test connection'}</span>
              </Button>
            ) : null}
            <Button size="xs" onClick={() => void handleSaveCustom()}>
              <Plus aria-hidden />
              <span>{isFr ? 'Enregistrer le serveur' : 'Save server'}</span>
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-2.5 rounded-xl border border-border/80 bg-card p-3.5">
          <p className="text-xs text-muted-foreground">
            {isFr
              ? 'Collez votre configuration mcp.json (format Cursor, Claude Code ou VS Code) :'
              : 'Paste your mcp.json configuration (Cursor, Claude Code, or VS Code format):'}
          </p>
          <Textarea
            rows={6}
            value={importJsonText}
            onChange={(e) => setImportJsonText(e.target.value)}
            className="font-mono text-xs"
            placeholder={`{\n  "mcpServers": {\n    "linear": {\n      "url": "https://mcp.linear.app/mcp"\n    }\n  }\n}`}
          />
          <div className="flex justify-end">
            <Button
              size="xs"
              disabled={!importJsonText.trim()}
              onClick={() => void handleImportJson()}
            >
              <Plus aria-hidden />
              <span>{isFr ? 'Importer les serveurs' : 'Import servers'}</span>
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}

/**
 * Top-bar Connectors & MCP popover with 1-click Linear / GitHub / Context7 / Supabase / Cloudflare setup.
 */
export function TideConnectorsPopover({
  store,
  locale,
  hideWhenEmpty = false,
  onOpenFullSettings,
}: {
  store?: TideRuntimeStore
  locale?: string
  hideWhenEmpty?: boolean
  onOpenFullSettings?: () => void
}) {
  const [open, setOpen] = useState(false)
  const [keyPresetId, setKeyPresetId] = useState<string | null>(null)
  const [keyDraft, setKeyDraft] = useState('')
  const isFr = locale?.startsWith('fr') ?? true
  const ctrl = useConnectorsController(store)

  const { refresh } = ctrl
  useEffect(() => {
    if (open) void refresh()
  }, [open, refresh])

  if (hideWhenEmpty && ctrl.activeItems.length === 0) {
    return null
  }

  const activeIds = new Set(ctrl.activeItems.map((s) => s.id))
  const quickPresets = MCP_CATALOG_PRESETS.filter((p) => !activeIds.has(p.id)).slice(0, 6)
  const triggerLabel = isFr ? 'Connecteurs' : 'Connectors'

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button variant="ghost" size="sm" aria-label={triggerLabel}>
            <Plug aria-hidden />
            <span className="hidden md:inline">{triggerLabel}</span>
            {ctrl.activeItems.length > 0 ? (
              <Badge variant="green" size="sm">
                {String(ctrl.activeItems.length)}
              </Badge>
            ) : null}
          </Button>
        }
      />
      <PopoverContent align="end" className="w-88 sm:w-96">
        <div className="flex w-full flex-col gap-3">
          <PopoverHeader>
            <div className="flex items-center justify-between gap-2">
              <PopoverTitle>{isFr ? 'Connecteurs & MCP' : 'Connectors & MCP'}</PopoverTitle>
              <div className="flex items-center gap-1">
                <Button
                  variant="ghost"
                  size="icon-xs"
                  loading={ctrl.loading}
                  aria-label={isFr ? 'Actualiser' : 'Refresh'}
                  onClick={() => void ctrl.refresh()}
                >
                  <RefreshCw aria-hidden />
                </Button>
                {onOpenFullSettings ? (
                  <Button
                    variant="ghost"
                    size="xs"
                    onClick={() => {
                      setOpen(false)
                      onOpenFullSettings()
                    }}
                  >
                    <Settings2 aria-hidden />
                    <span>{isFr ? 'Tout gérer' : 'Manage all'}</span>
                  </Button>
                ) : null}
              </div>
            </div>
          </PopoverHeader>

          {ctrl.error ? (
            <p className="rounded-lg bg-destructive/10 px-2.5 py-1.5 text-xs text-destructive">
              {ctrl.error}
            </p>
          ) : null}

          {ctrl.activeItems.length > 0 ? (
            <div className="flex flex-col gap-1.5">
              <span className="text-[11px] font-medium text-muted-foreground">
                {isFr ? 'Connectés' : 'Connected'}
              </span>
              {ctrl.activeItems.map((item) => {
                const probe = ctrl.probes[item.id]
                const isBusy = ctrl.busyId === item.id
                return (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-border/75 bg-card/80 px-2.5 py-2"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className={cn(
                          'size-2 shrink-0 rounded-full',
                          probe && !probe.ok ? 'bg-destructive' : 'bg-emerald-500',
                        )}
                      />
                      <span className="truncate text-xs font-medium text-foreground">
                        {item.name}
                      </span>
                      {probe?.ok && probe.tool_count > 0 ? (
                        <span className="font-mono text-[11px] text-emerald-400">
                          {isFr
                            ? `${String(probe.tool_count)} outils`
                            : `${String(probe.tool_count)} tools`}
                        </span>
                      ) : null}
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <Button
                        variant="secondary"
                        size="xs"
                        loading={isBusy}
                        onClick={() =>
                          void (item.native
                            ? ctrl.runNativeTest(item.id)
                            : ctrl.runManagedTest(item.id))
                        }
                      >
                        <span>{isFr ? 'Tester' : 'Test'}</span>
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-xs"
                        disabled={isBusy}
                        onClick={() =>
                          void (item.native
                            ? ctrl.disconnectNative(item.id)
                            : ctrl.removeManagedServer(item.id))
                        }
                        aria-label={isFr ? 'Retirer' : 'Remove'}
                      >
                        <Trash2 aria-hidden />
                      </Button>
                    </div>
                  </div>
                )
              })}
            </div>
          ) : null}

          <div className="flex flex-col gap-1.5">
            <span className="text-[11px] font-medium text-muted-foreground">
              {isFr ? 'Ajout rapide en 1 clic' : '1-Click Quick Add'}
            </span>
            <div className="flex flex-col gap-1.5">
              {quickPresets.map((preset) => {
                const isBusy = ctrl.busyId === preset.id
                const askingKey = keyPresetId === preset.id
                return (
                  <div
                    key={preset.id}
                    className="flex flex-col gap-1.5 rounded-lg border border-border/65 bg-muted/20 px-2.5 py-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-foreground">{preset.name}</div>
                        <div className="truncate text-[11px] text-muted-foreground">
                          {isFr ? preset.descFr : preset.descEn}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        {preset.supportsLocalGhCli && ctrl.ghCliStatus.available ? (
                          <Button
                            size="xs"
                            loading={isBusy}
                            onClick={() => void ctrl.connectGithubFromLocalCli()}
                          >
                            <Terminal aria-hidden />
                            <span>
                              {ctrl.ghCliStatus.login
                                ? `gh @${ctrl.ghCliStatus.login}`
                                : 'gh CLI'}
                            </span>
                          </Button>
                        ) : preset.supportsOAuth ? (
                          <Button
                            size="xs"
                            loading={isBusy}
                            onClick={() => void ctrl.connectPresetOAuth(preset)}
                          >
                            <ExternalLink aria-hidden />
                            <span>OAuth</span>
                          </Button>
                        ) : !preset.secretMode ? (
                          <Button
                            size="xs"
                            loading={isBusy}
                            onClick={() => void ctrl.connectPresetDirect(preset)}
                          >
                            <Plus aria-hidden />
                            <span>{isFr ? 'Activer' : 'Enable'}</span>
                          </Button>
                        ) : null}

                        {preset.secretMode ? (
                          <Button
                            variant={preset.supportsOAuth ? 'ghost' : 'secondary'}
                            size="xs"
                            disabled={isBusy}
                            onClick={() => {
                              setKeyPresetId((prev) => (prev === preset.id ? null : preset.id))
                              setKeyDraft('')
                            }}
                          >
                            <KeyRound aria-hidden />
                            <span>{isFr ? 'Clé' : 'Key'}</span>
                          </Button>
                        ) : null}
                      </div>
                    </div>

                    {askingKey ? (
                      <div className="flex items-center gap-1.5 pt-0.5">
                        <PasswordInput
                          value={keyDraft}
                          onChange={(e) => setKeyDraft(e.target.value)}
                          placeholder={preset.secretPlaceholder}
                        />
                        <Button
                          size="xs"
                          loading={isBusy}
                          disabled={!keyDraft.trim()}
                          onClick={async () => {
                            await ctrl.connectPresetDirect(preset, keyDraft)
                            setKeyPresetId(null)
                            setKeyDraft('')
                          }}
                        >
                          <span>OK</span>
                        </Button>
                      </div>
                    ) : null}
                  </div>
                )
              })}
            </div>
          </div>

          {onOpenFullSettings ? (
            <Button
              variant="outline"
              size="xs"
              className="w-full"
              onClick={() => {
                setOpen(false)
                onOpenFullSettings()
              }}
            >
              <Plus aria-hidden />
              <span>
                {isFr
                  ? '+ Serveur MCP personnalisé ou importer mcp.json'
                  : '+ Custom MCP server or import mcp.json'}
              </span>
            </Button>
          ) : null}
        </div>
      </PopoverContent>
    </Popover>
  )
}

export function TideConnectApprovalCard({
  approval,
  store,
  locale,
}: {
  approval: TideApprovalRecord
  store?: TideRuntimeStore
  locale?: string
}) {
  const {
    state,
    loadConnectors,
    connectConnector,
    approve,
    deny,
  } = useTideRuntime(store)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const connectorId =
    (typeof approval.params?.connector === 'string' && approval.params.connector) ||
    (typeof approval.params?.server_id === 'string' && approval.params.server_id) ||
    (typeof approval.params?.provider === 'string' && approval.params.provider) ||
    approval.server ||
    approval.tool ||
    'connector'

  const matched = state.connectors.find((c) => c.id === connectorId)

  useEffect(() => {
    void loadConnectors()
  }, [loadConnectors])

  useEffect(() => {
    if (approval.status === 'pending' && matched?.status === 'connected') {
      void approve(approval.id, 'connected')
    }
  }, [approval.id, approval.status, approve, matched?.status])

  useEffect(() => {
    if (approval.status !== 'pending') return
    const onFocus = () => {
      void loadConnectors().then((list) => {
        const nowConnected = list.some(
          (item) => item.id === connectorId && item.status === 'connected',
        )
        if (nowConnected) {
          void approve(approval.id, 'connected')
        }
      })
    }
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [approval.id, approval.status, approve, connectorId, loadConnectors])

  const connector: ConnectorItem = matched
    ? toConnectorItem(matched)
    : {
        id: connectorId,
        status: approval.status === 'approved' ? 'connected' : 'disconnected',
      }

  return (
    <ConnectorCard
      connector={connector}
      reason={approval.reason}
      busy={busy}
      error={error}
      locale={locale}
      onConnectOAuth={async (id) => {
        setBusy(true)
        setError(null)
        try {
          const { baseUrl, token } = readDaemonAuth()
          const launched = await launchMcpOAuthInBrowser({
            kind: 'native',
            targetId: id,
            agentId: state.agent || 'tidecode',
            v1BaseUrl: baseUrl,
            token,
          })
          if (!launched.opened) {
            const list = await loadConnectors()
            if (list.some((c) => c.id === id && c.status === 'connected')) {
              await approve(approval.id, 'connected')
            }
          }
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Connection failed')
        } finally {
          setBusy(false)
        }
      }}
      onSubmitToken={async (id, accessToken, scope) => {
        setBusy(true)
        setError(null)
        try {
          const res = await connectConnector(id, {
            access_token: accessToken.trim().replace(/^bearer\s+/i, ''),
            scope,
          })
          if (res?.status === 'connected') {
            await approve(approval.id, 'connected')
          }
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Unable to save token')
        } finally {
          setBusy(false)
        }
      }}
      onSkip={
        approval.status === 'pending'
          ? () => {
              void deny(approval.id, 'Connection skipped by user')
            }
          : undefined
      }
    />
  )
}
