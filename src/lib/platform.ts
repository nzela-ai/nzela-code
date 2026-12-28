import { useEffect, useState } from 'react'

import type { StudioSurfacePreset, StudioThemeMode } from '@/components/ui/app-settings-dialog'
import type { AuthOAuthProviderId } from '@/components/ui/auth-sign-in'
import type { TideClientSurface } from '@/lib/tidert/types'

export type TideCodeAuthUser = {
  id: string
  handle?: string
  name?: string
  email?: string
  provider?: AuthOAuthProviderId
  avatarUrl?: string
}

export type TideCodeConnectionConfig = {
  baseUrl: string
  token: string
  agent: string
  workdir: string
  locale: 'fr' | 'en'
  transportMode: 'http' | 'replay'
  theme: StudioThemeMode
  surface: StudioSurfacePreset
  signedIn: boolean
  user: TideCodeAuthUser | null
}

const STORAGE_KEY = 'tidecode.connection.v2'

export function isTauriDesktop(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window
}

export function normalizeLocalPreviewUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim()
  if (!trimmed) return ''
  return trimmed
    .replace('://0.0.0.0:', '://localhost:')
    .replace('://0.0.0.0/', '://localhost/')
    .replace('://[::]:', '://localhost:')
}

export async function openExternalUrl(rawUrl: string): Promise<void> {
  const normalized = normalizeLocalPreviewUrl(rawUrl)
  if (!normalized) return
  if (isTauriDesktop()) {
    try {
      const { invoke } = await import('@tauri-apps/api/core')
      await invoke('desktop_open_external_url', { url: normalized })
      return
    } catch {
      // Fall back to window.open below if desktop invoke fails
    }
  }
  if (typeof window !== 'undefined') {
    window.open(normalized, '_blank', 'noopener,noreferrer')
  }
}

export function isStandalonePwa(): boolean {
  if (typeof window === 'undefined') return false
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: window-controls-overlay)').matches
  )
}

export function detectClientSurface(): TideClientSurface {
  if (isTauriDesktop() || isStandalonePwa()) return 'desktop'
  return 'web'
}

export async function pickLocalRepositoryDirectory(
  defaultPath?: string,
): Promise<string | null> {
  if (!isTauriDesktop()) return null
  try {
    const { open } = await import('@tauri-apps/plugin-dialog')
    const selected = await open({
      directory: true,
      multiple: false,
      defaultPath: defaultPath || undefined,
      title: 'Select repository working directory',
    })
    return typeof selected === 'string' && selected.trim() ? selected : null
  } catch {
    return null
  }
}

export async function detectHostCwd(): Promise<string | null> {
  if (!isTauriDesktop()) return null
  try {
    const { invoke } = await import('@tauri-apps/api/core')
    const cwd = await invoke<string | null>('host_cwd')
    return typeof cwd === 'string' && cwd.trim() ? cwd : null
  } catch {
    return null
  }
}

function consumeOAuthHashPayload(): { token: string; user: TideCodeAuthUser } | null {
  if (typeof window === 'undefined') return null
  const hash = window.location.hash
  if (!hash.startsWith('#tide_auth=')) return null
  try {
    const encoded = hash.slice('#tide_auth='.length)
    const normalized = encoded.replaceAll('-', '+').replaceAll('_', '/')
    const decoded = JSON.parse(window.atob(normalized)) as {
      token?: string
      user?: TideCodeAuthUser
    }
    window.history.replaceState(
      null,
      '',
      `${window.location.pathname}${window.location.search}`,
    )
    if (decoded.token && decoded.user) {
      return { token: decoded.token, user: decoded.user }
    }
  } catch {
    // Ignore malformed hash
  }
  return null
}

