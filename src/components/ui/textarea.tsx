import * as React from 'react'

import { cn } from '@/lib/utils'

type TextareaResize = 'both' | 'vertical' | 'horizontal' | 'none'
type TextareaVariant = 'default' | 'code'

const textareaResize: Record<TextareaResize, string> = {
  both: 'resize',
  vertical: 'resize-y',
  horizontal: 'resize-x',
  none: 'resize-none',
}

const textareaVariants: Record<TextareaVariant, string> = {
  default: 'text-base md:text-sm',
  code: 'font-mono text-xs leading-relaxed md:text-xs',
}

function Textarea({
  className,
  resize = 'both',
  variant = 'default',
  ...props
}: React.ComponentProps<'textarea'> & {
  resize?: TextareaResize
  variant?: TextareaVariant
}) {
  return (
    <textarea
      data-slot="textarea"
      dir="auto"
      className={cn(
        'flex field-sizing-content min-h-16 w-full rounded-lg border border-input bg-transparent px-2.5 py-2 focus-field placeholder:text-muted-foreground',
        'disabled:cursor-not-allowed disabled:bg-input/50 disabled:opacity-50 dark:bg-input/30 dark:disabled:bg-input/80',
        'aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40',
        '[&[dir=auto]]:placeholder-shown:[direction:inherit]',
        textareaVariants[variant],
        textareaResize[resize],
        className,
      )}
      {...props}
    />
  )
}

export { Textarea, type TextareaResize, type TextareaVariant }
