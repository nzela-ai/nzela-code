'use client'

import { useTideRuntime } from '@/components/tidert/tide-provider'
import { DeclarativeWidget } from '@/components/ui/declarative-widget'
import type { TideRuntimeStore } from '@/lib/tidert/client'

/**
 * Connected declarative UI widget slot driven by TideRT `/v1` `widget.updated` events.
 *
 * Mount either for a specific `widgetId` or omit `widgetId` to render every
 * live declarative widget emitted in the active conversation.
 */
export function TideWidgetSlot({
  widgetId,
  store,
  forwardActionsAsMessages = false,
  onAction,
  className,
}: {
  widgetId?: string
  store?: TideRuntimeStore
  forwardActionsAsMessages?: boolean
  onAction?: (widgetId: string, action: string, payload?: Record<string, unknown>) => void
  className?: string
}) {
  const { state, sendMessage } = useTideRuntime(store)

  const items = widgetId
    ? state.widgets[widgetId]
      ? [state.widgets[widgetId]!]
      : []
    : Object.values(state.widgets)

  if (items.length === 0) return null

  return (
    <div data-slot="tide-widget-slot" className="flex w-full flex-col gap-2.5">
      {items.map((widget) => (
        <DeclarativeWidget
          key={widget.id}
          state={widget.state}
          className={className}
          onAction={
            onAction || forwardActionsAsMessages
              ? (action, payload) => {
                  onAction?.(widget.id, action, payload)
                  if (forwardActionsAsMessages) {
                    const summary = payload
                      ? `${action}: ${JSON.stringify(payload)}`
                      : action
                    void sendMessage(summary)
                  }
                }
              : undefined
          }
        />
      ))}
    </div>
  )
}
