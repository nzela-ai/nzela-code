import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'

interface SpeechRecognitionAlternativeLike {
  transcript: string
}
interface SpeechRecognitionResultLike {
  0: SpeechRecognitionAlternativeLike
  isFinal: boolean
}
interface SpeechRecognitionResultListLike {
  length: number
  [index: number]: SpeechRecognitionResultLike
}
interface SpeechRecognitionEventLike {
  results: SpeechRecognitionResultListLike
}
interface SpeechRecognitionErrorEventLike {
  error: string
}
interface SpeechRecognitionLike {
  continuous: boolean
  interimResults: boolean
  lang: string
  onresult: ((event: SpeechRecognitionEventLike) => void) | null
  onend: (() => void) | null
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null
  start: () => void
  stop: () => void
}
type SpeechRecognitionCtor = new () => SpeechRecognitionLike

function getRecognitionCtor(): SpeechRecognitionCtor | undefined {
  if (typeof window === 'undefined') return undefined
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor
    webkitSpeechRecognition?: SpeechRecognitionCtor
  }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition
}

const noSubscription = () => () => {}
const canDictate = () => !!getRecognitionCtor()
const cannotDictate = () => false

const SILENCE = new Set(['no-speech'])

const joined = (before: string, after: string) =>
  before && after ? `${before} ${after}` : before || after

export function useSpeechRecognition(onTranscript: (transcript: string) => void) {
  const [listening, setListening] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null)
  const onTranscriptRef = useRef(onTranscript)

  useEffect(() => {
    onTranscriptRef.current = onTranscript
  }, [onTranscript])

  const supported = useSyncExternalStore(noSubscription, canDictate, cannotDictate)

  const wanted = useRef(false)

  const carried = useRef('')

  const recheck = useCallback(async () => {
    try {
      const status = await navigator.permissions?.query({ name: 'microphone' as PermissionName })
      if (status?.state === 'granted') setFailure('service-not-allowed')
    } catch {}
  }, [])

  const stop = useCallback(() => {
    wanted.current = false
    const recognition = recognitionRef.current

    if (recognition) recognition.stop()
    else setListening(false)
  }, [])

  const start = useCallback(() => {
    const Ctor = getRecognitionCtor()
    if (!Ctor || wanted.current || recognitionRef.current) return

    const session = () => {
      const recognition = new Ctor()
      recognition.continuous = true
      recognition.interimResults = true
      recognition.lang = navigator.language || 'en-US'
      let heard = ''
      let retry = true
      recognition.onresult = (event) => {
        let transcript = ''
        for (let i = 0; i < event.results.length; i++) {
          transcript += event.results[i]?.[0].transcript ?? ''
        }
        heard = transcript
        onTranscriptRef.current(joined(carried.current, transcript))
      }
      recognition.onerror = (event) => {
        if (SILENCE.has(event.error)) return
        retry = false
        setFailure(event.error)
        if (event.error === 'not-allowed') void recheck()
      }
      recognition.onend = () => {
        recognitionRef.current = null
        carried.current = joined(carried.current, heard)
        if (!wanted.current) setListening(false)
        else if (retry) session()
      }

      recognitionRef.current = recognition
      recognition.start()
    }

    wanted.current = true
    carried.current = ''
    setFailure(null)
    session()
    setListening(true)
  }, [recheck])

  useEffect(
    () => () => {
      wanted.current = false
      recognitionRef.current?.stop()
    },
    [],
  )

  return { listening, failure, supported, start, stop }
}
