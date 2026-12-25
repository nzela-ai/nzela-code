import { Collapsible as CollapsiblePrimitive } from '@base-ui/react/collapsible'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { ChevronsUpDown } from "lucide-react"

function Collapsible({ ...props }: CollapsiblePrimitive.Root.Props) {
  return <CollapsiblePrimitive.Root data-slot="collapsible" {...props} />
}

function CollapsibleTrigger({
  className,
  render,
  children,
  ...props
}: CollapsiblePrimitive.Trigger.Props) {
  const plain = className === undefined && render === undefined
  return (
    <CollapsiblePrimitive.Trigger
      data-slot="collapsible-trigger"
      className={className}
      render={plain ? <Button variant="secondary" size="icon-lg" /> : render}
      {...props}
    >
      {children ?? <ChevronsUpDown aria-hidden />}
    </CollapsiblePrimitive.Trigger>
  )
}

function CollapsibleContent({ className, ...props }: CollapsiblePrimitive.Panel.Props) {
  const ownOverflow = typeof className === 'string' && /\boverflow-/.test(className)
  return (
    <CollapsiblePrimitive.Panel
      data-slot="collapsible-content"
      className={
        typeof className === 'function'
          ? (state) => cn('collapsible-resize overflow-hidden', className(state))
          : cn('collapsible-resize', !ownOverflow && 'overflow-hidden', className)
      }
      {...props}
    />
  )
}

export { Collapsible, CollapsibleTrigger, CollapsibleContent }
