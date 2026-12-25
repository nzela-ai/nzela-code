import { type ReactNode, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'

import { cn } from '@/lib/utils'

type Tab<T extends string> = {
  id: T
  label: ReactNode

  icon?: ReactNode
  tip?: string
}
type Pill = { x: number; width: number; y: number; height: number }
type Span = { left: number; width: number }

export type SlidingTabsIndicator = 'pill' | 'underline'
export type SlidingTabsIcons = 'active' | 'all'

const UNDERLINE_HEIGHT = 2

export function SlidingTabs<T extends string>({
  tabs,
  value,
  onChange,
  indicator = 'pill',
  flat = false,
  icons = 'active',
  className,
  pillClassName,
  tabClassName,
  activeTabClassName,
}: {
  tabs: Tab<T>[]
  value: T
  onChange: (id: T) => void
  indicator?: SlidingTabsIndicator
  flat?: boolean
  icons?: SlidingTabsIcons
  className?: string
  pillClassName?: string
  tabClassName?: string
  activeTabClassName?: string
}) {
  const raised = indicator === 'pill' && !flat
  const track = useRef<HTMLDivElement>(null)
  const refs = useRef<Partial<Record<T, HTMLButtonElement | null>>>({})
  const labelRefs = useRef<Partial<Record<T, HTMLSpanElement | null>>>({})
  const iconRefs = useRef<Partial<Record<T, HTMLSpanElement | null>>>({})
  const [pill, setPill] = useState<Pill | null>(null)
  const [labels, setLabels] = useState<Partial<Record<T, Span>>>({})
  const [iconWidths, setIconWidths] = useState<Partial<Record<T, number>>>({})

  const shown = (tab: Tab<T>) => Boolean(tab.icon) && (icons === 'all' || tab.id === value)

  const place = useEffectEvent(() => {
    const root = track.current
    const tab = refs.current[value]
    if (!root || !tab) return

    const slots = [...root.querySelectorAll<HTMLElement>('[data-slot="sliding-tabs-icon"]')]
    const to = slots.map((slot) => slot.style.width)
    const from = slots.map((slot) => getComputedStyle(slot).width)
    for (const slot of slots) slot.style.transition = 'none'

    setPill({
      x: tab.offsetLeft,
      width: tab.offsetWidth,
      y: tab.offsetTop,
      height: tab.offsetHeight,
    })
    const next: Partial<Record<T, Span>> = {}
    for (const each of tabs) {
      const button = refs.current[each.id]
      const label = labelRefs.current[each.id]

      if (button && label) {
        next[each.id] = { left: button.offsetLeft + label.offsetLeft, width: label.offsetWidth }
      }
    }
    setLabels(next)

    for (const [index, slot] of slots.entries()) slot.style.width = from[index] ?? ''
    void root.offsetWidth
    for (const [index, slot] of slots.entries()) {
      slot.style.transition = ''
      slot.style.width = to[index] ?? ''
    }
  })

  useLayoutEffect(() => {
    const next: Partial<Record<T, number>> = {}
    for (const tab of tabs) {
      const icon = iconRefs.current[tab.id]
      if (icon) next[tab.id] = icon.offsetWidth
    }
    setIconWidths((current) =>
      Object.keys(next).length === Object.keys(current).length &&
      tabs.every((tab) => current[tab.id] === next[tab.id])
        ? current
        : next,
    )
  }, [tabs])

  useLayoutEffect(() => {
    place()
  }, [value, indicator, icons, iconWidths])

  useLayoutEffect(() => {
    let canceled = false

    void document.fonts.ready.then(() => {
      if (!canceled) place()
    })

    return () => {
      canceled = true
    }
  }, [value, indicator, icons])

  const bar =
    pill === null
      ? null
      : indicator === 'underline'
        ? {
            x: pill.x,
            width: pill.width,
            top: pill.y + pill.height - UNDERLINE_HEIGHT,
            height: UNDERLINE_HEIGHT,
          }
        : { x: pill.x + 1, width: pill.width - 2, top: pill.y + 1, height: pill.height - 2 }

  const activeClip = (id: T) => {
    const label = labels[id]
    if (!bar || !label) return undefined

    return `inset(0 ${label.left + label.width - (bar.x + bar.width)}px 0 ${bar.x - label.left}px)`
  }

  const iconSlot = (tab: Tab<T>, measured: boolean) =>
    tab.icon ? (
      <span
        data-slot="sliding-tabs-icon"
        data-shown={shown(tab) || undefined}
        className="sliding-tab-icon-slot flex justify-end"
        style={{ width: shown(tab) ? iconWidths[tab.id] : 0 }}
      >
        <span
          ref={
            measured
              ? (element) => {
                  iconRefs.current[tab.id] = element
                }
              : undefined
          }
          className="pointer-events-none flex w-max shrink-0 items-center pe-1.5"
        >
          <span aria-hidden className="sliding-tab-icon flex">
            {tab.icon}
          </span>
        </span>
      </span>
    ) : null

  return (

    <div
      ref={track}
      className={cn(
        'relative inline-flex items-center text-xs',
        indicator === 'pill' ? 'rounded-full bg-muted p-0.5' : 'gap-1 border-b border-border',
        className,
      )}
    >
      {bar ? (
        <span
          className={cn(
            'sliding-tab-pill pointer-events-none absolute left-0 rounded-full',
            raised ? 'sliding-tab-face' : indicator === 'pill' && 'bg-foreground shadow-sm',
            pillClassName,
          )}
          style={{
            transform: `translateX(${bar.x}px)`,
            width: bar.width,
            top: bar.top,
            height: bar.height,
          }}
        />
      ) : null}
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          data-slot="sliding-tabs-item"
          data-tip={tab.tip}
          data-current={tab.id === value || undefined}
          ref={(element) => {
            refs.current[tab.id] = element
          }}
          onClick={() => onChange(tab.id)}
          className={cn(
            'relative z-10 flex-none cursor-pointer rounded-full px-2.5 py-1 font-medium whitespace-nowrap text-muted-foreground transition-[transform,color,box-shadow] duration-150 ease-out hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none active:not-data-current:scale-[0.985] motion-reduce:transition-none motion-reduce:active:scale-100',

            raised && 'text-foreground/80 dark:text-muted-foreground',
            tabClassName,
          )}
        >
          <span
            className="relative grid"
            ref={(element) => {
              labelRefs.current[tab.id] = element
            }}
          >
            <span className={cn('col-start-1 row-start-1', tab.icon && 'flex items-center')}>
              {iconSlot(tab, true)}
              {tab.label}
            </span>
            {bar ? (
              <span
                aria-hidden
                className={cn(
                  'sliding-tab-active-label pointer-events-none col-start-1 row-start-1',
                  tab.icon && 'flex items-center',
                  activeTabClassName ??
                    (raised
                      ? 'text-foreground'
                      : indicator === 'pill'
                        ? 'text-background'
                        : 'text-foreground'),
                )}
                style={{ clipPath: activeClip(tab.id) }}
              >
                {iconSlot(tab, false)}
                {tab.label}
              </span>
            ) : null}
          </span>
        </button>
      ))}
    </div>
  )
}
