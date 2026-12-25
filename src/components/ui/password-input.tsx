import * as React from 'react'
import { flushSync } from 'react-dom'
import { motion, useReducedMotion } from 'motion/react'

import { cn } from '@/lib/utils'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '@/components/ui/input-group'

const EYE_OPEN = 'M 2 12 C 5.5 4.6 18.5 4.6 22 12 C 18.5 19.4 5.5 19.4 2 12 Z'
const EYE_SHUT = 'M 2 10 C 5.5 15.5 18.5 15.5 22 10 C 18.5 15.5 5.5 15.5 2 10 Z'

const LASHES: Array<[open: string, shut: string]> = [
  ['M 5.4 15.75 L 5.4 15.75', 'M 5.4 14 L 3.9 16.4'],
  ['M 12 17.55 L 12 17.55', 'M 12 15.4 L 12 18.2'],
  ['M 18.6 15.75 L 18.6 15.75', 'M 18.6 14 L 20.1 16.4'],
]

const EASE_OUT: [number, number, number, number] = [0.23, 1, 0.32, 1]

function PasswordEye({ revealed }: { revealed: boolean }) {
  const reduceMotion = useReducedMotion()
  const openingId = React.useId()
  const instant = { duration: 0 }
  const lid = reduceMotion ? instant : { duration: 0.2, ease: EASE_OUT }

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="size-[18px]"
      aria-hidden
    >

      <motion.path
        initial={false}
        animate={{ d: revealed ? EYE_OPEN : EYE_SHUT }}
        transition={lid}
      />

      {LASHES.map(([open, shut]) => (
        <motion.path
          key={open}
          strokeWidth={1.5}
          initial={false}
          animate={{ d: revealed ? open : shut, opacity: revealed ? 0 : 1 }}
          transition={{
            d: lid,
            opacity: reduceMotion
              ? instant
              : { duration: 0.12, delay: revealed ? 0 : 0.08, ease: EASE_OUT },
          }}
        />
      ))}

      <clipPath id={openingId}>
        <motion.path
          initial={false}
          animate={{ d: revealed ? EYE_OPEN : EYE_SHUT }}
          transition={lid}
        />
      </clipPath>
      <circle cx="12" cy="12" r="2.5" clipPath={`url(#${openingId})`} />
    </svg>
  )
}

const SWAP_EASE = 'cubic-bezier(0.23, 1, 0.32, 1)'
const SHEEN_EASE = 'cubic-bezier(0.25, 0.15, 0.4, 1)'
const SHEEN = 'linear-gradient(100deg, #000 35%, rgb(0 0 0 / 0.4) 65%)'
const SHEEN_RTL = 'linear-gradient(260deg, #000 35%, rgb(0 0 0 / 0.4) 65%)'

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

function leaveLetters(input: HTMLInputElement) {
  for (const running of input.getAnimations()) running.cancel()
  if (calm()) return null
  return input.animate(
    [
      { opacity: 1, filter: 'blur(0px)' },
      { opacity: 0, filter: 'blur(2px)' },
    ],
    { duration: 120, easing: 'ease-out', fill: 'forwards' },
  )
}

function arriveDots(input: HTMLInputElement) {
  input.animate(
    [
      { opacity: 0, filter: 'blur(2px)' },
      { opacity: 1, filter: 'blur(0px)' },
    ],
    { duration: 200, easing: SWAP_EASE },
  )
}

function lightLetters(input: HTMLInputElement) {
  for (const running of input.getAnimations()) running.cancel()
  if (calm()) return
  const rtl = getComputedStyle(input).direction === 'rtl'
  const sheen = { maskImage: rtl ? SHEEN_RTL : SHEEN, maskSize: '250% 100%' }

  input.animate(
    [
      { ...sheen, maskPosition: rtl ? '10% 0%' : '90% 0%' },
      { ...sheen, maskPosition: rtl ? '100% 0%' : '0% 0%' },
    ],
    { duration: 560, easing: SHEEN_EASE },
  )
  input.animate(
    [
      { opacity: 0.8, filter: 'blur(2px)' },
      { opacity: 1, filter: 'blur(0px)' },
    ],
    { duration: 280, easing: SWAP_EASE },
  )
}

const STRENGTH_LABEL = ['', 'Weak', 'Fair', 'Strong'] as const
const STRENGTH_BAR = ['', 'bg-red-500', 'bg-amber-500', 'bg-emerald-500'] as const
function passwordStrength(value: string) {
  if (!value) return 0

  const variety = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((re) => re.test(value)).length
  if (value.length < 8 || variety < 2) return 1
  if (value.length < 12 || variety < 3) return 2
  return 3
}

function PasswordStrength({ value }: { value: string }) {
  const score = passwordStrength(value)

  return (
    <div className="flex items-center gap-1">
      {[0, 1, 2].map((bar) => (
        <div
          key={bar}
          className={cn(
            'h-1 flex-1 rounded-full transition-colors duration-300 ease-out',
            bar < score ? STRENGTH_BAR[score] : 'bg-input',
          )}
        />
      ))}

      <p aria-live="polite" className="sr-only">
        {STRENGTH_LABEL[score]}
      </p>
    </div>
  )
}

function PasswordInput({
  className,
  strength = false,
  value,
  defaultValue,
  onChange,
  ...props
}: React.ComponentProps<'input'> & { strength?: boolean }) {

  const [revealed, setRevealed] = React.useState(false)
  const [shown, setShown] = React.useState(false)
  const leaving = React.useRef<Animation | null>(null)

  const [typed, setTyped] = React.useState(() => String(defaultValue ?? ''))
  const scored = value === undefined ? typed : String(value)

  const field = (
    <InputGroup className={strength ? undefined : className}>
      <InputGroupInput
        type={revealed ? 'text' : 'password'}

        dir={undefined}
        value={value}
        defaultValue={defaultValue}
        onChange={(event) => {
          if (strength) setTyped(event.target.value)
          onChange?.(event)
        }}
        {...props}
      />
      <InputGroupAddon align="inline-end">
        <InputGroupButton
          size="icon-xs"
          aria-label={shown ? 'Hide password' : 'Show password'}
          onClick={(event) => {
            const input = event.currentTarget
              .closest('[data-slot="input-group"]')
              ?.querySelector('input')
            const next = !shown
            setShown(next)
            const pending = leaving.current
            leaving.current = null
            if (pending) {
              pending.reverse()
              return
            }
            if (!input) return setRevealed(next)
            if (next) {
              lightLetters(input)
              setRevealed(true)
              return
            }
            const out = leaveLetters(input)
            if (!out) return setRevealed(false)
            leaving.current = out
            out.finished.then(
              () => {
                if (leaving.current !== out) return
                leaving.current = null
                flushSync(() => setRevealed(false))
                arriveDots(input)
                out.cancel()
              },
              () => {},
            )
          }}
        >
          <PasswordEye revealed={shown} />
        </InputGroupButton>
      </InputGroupAddon>
    </InputGroup>
  )

  if (!strength) return field

  return (
    <div className={cn('grid gap-2', className)}>
      {field}
      <PasswordStrength value={scored} />
    </div>
  )
}

export { PasswordEye, PasswordInput }
