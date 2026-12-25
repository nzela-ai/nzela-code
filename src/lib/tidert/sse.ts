import type { TideEventType, TideSSEEnvelope, TideWireEvent } from '@/lib/tidert/types'

const KNOWN_EVENT_RECORD: Record<TideEventType, true> = {
  conversation: true,
  'turn.started': true,
  'thinking.delta': true,
  'text.delta': true,
  message: true,
  'tool.call': true,
  'tool.progress': true,
  'tool.result': true,
  'turn.retry': true,
  'mode.changed': true,
  'plan.updated': true,
  'widget.updated': true,
  'preview.updated': true,
  'approval.requested': true,
  'approval.resolved': true,
  'agent.started': true,
  'agent.progress': true,
  'agent.ended': true,
  'task.updated': true,
  'queue.updated': true,
  'file.changed': true,
  context: true,
  'context.compacting': true,
  'context.compacted': true,
  'conversation.updated': true,
  'usage.updated': true,
  error: true,
  'turn.ended': true,
}

function isKnownTideEvent(eventName: string): eventName is TideEventType {
  return Object.hasOwn(KNOWN_EVENT_RECORD, eventName)
}

export function decodeTideSSEFrame(
  eventName: string,
  dataText: string,
  sseId?: string,
): TideSSEEnvelope | null {
  if (!dataText || !isKnownTideEvent(eventName)) return null

  let parsed: Record<string, unknown>
  try {
    const raw = JSON.parse(dataText) as unknown
    if (!raw || typeof raw !== 'object') return null
    parsed = raw as Record<string, unknown>
  } catch {
    // Discard truncated or malformed trailing frame on sudden connection drop
    return null
  }
  if (eventName === 'conversation') {
    return {
      sseId,
      event: {
        type: 'conversation',
        conversation: parsed as unknown as Extract<
          TideWireEvent,
          { type: 'conversation' }
        >['conversation'],
      },
    }
  }

  return {
    sseId,
    event: {
      ...parsed,
      type: eventName,
    } as TideWireEvent,
  }
}

/**
 * Streams and parses a TideRT text/event-stream response body.
 * Handles multi-chunk UTF-8 boundaries, `: ping` comments, `id:`, `event:`, and multi-line `data:`.
 */
export async function consumeTideSSEStream(
  stream: ReadableStream<Uint8Array>,
  onEnvelope: (envelope: TideSSEEnvelope) => void,
  signal?: AbortSignal,
): Promise<void> {
  const reader = stream.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let currentId: string | undefined
  let currentEvent = 'message'
  let dataLines: string[] = []

  const flushFrame = () => {
    if (dataLines.length === 0) {
      currentId = undefined
      currentEvent = 'message'
      return
    }
    const payload = dataLines.join('\n')
    const envelope = decodeTideSSEFrame(currentEvent, payload, currentId)
    currentId = undefined
    currentEvent = 'message'
    dataLines = []
    if (envelope) onEnvelope(envelope)
  }

  const processLine = (rawLine: string) => {
    const line = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine
    if (line === '') {
      flushFrame()
      return
    }
    if (line.startsWith(':')) return

    const colon = line.indexOf(':')
    const field = colon === -1 ? line : line.slice(0, colon)
    let value = colon === -1 ? '' : line.slice(colon + 1)
    if (value.startsWith(' ')) value = value.slice(1)

    if (field === 'id') currentId = value
    else if (field === 'event') currentEvent = value
    else if (field === 'data') dataLines.push(value)
  }

  const onAbort = () => {
    void reader.cancel()
  }
  signal?.addEventListener('abort', onAbort, { once: true })

  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })

      let newline = buffer.indexOf('\n')
      while (newline !== -1) {
        const line = buffer.slice(0, newline)
        buffer = buffer.slice(newline + 1)
        processLine(line)
        newline = buffer.indexOf('\n')
      }
    }
    buffer += decoder.decode()
    if (buffer.length > 0) processLine(buffer)
    flushFrame()
  } finally {
    signal?.removeEventListener('abort', onAbort)
    reader.releaseLock()
  }
}