export function loadInitialConnection(): TideCodeConnectionConfig {
  const envToken = (import.meta.env.VITE_TIDE_TOKEN as string | undefined) || ''
  const defaults: TideCodeConnectionConfig = {
    baseUrl:
      (import.meta.env.VITE_TIDE_BASE_URL as string | undefined) ||
      'http://127.0.0.1:18920/v1',
    token: envToken,
    agent: (import.meta.env.VITE_TIDE_AGENT as string | undefined) || 'tidecode',
    workdir: (import.meta.env.VITE_TIDE_WORKDIR as string | undefined) || '',
    locale: 'fr',
    transportMode: 'http',
    theme: 'dark',
    surface: 'obsidian',
    signedIn: Boolean(envToken),
    user: null,
  }

  if (typeof window === 'undefined') return defaults

  let saved: Partial<TideCodeConnectionConfig> = {}
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (raw) {
      saved = JSON.parse(raw) as Partial<TideCodeConnectionConfig>
      if (!saved.workdir) delete saved.workdir
    }
  } catch {
    // Ignore storage read issues
  }

  const oauthCallback = consumeOAuthHashPayload()

  const params = new URLSearchParams(window.location.search)
  const fromQuery: Partial<TideCodeConnectionConfig> = {}
  const qBase = params.get('baseUrl')
  const qToken = params.get('token')
  const qAgent = params.get('agent')
  const qWorkdir = params.get('workdir')
  const qMode = params.get('transport')
  if (qBase) fromQuery.baseUrl = qBase
  if (qToken) {
    fromQuery.token = qToken
    fromQuery.signedIn = true
  }
  if (qAgent) fromQuery.agent = qAgent
  if (qWorkdir) fromQuery.workdir = qWorkdir
  if (qMode === 'http' || qMode === 'replay') {
    fromQuery.transportMode = qMode
    if (qMode === 'replay') fromQuery.signedIn = true
  }

  const merged: TideCodeConnectionConfig = {
    ...defaults,
    ...saved,
    ...(oauthCallback
      ? {
          token: oauthCallback.token,
          user: oauthCallback.user,
          signedIn: true,
          transportMode: 'http' as const,
        }
      : {}),
    ...fromQuery,
  }

  if (merged.transportMode === 'http' && !merged.token) {
    merged.signedIn = false
  }

  if (oauthCallback) {
    persistConnection(merged)
  }

  return merged
}

export function persistConnection(config: TideCodeConnectionConfig) {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(config))
  } catch {
    // Ignore storage quota errors
  }
}

export type AuthBrokerProvidersInfo = {
  brokerAvailable: boolean
  defaultIdentity?: {
    handle?: string
    name?: string
    email?: string
  }
  providers: Record<string, { oauthConfigured: boolean }>
}

export async function fetchAuthProvidersInfo(): Promise<AuthBrokerProvidersInfo | null> {
  if (isTauriDesktop()) {
    try {
      const { invoke } = await import('@tauri-apps/api/core')
      return await invoke<AuthBrokerProvidersInfo>('desktop_auth_providers')
    } catch {
      // Fall through to HTTP broker if running inside tauri dev against dev-stack
    }
  }
  try {
    const res = await fetch('/api/auth/providers')
    if (res.ok) {
      return (await res.json()) as AuthBrokerProvidersInfo
    }
  } catch {
    // Ignore when running without HTTP broker
  }
  return null
}

export async function desktopNzelaSignIn(): Promise<{ token: string; user: TideCodeAuthUser }> {
  const { invoke } = await import('@tauri-apps/api/core')
  return invoke<{ token: string; user: TideCodeAuthUser }>('desktop_nzela_sign_in')
}

export async function nzelaKeySignIn(
  apiKey: string,
): Promise<{ token: string; user: TideCodeAuthUser }> {
  if (isTauriDesktop()) {
    const { invoke } = await import('@tauri-apps/api/core')
    try {
      return await invoke<{ token: string; user: TideCodeAuthUser }>('desktop_nzela_key_sign_in', {
        apiKey,
      })
    } catch (err) {
      throw new Error(String(err))
    }
  }
  const res = await fetch('/api/auth/nzela/key', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ api_key: apiKey }),
  })
  const data = (await res.json()) as { token: string; user: TideCodeAuthUser; error?: string }
  if (!res.ok) throw new Error(data.error || 'nzela_unreachable')
  return data
}

