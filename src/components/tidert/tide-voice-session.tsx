'use client'

import { useEffect, useRef, useState } from 'react'

import { useTideRuntime } from '@/components/tidert/tide-provider'
import {
  VoiceCallBar,
  type VoiceCallStatus,
} from '@/components/ui/voice-call-bar'
import type { TideRuntimeStore } from '@/lib/tidert/client'
import type { TideVoiceRoomCredentials } from '@/lib/tidert/types'

export type TideVoiceRoomCallbacks = {
  onStatusChange: (status: VoiceCallStatus) => void
  onTranscript: (text: string) => void
}

export type TideVoiceRoomDriverHandle = {
  setMuted?: (muted: boolean) => void | Promise<void>
  disconnect: () => void | Promise<void>
}

export type TideVoiceRoomDriver = (
  credentials: TideVoiceRoomCredentials,
  callbacks: TideVoiceRoomCallbacks,
) => Promise<TideVoiceRoomDriverHandle> | TideVoiceRoomDriverHandle

/**
 * Connected real-time voice session component wired onto `POST /v1/conversations/{id}/voice`.
 *
 * Negotiates room credentials (`{ url, token, room, agent, topic, expires_in }`)
 * from TideRT `/v1` and hands them to any WebRTC / LiveKit room driver without
 * bundling a heavy vendor WebRTC SDK when unused.
 */
export function TideVoiceSession({
  store,
  connectRoom,
  voiceOptions,
  hideWhenUnsupported = false,
  compactTrigger = false,
  locale,
  className,
}: {
  store?: TideRuntimeStore
  connectRoom?: TideVoiceRoomDriver
  voiceOptions?: Record<string, unknown>
  hideWhenUnsupported?: boolean
  compactTrigger?: boolean
  locale?: string
  className?: string
}) {
  const { state, openVoiceRoom } = useTideRuntime(store)
  const [status, setStatus] = useState<VoiceCallStatus>('idle')
  const [muted, setMuted] = useState(false)
  const [transcript, setTranscript] = useState('')
  const [roomName, setRoomName] = useState<string | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)
  const driverHandleRef = useRef<TideVoiceRoomDriverHandle | null>(null)

  useEffect(() => {
    return () => {
      void driverHandleRef.current?.disconnect()
      driverHandleRef.current = null
    }
  }, [])

  if (hideWhenUnsupported && !state.agentInterface?.features?.voice) {
    return null
  }

  const handleStart = async () => {
    setStatus('connecting')
    setError(null)
    setTranscript('')
    setMuted(false)
    try {
      const credentials = await openVoiceRoom(voiceOptions)
      if (!credentials) {
        throw new Error('Voice sessions are not available on this transport')
      }
      setRoomName(credentials.room)
      if (connectRoom) {
        const handle = await connectRoom(credentials, {
          onStatusChange: (next) => setStatus(next),
          onTranscript: (line) => setTranscript(line),
        })
        driverHandleRef.current = handle
      } else {
        setStatus('listening')
      }
    } catch (err) {
      setStatus('error')
      setError(err instanceof Error ? err.message : 'Unable to open voice room')
    }
  }

  const handleEnd = async () => {
    try {
      await driverHandleRef.current?.disconnect()
    } finally {
      driverHandleRef.current = null
      setStatus('idle')
      setMuted(false)
      setRoomName(undefined)
      setTranscript('')
      setError(null)
    }
  }

  const handleToggleMute = () => {
    const next = !muted
    setMuted(next)
    void driverHandleRef.current?.setMuted?.(next)
  }

  return (
    <VoiceCallBar
      status={status}
      muted={muted}
      transcript={transcript}
      roomName={roomName}
      error={error}
      onStart={handleStart}
      onEnd={handleEnd}
      onToggleMute={handleToggleMute}
      locale={locale}
      compactTrigger={compactTrigger}
      className={className}
    />
  )
}
