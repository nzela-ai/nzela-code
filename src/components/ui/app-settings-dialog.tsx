'use client'

import { type ReactNode, useEffect } from 'react'
import { Dialog as DialogPrimitive } from '@base-ui/react/dialog'
import { Check, Monitor, Moon, Sun, X } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import { SlidingTabs } from '@/components/ui/sliding-tabs'
import { cn } from '@/lib/utils'

export type StudioSurfacePreset = 'obsidian' | 'midnight' | 'graphite' | 'aurora'
export type StudioThemeMode = 'dark' | 'light' | 'system'

export type AppSettingsSection = {
  id: string
  label: string
  icon?: ReactNode
  description?: string
  content: ReactNode
}

/**
 * Pure, generic two-column application Settings modal (Cursor / Linear style).
 */
export function AppSettingsDialog({
  open,
  onOpenChange,
  title,
  sections,
  activeSection,
  onSectionChange,
  locale,
  className,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title?: string
  sections: AppSettingsSection[]
  activeSection: string
  onSectionChange: (sectionId: string) => void
  locale?: string
  className?: string
}) {
  const isFr = locale?.startsWith('fr') ?? false
  const current = sections.find((s) => s.id === activeSection) ?? sections[0] ?? null

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Backdrop
          data-slot="settings-backdrop"
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs transition-opacity duration-200 ease-out data-ending-style:opacity-0 data-starting-style:opacity-0"
        />
        <DialogPrimitive.Popup
          data-slot="app-settings-dialog"
          className={cn(
            'fixed top-1/2 left-1/2 z-50 flex h-[min(86dvh,560px)] w-[min(94vw,760px)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl border border-border/80 bg-popover text-popover-foreground shadow-2xl outline-hidden transition-[transform,opacity] duration-200 ease-out sm:flex-row data-ending-style:scale-96 data-ending-style:opacity-0 data-starting-style:scale-96 data-starting-style:opacity-0',
            className,
          )}
        >
          {/* Left Navigation Rail */}
          <aside className="flex shrink-0 flex-col border-b border-border/65 bg-muted/25 p-2.5 sm:w-52 sm:border-e sm:border-b-0">
            <div className="flex items-center justify-between px-2 py-1.5">
              <DialogPrimitive.Title className="text-xs font-semibold tracking-tight text-foreground">
                {title ?? (isFr ? 'Paramètres' : 'Settings')}
              </DialogPrimitive.Title>
              <DialogPrimitive.Close
                render={
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    aria-label={isFr ? 'Fermer' : 'Close'}
                    className="sm:hidden"
                  />
                }
              >
                <X aria-hidden />
              </DialogPrimitive.Close>
            </div>

            <nav
              aria-label={isFr ? 'Sections des paramètres' : 'Settings sections'}
              className="mt-1 flex gap-1 overflow-x-auto sm:flex-col sm:overflow-visible"
            >
              {sections.map((section) => {
                const selected = section.id === current?.id
                return (
                  <button
                    key={section.id}
                    type="button"
                    data-slot={`settings-tab-${section.id}`}
                    onClick={() => onSectionChange(section.id)}
                    className={cn(
                      'inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-start text-xs font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/50',
                      selected
                        ? 'bg-secondary text-foreground'
                        : 'text-muted-foreground hover:bg-muted/65 hover:text-foreground',
                    )}
                  >
                    {section.icon ? (
                      <span className="shrink-0 [&_svg]:size-[15px]">{section.icon}</span>
                    ) : null}
                    <span className="truncate">{section.label}</span>
                  </button>
                )
              })}
            </nav>
          </aside>

          {/* Right Active Section Pane */}
          <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
            <div className="flex shrink-0 items-start justify-between gap-2 border-b border-border/60 px-5 py-3.5">
              <div className="flex flex-col gap-0.5">
                <h2 className="text-sm font-semibold text-foreground">
                  {current?.label}
                </h2>
                {current?.description ? (
                  <p className="text-xs text-muted-foreground">
                    {current.description}
                  </p>
                ) : null}
              </div>

              <DialogPrimitive.Close
                render={
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    aria-label={isFr ? 'Fermer les paramètres' : 'Close settings'}
                    className="hidden sm:inline-flex"
                  />
                }
              >
                <X aria-hidden />
              </DialogPrimitive.Close>
            </div>

            <ScrollArea className="min-h-0 flex-1">
              <div className="p-5">{current?.content}</div>
            </ScrollArea>
          </div>
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}

