'use client'

import { type ReactNode, useState } from 'react'
import {
  CheckCircle2,
  ExternalLink,
  KeyRound,
  Link2,
  Link2Off,
  Plug,
  ShieldCheck,
  X,
} from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { PasswordInput } from '@/components/ui/password-input'
import { cn } from '@/lib/utils'

export type ConnectorAuthMode = 'oauth2' | 'token_deposit'
export type ConnectorStatus = 'connected' | 'disconnected' | 'pending'

export type ConnectorItem = {
  id: string
  label?: string
  provider?: string
  description?: string
  icon?: ReactNode
  mode?: ConnectorAuthMode
  required?: boolean
  status: ConnectorStatus
}

function formatConnectorName(item: Pick<ConnectorItem, 'id' | 'label' | 'provider'>): string {
  if (item.label && item.label.trim()) return item.label.trim()
  const raw = item.provider || item.id
  return raw
    .replaceAll(/[_-]+/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase())
}

/**
 * Pure, backend-agnostic inline connection prompt card.
 *
 * Used whenever an agent or workflow pauses to let the user authorize an
 * OAuth integration or deposit a personal API token before continuing.
 */
export function ConnectorCard({
  connector,
  reason,
  onConnectOAuth,
  onSubmitToken,
  onSkip,
  busy = false,
  error,
  locale,
  className,
}: {
  connector: ConnectorItem
  reason?: string
  onConnectOAuth?: (connectorId: string) => void | Promise<void>
  onSubmitToken?: (connectorId: string, token: string, scope?: string) => void | Promise<void>
  onSkip?: (connectorId: string) => void
  busy?: boolean
  error?: string | null
  locale?: string
  className?: string
}) {
  const isFr = locale?.startsWith('fr') ?? false
  const [tokenOpen, setTokenOpen] = useState(connector.mode === 'token_deposit')
  const [tokenValue, setTokenValue] = useState('')
  const [tokenScope, setTokenScope] = useState('')

  const displayName = formatConnectorName(connector)
  const isConnected = connector.status === 'connected'
  const isPending = connector.status === 'pending'
  const isTokenMode = connector.mode === 'token_deposit'

  return (
    <div
      data-slot="connector-card"
      className={cn(
        'flex w-full flex-col gap-3 rounded-2xl border border-border/80 bg-card p-4 text-card-foreground shadow-xs',
        className,
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-2.5">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-info/12 text-info">
            {connector.icon ?? <Plug className="size-4" aria-hidden />}
          </span>
          <div className="flex min-w-0 flex-col gap-0.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="truncate text-sm font-semibold text-foreground">
                {displayName}
              </span>
              <Badge
                variant={isConnected ? 'green' : isPending ? 'amber' : 'outline'}
                size="sm"
              >
                {isConnected
                  ? isFr
                    ? 'Connecté'
                    : 'Connected'
                  : isPending
                    ? isFr
                      ? 'En attente'
                      : 'Pending'
                    : isTokenMode
                      ? 'Token'
                      : 'OAuth'}
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              {reason ||
                connector.description ||
                (isFr
                  ? `Connectez votre compte ${displayName} pour autoriser cet outil.`
                  : `Connect your ${displayName} account to authorize this tool.`)}
            </p>
          </div>
        </div>

        {isConnected ? (
          <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-success">
            <CheckCircle2 className="size-3.5" aria-hidden />
            <span>{isFr ? 'Actif' : 'Active'}</span>
          </span>
        ) : null}
      </div>

      {!isConnected && (tokenOpen || isTokenMode) && onSubmitToken ? (
        <form
          className="flex flex-col gap-2 rounded-xl bg-muted/45 p-2.5"
          onSubmit={(event) => {
            event.preventDefault()
            const trimmed = tokenValue.trim()
            if (!trimmed) return
            void Promise.resolve(
              onSubmitToken(connector.id, trimmed, tokenScope.trim() || undefined),
            ).then(() => {
              setTokenValue('')
              setTokenScope('')
            })
          }}
        >
          <PasswordInput
            value={tokenValue}
            onChange={(event) => setTokenValue(event.target.value)}
            placeholder={isFr ? 'Jeton ou clé API...' : 'Access token or API key...'}
            aria-label={isFr ? 'Jeton de connexion' : 'Connection token'}
          />
          <div className="flex items-center gap-2">
            <Input
              value={tokenScope}
              onChange={(event) => setTokenScope(event.target.value)}
              placeholder={isFr ? 'Scopes optionnels (ex: repo, read:org)' : 'Optional scopes'}
              aria-label={isFr ? 'Scopes optionnels' : 'Optional scopes'}
            />
            <Button
              type="submit"
              size="xs"
              loading={busy}
              disabled={!tokenValue.trim()}
            >
              <ShieldCheck aria-hidden />
              <span>{isFr ? 'Enregistrer' : 'Save'}</span>
            </Button>
          </div>
        </form>
      ) : null}

      {error ? (
        <p className="rounded-lg bg-destructive/10 px-2.5 py-1.5 text-xs text-destructive">
          {error}
        </p>
      ) : null}

      {!isConnected ? (
        <div className="flex flex-wrap items-center justify-end gap-2">
          {onSkip ? (
            <Button
              variant="ghost"
              size="xs"
              disabled={busy}
              onClick={() => onSkip(connector.id)}
            >
              <X aria-hidden />
              <span>{isFr ? 'Ignorer' : 'Skip'}</span>
            </Button>
          ) : null}

          {!isTokenMode && onSubmitToken ? (
            <Button
              variant="ghost"
              size="xs"
              disabled={busy}
              onClick={() => setTokenOpen((open) => !open)}
            >
              <KeyRound aria-hidden />
              <span>{isFr ? 'Clé / Token' : 'Use token'}</span>
            </Button>
          ) : null}

          {!isTokenMode && onConnectOAuth ? (
            <Button
              size="xs"
              loading={busy}
              onClick={() => {
                void onConnectOAuth(connector.id)
              }}
            >
              <ExternalLink aria-hidden />
              <span>
                {isPending
                  ? isFr
                    ? 'Vérifier la connexion'
                    : 'Verify connection'
                  : isFr
                    ? `Connecter ${displayName}`
                    : `Connect ${displayName}`}
              </span>
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

/**
 * Pure, backend-agnostic list manager for external OAuth and token connectors.
 */
export function ConnectorList({
  connectors,
  onConnectOAuth,
  onSubmitToken,
  onDisconnect,
  busyId,
  error,
  emptyLabel,
  locale,
  className,
}: {
  connectors: ConnectorItem[]
  onConnectOAuth?: (connectorId: string) => void | Promise<void>
  onSubmitToken?: (connectorId: string, token: string, scope?: string) => void | Promise<void>
  onDisconnect?: (connectorId: string) => void | Promise<void>
  busyId?: string | null
  error?: string | null
  emptyLabel?: string
  locale?: string
  className?: string
}) {
  const isFr = locale?.startsWith('fr') ?? false
  const [expandedTokenId, setExpandedTokenId] = useState<string | null>(null)
  const [tokenDraft, setTokenDraft] = useState('')

  if (connectors.length === 0) {
    return (
      <div
        data-slot="connector-list-empty"
        className={cn(
          'flex flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-border/70 px-4 py-6 text-center',
          className,
        )}
      >
        <Plug className="size-4 text-muted-foreground" aria-hidden />
        <p className="text-xs text-muted-foreground">
          {emptyLabel ??
            (isFr
              ? 'Aucun connecteur utilisateur requis.'
              : 'No user connectors configured.')}
        </p>
      </div>
    )
  }

  return (
    <div data-slot="connector-list" className={cn('flex flex-col gap-2.5', className)}>
      {error ? (
        <p className="rounded-lg bg-destructive/10 px-2.5 py-1.5 text-xs text-destructive">
          {error}
        </p>
      ) : null}

      {connectors.map((item) => {
        const name = formatConnectorName(item)
        const isConnected = item.status === 'connected'
        const isBusy = busyId === item.id
        const isTokenEntry = expandedTokenId === item.id

        return (
          <div
            key={item.id}
            data-slot="connector-row"
            className="flex flex-col gap-1.5 rounded-lg border border-border/75 bg-card/80 px-2.5 py-2"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className={cn(
                    'flex size-6 shrink-0 items-center justify-center rounded-md',
                    isConnected
                      ? 'bg-success/12 text-success'
                      : 'bg-muted text-muted-foreground',
                  )}
                >
                  {item.icon ?? <Link2 className="size-3" aria-hidden />}
                </span>
                <div className="flex min-w-0 flex-col">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-xs font-semibold text-foreground">
                      {name}
                    </span>
                    {item.required ? (
                      <Badge variant="outline" size="sm">
                        {isFr ? 'Requis' : 'Required'}
                      </Badge>
                    ) : null}
                  </div>
                  <span className="truncate text-[11px] text-muted-foreground">
                    {isConnected
                      ? isFr
                        ? 'Compte connecté'
                        : 'Account connected'
                      : item.mode === 'token_deposit'
                        ? isFr
                          ? 'Jeton personnel requis'
                          : 'Personal token required'
                        : 'OAuth 2.0'}
                  </span>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1">
                {isConnected ? (
                  onDisconnect ? (
                    <Button
                      variant="ghost"
                      size="xs"
                      loading={isBusy}
                      onClick={() => {
                        void onDisconnect(item.id)
                      }}
                    >
                      <Link2Off aria-hidden />
                      <span>{isFr ? 'Déconnecter' : 'Disconnect'}</span>
                    </Button>
                  ) : (
                    <Badge variant="green" size="sm">
                      {isFr ? 'Connecté' : 'Connected'}
                    </Badge>
                  )
                ) : (
                  <>
                    {onSubmitToken ? (
                      <Button
                        variant={item.mode === 'token_deposit' ? 'secondary' : 'ghost'}
                        size="xs"
                        disabled={isBusy}
                        onClick={() => {
                          setExpandedTokenId((prev) => (prev === item.id ? null : item.id))
                          setTokenDraft('')
                        }}
                      >
                        <KeyRound aria-hidden />
                        <span>{isFr ? 'Jeton' : 'Token'}</span>
                      </Button>
                    ) : null}

                    {item.mode !== 'token_deposit' && onConnectOAuth ? (
                      <Button
                        size="xs"
                        loading={isBusy}
                        onClick={() => {
                          void onConnectOAuth(item.id)
                        }}
                      >
                        <ExternalLink aria-hidden />
                        <span>{isFr ? 'Connecter' : 'Connect'}</span>
                      </Button>
                    ) : null}
                  </>
                )}
              </div>
            </div>

            {!isConnected && isTokenEntry && onSubmitToken ? (
              <form
                className="flex items-center gap-1.5 pt-0.5"
                onSubmit={(event) => {
                  event.preventDefault()
                  const trimmed = tokenDraft.trim()
                  if (!trimmed) return
                  void Promise.resolve(onSubmitToken(item.id, trimmed)).then(() => {
                    setTokenDraft('')
                    setExpandedTokenId(null)
                  })
                }}
              >
                <div className="min-w-0 flex-1">
                  <PasswordInput
                    value={tokenDraft}
                    onChange={(event) => setTokenDraft(event.target.value)}
                    placeholder={isFr ? 'Coller le jeton d’accès...' : 'Paste access token...'}
                    aria-label={isFr ? 'Jeton d’accès' : 'Access token'}
                  />
                </div>
                <Button
                  type="submit"
                  size="xs"
                  loading={isBusy}
                  disabled={!tokenDraft.trim()}
                >
                  <span>{isFr ? 'Valider' : 'Save'}</span>
                </Button>
              </form>
            ) : null}
          </div>
        )
      })}
    </div>
  )
}
