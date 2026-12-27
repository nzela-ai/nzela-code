'use client'

import { type ReactNode, useState } from 'react'
import { ArrowLeft, KeyRound, Moon, Play, ShieldCheck, Sun } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { PasswordInput } from '@/components/ui/password-input'
import { Spinner } from '@/components/ui/spinner'
import { cn } from '@/lib/utils'

export type AuthOAuthProviderId = 'github' | 'gitlab' | 'google' | (string & {})

export type AuthProviderOption = {
  id: AuthOAuthProviderId
  label: string
  icon?: ReactNode
}

export type AuthProviderIdentityInput = {
  provider: AuthOAuthProviderId
  handle: string
  name: string
  email?: string
  accessToken?: string
}

export type AuthDirectTokenInput = {
  baseUrl?: string
  token: string
}

export function AuthProviderGlyph({
  provider,
  className = 'size-4',
}: {
  provider: AuthOAuthProviderId
  className?: string
}) {
  if (provider === 'github') {
    return (
      <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden className={className}>
        <path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0 1 12 6.844a9.59 9.59 0 0 1 2.504.337c1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.02 10.02 0 0 0 22 12.017C22 6.484 17.522 2 12 2Z" />
      </svg>
    )
  }

  if (provider === 'gitlab') {
    return (
      <svg viewBox="0 0 24 24" fill="none" aria-hidden className={className}>
        <path
          d="m22.65 14.39-1.62-4.98-3.22-9.9a.42.42 0 0 0-.8 0l-2.2 6.77H9.19L6.99.51a.42.42 0 0 0-.8 0l-3.22 9.9-1.62 4.98a.84.84 0 0 0 .31.94L12 23.9l10.34-8.57a.84.84 0 0 0 .31-.94Z"
          fill="#E24329"
        />
        <path d="m12 23.9 3.81-17.62H8.19L12 23.9Z" fill="#FC6D26" />
        <path
          d="m12 23.9-3.81-17.62H2.97L12 23.9Zm0 0 3.81-17.62h5.22L12 23.9Z"
          fill="#FCA326"
          fillOpacity={0.85}
        />
      </svg>
    )
  }

  if (provider === 'google') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden className={className}>
        <path
          fill="#4285F4"
          d="M21.35 11.1H12v2.92h5.35c-.24 1.38-1.02 2.55-2.18 3.33v2.77h3.53c2.07-1.9 3.26-4.7 3.26-8.04 0-.33-.03-.66-.09-.98Z"
        />
        <path
          fill="#34A853"
          d="M12 22c2.97 0 5.46-.98 7.28-2.66l-3.53-2.77c-.98.66-2.24 1.05-3.75 1.05-2.88 0-5.32-1.95-6.19-4.57H2.16v2.87A10 10 0 0 0 12 22Z"
        />
        <path
          fill="#FBBC05"
          d="M5.81 13.05A5.99 5.99 0 0 1 5.5 11.1c0-.68.12-1.34.31-1.95V6.28H2.16a10 10 0 0 0 0 9.64l3.65-2.87Z"
        />
        <path
          fill="#EA4335"
          d="M12 4.58c1.62 0 3.07.56 4.21 1.65l3.15-3.15C17.45 1.29 14.97.2 12 .2A10 10 0 0 0 2.16 6.28l3.65 2.87c.87-2.62 3.31-4.57 6.19-4.57Z"
        />
      </svg>
    )
  }

  return <ShieldCheck className={className} aria-hidden />
}

const DEFAULT_PROVIDERS: AuthProviderOption[] = [
  { id: 'github', label: 'GitHub' },
  { id: 'gitlab', label: 'GitLab' },
  { id: 'google', label: 'Google' },
]

/**
 * Minimalist, Cursor-inspired Sign-In Page primitive.
 *
 * Supports 1-click OAuth redirect/popup (`onSignInWithProvider`), an inline
 * provider identity/PAT step for local or self-hosted deployments without
 * pre-registered OAuth client secrets (`onSubmitProviderIdentity`), direct
 * bearer token connection (`onConnectToken`), and an optional demo mode.
 */
