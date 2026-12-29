export function normalizeLocalPreviewUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim()
  if (!trimmed) return ''
  return trimmed
    .replace('://0.0.0.0:', '://localhost:')
    .replace('://0.0.0.0/', '://localhost/')
    .replace('://[::]:', '://localhost:')
}

type TauriInternalsWindow = Window & {
  __TAURI_INTERNALS__?: {
    invoke?: (cmd: string, args?: Record<string, unknown>) => Promise<unknown>
  }
}

export async function openExternalUrl(rawUrl: string): Promise<void> {
  const normalized = normalizeLocalPreviewUrl(rawUrl)
  if (!normalized || typeof window === 'undefined') return
  const tauriInvoke = (window as TauriInternalsWindow).__TAURI_INTERNALS__?.invoke
  if (typeof tauriInvoke === 'function') {
    try {
      await tauriInvoke('desktop_open_external_url', { url: normalized })
      return
    } catch {
      // Fall back to window.open below if desktop command is not registered
    }
  }
  window.open(normalized, '_blank', 'noopener,noreferrer')
}
