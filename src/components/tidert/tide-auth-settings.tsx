'use client'

import { type ComponentProps, type ReactNode, useEffect, useState } from 'react'
import {
  Keyboard,
  LogOut,
  Palette,
  Plug,
  SlidersHorizontal,
  User,
} from 'lucide-react'

import { TideConnectorsPanel } from '@/components/tidert/tide-connectors'
import { TideReasoningEffortPicker } from '@/components/tidert/tide-context-meter'
import { TideMark } from '@/components/tidert/tide-mark'
import { useTideRuntime } from '@/components/tidert/tide-provider'
import { TideSnippetsPanel } from '@/components/tidert/tide-snippets'
import {
  AppearanceSettingsPanel,
  AppSettingsDialog,
  type AppSettingsSection,
  type StudioSurfacePreset,
  type StudioThemeMode,
} from '@/components/ui/app-settings-dialog'
import {
  AuthProviderGlyph,
  AuthSignInPage,
  type AuthOAuthProviderId,
} from '@/components/ui/auth-sign-in'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Kbd, KbdGroup } from '@/components/ui/kbd'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  SidebarAccountFooter,
  type SidebarAccountUser,
} from '@/components/ui/sidebar-account-footer'
import type { TideRuntimeStore } from '@/lib/tidert/client'
import type { TideMeProfile } from '@/lib/tidert/types'

export function resolveSidebarUserFromMe(
  me: TideMeProfile | null | undefined,
  fallback?: Partial<SidebarAccountUser>,
): SidebarAccountUser {
  const claims = me?.user?.claims ?? {}
  const claimProvider =
    typeof claims.provider === 'string'
      ? (claims.provider as AuthOAuthProviderId)
      : undefined
  const claimHandle =
    typeof claims.handle === 'string' ? claims.handle : undefined
  const claimAvatar =
    typeof claims.avatar_url === 'string' ? claims.avatar_url : undefined

  const id =
    me?.user?.id ||
    me?.account?.id ||
    fallback?.id ||
    'operator'

  const provider = fallback?.provider ?? claimProvider
  const handle = fallback?.handle ?? claimHandle ?? me?.user?.id ?? me?.account?.id
  const avatarUrl =
    fallback?.avatarUrl ??
    claimAvatar ??
    (provider === 'github' && handle ? `https://github.com/${handle}.png?size=80` : undefined)

  return {
    id,
    name: me?.user?.name || fallback?.name || handle || id,
    handle,
    email: me?.user?.email || fallback?.email,
    avatarUrl,
    provider,
    plan: me?.plan?.name || me?.user?.plan || fallback?.plan,
  }
}

/**
 * Connected TideRT `/v1` Sign-In gate with `<TideMark />` brand default.
 */
export function TideAuthGate({
  logo,
  ...props
}: ComponentProps<typeof AuthSignInPage>) {
  return (
    <AuthSignInPage
      logo={logo ?? <TideMark className="size-6" />}
      {...props}
    />
  )
}

/**
 * Connected bottom-of-sidebar user profile & settings bar driven by `GET /v1/me`.
 */
export function TideAccountFooter({
  store,
  fallbackUser,
  onOpenSettings,
  onSignOut,
  locale,
  className,
}: {
  store?: TideRuntimeStore
  fallbackUser?: Partial<SidebarAccountUser>
  onOpenSettings?: (sectionId?: string) => void
  onSignOut?: () => void
  locale?: string
  className?: string
}) {
  const { state, loadMe } = useTideRuntime(store)

  useEffect(() => {
    if (!state.me) {
      void loadMe()
    }
  }, [loadMe, state.me])

  const user = resolveSidebarUserFromMe(state.me, fallbackUser)

  return (
    <SidebarAccountFooter
      user={user}
      onOpenSettings={onOpenSettings}
      onSignOut={onSignOut}
      locale={locale}
      className={className}
    />
  )
}

/**
 * Full Cursor-style Settings dialog wired directly onto TideRT `/v1`:
 * - Appearance & Studio Surface presets (`obsidian`, `midnight`, `graphite`, `aurora`)
 * - Account & `/v1/me` preferences (`timezone`, `locale`, `Sign out`)
 * - Runtime models & reasoning effort
 * - External OAuth connectors & saved prompt snippets
 * - Keyboard shortcuts reference
 */
