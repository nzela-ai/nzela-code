import * as React from 'react'

import { cn } from '@/lib/utils'

type Surface = 'background' | 'shell'

function Skeleton({
  className,
  on = 'background',
  ...props
}: React.ComponentProps<'div'> & { on?: Surface }) {
  return (
    <div
      data-slot="skeleton"
      className={cn(
        'skeleton-shimmer rounded-md',
        on === 'shell' ? 'bg-shell-line-strong' : 'bg-muted',
        className,
      )}
      {...props}
    />
  )
}

const RevealContext = React.createContext(false)

function SkeletonReveal({
  loaded,
  className,
  ...props
}: React.ComponentProps<'div'> & { loaded: boolean }) {
  return (
    <RevealContext value={loaded}>
      <div
        data-slot="skeleton-reveal"
        aria-busy={!loaded}
        className={cn('t-skel', loaded && 'is-revealed', className)}
        {...props}
      />
    </RevealContext>
  )
}

function SkeletonRevealPlaceholder({ className, ...props }: React.ComponentProps<'div'>) {
  const loaded = React.use(RevealContext)
  return (
    <div
      data-slot="skeleton-reveal-placeholder"
      aria-hidden={loaded}
      className={cn('t-skel-skeleton is-pulsing', className)}
      {...props}
    />
  )
}

function SkeletonRevealContent({ className, ...props }: React.ComponentProps<'div'>) {
  const loaded = React.use(RevealContext)
  return (
    <div
      data-slot="skeleton-reveal-content"
      aria-hidden={!loaded}
      className={cn('t-skel-content', className)}
      {...props}
    />
  )
}

export { Skeleton, SkeletonReveal, SkeletonRevealPlaceholder, SkeletonRevealContent }
