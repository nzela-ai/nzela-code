import { cn } from '@/lib/utils'

export function NzelaMark({ className, label }: { className?: string; label?: string }) {
  return (
    <svg
      viewBox="0 0 24 18"
      fill="none"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={cn('h-4.5 w-6 shrink-0 text-current', className)}
    >
      <path d="M1 16.5L9.5 2.5H14.5L23 16.5" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M6.2 16.5L12 5.5L17.8 16.5" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M12 9V16.5" stroke="#3d97ff" strokeWidth="1.6" />
    </svg>
  )
}
