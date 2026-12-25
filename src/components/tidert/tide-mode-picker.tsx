'use client'

import { useState } from 'react'
import { Lightbulb, Map as MapIcon, Shield, Sparkles, Wrench } from 'lucide-react'

import { useTideRuntime } from '@/components/tidert/tide-provider'
import { Button } from '@/components/ui/button'
import { ModeSwitchBar, type ModeSwitchRequest } from '@/components/ui/mode-switch-bar'
import { SlidingTabs } from '@/components/ui/sliding-tabs'
import type { TideRuntimeStore } from '@/lib/tidert/client'
import { selectPendingModeSwitches } from '@/lib/tidert/reducer'
import type { TideAgentMode } from '@/lib/tidert/types'

function ModeIcon({ icon, className = 'size-[15px]' }: { icon?: string; className?: string }) {
  switch (icon) {
    case 'map':
      return <MapIcon className={className} aria-hidden />
    case 'wrench':
      return <Wrench className={className} aria-hidden />
    case 'shield':
      return <Shield className={className} aria-hidden />
    case 'lightbulb':
      return <Lightbulb className={className} aria-hidden />
    default:
      return <Sparkles className={className} aria-hidden />
  }
}

function resolveModeLabel(mode: TideAgentMode, locale?: string): string {
  if (locale) {
    const short = locale.split('-')[0] ?? locale
    const localized = mode.i18n?.[locale]?.label ?? mode.i18n?.[short]?.label
    if (localized) return localized
  }
  return mode.label || mode.id.charAt(0).toUpperCase() + mode.id.slice(1)
}

function resolveModeDescription(mode: TideAgentMode, locale?: string): string | undefined {
  if (locale) {
    const short = locale.split('-')[0] ?? locale
    const localized = mode.i18n?.[locale]?.description ?? mode.i18n?.[short]?.description
    if (localized) return localized
  }
  return mode.description
}

function formatFallbackModeName(id?: string, label?: string): string {
  if (label && label.trim()) return label.trim()
  if (!id) return 'Mode'
  return id.charAt(0).toUpperCase() + id.slice(1)
}

/**
 * Dynamic manifest mode selector driven 100% by `GET /v1/agents/{agent}` (`interface.modes`).
 * Renders whatever modes the agent author declared in `app.yaml` (`runtime.modes`) with localized `i18n` labels.
 */
export function TideModePicker({
  store,
  modes: explicitModes,
  locale,
  variant = 'pills',
  showDescription = false,
}: {
  store?: TideRuntimeStore
  modes?: TideAgentMode[]
  locale?: string
  variant?: 'pills' | 'tabs'
  showDescription?: boolean
}) {
  const { state, setMode } = useTideRuntime(store)
  const modes = explicitModes ?? state.agentInterface?.modes ?? []

  if (modes.length === 0) return null

  const activeId =
    state.mode ??
    state.agentInterface?.default_mode ??
    modes.find((entry) => entry.default)?.id ??
    modes[0]?.id ??
    ''
  const activeMode = modes.find((entry) => entry.id === activeId)

  return (
    <div className="flex flex-col gap-1.5">
      {variant === 'tabs' ? (
        <SlidingTabs
          value={activeId}
          onChange={(nextId) => setMode(nextId)}
          tabs={modes.map((mode) => ({
            id: mode.id,
            label: resolveModeLabel(mode, locale),
          }))}
        />
      ) : (
        <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Agent modes">
          {modes.map((mode) => {
            const isSelected = mode.id === activeId
            const label = resolveModeLabel(mode, locale)
            return (
              <Button
                key={mode.id}
                variant={isSelected ? 'secondary' : 'ghost'}
                size="xs"
                aria-pressed={isSelected}
                title={resolveModeDescription(mode, locale)}
                onClick={() => setMode(mode.id)}
              >
                <ModeIcon icon={mode.icon} />
                <span>{label}</span>
              </Button>
            )
          })}
        </div>
      )}
      {showDescription && activeMode ? (
        <p className="text-xs text-muted-foreground">
          {resolveModeDescription(activeMode, locale)}
        </p>
      ) : null}
    </div>
  )
}

/**
 * Connected TideRT `/v1` opt-out draining mode-switch bar.
 *
 * Driven automatically when an agent with `agent_can_switch_mode: true`
 * invokes `change_mode` (`approval.requested` with `kind === "mode_switch"`).
 * Applies automatically when the bottom draining bar empties unless the user
 * clicks Cancel (`POST /v1/conversations/{id}/approvals/{id}` `{ decision: "deny" }`).
 */
export function TideModeSwitchBar({
  store,
  locale,
  className,
}: {
  store?: TideRuntimeStore
  locale?: string
  className?: string
}) {
  const { state, cancelModeSwitch } = useTideRuntime(store)
  const [cancellingId, setCancellingId] = useState<string | null>(null)
  const pendingSwitches = selectPendingModeSwitches(state)
  const current = pendingSwitches.at(-1) ?? null

  const declaredModes = state.agentInterface?.modes ?? []
  const fromDef = current?.fromMode
    ? declaredModes.find((entry) => entry.id === current.fromMode)
    : undefined
  const toDef = current?.toMode
    ? declaredModes.find((entry) => entry.id === current.toMode)
    : undefined

  const request: ModeSwitchRequest | null = current
    ? {
        id: current.id,
        from: fromDef
          ? resolveModeLabel(fromDef, locale)
          : formatFallbackModeName(current.fromMode, current.fromLabel),
        to: toDef
          ? resolveModeLabel(toDef, locale)
          : formatFallbackModeName(current.toMode, current.toLabel),
        fromIcon: fromDef?.icon ? <ModeIcon icon={fromDef.icon} className="size-3.5" /> : undefined,
        toIcon: toDef?.icon ? <ModeIcon icon={toDef.icon} className="size-3.5" /> : undefined,
        reason: current.reason,
        durationSec: Math.max(
          0.6,
          (current.timeoutMs && current.timeoutMs > 0 ? current.timeoutMs : 10_000) / 1000,
        ),
      }
    : null

  return (
    <ModeSwitchBar
      request={request}
      locale={locale}
      cancelling={Boolean(current && cancellingId === current.id)}
      className={className}
      onCancel={(id) => {
        setCancellingId(id)
        void cancelModeSwitch(id).finally(() => {
          setCancellingId((prev) => (prev === id ? null : prev))
        })
      }}
    />
  )
}

export const TideModeSwitchBanner = TideModeSwitchBar
