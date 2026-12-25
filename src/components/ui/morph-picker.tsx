'use client'
import * as React from 'react'
import { useDirection } from '@base-ui/react/direction-provider'
import { motion, useReducedMotion } from 'motion/react'

import {
  Combobox,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  ComboboxSearch,
} from '@/components/ui/combobox'
import { cn } from '@/lib/utils'
import { ChevronDown } from "lucide-react"

const MORPH_WIDTH = 288

const MORPH_OPEN = { duration: 0.22, ease: [0.23, 1, 0.32, 1] } as const
const MORPH_CLOSE = { duration: 0.2, ease: [0.4, 0, 0.2, 1] } as const
const MORPH_SWAP = { duration: 0.15, ease: [0.23, 1, 0.32, 1] } as const

const MORPH_SWAP_BACK = { duration: 0.16, delay: 0.06, ease: [0.23, 1, 0.32, 1] } as const
const LIST_LEAVE = { duration: 0.14, ease: [0.4, 0, 0.6, 1] } as const

function MorphPicker<Option extends { code: string; name: string }>({
  options,
  value,
  onValueChange,
  filter,
  label,
  search,
  children,
  settled = children,
  row,
  anchor = 'end',
  within,
  drift = 12,
  afterPick,
  disabled = false,
  className,
}: {
  options: readonly Option[]
  value: Option
  onValueChange: (next: Option) => void

  filter: (options: readonly Option[], query: string) => readonly Option[]

  label: string
  search: { label: string; empty: string }

  children: React.ReactNode

  settled?: React.ReactNode

  row: (option: Option) => React.ReactNode

  anchor?: 'start' | 'end'

  within?: string

  drift?: number

  afterPick?: () => void
  disabled?: boolean
  className?: string
}) {
  const [open, setOpen] = React.useState(false)
  const [width, setWidth] = React.useState(MORPH_WIDTH)
  const root = React.useRef<HTMLDivElement>(null)
  const sizer = React.useRef<HTMLDivElement>(null)

  const [closed, setClosed] = React.useState<number | null>(null)
  React.useLayoutEffect(() => {
    if (sizer.current) setClosed(sizer.current.offsetWidth)
  }, [value.code])
  const after = React.useRef<'pill' | 'pick' | null>(null)
  const input = React.useRef<HTMLInputElement>(null)
  const button = React.useRef<HTMLButtonElement>(null)
  const list = React.useRef<HTMLDivElement>(null)

  React.useLayoutEffect(() => {
    if (!open) return
    const center = () => {
      const scroller = list.current?.closest<HTMLElement>('[data-slot="combobox-viewport"]')
      const chosen = scroller?.querySelector<HTMLElement>(
        '[data-slot="combobox-item"][data-selected]',
      )
      if (!scroller || !chosen) return
      const row = chosen.getBoundingClientRect()
      const view = scroller.getBoundingClientRect()
      scroller.scrollTop += row.top - view.top - (view.height - row.height) / 2
    }
    center()

    const frame = requestAnimationFrame(center)
    return () => cancelAnimationFrame(frame)
  }, [open])
  React.useEffect(() => {
    if (open) {
      input.current?.focus()
      return
    }
    const to = after.current
    after.current = null
    if (to === 'pick' && afterPick) afterPick()
    else if (to) button.current?.focus()
  }, [open])
  const still = useReducedMotion()
  const rtl = useDirection() === 'rtl'
  const shift = still ? 0 : (rtl ? -1 : 1) * (anchor === 'end' ? drift : -drift)
  const surface = still ? { duration: 0 } : open ? MORPH_OPEN : MORPH_CLOSE
  const swap = still ? { duration: 0 } : open ? MORPH_SWAP : MORPH_SWAP_BACK

  const expand = () => {
    const own = root.current?.getBoundingClientRect()
    const room = within ? root.current?.closest(within)?.getBoundingClientRect() : undefined
    if (own && room) {
      const toward = (anchor === 'end') === rtl ? room.right - own.left : own.right - room.left
      setWidth(Math.min(MORPH_WIDTH, toward - (anchor === 'start' ? 24 : 0)))
    }
    setOpen(true)
  }

  const [query, setQuery] = React.useState('')
  const matches = React.useMemo(() => filter(options, query), [filter, options, query])
  const close = (focus: 'pill' | 'pick' | null) => {

    if (after.current !== 'pick') after.current = focus
    setOpen(false)
    setQuery('')
  }

  React.useEffect(() => {
    if (!open) return
    const away = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) close(null)
    }
    document.addEventListener('pointerdown', away)
    return () => document.removeEventListener('pointerdown', away)
  }, [open])

  const chevron = <ChevronDown aria-hidden className="size-4 shrink-0 text-muted-foreground" />

  if (disabled)
    return (
      <div
        data-slot="morph-picker"
        className={cn('flex h-8 items-center gap-1.5 ps-1.5 text-[15px] font-medium', className)}
      >
        {settled}
      </div>
    )

  return (
    <Combobox
      inline
      open={open}
      inputValue={query}
      onInputValueChange={(next, details) => {

        if (details.reason === 'input-change' || details.reason === 'input-clear') setQuery(next)
      }}
      onOpenChange={(next) => (next ? expand() : close('pill'))}
      items={options}
      filteredItems={matches}
      value={value}
      onValueChange={(next) => {
        if (next) onValueChange(next)
        close('pick')
      }}
      itemToStringLabel={(option) => option.name}
      isItemEqualToValue={(item, chosen) => item.code === chosen.code}
      autoHighlight
    >
      <div ref={root} data-slot="morph-picker" className={cn('relative', className)}>

        <div
          ref={sizer}
          aria-hidden
          className="invisible flex h-8 w-max items-center gap-1.5 ps-1.5 pe-2.5 text-[15px] font-medium"
        >

          {settled}
          {chevron}
        </div>

        <motion.div
          initial={false}
          animate={open ? { width, height: 'auto' } : { width: closed ?? '100%', height: 32 }}
          transition={surface}
          className={cn(
            'absolute top-0 overflow-hidden rounded-2xl duration-150 ease-out',
            anchor === 'end' ? 'end-0' : 'start-0',

            open
              ? 'z-50 bg-popover text-popover-foreground shadow-md ring-1 ring-foreground/10 transition-[box-shadow]'
              : 'z-10 bg-foreground/[0.05] transition-[background-color,box-shadow] hover:bg-foreground/[0.09] dark:bg-foreground/[0.07] dark:hover:bg-foreground/[0.11]',
          )}
        >

          <div className={cn('relative', open ? 'h-9' : 'h-8')}>

            <motion.div
              initial={false}
              inert={!open}
              animate={
                open
                  ? { opacity: 1, filter: 'blur(0px)', x: 0 }
                  : { opacity: 0, filter: 'blur(2px)', x: -shift }
              }
              transition={swap}
              className="absolute inset-0"
            >
              <ComboboxSearch
                ref={input}
                aria-label={search.label}
                placeholder="Search"
                onKeyDown={(event) => {

                  if (event.key === 'Escape') {
                    event.stopPropagation()
                    close('pill')
                  }
                  if (event.key === 'Tab') close(null)

                  if (event.key === 'Enter' && matches.length === 0) event.preventDefault()
                }}
              />
            </motion.div>
            <motion.button
              ref={button}
              inert={open}
              type="button"
              aria-label={label}
              aria-haspopup="listbox"
              aria-expanded={open}
              onClick={expand}
              onKeyDown={(event) => {
                if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
                event.preventDefault()
                expand()
              }}
              initial={false}
              animate={
                open
                  ? { opacity: 0, filter: 'blur(2px)', x: shift }
                  : { opacity: 1, filter: 'blur(0px)', x: 0 }
              }
              transition={swap}
              className="absolute inset-0 flex cursor-pointer items-center gap-1.5 ps-1.5 pe-2.5 text-[15px] font-medium whitespace-nowrap outline-offset-2 outline-ring focus-visible:rounded-full focus-visible:outline-2"
            >
              {children}
              {chevron}
            </motion.button>
          </div>

          <motion.div
            initial={false}
            inert={!open}
            aria-hidden={!open || undefined}
            animate={
              open
                ? { opacity: 1, visibility: 'visible' }
                : { opacity: 0, transitionEnd: { visibility: 'hidden' } }
            }
            transition={
              still ? { duration: 0 } : open ? { duration: 0.12, delay: 0.04 } : LIST_LEAVE
            }
          >

            <ComboboxEmpty className="flex empty:hidden">{search.empty}</ComboboxEmpty>

            <ComboboxList ref={list} className="max-h-64">
              {(option: Option) => (
                <ComboboxItem
                  key={option.code}
                  value={option}
                  className="gap-2.5 rounded-[calc(var(--radius-2xl)---spacing(1))] py-1.5"
                >
                  {row(option)}
                </ComboboxItem>
              )}
            </ComboboxList>
          </motion.div>
        </motion.div>
      </div>
    </Combobox>
  )
}

export { MorphPicker }