export function TideSettingsDialog({
  open,
  onOpenChange,
  initialSection = 'appearance',
  store,
  fallbackUser,
  theme = 'dark',
  onThemeChange,
  surface = 'obsidian',
  onSurfaceChange,
  locale = 'fr',
  onLocaleChange,
  runtimeSectionExtra,
  onSignOut,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  initialSection?: string
  store?: TideRuntimeStore
  fallbackUser?: Partial<SidebarAccountUser>
  theme?: StudioThemeMode
  onThemeChange?: (next: StudioThemeMode) => void
  surface?: StudioSurfacePreset
  onSurfaceChange?: (next: StudioSurfacePreset) => void
  locale?: 'fr' | 'en'
  onLocaleChange?: (next: 'fr' | 'en') => void
  runtimeSectionExtra?: ReactNode
  onSignOut?: () => void
}) {
  const {
    state,
    setModel,
    loadMe,
    updateMePreferences,
  } = useTideRuntime(store)

  const [overrideSection, setOverrideSection] = useState<{
    base: string
    active: string
  } | null>(null)
  const activeSection =
    overrideSection?.base === initialSection
      ? overrideSection.active
      : initialSection
  const [tzDraft, setTzDraft] = useState('')
  const [savingPrefs, setSavingPrefs] = useState(false)

  useEffect(() => {
    if (!open) return
    void loadMe().then((profile) => {
      if (profile?.timezone) setTzDraft(profile.timezone)
    })
  }, [loadMe, open])

  const isFr = locale === 'fr'
  const user = resolveSidebarUserFromMe(state.me, fallbackUser)
  const declaredModels = state.agentInterface?.models ?? []

  const handleSaveTimezone = async () => {
    setSavingPrefs(true)
    try {
      await updateMePreferences({
        timezone: tzDraft.trim(),
        locale,
      })
    } finally {
      setSavingPrefs(false)
    }
  }

  const sections: AppSettingsSection[] = [
    {
      id: 'appearance',
      label: isFr ? 'Apparence' : 'Appearance',
      icon: <Palette aria-hidden />,
      description: isFr
        ? 'Thème, fond de l’application et langue de l’interface.'
        : 'Color mode, studio backdrop surface, and interface language.',
      content: (
        <AppearanceSettingsPanel
          theme={theme}
          onThemeChange={(next) => onThemeChange?.(next)}
          surface={surface}
          onSurfaceChange={(next) => onSurfaceChange?.(next)}
          locale={locale}
          onLocaleChange={(next) => {
            onLocaleChange?.(next)
            void updateMePreferences({ locale: next }).catch(() => {})
          }}
        />
      ),
    },
    {
      id: 'account',
      label: isFr ? 'Compte' : 'Account',
      icon: <User aria-hidden />,
      description: isFr
        ? 'Profil connecté, fuseau horaire runtime (/v1/me) et session.'
        : 'Signed-in identity, runtime time zone (/v1/me), and session.',
      content: (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/75 bg-card p-3.5">
            <div className="flex items-center gap-3">
              <Avatar>
                {user.avatarUrl ? (
                  <AvatarImage src={user.avatarUrl} alt={user.name || user.id} />
                ) : null}
                <AvatarFallback>
                  {(user.name || user.id).slice(0, 2).toUpperCase()}
                </AvatarFallback>
              </Avatar>
              <div className="flex flex-col gap-0.5">
                <div className="flex items-center gap-1.5">
                  <span className="text-sm font-semibold text-foreground">
                    {user.name || user.id}
                  </span>
                  {user.provider ? (
                    <Badge variant="secondary" size="sm">
                      <AuthProviderGlyph provider={user.provider} className="size-3" />
                      <span>{user.provider}</span>
                    </Badge>
                  ) : null}
                  {user.plan ? (
                    <Badge variant="outline" size="sm">
                      {user.plan}
                    </Badge>
                  ) : null}
                </div>
                <span className="text-xs text-muted-foreground">
                  {user.email || (user.handle ? `@${user.handle}` : user.id)}
                </span>
              </div>
            </div>

            {onSignOut ? (
              <Button variant="destructive" size="xs" onClick={onSignOut}>
                <LogOut aria-hidden />
                <span>{isFr ? 'Se déconnecter' : 'Sign out'}</span>
              </Button>
            ) : null}
          </div>

          <div className="flex flex-col gap-2 rounded-xl border border-border/75 bg-card p-3.5">
            <Label htmlFor="tide-settings-tz">
              {isFr ? 'Fuseau horaire (/v1/me)' : 'Time zone (/v1/me)'}
            </Label>
            <div className="flex items-center gap-2">
              <div className="min-w-0 flex-1">
                <Input
                  id="tide-settings-tz"
                  value={tzDraft}
                  onChange={(event) => setTzDraft(event.target.value)}
                  placeholder="Europe/Paris"
                />
              </div>
              <Button
                size="xs"
                loading={savingPrefs}
                onClick={() => void handleSaveTimezone()}
              >
                <span>{isFr ? 'Enregistrer' : 'Save'}</span>
              </Button>
            </div>
          </div>
        </div>
      ),
    },
    {
      id: 'runtime',
      label: isFr ? 'Modèles & Runtime' : 'Models & Runtime',
      icon: <SlidersHorizontal aria-hidden />,
      description: isFr
        ? 'Modèle par défaut, effort de raisonnement et connexion /v1.'
        : 'Default model, reasoning effort, and /v1 runtime connection.',
      content: (
        <div className="flex flex-col gap-4">
          {declaredModels.length > 0 ? (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-border/75 bg-card p-3.5">
              <div className="flex flex-col">
                <span className="text-xs font-semibold text-foreground">
                  {isFr ? 'Modèle actif' : 'Active model'}
                </span>
                <span className="text-[11px] text-muted-foreground">
                  {isFr
                    ? 'Modèle utilisé pour les prochains tours'
                    : 'Model used for upcoming turns'}
                </span>
              </div>
              <Select
                value={state.model ?? declaredModels[0]?.id ?? ''}
                onValueChange={(next) => {
                  if (next) setModel(next)
                }}
              >
                <SelectTrigger size="sm" className="w-52">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {declaredModels.map((m) => (
                    <SelectItem key={m.id} value={m.id}>
                      {m.id.split('/').at(-1) ?? m.id}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}

          <div className="flex items-center justify-between gap-3 rounded-xl border border-border/75 bg-card p-3.5">
            <div className="flex flex-col">
              <span className="text-xs font-semibold text-foreground">
                {isFr ? 'Effort de raisonnement' : 'Reasoning effort'}
              </span>
              <span className="text-[11px] text-muted-foreground">
                {isFr
                  ? 'Profondeur de réflexion du modèle'
                  : 'Thinking budget per turn'}
              </span>
            </div>
            <TideReasoningEffortPicker store={store} />
          </div>

          {runtimeSectionExtra}
        </div>
      ),
    },
    {
      id: 'extensions',
      label: isFr ? 'Connecteurs & Snippets' : 'Connectors & Snippets',
      icon: <Plug aria-hidden />,
      description: isFr
        ? 'Comptes externes OAuth / jetons MCP et prompts réutilisables.'
        : 'External OAuth / MCP connectors and saved prompt templates.',
      content: (
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <span className="text-xs font-semibold text-foreground">
              {isFr ? 'Connecteurs externes' : 'External connectors'}
            </span>
            <TideConnectorsPanel store={store} locale={locale} />
          </div>
          <div className="flex flex-col gap-2">
            <span className="text-xs font-semibold text-foreground">
              {isFr ? 'Snippets de prompts' : 'Prompt snippets'}
            </span>
            <TideSnippetsPanel store={store} locale={locale} />
          </div>
        </div>
      ),
    },
    {
      id: 'shortcuts',
      label: isFr ? 'Raccourcis clavier' : 'Shortcuts',
      icon: <Keyboard aria-hidden />,
      description: isFr
        ? 'Navigation rapide dans le studio.'
        : 'Fast keyboard navigation across the studio.',
      content: (
        <div className="flex flex-col gap-2 rounded-xl border border-border/75 bg-card p-3.5">
          {[
            {
              label: isFr ? 'Ouvrir les paramètres' : 'Open settings',
              keys: ['Ctrl', ','],
            },
            {
              label: isFr ? 'Afficher / masquer l’historique' : 'Toggle conversation sidebar',
              keys: ['Ctrl', 'B'],
            },
            {
              label: isFr ? 'Afficher / masquer le Studio Diff & Fichiers' : 'Toggle Workspace & Diff panel',
              keys: ['Ctrl', 'J'],
            },
            {
              label: isFr ? 'Nouvelle conversation' : 'New conversation',
              keys: ['Ctrl', 'Shift', 'O'],
            },
          ].map((row) => (
            <div
              key={row.label}
              className="flex items-center justify-between gap-2 border-b border-border/45 py-2 text-xs last:border-b-0"
            >
              <span className="text-foreground">{row.label}</span>
              <KbdGroup>
                {row.keys.map((k) => (
                  <Kbd key={k} size="sm">
                    {k}
                  </Kbd>
                ))}
              </KbdGroup>
            </div>
          ))}
        </div>
      ),
    },
  ]

  return (
    <AppSettingsDialog
      open={open}
      onOpenChange={onOpenChange}
      sections={sections}
      activeSection={activeSection}
      onSectionChange={(next) =>
        setOverrideSection({ base: initialSection, active: next })
      }
      locale={locale}
    />
  )
}