const SURFACE_SWATCHES: Array<{
  id: StudioSurfacePreset
  labelFr: string
  labelEn: string
  descFr: string
  descEn: string
  previewBg: string
  previewCard: string
  previewAccent: string
}> = [
  {
    id: 'obsidian',
    labelFr: 'Obsidian',
    labelEn: 'Obsidian',
    descFr: 'Contraste pur et neutre',
    descEn: 'Pure high-contrast neutral',
    previewBg: 'bg-[#0c0c0d]',
    previewCard: 'bg-[#18181b]',
    previewAccent: 'bg-zinc-400',
  },
  {
    id: 'midnight',
    labelFr: 'Midnight',
    labelEn: 'Midnight',
    descFr: 'Ardoise bleutée profonde',
    descEn: 'Deep slate-blue studio',
    previewBg: 'bg-[#0d111a]',
    previewCard: 'bg-[#161c2a]',
    previewAccent: 'bg-sky-400',
  },
  {
    id: 'graphite',
    labelFr: 'Graphite',
    labelEn: 'Graphite',
    descFr: 'Carbone chaud et doux',
    descEn: 'Warm stone carbon',
    previewBg: 'bg-[#121110]',
    previewCard: 'bg-[#1d1b19]',
    previewAccent: 'bg-amber-300',
  },
  {
    id: 'aurora',
    labelFr: 'Aurora',
    labelEn: 'Aurora',
    descFr: 'Halo ambiant subtil',
    descEn: 'Subtle ambient glow',
    previewBg: 'bg-linear-to-br from-[#0c1322] via-[#0d1017] to-[#0a1818]',
    previewCard: 'bg-[#151d29]',
    previewAccent: 'bg-teal-400',
  },
]

/**
 * Applies `theme` (`dark` | `light` | `system`) and `surface` (`obsidian` | `midnight` | `graphite` | `aurora`)
 * directly onto `document.documentElement`.
 */
export function useDocumentStudioAppearance(
  theme: StudioThemeMode,
  surface: StudioSurfacePreset,
) {
  useEffect(() => {
    const root = document.documentElement
    root.dataset.studioSurface = surface

    const applyDark = (isDark: boolean) => {
      if (isDark) root.classList.add('dark')
      else root.classList.remove('dark')
    }

    if (theme === 'system') {
      const mql = window.matchMedia('(prefers-color-scheme: dark)')
      applyDark(mql.matches)
      const onChange = (e: MediaQueryListEvent) => applyDark(e.matches)
      mql.addEventListener('change', onChange)
      return () => mql.removeEventListener('change', onChange)
    }

    applyDark(theme === 'dark')
  }, [surface, theme])
}

/**
 * Reusable Appearance & Background presets panel for `<AppSettingsDialog />`.
 */
