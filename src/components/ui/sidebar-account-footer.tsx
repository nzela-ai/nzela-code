'use client'

import type { ReactNode } from 'react'
import {
  ChevronsUpDown,
  LogOut,
  Palette,
  Settings,
  SlidersHorizontal,
} from 'lucide-react'

import { AuthProviderGlyph, type AuthOAuthProviderId } from '@/components/ui/auth-sign-in'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'

export type SidebarAccountUser = {
  id: string
  name?: string
  handle?: string
  email?: string
  avatarUrl?: string
  provider?: AuthOAuthProviderId
  plan?: string
}

function computeInitials(user: SidebarAccountUser): string {
  const source = (user.name || user.handle || user.email || user.id || 'U').trim()
  const parts = source.split(/[\s._-]+/).filter(Boolean)
  if (parts.length >= 2) {
    return `${parts[0]![0] ?? ''}${parts[1]![0] ?? ''}`.toUpperCase()
  }
  return source.slice(0, 2).toUpperCase()
}

/**
 * Pure, generic bottom-of-sidebar user profile & settings dock
 * (Cursor / Linear / Claude Desktop style).
 *
 * Mount at the bottom of a conversation history or project sidebar so users
 * always have 1-click access to their account menu, appearance, settings,
 * and sign-out action.
 */
export function SidebarAccountFooter({
  user,
  statusBadge,
  onOpenSettings,
  onSignOut,
  extraMenuItems,
  locale,
  className,
}: {
  user: SidebarAccountUser
  statusBadge?: ReactNode
  onOpenSettings?: (initialSection?: string) => void
  onSignOut?: () => void
  extraMenuItems?: ReactNode
  locale?: string
  className?: string
}) {
  const isFr = locale?.startsWith('fr') ?? false
  const displayName = user.name || user.handle || user.id
  const subtitle =
    user.handle && user.handle !== displayName
      ? `@${user.handle.replace(/^@+/, '')}`
      : user.email ||
        (user.provider
          ? `${user.provider.charAt(0).toUpperCase() + user.provider.slice(1)}`
          : user.id)

  return (
    <div
      data-slot="sidebar-account-footer"
      className={cn(
        'mt-auto flex w-full shrink-0 items-center justify-between gap-1 border-t border-border/65 pt-2.5',
        className,
      )}
    >
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <button
              type="button"
              data-slot="sidebar-account-trigger"
              className="group flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-xl px-2 py-1.5 text-start transition-colors outline-none hover:bg-muted/65 focus-visible:ring-2 focus-visible:ring-ring/50"
            />
          }
        >
          <div className="relative shrink-0">
            <Avatar size="sm">
              {user.avatarUrl ? (
                <AvatarImage src={user.avatarUrl} alt={displayName} />
              ) : null}
              <AvatarFallback>{computeInitials(user)}</AvatarFallback>
            </Avatar>
            {user.provider ? (
              <span
                aria-hidden
                className="absolute -end-0.5 -bottom-0.5 flex size-3.5 items-center justify-center rounded-full border border-background bg-card text-foreground shadow-2xs"
              >
                <AuthProviderGlyph provider={user.provider} className="size-2.5" />
              </span>
            ) : null}
          </div>

          <div className="flex min-w-0 flex-1 flex-col">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-xs font-semibold text-foreground">
                {displayName}
              </span>
              {user.plan ? (
                <Badge variant="outline" size="sm">
                  {user.plan}
                </Badge>
              ) : null}
              {statusBadge}
            </div>
            <span className="truncate text-[11px] text-muted-foreground">
              {subtitle}
            </span>
          </div>

          <ChevronsUpDown
            className="size-3.5 shrink-0 text-muted-foreground/70 transition-colors group-hover:text-foreground"
            aria-hidden
          />
        </DropdownMenuTrigger>

        <DropdownMenuContent size="sm" side="top" align="start" className="w-56">
          <DropdownMenuGroup>
            <DropdownMenuLabel>
              <div className="flex flex-col gap-0.5">
                <span className="truncate text-xs font-semibold text-foreground">
                  {displayName}
                </span>
                {user.email ? (
                  <span className="truncate text-[11px] font-normal text-muted-foreground">
                    {user.email}
                  </span>
                ) : (
                  <span className="truncate text-[11px] font-normal text-muted-foreground">
                    {subtitle}
                  </span>
                )}
              </div>
            </DropdownMenuLabel>
          </DropdownMenuGroup>

          <DropdownMenuSeparator />

          {onOpenSettings ? (
            <DropdownMenuGroup>
              <DropdownMenuItem onClick={() => onOpenSettings('general')}>
                <Settings aria-hidden />
                <span>{isFr ? 'Paramètres' : 'Settings'}</span>
                <DropdownMenuShortcut>⌘,</DropdownMenuShortcut>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => onOpenSettings('appearance')}>
                <Palette aria-hidden />
                <span>{isFr ? 'Apparence & Fond' : 'Appearance & Theme'}</span>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => onOpenSettings('runtime')}>
                <SlidersHorizontal aria-hidden />
                <span>{isFr ? 'Runtime & Modèles' : 'Runtime & Models'}</span>
              </DropdownMenuItem>
            </DropdownMenuGroup>
          ) : null}

          {extraMenuItems}

          {onSignOut ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onClick={onSignOut}>
                <LogOut aria-hidden />
                <span>{isFr ? 'Se déconnecter' : 'Sign out'}</span>
              </DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>

      {onOpenSettings ? (
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant="ghost"
                size="icon-sm"
                data-slot="sidebar-settings-button"
                aria-label={isFr ? 'Paramètres' : 'Settings'}
                onClick={() => onOpenSettings('appearance')}
              >
                <Settings aria-hidden />
              </Button>
            }
          />
          <TooltipContent>
            {isFr ? 'Paramètres (Ctrl+,)' : 'Settings (Ctrl+,)'}
          </TooltipContent>
        </Tooltip>
      ) : null}
    </div>
  )
}
