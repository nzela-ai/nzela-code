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
const EPSILON = 0.05

function sameNumber(a: number, b: number): boolean {
  return Math.abs(a - b) < EPSILON
}

function samePill(a: Pill | null, b: Pill): boolean {
  if (!a) return false
  return (
    sameNumber(a.x, b.x) &&
    sameNumber(a.width, b.width) &&
    sameNumber(a.y, b.y) &&
    sameNumber(a.height, b.height)
  )
}

function sameLabels<T extends string>(
  a: Partial<Record<T, Span>>,
  b: Partial<Record<T, Span>>,
  tabs: Tab<T>[],
): boolean {
  const aKeys = Object.keys(a)
  const bKeys = Object.keys(b)
  if (aKeys.length !== bKeys.length) return false
  return tabs.every((tab) => {
    const prev = a[tab.id]
    const next = b[tab.id]
    if (!prev || !next) return prev === next
    return sameNumber(prev.left, next.left) && sameNumber(prev.width, next.width)
  })
}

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

    const rootRect = root.getBoundingClientRect()
    const rawScaleX = root.offsetWidth > 0 ? rootRect.width / root.offsetWidth : 1
    const rawScaleY = root.offsetHeight > 0 ? rootRect.height / root.offsetHeight : 1
    const scaleX = rawScaleX > 0 && Math.abs(rawScaleX - 1) > 0.02 ? rawScaleX : 1
    const scaleY = rawScaleY > 0 && Math.abs(rawScaleY - 1) > 0.02 ? rawScaleY : 1
    const scrollLeft = root.scrollLeft
    const scrollTop = root.scrollTop
    const borderLeft = root.clientLeft
    const borderTop = root.clientTop

    const measureBox = (el: HTMLElement) => {
      const rect = el.getBoundingClientRect()
      if (rect.width > 0 && rootRect.width > 0) {
        return {
          x: (rect.left - rootRect.left) / scaleX + scrollLeft - borderLeft,
          y: (rect.top - rootRect.top) / scaleY + scrollTop - borderTop,
          width: rect.width / scaleX,
          height: rect.height / scaleY,
        }
      }
      return {
        x: el.offsetLeft,
        y: el.offsetTop,
        width: el.offsetWidth,
        height: el.offsetHeight,
      }
    }

    const nextPill = measureBox(tab)
    setPill((current) => (samePill(current, nextPill) ? current : nextPill))

    const nextLabels: Partial<Record<T, Span>> = {}
    for (const each of tabs) {
      const button = refs.current[each.id]
      const label = labelRefs.current[each.id]

      if (button && label) {
        const labelRect = label.getBoundingClientRect()
        if (labelRect.width > 0 && rootRect.width > 0) {
          nextLabels[each.id] = {
            left: (labelRect.left - rootRect.left) / scaleX + scrollLeft - borderLeft,
            width: labelRect.width / scaleX,
          }
        } else {
          nextLabels[each.id] = {
            left: button.offsetLeft + label.offsetLeft,
            width: label.offsetWidth,
          }
        }
      }
    }
    setLabels((current) => (sameLabels(current, nextLabels, tabs) ? current : nextLabels))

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
  }, [tabs, value, indicator, icons, iconWidths, className, tabClassName])

  useLayoutEffect(() => {
    const root = track.current
    if (!root || typeof ResizeObserver === 'undefined') return

    const observer = new ResizeObserver(() => {
      place()
    })
    observer.observe(root)
    for (const tab of tabs) {
      const button = refs.current[tab.id]
      const label = labelRefs.current[tab.id]
      if (button) observer.observe(button)
      if (label) observer.observe(label)
    }

    return () => {
      observer.disconnect()
    }
  }, [tabs, value, indicator, icons])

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
        : { x: pill.x, width: pill.width, top: pill.y, height: pill.height }

  const activeClip = (id: T) => {
    const label = labels[id]
    if (!bar || !label) return 'inset(0 100% 0 100%)'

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
      onScroll={() => place()}
      className={cn(
        'relative inline-flex max-w-full items-center overflow-x-auto overflow-y-hidden text-xs [scrollbar-width:none] [&::-webkit-scrollbar]:hidden',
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
            'relative z-10 flex-none cursor-pointer rounded-full px-2.5 py-1 font-medium whitespace-nowrap text-muted-foreground transition-[color,box-shadow] duration-150 ease-out hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none motion-reduce:transition-none',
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
                  'sliding-tab-active-label pointer-events-none col-start-1 row-start-1 select-none',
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