export async function desktopNzelaRenew(userId: string): Promise<string> {
  const { invoke } = await import('@tauri-apps/api/core')
  return invoke<string>('desktop_nzela_renew', { userId })
}

export async function openNzelaTopUp(): Promise<void> {
  if (isTauriDesktop()) {
    const { invoke } = await import('@tauri-apps/api/core')
    await invoke('desktop_nzela_top_up')
    return
  }
  window.open('https://nzela.dev/credits', '_blank', 'noopener,noreferrer')
}

export async function nzelaSignOut(userId: string, token: string): Promise<void> {
  if (isTauriDesktop()) {
    const { invoke } = await import('@tauri-apps/api/core')
    await invoke('desktop_nzela_sign_out', { userId })
    return
  }
  const res = await fetch('/api/auth/nzela/sign-out', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  })
  if (!res.ok) throw new Error(`sign-out failed (${String(res.status)})`)
}

export async function exchangeLocalProviderAuth(input: {
  provider: string
  handle: string
  name: string
  email?: string
  accessToken?: string
}): Promise<{ token: string; user: TideCodeAuthUser }> {
  if (isTauriDesktop()) {
    const { invoke } = await import('@tauri-apps/api/core')
    return invoke<{ token: string; user: TideCodeAuthUser }>('desktop_exchange_auth', {
      input,
    })
  }
  const res = await fetch('/api/auth/exchange', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })
  const data = (await res.json()) as {
    token?: string
    user?: TideCodeAuthUser
    error?: string
  }
  if (!res.ok || !data.token || !data.user) {
    throw new Error(data.error || `HTTP ${String(res.status)} during sign-in`)
  }
  return { token: data.token, user: data.user }
}

export async function revokeBrokerSession(userId?: string): Promise<void> {
  try {
    await fetch('/api/auth/sign-out', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId }),
    })
  } catch {
    // Ignore network error during sign-out cleanup
  }
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

export function usePwaInstallPrompt() {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null)
  const [installed, setInstalled] = useState(() => isStandalonePwa())

  useEffect(() => {
    const onBeforeInstall = (event: Event) => {
      event.preventDefault()
      setDeferredPrompt(event as BeforeInstallPromptEvent)
    }
    const onInstalled = () => {
      setInstalled(true)
      setDeferredPrompt(null)
    }
    window.addEventListener('beforeinstallprompt', onBeforeInstall)
    window.addEventListener('appinstalled', onInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])

  const installApp = async () => {
    if (!deferredPrompt) return
    await deferredPrompt.prompt()
    const choice = await deferredPrompt.userChoice
    if (choice.outcome === 'accepted') {
      setDeferredPrompt(null)
    }
  }

  return {
    canInstall: Boolean(deferredPrompt) && !installed && !isTauriDesktop(),
    installed,
    installApp,
  }
}

export type DesktopUpdateStatus = {
  available: boolean
  currentVersion: string
  version?: string | null
  body?: string | null
}

export function useDesktopAppUpdater() {
  const [update, setUpdate] = useState<DesktopUpdateStatus | null>(null)
  const [installing, setInstalling] = useState(false)

  useEffect(() => {
    if (!isTauriDesktop()) return
    let cancelled = false
    const timer = window.setTimeout(async () => {
      try {
        const { invoke } = await import('@tauri-apps/api/core')
        const info = await invoke<DesktopUpdateStatus>('desktop_check_update')
        if (!cancelled && info?.available) {
          setUpdate(info)
        }
      } catch {
        // Ignore silent background update check failure when offline
      }
    }, 4000)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [])

  const installUpdate = async () => {
    if (!isTauriDesktop() || installing) return
    setInstalling(true)
    try {
      const { invoke } = await import('@tauri-apps/api/core')
      await invoke<boolean>('desktop_install_update')
    } catch {
      setInstalling(false)
    }
  }

  return {
    available: Boolean(update?.available && update?.version),
    version: update?.version || '',
    installing,
    installUpdate,
  }
}