export function AuthSignInPage({
  logo,
  appName = 'Studio',
  title,
  subtitle,
  providers = DEFAULT_PROVIDERS,
  defaultIdentity,
  defaultBaseUrl = '',
  useIdentityStepForProviders = false,
  onSignInWithProvider,
  onSubmitProviderIdentity,
  onConnectToken,
  tokenLabel,
  tokenPlaceholder = 'eut_... / dk_...',
  showBaseUrl = true,
  onTryDemo,
  busyProvider = null,
  error,
  locale,
  onToggleLocale,
  theme,
  onToggleTheme,
  footerNote,
  embedded = false,
  className,
}: {
  logo?: ReactNode
  appName?: string
  title?: string
  subtitle?: string
  providers?: AuthProviderOption[]
  defaultIdentity?: { handle?: string; name?: string; email?: string }
  defaultBaseUrl?: string
  useIdentityStepForProviders?: boolean
  onSignInWithProvider?: (provider: AuthOAuthProviderId) => void | Promise<void>
  onSubmitProviderIdentity?: (input: AuthProviderIdentityInput) => void | Promise<void>
  onConnectToken?: (input: AuthDirectTokenInput) => void | Promise<void>
  tokenLabel?: string
  tokenPlaceholder?: string
  showBaseUrl?: boolean
  onTryDemo?: () => void
  busyProvider?: string | null
  error?: string | null
  locale?: string
  onToggleLocale?: () => void
  theme?: 'dark' | 'light'
  onToggleTheme?: () => void
  footerNote?: string
  embedded?: boolean
  className?: string
}) {
  const isFr = locale?.startsWith('fr') ?? false
  const [activeIdentityProvider, setActiveIdentityProvider] =
    useState<AuthProviderOption | null>(null)
  const [showTokenForm, setShowTokenForm] = useState(false)

  const [handle, setHandle] = useState(defaultIdentity?.handle ?? '')
  const [displayName, setDisplayName] = useState(defaultIdentity?.name ?? '')
  const [email, setEmail] = useState(defaultIdentity?.email ?? '')
  const [providerToken, setProviderToken] = useState('')

  const [baseUrl, setBaseUrl] = useState(defaultBaseUrl)
  const [directToken, setDirectToken] = useState('')

  const resolvedTitle =
    title ?? (isFr ? `Se connecter à ${appName}` : `Sign in to ${appName}`)

  return (
    <div
      data-slot="auth-sign-in-page"
      className={cn(
        'relative flex w-full flex-col items-center justify-center overflow-hidden bg-background px-4 text-foreground',
        embedded ? 'min-h-112 py-6' : 'min-h-dvh py-10',
        className,
      )}
    >
      {/* Subtle Cursor/Linear radial ambient glow */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_65%_40%_at_50%_0%,color-mix(in_oklch,var(--info)_12%,transparent),transparent_72%)]"
      />

      {/* Optional top-right locale & theme controls */}
      {(onToggleLocale || onToggleTheme) ? (
        <div className="absolute end-4 top-4 z-10 flex items-center gap-1">
          {onToggleLocale ? (
            <Button
              variant="ghost"
              size="xs"
              onClick={onToggleLocale}
              aria-label="Switch language"
            >
              <span>{(locale ?? 'en').slice(0, 2).toUpperCase()}</span>
            </Button>
          ) : null}
          {onToggleTheme ? (
            <Button
              variant="ghost"
              size="icon-xs"
              onClick={onToggleTheme}
              aria-label="Toggle theme"
            >
              {theme === 'dark' ? <Sun aria-hidden /> : <Moon aria-hidden />}
            </Button>
          ) : null}
        </div>
      ) : null}

      <div className="relative z-10 flex w-full max-w-[324px] flex-col items-center gap-7">
        <div className="flex flex-col items-center gap-3.5 text-center">
          {logo ? (
            <div className="flex h-10 min-w-10 items-center justify-center rounded-xl border border-border/80 bg-card px-2 shadow-sm">
              {logo}
            </div>
          ) : null}
          <div className="flex flex-col gap-1.5">
            <h1 className="text-lg font-semibold tracking-tight text-foreground">
              {resolvedTitle}
            </h1>
            {subtitle ? (
              <p className="max-w-[288px] text-xs leading-relaxed text-muted-foreground">
                {subtitle}
              </p>
            ) : null}
          </div>
        </div>

        <div className="flex w-full flex-col gap-3.5 rounded-xl border border-border/80 bg-card/90 p-5 shadow-sm backdrop-blur-md">
          {error ? (
            <p
              role="alert"
              className="rounded-xl border border-destructive/25 bg-destructive/10 px-3 py-2 text-xs text-destructive"
            >
              {error}
            </p>
          ) : null}

          {useIdentityStepForProviders &&
          activeIdentityProvider &&
          onSubmitProviderIdentity ? (
            <form
              data-slot="auth-provider-identity-form"
              className="flex flex-col gap-3"
              onSubmit={(event) => {
                event.preventDefault()
                const cleanHandle = (handle.trim().replace(/^@+/, '') || 'developer')
                  .replaceAll(/[^a-zA-Z0-9._:@+-]/g, '-')
                  .slice(0, 64)
                const cleanName = displayName.trim() || cleanHandle
                void onSubmitProviderIdentity({
                  provider: activeIdentityProvider.id,
                  handle: cleanHandle,
                  name: cleanName,
                  email: email.trim() || undefined,
                  accessToken: providerToken.trim() || undefined,
                })
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setActiveIdentityProvider(null)}
                  className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
                >
                  <ArrowLeft className="size-3.5" aria-hidden />
                  <span>{isFr ? 'Retour' : 'Back'}</span>
                </button>
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground">
                  <AuthProviderGlyph provider={activeIdentityProvider.id} className="size-3.5" />
                  <span>{activeIdentityProvider.label}</span>
                </span>
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="auth-handle-input">
                  {isFr
                    ? `Identifiant ${activeIdentityProvider.label}`
                    : `${activeIdentityProvider.label} username`}
                </Label>
                <Input
                  id="auth-handle-input"
                  autoFocus
                  value={handle}
                  onChange={(event) => setHandle(event.target.value)}
                  placeholder="paul"
                  required
                />
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div className="flex flex-col gap-1">
                  <Label htmlFor="auth-name-input">{isFr ? 'Nom affiché' : 'Display name'}</Label>
                  <Input
                    id="auth-name-input"
                    value={displayName}
                    onChange={(event) => setDisplayName(event.target.value)}
                    placeholder="Paul"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <Label htmlFor="auth-email-input">Email</Label>
                  <Input
                    id="auth-email-input"
                    type="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="paul@dev.local"
                  />
                </div>
              </div>

              {activeIdentityProvider.id !== 'google' ? (
                <div className="flex flex-col gap-1">
                  <Label htmlFor="auth-pat-input">
                    {isFr
                      ? `Jeton ${activeIdentityProvider.label} (optionnel)`
                      : `${activeIdentityProvider.label} token (optional)`}
                  </Label>
                  <PasswordInput
                    id="auth-pat-input"
                    value={providerToken}
                    onChange={(event) => setProviderToken(event.target.value)}
                    placeholder={
                      activeIdentityProvider.id === 'gitlab' ? 'glpat-...' : 'ghp_...'
                    }
                  />
                </div>
              ) : null}

              <Button
                type="submit"
                size="sm"
                className="w-full"
                loading={busyProvider === activeIdentityProvider.id}
              >
                <AuthProviderGlyph provider={activeIdentityProvider.id} className="size-3.5" />
                <span>
                  {isFr
                    ? `Continuer avec ${activeIdentityProvider.label}`
                    : `Continue with ${activeIdentityProvider.label}`}
                </span>
              </Button>
            </form>
          ) : showTokenForm && onConnectToken ? (
            <form
              data-slot="auth-direct-token-form"
              className="flex flex-col gap-3"
              onSubmit={(event) => {
                event.preventDefault()
                if (!directToken.trim()) return
                void onConnectToken({
                  baseUrl: baseUrl.trim() || undefined,
                  token: directToken.trim(),
                })
              }}
            >
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setShowTokenForm(false)}
                  className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
                >
                  <ArrowLeft className="size-3.5" aria-hidden />
                  <span>{isFr ? 'Retour' : 'Back'}</span>
                </button>
                <span className="text-xs font-medium text-foreground">
                  {tokenLabel ?? (isFr ? 'Clé d’accès directe' : 'Direct token')}
                </span>
              </div>

              {showBaseUrl ? (
                <div className="flex flex-col gap-1">
                  <Label htmlFor="auth-base-url">Base URL</Label>
                  <Input
                    id="auth-base-url"
                    value={baseUrl}
                    onChange={(event) => setBaseUrl(event.target.value)}
                    placeholder="http://127.0.0.1:18920/v1"
                  />
                </div>
              ) : null}

              <div className="flex flex-col gap-1">
                <Label htmlFor="auth-bearer-token">{tokenLabel ?? 'Bearer Token'}</Label>
                <PasswordInput
                  id="auth-bearer-token"
                  autoFocus
                  value={directToken}
                  onChange={(event) => setDirectToken(event.target.value)}
                  placeholder={tokenPlaceholder}
                  required
                />
              </div>

              <Button
                type="submit"
                size="sm"
                className="w-full"
                loading={busyProvider === 'token'}
                disabled={!directToken.trim()}
              >
                <KeyRound aria-hidden />
                <span>{isFr ? 'Se connecter' : 'Sign in'}</span>
              </Button>
            </form>
          ) : (
            <div className="flex flex-col gap-3">
              {providers.map((provider, index) => {
                const isBusy = busyProvider === provider.id
                const isPrimary = index === 0
                return (
                  <button
                    key={provider.id}
                    type="button"
                    data-slot={`auth-provider-${provider.id}`}
                    disabled={busyProvider !== null}
                    onClick={() => {
                      if (useIdentityStepForProviders && onSubmitProviderIdentity) {
                        setHandle((prev) => prev || defaultIdentity?.handle || '')
                        setDisplayName((prev) => prev || defaultIdentity?.name || '')
                        setEmail((prev) => prev || defaultIdentity?.email || '')
                        setActiveIdentityProvider(provider)
                        return
                      }
                      void onSignInWithProvider?.(provider.id)
                    }}
                    className={cn(
                      'inline-flex h-8 w-full cursor-pointer items-center justify-center gap-2 rounded-lg border px-3 text-xs font-medium transition-all outline-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-60',
                      isPrimary
                        ? 'border-transparent bg-foreground text-background shadow-2xs hover:opacity-92'
                        : 'border-border/80 bg-muted/35 text-foreground hover:bg-muted/70',
                    )}
                  >
                    {isBusy ? (
                      <Spinner className="size-3.5" />
                    ) : (
                      provider.icon ?? (
                        <AuthProviderGlyph provider={provider.id} className="size-3.5" />
                      )
                    )}
                    <span>
                      {isFr
                        ? `Continuer avec ${provider.label}`
                        : `Continue with ${provider.label}`}
                    </span>
                  </button>
                )
              })}

              {(onConnectToken || onTryDemo) ? (
                <>
                  <div className="relative my-1 flex items-center justify-center">
                    <div className="absolute inset-x-0 border-t border-border/65" />
                    <span className="relative bg-card px-2.5 text-[11px] text-muted-foreground">
                      {isFr ? 'ou' : 'or'}
                    </span>
                  </div>

                  <div className="flex items-center justify-center gap-2.5">
                    {onConnectToken ? (
                      <Button
                        variant="ghost"
                        size="xs"
                        className="flex-1"
                        onClick={() => setShowTokenForm(true)}
                      >
                        <KeyRound aria-hidden />
                        <span>{tokenLabel ?? (isFr ? 'Clé d’accès /v1' : 'Use /v1 token')}</span>
                      </Button>
                    ) : null}

                    {onTryDemo ? (
                      <Button
                        variant="ghost"
                        size="xs"
                        className="flex-1"
                        onClick={onTryDemo}
                      >
                        <Play aria-hidden />
                        <span>{isFr ? 'Mode Démo' : 'Interactive demo'}</span>
                      </Button>
                    ) : null}
                  </div>
                </>
              ) : null}
            </div>
          )}
        </div>

        {footerNote ? (
          <p className="text-center text-[11px] text-muted-foreground/80 sm:whitespace-nowrap">
            {footerNote}
          </p>
        ) : null}
      </div>
    </div>
  )
}