export function AppearanceSettingsPanel({
  theme,
  onThemeChange,
  surface,
  onSurfaceChange,
  locale,
  onLocaleChange,
}: {
  theme: StudioThemeMode
  onThemeChange: (next: StudioThemeMode) => void
  surface: StudioSurfacePreset
  onSurfaceChange: (next: StudioSurfacePreset) => void
  locale?: 'fr' | 'en'
  onLocaleChange?: (next: 'fr' | 'en') => void
}) {
  const isFr = locale === 'fr'

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <span className="text-xs font-semibold text-foreground">
          {isFr ? 'Mode de couleur' : 'Color mode'}
        </span>
        <div className="grid grid-cols-3 gap-2">
          {(
            [
              {
                id: 'dark',
                label: isFr ? 'Sombre' : 'Dark',
                icon: <Moon className="size-3.25" aria-hidden />,
              },
              {
                id: 'light',
                label: isFr ? 'Clair' : 'Light',
                icon: <Sun className="size-3.25" aria-hidden />,
              },
              {
                id: 'system',
                label: isFr ? 'Système' : 'System',
                icon: <Monitor className="size-3.25" aria-hidden />,
              },
            ] as const
          ).map((opt) => {
            const active = theme === opt.id
            return (
              <button
                key={opt.id}
                type="button"
                data-slot={`theme-mode-${opt.id}`}
                onClick={() => onThemeChange(opt.id)}
                className={cn(
                  'flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-all outline-none focus-visible:ring-2 focus-visible:ring-ring/50',
                  active
                    ? 'border-info bg-info/10 text-foreground'
                    : 'border-border/75 bg-card text-muted-foreground hover:border-border hover:text-foreground',
                )}
              >
                {opt.icon}
                <span>{opt.label}</span>
              </button>
            )
          })}
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex flex-col gap-0.5">
          <span className="text-xs font-semibold text-foreground">
            {isFr ? 'Fond de l’application' : 'Studio surface'}
          </span>
          <span className="text-[11px] text-muted-foreground">
            {isFr
              ? 'Personnalisez la teinte et l’ambiance visuelle de l’espace de travail.'
              : 'Customize the ambient tone and backdrop of your workspace.'}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          {SURFACE_SWATCHES.map((preset) => {
            const active = surface === preset.id
            return (
              <button
                key={preset.id}
                type="button"
                data-slot={`surface-preset-${preset.id}`}
                onClick={() => onSurfaceChange(preset.id)}
                className={cn(
                  'group flex cursor-pointer flex-col gap-2 rounded-xl border p-2.5 text-start transition-all outline-none focus-visible:ring-2 focus-visible:ring-ring/50',
                  active
                    ? 'border-info bg-info/8 ring-1 ring-info/35'
                    : 'border-border/75 bg-card hover:border-border',
                )}
              >
                <div
                  aria-hidden
                  className={cn(
                    'flex h-12 w-full items-end gap-1.5 overflow-hidden rounded-lg border border-white/10 p-2',
                    preset.previewBg,
                  )}
                >
                  <div className={cn('h-full w-6 rounded-sm border border-white/8', preset.previewCard)} />
                  <div className={cn('flex h-full flex-1 flex-col justify-between rounded-sm border border-white/8 p-1.5', preset.previewCard)}>
                    <div className={cn('h-1 w-8 rounded-full opacity-80', preset.previewAccent)} />
                    <div className="h-1 w-12 rounded-full bg-white/20" />
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-col">
                    <span className="truncate text-xs font-semibold text-foreground">
                      {isFr ? preset.labelFr : preset.labelEn}
                    </span>
                    <span className="truncate text-[11px] text-muted-foreground">
                      {isFr ? preset.descFr : preset.descEn}
                    </span>
                  </div>
                  {active ? (
                    <span className="flex size-4 shrink-0 items-center justify-center rounded-full bg-info text-white">
                      <Check className="size-2.5" aria-hidden />
                    </span>
                  ) : null}
                </div>
              </button>
            )
          })}
        </div>
      </div>

      {onLocaleChange && locale ? (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-border/75 bg-card px-3.5 py-2.5">
          <div className="flex flex-col">
            <span className="text-xs font-semibold text-foreground">
              {isFr ? 'Langue de l’interface' : 'Interface language'}
            </span>
            <span className="text-[11px] text-muted-foreground">
              {isFr ? 'Synchronisée avec vos préférences' : 'Synced with your preferences'}
            </span>
          </div>
          <SlidingTabs
            value={locale}
            onChange={onLocaleChange}
            tabs={[
              { id: 'fr', label: 'Français' },
              { id: 'en', label: 'English' },
            ]}
          />
        </div>
      ) : null}
    </div>
  )
}
