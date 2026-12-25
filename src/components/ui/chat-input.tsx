import { useDirection } from '@base-ui/react/direction-provider'
import {
  AnimatePresence,
  MotionConfig,
  motion,
  useReducedMotion,
  type Variants,
} from 'motion/react'
import {
  type ComponentProps,
  type ComponentType,
  type CSSProperties,
  type ReactElement,
  type ReactNode,
  useCallback,
  useMemo,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import { createPortal } from 'react-dom'
import { VoiceBeam } from 'voice-glow'

import {
  Attachment,
  AttachmentContent,
  AttachmentMedia,
  AttachmentTitle,
} from '@/components/ui/attachment'
import { Avatar, AvatarGradient, AvatarImage } from '@/components/ui/avatar'
import {
  Combobox,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  ComboboxSearch,
} from '@/components/ui/combobox'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { fileMarkFor } from '@/components/ui/file-badge'
import { LightboxPhoto } from '@/components/ui/image-gallery'
import { LiveWaveform } from '@/components/ui/live-waveform'
import { Skeleton } from '@/components/ui/skeleton'
import { Spinner } from '@/components/ui/spinner'
import {
  Caption,
  createTooltipHandle,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  TooltipViewport,
} from '@/components/ui/tooltip'
import { useSpeechRecognition } from '@/hooks/use-speech-recognition'
import { balancedWidth } from '@/lib/balance-lines'
import { scriptFor, speakingLevel, type SpeakingScript, wordsSpoken } from '@/lib/speaking-level'
import { cn } from '@/lib/utils'
import { X, Plus, Check, ChevronDown, MicIcon, Square, ArrowUpIcon, ZapIcon, BrainIcon, Gauge, FileCode2 } from "lucide-react"

export type ChatMode = {
  value: string
  label: string
  description?: string
  icon?: ComponentType<{ className?: string }>
}

export type ChatEffort = {
  value: string
  label: string
  short?: string
  description?: string
}

export type ChatModel = {
  value: string
  label: string
  short?: string
  description: string

  context: string

  reasoning?: ChatRating
  speed?: ChatRating
  icon: ChatMark

  tint: string
}

export type ChatRating = 1 | 2 | 3

export type ChatMark = ComponentType<{ className?: string; style?: CSSProperties }>

function brandMark(viewBox: string, d: string): ChatMark {
  return function BrandMark({ className, style }) {
    return (
      <svg viewBox={viewBox} aria-hidden className={className} style={style}>
        <path style={{ fill: 'var(--mark)' }} d={d} />
      </svg>
    )
  }
}

const ClaudeMark = brandMark(
  '0 0 24 24',
  'm4.7144 15.9555 4.7174-2.6471.079-.2307-.079-.1275h-.2307l-.7893-.0486-2.6956-.0729-2.3375-.0971-2.2646-.1214-.5707-.1215-.5343-.7042.0546-.3522.4797-.3218.686.0608 1.5179.1032 2.2767.1578 1.6514.0972 2.4468.255h.3886l.0546-.1579-.1336-.0971-.1032-.0972L6.973 9.8356l-2.55-1.6879-1.3356-.9714-.7225-.4918-.3643-.4614-.1578-1.0078.6557-.7225.8803.0607.2246.0607.8925.686 1.9064 1.4754 2.4893 1.8336.3643.3035.1457-.1032.0182-.0728-.164-.2733-1.3539-2.4467-1.445-2.4893-.6435-1.032-.17-.6194c-.0607-.255-.1032-.4674-.1032-.7285L6.287.1335 6.6997 0l.9957.1336.419.3642.6192 1.4147 1.0018 2.2282 1.5543 3.0296.4553.8985.2429.8318.091.255h.1579v-.1457l.1275-1.706.2368-2.0947.2307-2.6957.0789-.7589.3764-.9107.7468-.4918.5828.2793.4797.686-.0668.4433-.2853 1.8517-.5586 2.9021-.3643 1.9429h.2125l.2429-.2429.9835-1.3053 1.6514-2.0643.7286-.8196.85-.9046.5464-.4311h1.0321l.759 1.1293-.34 1.1657-1.0625 1.3478-.8804 1.1414-1.2628 1.7-.7893 1.36.0729.1093.1882-.0183 2.8535-.607 1.5421-.2794 1.8396-.3157.8318.3886.091.3946-.3278.8075-1.967.4857-2.3072.4614-3.4364.8136-.0425.0304.0486.0607 1.5482.1457.6618.0364h1.621l3.0175.2247.7892.522.4736.6376-.079.4857-1.2142.6193-1.6393-.3886-3.825-.9107-1.3113-.3279h-.1822v.1093l1.0929 1.0686 2.0035 1.8092 2.5075 2.3314.1275.5768-.3218.4554-.34-.0486-2.2039-1.6575-.85-.7468-1.9246-1.621h-.1275v.17l.4432.6496 2.3436 3.5214.1214 1.0807-.17.3521-.6071.2125-.6679-.1214-1.3721-1.9246L14.38 17.959l-1.1414-1.9428-.1397.079-.674 7.2552-.3156.3703-.7286.2793-.6071-.4614-.3218-.7468.3218-1.4753.3886-1.9246.3157-1.53.2853-1.9004.17-.6314-.0121-.0425-.1397.0182-1.4328 1.9672-2.1796 2.9446-1.7243 1.8456-.4128.164-.7164-.3704.0667-.6618.4008-.5889 2.386-3.0357 1.4389-1.882.929-1.0868-.0062-.1579h-.0546l-6.3385 4.1164-1.1293.1457-.4857-.4554.0608-.7467.2307-.2429 1.9064-1.3114Z',
)

const GrokMark = brandMark(
  '0 0 256 246',
  'M63.83 56.843c27.469-27.48 67.635-34.865 101.712-21.87l2.314.917c7.645 2.844 14.309 6.89 19.507 10.651l-28.857 13.342c-26.869-11.286-57.649-3.609-76.435 15.2c-25.405 25.414-30.539 69.484-.764 97.96L0 245.764c4.296-5.923 9.457-11.573 14.75-17.178l5.815-6.13l2.608-2.774c15.53-16.655 28.81-33.77 20.496-56.709l-.766-1.98c-14.592-35.497-6.094-77.096 20.928-104.15m156.956-21.587L256 0l-10.128 14.069c-21.094 29.716-30.456 48.424-21.11 88.659l-.065-.065c7.23 30.728-.503 64.803-25.472 89.802c-31.478 31.538-81.852 38.558-123.336 10.17l28.923-13.407c26.476 10.41 55.442 5.839 76.26-15.003c20.818-20.844 25.493-51.2 15.03-76.462c-1.989-4.79-7.952-5.992-12.125-2.909L98.87 157.755L220.786 35.147z',
)

const DeepSeekMark = brandMark(
  '0 0 24 24',
  'M23.748 4.651c-.254-.124-.364.113-.512.233-.051.04-.094.09-.137.137-.372.397-.806.657-1.373.626-.829-.046-1.537.214-2.163.848-.133-.782-.575-1.248-1.247-1.548-.352-.155-.708-.311-.955-.65-.172-.24-.219-.509-.305-.774-.055-.16-.11-.323-.293-.35-.2-.031-.278.136-.356.276-.313.572-.434 1.202-.422 1.84.027 1.436.633 2.58 1.838 3.393.137.094.172.187.129.323-.082.28-.18.553-.266.833-.055.179-.137.218-.328.14a5.5 5.5 0 0 1-1.737-1.179c-.857-.828-1.631-1.743-2.597-2.46a12 12 0 0 0-.689-.47c-.985-.957.13-1.743.387-1.836.27-.098.094-.433-.778-.428-.872.003-1.67.295-2.687.685a3 3 0 0 1-.465.136 9.6 9.6 0 0 0-2.883-.101c-1.885.21-3.39 1.1-4.497 2.622C.082 8.776-.231 10.854.152 13.02c.403 2.284 1.568 4.175 3.36 5.653 1.857 1.533 3.997 2.284 6.438 2.14 1.482-.085 3.132-.284 4.994-1.86.47.234.962.328 1.78.398.629.058 1.235-.031 1.705-.129.735-.155.684-.836.418-.961-2.155-1.004-1.682-.595-2.112-.926 1.095-1.295 2.768-3.598 3.284-6.733.05-.346.115-.834.108-1.114-.004-.171.035-.238.23-.257a4.2 4.2 0 0 0 1.545-.475c1.397-.763 1.96-2.016 2.093-3.517.02-.23-.004-.467-.247-.588M11.58 18.168c-2.088-1.642-3.101-2.183-3.52-2.16-.39.024-.32.472-.234.763.09.288.207.487.371.74.114.167.192.416-.113.603-.673.416-1.842-.14-1.897-.168-1.361-.801-2.5-1.86-3.301-3.306-.775-1.393-1.225-2.888-1.299-4.482-.02-.385.094-.522.477-.592a4.7 4.7 0 0 1 1.53-.038c2.131.311 3.946 1.264 5.467 2.774.868.86 1.525 1.887 2.202 2.89.72 1.066 1.494 2.082 2.48 2.915.348.291.626.513.892.677-.802.09-2.14.109-3.055-.615zm1.001-6.44a.306.306 0 0 1 .415-.287.3.3 0 0 1 .113.074.3.3 0 0 1 .086.214c0 .17-.136.307-.308.307a.303.303 0 0 1-.306-.307m3.11 1.596c-.2.081-.4.151-.591.16a1.25 1.25 0 0 1-.798-.254c-.274-.23-.47-.358-.551-.758a1.7 1.7 0 0 1 .015-.588c.07-.327-.007-.537-.238-.727-.188-.156-.426-.199-.689-.199a.6.6 0 0 1-.254-.078.253.253 0 0 1-.114-.358 1 1 0 0 1 .192-.21c.356-.202.767-.136 1.146.016.352.144.618.408 1.001.782.392.451.462.576.685.915.176.264.336.536.446.848.066.194-.02.353-.25.45',
)

const QwenMark = brandMark(
  '0 0 24 24',
  'M23.919 14.545 20.817 9.17l1.47-2.544a.56.56 0 0 0 0-.566l-1.633-2.83a.57.57 0 0 0-.49-.283h-6.207L12.487.402a.57.57 0 0 0-.49-.284H8.732a.56.56 0 0 0-.49.284L5.139 5.775h-2.94a.56.56 0 0 0-.49.284L.077 8.887a.56.56 0 0 0 0 .567L3.18 14.83l-1.47 2.545a.56.56 0 0 0 0 .566l1.634 2.83a.57.57 0 0 0 .49.283h6.205l1.47 2.545a.57.57 0 0 0 .49.284h3.266a.57.57 0 0 0 .49-.284l3.104-5.375h2.94a.57.57 0 0 0 .49-.283l1.634-2.828a.55.55 0 0 0-.004-.568M8.733.686l1.634 2.828-1.634 2.828H21.8L20.164 9.17H7.425L5.63 6.06Zm1.306 19.801-6.205-.002 1.634-2.83h3.265L2.201 6.344h3.267q3.182 5.517 6.367 11.032zm10.124-5.66L18.53 12l-6.532 11.315-1.634-2.83c2.129-3.673 4.25-7.351 6.373-11.028h3.592l3.102 5.374z',
)

const KimiMark = brandMark(
  '0 0 24 24',
  'M21.765.351C22.998.351 24 1.353 24 2.586S22.998 4.82 21.765 4.82h-1.974c-.15 0-.26-.12-.26-.26V2.586A2.237 2.237 0 0 1 21.765.35M9.41 13.388l8.447-8.377c.16-.16.07-.471-.14-.471h-4.55s-.1.02-.14.06l-9.099 9.029c-.14.14-.35.02-.35-.21V4.81c0-.15-.1-.27-.221-.27H.22c-.12 0-.22.12-.22.27v18.57c0 .15.1.27.22.27h3.137c.12 0 .22-.12.22-.27v-3.79c0-.08.03-.16.08-.21l2.826-2.796c.07-.07.16-.08.241-.03l7.546 5.551a8.9 8.9 0 0 0 4.018 1.493c.12.01.23-.11.23-.27V19.76c0-.14-.08-.25-.19-.26a5.8 5.8 0 0 1-2.355-.942l-6.533-4.73c-.14-.09-.15-.32-.03-.441',
)

function OpenAiMark({ className, style }: { className?: string; style?: CSSProperties }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={className} style={style}>
      <path
        style={{ fill: 'var(--mark)' }}
        d="M22.282 9.821a6 6 0 0 0-.516-4.91 6.05 6.05 0 0 0-6.51-2.9A6.065 6.065 0 0 0 4.981 4.18a6 6 0 0 0-3.998 2.9 6.05 6.05 0 0 0 .743 7.097 5.98 5.98 0 0 0 .51 4.911 6.05 6.05 0 0 0 6.515 2.9A6 6 0 0 0 13.26 24a6.06 6.06 0 0 0 5.772-4.206 6 6 0 0 0 3.997-2.9 6.06 6.06 0 0 0-.747-7.073M13.26 22.43a4.48 4.48 0 0 1-2.876-1.04l.141-.081 4.779-2.758a.8.8 0 0 0 .392-.681v-6.737l2.02 1.168a.07.07 0 0 1 .038.052v5.583a4.504 4.504 0 0 1-4.494 4.494M3.6 18.304a4.47 4.47 0 0 1-.535-3.014l.142.085 4.783 2.759a.77.77 0 0 0 .78 0l5.843-3.369v2.332a.08.08 0 0 1-.033.062L9.74 19.95a4.5 4.5 0 0 1-6.14-1.646M2.34 7.896a4.5 4.5 0 0 1 2.366-1.973V11.6a.77.77 0 0 0 .388.677l5.815 3.354-2.02 1.168a.08.08 0 0 1-.071 0l-4.83-2.786A4.504 4.504 0 0 1 2.34 7.872zm16.597 3.855-5.833-3.387L15.119 7.2a.08.08 0 0 1 .071 0l4.83 2.791a4.494 4.494 0 0 1-.676 8.105v-5.678a.79.79 0 0 0-.407-.667m2.01-3.023-.141-.085-4.774-2.782a.78.78 0 0 0-.785 0L9.409 9.23V6.897a.07.07 0 0 1 .028-.061l4.83-2.787a4.5 4.5 0 0 1 6.68 4.66zm-12.64 4.135-2.02-1.164a.08.08 0 0 1-.038-.057V6.075a4.5 4.5 0 0 1 7.375-3.453l-.142.08L8.704 5.46a.8.8 0 0 0-.393.681zm1.097-2.365 2.602-1.5 2.607 1.5v2.999l-2.597 1.5-2.607-1.5Z"
      />
    </svg>
  )
}

function GeminiMark({ className, style }: { className?: string; style?: CSSProperties }) {
  const id = `gemini-${useId().replaceAll(/\W/g, '')}`
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden className={className} style={style}>
      <path
        style={{ fill: `url(#${id})` }}
        d="M16 8.016A8.522 8.522 0 008.016 16h-.032A8.521 8.521 0 000 8.016v-.032A8.521 8.521 0 007.984 0h.032A8.522 8.522 0 0016 7.984v.032z"
      />
      <defs>
        <radialGradient
          id={id}
          cx="0"
          cy="0"
          r="1"
          gradientUnits="userSpaceOnUse"
          gradientTransform="matrix(16.1326 5.4553 -43.70045 129.2322 1.588 6.503)"
        >
          <stop offset=".067" stopColor="#9168C0" />
          <stop offset=".343" stopColor="#5684D1" />
          <stop offset=".672" stopColor="#1BA1E3" />
        </radialGradient>
      </defs>
    </svg>
  )
}

function DefaultModelMark({ className, style }: { className?: string; style?: CSSProperties }) {
  return <ZapIcon aria-hidden className={className} style={style} />
}

export function modelMarkFor(id: string): { icon: ChatMark; tint: string } {
  const lower = id.toLowerCase()
  if (lower.includes('claude') || lower.includes('anthropic')) {
    return { icon: ClaudeMark, tint: '#d97757' }
  }
  if (
    lower.includes('gpt') ||
    lower.includes('openai') ||
    lower.includes('o1') ||
    lower.includes('o3') ||
    lower.includes('o4')
  ) {
    return { icon: OpenAiMark, tint: '#10a37f' }
  }
  if (lower.includes('gemini') || lower.includes('google')) {
    return { icon: GeminiMark, tint: '#4285f4' }
  }
  if (lower.includes('deepseek')) {
    return { icon: DeepSeekMark, tint: '#4d6bfe' }
  }
  if (lower.includes('qwen')) {
    return { icon: QwenMark, tint: '#615ced' }
  }
  if (lower.includes('grok') || lower.includes('xai')) {
    return { icon: GrokMark, tint: '#8e8e96' }
  }
  if (lower.includes('kimi') || lower.includes('moonshot')) {
    return { icon: KimiMark, tint: '#8e8e96' }
  }
  return { icon: DefaultModelMark, tint: '#0d9488' }
}

const MODELS: Array<ChatModel> = [
  {
    value: 'claude-opus-5-5',
    label: 'Claude Opus 5.5',
    short: 'Opus 5.5',
    description: "Anthropic's newest, close to Fable on most work at a fraction of the cost.",
    context: '1M context window',
    reasoning: 3,
    speed: 2,
    icon: ClaudeMark,
    tint: '#d97757',
  },
  {
    value: 'gpt-6-astra',
    label: 'GPT-6 Astra',
    description: "OpenAI's flagship, built for long work: code, research, the browser.",
    context: '1.05M context window',
    reasoning: 3,
    speed: 2,
    icon: OpenAiMark,
    tint: '#10a37f',
  },
  {
    value: 'gemini-3.1-pro',
    label: 'Gemini 3.1 Pro',
    description: 'Reasons across whatever you attach: text, images, video, audio and PDFs.',
    context: '1M context window',
    reasoning: 3,
    speed: 2,
    icon: GeminiMark,
    tint: '#4285f4',
  },
  {
    value: 'claude-fable-5-1',
    label: 'Claude Fable 5.1',
    short: 'Fable 5.1',
    description: "Anthropic's most capable, for hard reasoning and multi-day builds.",
    context: '1M context window',
    reasoning: 3,
    speed: 1,
    icon: ClaudeMark,
    tint: '#d97757',
  },
  {
    value: 'grok-4.7',
    label: 'Grok 4.7',
    description: 'Checks its own work before it hands it over, and will still argue with you.',
    context: '500k context window',
    reasoning: 2,
    speed: 3,
    icon: GrokMark,
    tint: '#8e8e96',
  },
  {
    value: 'deepseek-v4-pro',
    label: 'DeepSeek-V4-Pro',
    description: 'Open weights, and the least you can pay for reasoning this good.',
    context: '1M context window',
    reasoning: 3,
    speed: 2,
    icon: DeepSeekMark,
    tint: '#4d6bfe',
  },
  {
    value: 'qwen3.8-max',
    label: 'Qwen3.8-Max',
    description: 'Long stretches of coding and office work, with vision built in.',
    context: '1M context window',
    reasoning: 2,
    speed: 2,
    icon: QwenMark,
    tint: '#615ced',
  },
  {
    value: 'kimi-k3',
    label: 'Kimi K3',
    description: 'The largest open-weight model, built for long agent runs and tool use.',
    context: '1M context window',
    reasoning: 2,
    speed: 1,
    icon: KimiMark,
    tint: '#8e8e96',
  },
]

function Rating({
  icon: Glyph,
  label,
  value,
}: {
  icon: ComponentType<{ className?: string; stroke?: number }>
  label: string
  value: ChatRating
}) {
  return (
    <span
      role="img"
      aria-label={`${label}: ${String(value)} of 3`}
      title={label}
      className="flex items-center gap-1"
    >
      <Glyph className="size-[15px]" stroke={1.75} />
      <span className="flex gap-0.5">
        {([1, 2, 3] as const).map((step) => (
          <span
            key={step}
            className={cn(
              'size-1.5 rounded-full',
              step <= value ? 'bg-muted-foreground' : 'bg-muted-foreground/25',
            )}
          />
        ))}
      </span>
    </span>
  )
}

const DECK_GAP = 4

const TALL_SLACK = 16
const FIELD_INSET = 12

const FRAME_INSET = 6

export type ChatAttachment = {
  id: string
  name: string
  file: File

  previewUrl: string
}

const UPLOAD_FLOOR_MS = 700
const UPLOAD_CEILING_MS = 2400
const UPLOAD_BYTES_PER_MS = 1500
const UPLOAD_STAGGER_MS = 220

const uploadTime = (file: File, index: number) =>
  Math.min(UPLOAD_CEILING_MS, UPLOAD_FLOOR_MS + file.size / UPLOAD_BYTES_PER_MS) +
  index * UPLOAD_STAGGER_MS

const SWAP = { duration: 0.18, ease: [0.16, 1, 0.3, 1] } as const

const MORPH = { duration: 0.2, ease: [0.22, 1, 0.36, 1] } as const

const ICON_HIDDEN = { opacity: 0, scale: 0.25, filter: 'blur(4px)' } as const
const ICON_SHOWN = { opacity: 1, scale: 1, filter: 'blur(0px)' } as const
const ICON_SWAP = { type: 'spring', duration: 0.3, bounce: 0 } as const

const MENU_OPEN = { duration: 0.22, ease: [0.23, 1, 0.32, 1] } as const
const MENU_CLOSE = { duration: 0.2, ease: [0.4, 0, 0.2, 1] } as const
const MENU_SWAP = { duration: 0.15, ease: [0.23, 1, 0.32, 1] } as const

const MENU_SWAP_BACK = { duration: 0.16, delay: 0.06, ease: [0.23, 1, 0.32, 1] } as const
const MENU_LIST_LEAVE = { duration: 0.14, ease: [0.4, 0, 0.6, 1] } as const
const MENU_WIDTH = 256
const MENU_PILL = 36
const MENU_ROW = 32
const MENU_INSET = 4
const MENU_LIST = 320

const MENU_EMPTY = 96

const MENU_MARGIN = 8

const INSTANT = { duration: 0 } as const

const ROUND_LIVE =
  'inline-flex size-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-[color,background-color,box-shadow,scale] duration-150 ease-out outline-none select-none hover:bg-foreground/[0.06] hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-[0.96] motion-reduce:transition-none motion-reduce:active:scale-100 dark:hover:bg-foreground/10'
const ROUND = cn(ROUND_LIVE, 'disabled:pointer-events-none disabled:opacity-40')

function VoiceMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>
      <path d="M11 21V3C11 2.44772 11.4477 2 12 2C12.5523 2 13 2.44772 13 3V21C13 21.5523 12.5523 22 12 22C11.4477 22 11 21.5523 11 21Z" />
      <path d="M7 17V7C7 6.44772 7.44772 6 8 6C8.55228 6 9 6.44772 9 7V17C9 17.5523 8.55228 18 8 18C7.44772 18 7 17.5523 7 17Z" />
      <path d="M5 13V11C5 10.4477 4.55228 10 4 10C3.44772 10 3 10.4477 3 11V13C3 13.5523 3.44772 14 4 14C4.55228 14 5 13.5523 5 13Z" />
      <path d="M15 17V7C15 6.44772 15.4477 6 16 6C16.5523 6 17 6.44772 17 7V17C17 17.5523 16.5523 18 16 18C15.4477 18 15 17.5523 15 17Z" />
      <path d="M19 13V11C19 10.4477 19.4477 10 20 10C20.5523 10 21 10.4477 21 11V13C21 13.5523 20.5523 14 20 14C19.4477 14 19 13.5523 19 13Z" />
    </svg>
  )
}

const CARD_STEP_TRAVEL = 12
const CARD_STEP_MS = 200
const CARD_STEP_EASE = [0.32, 0.72, 0, 1] as const

const CARD_STEP: Variants = {
  enter: (direction: number) => ({
    opacity: 0,
    y: direction * -CARD_STEP_TRAVEL,
    filter: 'blur(2px)',
  }),
  settled: {
    opacity: 1,
    y: 0,
    filter: 'blur(0px)',
    transition: { duration: CARD_STEP_MS / 1000, ease: CARD_STEP_EASE },
  },
  exit: (direction: number) => ({
    opacity: 0,
    y: direction * CARD_STEP_TRAVEL,
    filter: 'blur(2px)',
    transition: { duration: CARD_STEP_MS / 1000, ease: CARD_STEP_EASE },
  }),
}

const CARD_ARRIVE = { duration: 0.16, ease: [0.16, 1, 0.3, 1] } as const
const CARD_LEAVE = { duration: 0.12, ease: [0.16, 1, 0.3, 1] } as const
const CARD_SCALE = 0.97

const CARD_REACH = 256 + 8 + 8

const PROCESSING_MS = 4000

const GLOW_FADE_MS = 500

function subscribeTheme(notify: () => void) {
  const observer = new MutationObserver(notify)
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
  return () => {
    observer.disconnect()
  }
}

function useDarkTheme() {
  return useSyncExternalStore(
    subscribeTheme,
    () => document.documentElement.classList.contains('dark'),
    () => false,
  )
}

const MIC_GATE = 0.01
const MIC_GAIN = 6
const MIC_EASE = 0.35

function useMicrophoneLevel() {
  const [heard, setHeard] = useState(false)
  const analyser = useRef<AnalyserNode | null>(null)
  const samples = useRef<Float32Array<ArrayBuffer>>(new Float32Array(0))
  const smoothed = useRef(0)
  const release = useRef<(() => void) | null>(null)

  const close = useCallback(() => {
    release.current?.()
    release.current = null
    analyser.current = null
    smoothed.current = 0
    setHeard(false)
  }, [])

  const open = useCallback(async () => {
    close()
    if (!navigator.mediaDevices?.getUserMedia || typeof AudioContext === 'undefined') return
    let wanted = true
    release.current = () => {
      wanted = false
    }
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    } catch {
      return
    }
    if (!wanted) {
      for (const track of stream.getTracks()) track.stop()
      return
    }
    const context = new AudioContext()
    void context.resume()
    const node = context.createAnalyser()
    node.fftSize = 1024
    context.createMediaStreamSource(stream).connect(node)
    analyser.current = node
    samples.current = new Float32Array(node.fftSize)
    release.current = () => {
      for (const track of stream.getTracks()) track.stop()
      void context.close()
    }

    for (const track of stream.getAudioTracks()) track.addEventListener('ended', close)
    setHeard(true)
  }, [close])

  const level = useCallback(() => {
    const node = analyser.current
    if (!node) return 0
    node.getFloatTimeDomainData(samples.current)
    let sum = 0
    for (const sample of samples.current) sum += sample * sample
    const rms = Math.sqrt(sum / samples.current.length)
    const target = Math.min(1, Math.max(0, rms - MIC_GATE) * MIC_GAIN)
    smoothed.current += (target - smoothed.current) * MIC_EASE
    return smoothed.current
  }, [])

  useEffect(() => close, [close])

  return { heard, level, open, close }
}

const WORD_ARRIVE = { duration: 0.32, ease: [0.23, 1, 0.32, 1] } as const
const WORD_LEAVE = { duration: 0.18, ease: [0.23, 1, 0.32, 1] } as const
const WORD_SHIFT = { type: 'spring', duration: 0.45, bounce: 0 } as const

const CAPTION_MEASURE = 384

function VoiceCaption({
  script,
  on,
  elapsed,
}: {
  script: SpeakingScript
  on: boolean
  elapsed: () => number
}) {
  const reduce = useReducedMotion()
  const [spoken, setSpoken] = useState(0)
  const yardstick = useRef<HTMLDivElement>(null)
  const [measure, setMeasure] = useState<number>()

  useLayoutEffect(() => {
    const row = yardstick.current
    const frame = row?.parentElement
    if (!row || !frame) return

    const read = () => {
      const inside = getComputedStyle(frame)
      const room =
        frame.clientWidth - parseFloat(inside.paddingLeft) - parseFloat(inside.paddingRight)
      const widths = [...row.children].map((word) => word.getBoundingClientRect().width)
      const gap = parseFloat(getComputedStyle(row).columnGap) || 0
      setMeasure(balancedWidth(widths, gap, Math.min(CAPTION_MEASURE, room)))
    }

    read()
    const observer = new ResizeObserver(read)
    observer.observe(row)
    observer.observe(frame)
    return () => {
      observer.disconnect()
    }
  }, [script])

  useEffect(() => {
    if (!on || script.words.length === 0) return
    const timer = setInterval(() => {
      setSpoken(wordsSpoken(elapsed(), script))
    }, 40)
    return () => {
      clearInterval(timer)
    }
  }, [on, script, elapsed])

  if (script.words.length === 0) return null
  const shown = on ? spoken : 0

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-full mb-6 flex justify-center px-4">
      <div
        ref={yardstick}
        aria-hidden
        className="invisible absolute flex gap-x-1.5 text-lg leading-snug whitespace-nowrap"
      >
        {script.words.map((word, index) => (
          <span key={index}>{word}</span>
        ))}
      </div>

      <p
        aria-hidden
        dir="auto"
        style={{ maxWidth: measure }}
        className="flex max-w-96 flex-wrap justify-center gap-x-1.5 text-center text-lg leading-snug text-foreground/80"
      >
        <AnimatePresence initial={false}>
          {script.words.slice(0, shown).map((word, index) => (
            <motion.span

              key={index}
              layout={reduce ? false : 'position'}
              initial={reduce ? { opacity: 0 } : { opacity: 0, y: 4, filter: 'blur(4px)' }}
              animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
              exit={{ opacity: 0, filter: 'blur(4px)', transition: WORD_LEAVE }}
              transition={{ ...WORD_ARRIVE, layout: WORD_SHIFT }}
            >
              {word}
            </motion.span>
          ))}
        </AnimatePresence>
      </p>
      <span className="sr-only">{on ? script.words.join(' ') : ''}</span>
    </div>
  )
}

function ChatAttachmentCard({
  entry,
  uploading,
  onRemove,
}: {
  entry: ChatAttachment
  uploading: boolean
  onRemove: () => void
}) {
  const mark = fileMarkFor(entry.file)
  const reveal = 'transition-opacity duration-200 starting:opacity-0 motion-reduce:transition-none'

  return (
    <Attachment
      orientation="vertical"
      state={uploading ? 'uploading' : 'done'}
      aria-busy={uploading || undefined}
      className="text-xs has-data-[slot=attachment-content]:w-24"
    >
      {uploading ? (
        <AttachmentMedia className="bg-transparent">
          <Skeleton className="size-full rounded-[inherit]" />
        </AttachmentMedia>
      ) : (
        <AttachmentMedia key="done" variant={mark ? 'icon' : 'image'} className={reveal}>
          {mark ?? (
            <LightboxPhoto src={entry.previewUrl} alt={entry.name} className="size-full">
              <img src={entry.previewUrl} alt="" className="aspect-square size-full object-cover" />
            </LightboxPhoto>
          )}
        </AttachmentMedia>
      )}
      <AttachmentContent>
        {uploading ? (
          <AttachmentTitle>
            <Skeleton aria-hidden className="inline-block h-2.5 w-4/5 align-middle" />
            <span className="sr-only">{entry.name}</span>
          </AttachmentTitle>
        ) : (
          <AttachmentTitle key="done" title={entry.name} className={reveal}>
            {entry.name}
          </AttachmentTitle>
        )}
      </AttachmentContent>
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Remove ${entry.name}`}
        className="absolute end-1 top-1 z-20 flex size-4.5 items-center justify-center rounded-full bg-background/80 text-muted-foreground opacity-0 transition-opacity duration-150 outline-none group-hover/attachment:opacity-100 hover:text-foreground focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring/50"
      >
        <X className="size-3" />
      </button>
    </Attachment>
  )
}

const WAVEFORM_HISTORY = 400

const WAVEFORM_SENSITIVITY = 2.5

const PROCESSING_GAIN = 2

const TYPE_MS = 28

const subscribeNever = () => () => {}

const WAVEFORM_FADE = 72

const SETTLE_MS = 600

const DICTATION_FAILURE: Record<string, string> = {
  'not-allowed': 'Microphone access is blocked for this site.',

  'service-not-allowed': 'Speech recognition is not available in this browser.',
  'audio-capture': 'No microphone found.',
  network: 'Dictation needs a connection to the speech service.',
  'language-not-supported': 'Dictation does not support this language yet.',
}

export type ChatSkill = {

  name: string
  description: string

  group?: string
}

export const CHAT_SKILLS: Array<ChatSkill> = [
  {
    name: 'tidert-design-eng',
    description: 'Motion, easing and the details that make a component feel finished',
    group: 'Tidert',
  },
  {
    name: 'ui-sound-design',
    description: 'Wiring the sound layer and tuning its cues',
    group: 'Tidert',
  },
  {
    name: 'design-system-migration',
    description: 'Moving an existing library over, one screen at a time',
    group: 'Tidert',
  },
  {
    name: 'find-skills',
    description: 'Find and install a skill for the task at hand',
    group: 'Popular',
  },
  {
    name: 'agent-browser',
    description: 'Open pages, click, fill forms and take screenshots',
    group: 'Popular',
  },
  {
    name: 'frontend-design',
    description: 'Distinctive, production-grade interfaces',
    group: 'Popular',
  },
  { name: 'grill-me', description: 'Be questioned on a plan until it holds', group: 'Popular' },
  { name: 'tdd', description: 'Build in red, green, refactor steps', group: 'Popular' },
  {
    name: 'improve-codebase-architecture',
    description: 'Find deeper modules and cleaner seams',
    group: 'Popular',
  },
  {
    name: 'prototype',
    description: 'A throwaway version that answers a design question',
    group: 'Popular',
  },
  {
    name: 'diagnosing-bugs',
    description: 'Track a bug to its cause before fixing it',
    group: 'Popular',
  },
  {
    name: 'code-review',
    description: 'Review a change for bugs and missed cases',
    group: 'Popular',
  },
  {
    name: 'vercel-react-best-practices',
    description: 'React and Next.js performance patterns',
    group: 'Popular',
  },
  {
    name: 'web-design-guidelines',
    description: 'Review an interface against the guidelines',
    group: 'Popular',
  },
  {
    name: 'remotion-best-practices',
    description: 'Videos made in React with Remotion',
    group: 'Popular',
  },
]

export type ChatMention = {

  handle: string
  name: string

  avatar?: string
  kind?: 'person' | 'file'
  subtitle?: string
}

export const CHAT_MENTIONS: Array<ChatMention> = [
  { handle: 'maya', avatar: 'https://i.pravatar.cc/80?img=5', name: 'Maya Okafor' },
  { handle: 'leo', avatar: 'https://i.pravatar.cc/80?img=7', name: 'Leo Brandt' },
  { handle: 'priya', avatar: 'https://i.pravatar.cc/80?img=26', name: 'Priya Raman' },
  { handle: 'sam', avatar: 'https://i.pravatar.cc/80?img=12', name: 'Sam Ortiz' },
  { handle: 'noor', avatar: 'https://i.pravatar.cc/80?img=45', name: 'Noor Haddad' },
  { handle: 'theo', avatar: 'https://i.pravatar.cc/80?img=33', name: 'Theo Lind' },
]

const SLASH = /(?:^|\s)\/([^\s/]*)$/
const AT = /(?:^|\s)@([^\s@]*)$/

const TAG = /(^|\s)([/@])([^\s@]+)(?=\s|$)/g

const MENTION_WIDTH = 208
const FILE_MENTION_WIDTH = 288

const TAG_CARD_DELAY_MS = 300

const SKILLS_TOP = 8

const SKILLS_RISE = 12

function Tag({
  person,
  name,
  joinedBefore,
  joinedAfter,
}: {
  person: boolean
  name: string
  joinedBefore: boolean
  joinedAfter: boolean
}) {
  const text = `${person ? '@' : '/'}${name}`
  return (
    <span
      data-skill={person ? undefined : name}
      data-mention={person ? name : undefined}
      className="relative text-transparent"
    >
      {text}
      <span
        data-tag-chip
        className={cn(
          'absolute -inset-y-px flex items-center justify-center rounded-md text-sm whitespace-nowrap',
          joinedBefore ? 'start-px' : '-start-0.5',
          joinedAfter ? 'end-px' : '-end-0.5',
          person ? 'bg-foreground/8 text-foreground' : 'bg-info/15 text-info',
        )}
      >
        {text}
      </span>
    </span>
  )
}

export function ChatInput({
  placeholder = 'Ask anything, / for skills, @ to mention',
  label = 'Message the agent',
  value: controlled,
  onValueChange,
  onSubmit,
  onVoice,
  enableVoice = true,
  voiceCaption,
  level,
  transcribe,
  models = MODELS,
  model: controlledModel,
  onModelChange,
  modes,
  mode: controlledMode,
  onModeChange,
  efforts,
  effort: controlledEffort,
  onEffortChange,
  afterPlus,
  afterModel,
  running = false,
  onStop,
  skills = CHAT_SKILLS,
  mentions = CHAT_MENTIONS,
  tool,
  disabled,
  className,
  ...props
}: {
  placeholder?: string

  label?: string

  value?: string
  onValueChange?: (value: string) => void

  onSubmit?: (value: string, files: Array<File>) => void
  onVoice?: () => void
  enableVoice?: boolean
  voiceCaption?: string

  level?: number | (() => number)
  transcribe?: (audio: Blob) => Promise<string>
  models?: Array<ChatModel>
  model?: string
  onModelChange?: (model: string) => void

  modes?: Array<ChatMode>
  mode?: string
  onModeChange?: (mode: string) => void

  efforts?: Array<ChatEffort>
  effort?: string
  onEffortChange?: (effort: string) => void

  afterPlus?: ReactNode
  afterModel?: ReactNode

  running?: boolean
  onStop?: () => void

  skills?: Array<ChatSkill>

  mentions?: Array<ChatMention>

  tool?: { label: string; render: ReactElement }
  disabled?: boolean
} & Omit<ComponentProps<'form'>, 'onSubmit' | 'value'>) {
  const picker = useRef<HTMLInputElement>(null)
  const [tip] = useState(() => createTooltipHandle<string>())
  const [own, setOwn] = useState('')
  const [attachments, setAttachments] = useState<Array<ChatAttachment>>([])
  const [ownModel, setOwnModel] = useState(models[0]?.value ?? '')
  const [ownMode, setOwnMode] = useState(modes?.[0]?.value ?? '')
  const [ownEffort, setOwnEffort] = useState(efforts?.[0]?.value ?? '')
  const [reading, setReading] = useState<{
    value: string
    top: number
    room: number
    direction: number
    flip: boolean
  }>()
  const read = (value: string, row: HTMLElement) => {

    const menu = menuFrame.current?.getBoundingClientRect()
    const top = row.getBoundingClientRect().top - (menu?.top ?? 0)
    const room = menu?.height ?? Infinity

    const width = document.documentElement.clientWidth
    const before = menu ? (sideways === 1 ? menu.left : width - menu.right) : Infinity
    const after = menu ? (sideways === 1 ? width - menu.right : menu.left) : 0
    const flip = before < CARD_REACH && after > before
    setReading((was) =>
      was?.value === value
        ? was
        : { value, top, room, direction: was ? Math.sign(top - was.top) : 0, flip },
    )
  }
  const [cardHeight, setCardHeight] = useState<number>()
  const measureCard = useCallback((element: HTMLDivElement | null) => {
    if (element) setCardHeight(element.offsetHeight)
  }, [])
  const stopReading = () => {
    setReading(undefined)
    setCardHeight(undefined)
  }
  const reduce = useReducedMotion()

  const sideways = useDirection() === 'rtl' ? -1 : 1

  const menuTrigger = useRef<HTMLButtonElement>(null)
  const menuFrame = useRef<HTMLDivElement>(null)
  const [place, setPlace] = useState<{
    inline: number
    block: number
    up: boolean
    width: number
  }>()
  const [menuOpen, setMenuOpen] = useState(false)

  const [menuShown, setMenuShown] = useState(false)
  const menuSearch = useRef<HTMLInputElement>(null)
  const placeMenu = useCallback(() => {
    const pill = menuTrigger.current?.getBoundingClientRect()
    if (!pill) return undefined
    const width = document.documentElement.clientWidth
    const height = document.documentElement.clientHeight
    const tall = MENU_PILL + models.length * MENU_ROW + MENU_INSET * 2
    const up = height - pill.top < tall + MENU_MARGIN && pill.bottom > height - pill.top
    return {
      inline: sideways === 1 ? width - pill.right : pill.left,
      block: up ? height - pill.bottom : pill.top,
      up,
      width: pill.width,
    }
  }, [models.length, sideways])

  useLayoutEffect(() => {
    setPlace(placeMenu())
  }, [placeMenu])
  const openMenu = () => {
    setPlace(placeMenu())
    setMenuOpen(true)
    setMenuShown(true)
  }
  useEffect(() => {
    if (menuOpen) menuSearch.current?.focus()
  }, [menuOpen])
  const closeMenu = (returnFocus: boolean) => {
    setMenuOpen(false)
    setQuery('')
    stopReading()
    if (returnFocus) menuTrigger.current?.focus()
  }
  const pickModel = (next: string) => {
    if (controlledModel === undefined) setOwnModel(next)
    onModelChange?.(next)
    closeMenu(true)
  }
  const [query, setQuery] = useState('')

  const matchedModels = models.filter((entry) =>
    entry.label.toLowerCase().includes(query.trim().toLowerCase()),
  ).length
  const menuHeight =
    MENU_PILL +
    1 +
    (matchedModels === 0
      ? MENU_EMPTY
      : Math.min(matchedModels * MENU_ROW + MENU_INSET * 2, MENU_LIST))
  useEffect(() => {
    if (!menuOpen) return
    const away = (event: PointerEvent) => {
      const target = event.target as Node
      if (menuFrame.current?.contains(target) || menuTrigger.current?.contains(target)) return
      setMenuOpen(false)
      setQuery('')
      setReading(undefined)
      setCardHeight(undefined)
    }
    const follow = () => {
      setPlace((was) => placeMenu() ?? was)
    }
    document.addEventListener('pointerdown', away)
    window.addEventListener('resize', follow)
    window.addEventListener('scroll', follow, true)
    return () => {
      document.removeEventListener('pointerdown', away)
      window.removeEventListener('resize', follow)
      window.removeEventListener('scroll', follow, true)
    }
  }, [menuOpen, placeMenu])

  const value = controlled ?? own
  const model = controlledModel ?? ownModel
  const current = models.find((entry) => entry.value === model) ?? models[0]
  const described = models.find((entry) => entry.value === reading?.value)

  const activeModeValue = controlledMode ?? ownMode
  const currentMode =
    modes && modes.length > 0
      ? (modes.find((entry) => entry.value === activeModeValue) ?? modes[0])
      : undefined
  const ActiveModeIcon = currentMode?.icon

  const activeEffortValue = controlledEffort ?? ownEffort
  const currentEffort =
    efforts && efforts.length > 0
      ? (efforts.find((entry) => entry.value === activeEffortValue) ?? efforts[0])
      : undefined

  const hasToolbarExtras =
    Boolean(modes && modes.length > 0) ||
    Boolean(efforts && efforts.length > 0) ||
    Boolean(afterPlus) ||
    Boolean(afterModel)

  const ready = (value.trim().length > 0 || attachments.length > 0) && !disabled

  const change = (next: string) => {
    if (controlled === undefined) setOwn(next)
    onValueChange?.(next)
  }

  const [focused, setFocused] = useState(false)

  const [hushed, setHushed] = useState(false)
  const field = useRef<HTMLTextAreaElement>(null)
  const [caret, setCaret] = useState(0)
  const slash = SLASH.exec(value.slice(0, caret))

  const typedSkill = slash && !/^\S/.test(value.slice(caret)) ? slash[1]?.toLowerCase() : undefined
  const slashAt = caret - (slash?.[1]?.length ?? 0) - 1
  if (hushed && typedSkill === undefined) setHushed(false)
  const shownSkills =
    typedSkill === undefined
      ? []
      : skills.filter((skill) => skill.name.toLowerCase().includes(typedSkill))
  const skillsOpen = focused && !hushed && !disabled && shownSkills.length > 0

  const skillsMissed = typedSkill !== undefined && shownSkills.length === 0

  const [pointed, setPointed] = useState({ query: '', index: 0 })
  const activeSkill =
    pointed.query === typedSkill ? Math.min(pointed.index, shownSkills.length - 1) : 0
  const skillList = useRef<HTMLDivElement>(null)

  const keptSkills = useRef(skills)
  if (skillsOpen) keptSkills.current = shownSkills
  const listedSkills = skillsOpen ? shownSkills : keptSkills.current
  const listedKey = listedSkills.map((skill) => skill.name).join(' ')

  const [skillsHeight, setSkillsHeight] = useState(0)
  const skillsBox = useRef<HTMLDivElement>(null)
  const skillsOutline = useRef<HTMLDivElement>(null)
  const skillsWereOpen = useRef(false)
  useLayoutEffect(() => {
    const next = (skillList.current?.offsetHeight ?? 0) + SKILLS_TOP

    if (skillsOpen && !skillsWereOpen.current && next !== skillsHeight) {
      const from = Math.max(0, next - SKILLS_RISE)
      for (const [element, height] of [
        [skillsBox.current, `${String(from)}px`],
        [skillsOutline.current, `calc(100% + 2px + ${String(from)}px)`],
      ] as const) {
        if (!element) continue

        element.style.transitionDuration = '0s'
        element.style.height = height
        void element.offsetHeight
        element.style.transitionDuration = ''
      }
    }
    setSkillsHeight(next)
  }, [listedKey])
  useLayoutEffect(() => {
    skillsWereOpen.current = skillsOpen
  }, [skillsOpen])
  const skillsId = useId()

  const [skillsSettled, setSkillsSettled] = useState(false)
  if (!skillsOpen && skillsSettled) setSkillsSettled(false)
  useEffect(() => {
    if (!skillsOpen) return

    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        setSkillsSettled(true)
      })
    })
    return () => {
      cancelAnimationFrame(frame)
    }
  }, [skillsOpen])
  const point = (index: number) => {
    setPointed({ query: typedSkill ?? '', index })
    skillList.current
      ?.querySelector(`[data-index="${String(index)}"]`)
      ?.scrollIntoView({ block: 'nearest' })
  }

  const caretTo = useRef<number | null>(null)
  useLayoutEffect(() => {
    const to = caretTo.current
    if (to === null) return
    caretTo.current = null
    field.current?.setSelectionRange(to, to)
  }, [value])

  const mirror = useRef<HTMLDivElement>(null)
  const tagged = skills.length > 0 || mentions.length > 0
  const pieces = useMemo(() => {
    const knownSkills = new Set(skills.map((skill) => skill.name))
    const knownPeople = new Set(mentions.map((person) => person.handle))
    const out: Array<string | { person: boolean; name: string; text: string }> = []
    let from = 0
    for (const found of value.matchAll(TAG)) {
      const person = found[2] === '@'
      const name = found[3] ?? ''
      if (!(person ? knownPeople : knownSkills).has(name)) continue
      const start = (found.index ?? 0) + (found[1]?.length ?? 0)
      out.push(value.slice(from, start), { person, name, text: `${found[2] ?? ''}${name}` })
      from = start + name.length + 1
    }
    out.push(value.slice(from))
    return out
  }, [value, skills, mentions])
  const [tagCard, setTagCard] = useState<
    ({ skill: ChatSkill; person?: never } | { person: ChatMention; skill?: never }) & {
      rect: DOMRect
    }
  >()
  const tagTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const tagAimed = useRef<string | null>(null)
  const leaveTag = () => {
    clearTimeout(tagTimer.current)
    tagAimed.current = null
    setTagCard(undefined)
  }

  const hoverTag = (event: { pointerType: string; clientX: number; clientY: number }) => {
    if (event.pointerType !== 'mouse') return
    const tag = [
      ...(mirror.current?.querySelectorAll<HTMLElement>('[data-skill], [data-mention]') ?? []),
    ].find((element) =>
      [...element.getClientRects()].some(
        (box) =>
          event.clientX >= box.left &&
          event.clientX <= box.right &&
          event.clientY >= box.top &&
          event.clientY <= box.bottom,
      ),
    )
    const skill = tag && skills.find((entry) => entry.name === tag.dataset.skill)
    const person = tag && mentions.find((entry) => entry.handle === tag.dataset.mention)
    if (!tag || (!skill && !person)) {
      if (tagAimed.current !== null) leaveTag()
      return
    }
    const aimed = skill ? `/${skill.name}` : `@${person?.handle ?? ''}`
    if (tagAimed.current === aimed) return
    tagAimed.current = aimed
    clearTimeout(tagTimer.current)

    const rect = tag.getBoundingClientRect()
    tagTimer.current = setTimeout(
      () => setTagCard(skill ? { skill, rect } : person ? { person, rect } : undefined),
      tagCard ? 0 : TAG_CARD_DELAY_MS,
    )
  }
  useEffect(() => () => clearTimeout(tagTimer.current), [])

  const pickSkill = (skill: ChatSkill) => {
    const written = `/${skill.name} `
    change(value.slice(0, slashAt) + written + value.slice(caret))
    caretTo.current = slashAt + written.length
    setCaret(slashAt + written.length)
  }

  const at = AT.exec(value.slice(0, caret))
  const typedMention = at && !/^\S/.test(value.slice(caret)) ? at[1]?.toLowerCase() : undefined
  const mentionAt = caret - (at?.[1]?.length ?? 0) - 1
  const [mentionHushed, setMentionHushed] = useState(false)
  if (mentionHushed && typedMention === undefined) setMentionHushed(false)
  const shownMentions =
    typedMention === undefined
      ? []
      : mentions.filter(
          (person) =>
            person.handle.toLowerCase().includes(typedMention) ||
            person.name.toLowerCase().includes(typedMention),
        )
  const mentionsOpen = focused && !mentionHushed && !disabled && shownMentions.length > 0
  const mentionsMissed = typedMention !== undefined && shownMentions.length === 0
  const [mentionPointed, setMentionPointed] = useState({ query: '', index: 0 })
  const activeMention =
    mentionPointed.query === typedMention
      ? Math.min(mentionPointed.index, shownMentions.length - 1)
      : 0
  const keptMentions = useRef(mentions)
  if (mentionsOpen) keptMentions.current = shownMentions
  const listedMentions = mentionsOpen ? shownMentions : keptMentions.current
  const mentionList = useRef<HTMLDivElement>(null)
  const mentionsId = useId()
  const pointMention = (index: number) => {
    setMentionPointed({ query: typedMention ?? '', index })
    mentionList.current
      ?.querySelector(`[data-index="${String(index)}"]`)
      ?.scrollIntoView({ block: 'nearest' })
  }

  const hasFileMentions = useMemo(
    () => mentions.some((entry) => entry.kind === 'file'),
    [mentions],
  )
  const mentionPopupWidth = hasFileMentions ? FILE_MENTION_WIDTH : MENTION_WIDTH
  const [mentionPlace, setMentionPlace] = useState({ start: 0, bottom: 0 })

  useLayoutEffect(() => {
    const copy = mirror.current
    const composer = copy?.closest('form')
    if (!mentionsOpen || !copy || !composer) return

    const walker = document.createTreeWalker(copy, NodeFilter.SHOW_TEXT, (node) =>
      node.parentElement?.closest('[data-tag-chip]')
        ? NodeFilter.FILTER_REJECT
        : NodeFilter.FILTER_ACCEPT,
    )
    let left = mentionAt
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const length = node.textContent?.length ?? 0
      if (left < length) {
        const range = document.createRange()
        range.setStart(node, left)
        range.setEnd(node, left + 1)
        const glyph = range.getBoundingClientRect()
        const box = composer.getBoundingClientRect()
        const start = sideways === 1 ? glyph.left - box.left : box.right - glyph.right
        setMentionPlace({
          start: Math.max(0, Math.min(start - 8, box.width - mentionPopupWidth)),

          bottom: box.bottom - glyph.top + 4,
        })
        return
      }
      left -= length
    }
  }, [mentionsOpen, mentionAt, mentionPopupWidth, sideways])
  const pickMention = (person: ChatMention) => {
    const written = `@${person.handle} `
    change(value.slice(0, mentionAt) + written + value.slice(caret))
    caretTo.current = mentionAt + written.length
    setCaret(mentionAt + written.length)
  }

  const [uploaded, setUploaded] = useState<ReadonlySet<string>>(() => new Set())
  const uploads = useRef(new Map<string, ReturnType<typeof setTimeout>>())

  const attach = (files: Array<File>) => {
    if (files.length === 0) return

    const added = files.map((file) => ({
      id: crypto.randomUUID(),
      name: file.name,
      file,
      previewUrl: URL.createObjectURL(file),
    }))
    setAttachments((held) => [...held, ...added])

    added.forEach((entry, index) => {
      const timer = setTimeout(
        () => {
          uploads.current.delete(entry.id)
          setUploaded((done) => new Set(done).add(entry.id))
        },
        uploadTime(entry.file, index),
      )
      uploads.current.set(entry.id, timer)
    })
  }

  const detach = (id: string) => {
    clearTimeout(uploads.current.get(id))
    uploads.current.delete(id)
    setAttachments((held) => {
      const found = held.find((entry) => entry.id === id)

      if (found) URL.revokeObjectURL(found.previewUrl)
      return held.filter((entry) => entry.id !== id)
    })
  }

  const held = useRef(attachments)
  held.current = attachments
  useEffect(() => {
    const onExternalAttach = (event: Event) => {
      const detail = (event as CustomEvent<{ files?: File[] }>).detail
      if (detail?.files && detail.files.length > 0) {
        attach([...detail.files])
        field.current?.focus()
      }
    }
    window.addEventListener('tidecode:attach-files', onExternalAttach)
    return () => {
      window.removeEventListener('tidecode:attach-files', onExternalAttach)
    }
  }, [])
  useEffect(() => {
    const timers = uploads.current
    return () => {
      for (const entry of held.current) URL.revokeObjectURL(entry.previewUrl)
      for (const timer of timers.values()) clearTimeout(timer)
    }
  }, [])

  const base = useRef('')
  const discard = useRef(false)
  const {
    listening: recognizing,
    failure: refused,
    supported: recognizes,
    start,
    stop,
  } = useSpeechRecognition((transcript) => {
    if (discard.current || transcribe) return
    change((base.current ? `${base.current} ` : '') + transcript)
  })

  const [recording, setRecording] = useState(false)
  const [unheard, setUnheard] = useState<string | null>(null)
  const records = useSyncExternalStore(
    subscribeNever,
    () => typeof MediaRecorder !== 'undefined' && Boolean(navigator.mediaDevices),
    () => false,
  )
  const recorder = useRef<MediaRecorder | null>(null)
  const clips = useRef<Array<Blob>>([])
  const pending = useRef(0)

  const listening = transcribe ? recording : recognizing
  const failure = transcribe ? unheard : refused
  const supported = transcribe ? records : recognizes

  const record = useCallback((stream: MediaStream) => {
    clips.current = []

    try {
      const next = new MediaRecorder(stream)
      next.addEventListener('dataavailable', (event) => {
        if (event.data.size > 0) clips.current.push(event.data)
      })
      next.start()
      recorder.current = next
    } catch {
      recorder.current = null
    }
  }, [])
  const unrecorded = useCallback((error: unknown) => {
    setUnheard(
      error instanceof Error && error.name === 'NotFoundError' ? 'audio-capture' : 'not-allowed',
    )
  }, [])

  const recorded = () =>
    new Promise<Blob>((resolve) => {
      const current = recorder.current
      recorder.current = null
      if (!current || current.state === 'inactive') {
        resolve(new Blob(clips.current))
        return
      }
      current.addEventListener(
        'stop',
        () => {
          resolve(new Blob(clips.current, { type: current.mimeType }))
        },
        { once: true },
      )
      current.stop()
    })

  const typing = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const typeOut = (text: string) => {
    clearTimeout(typing.current)
    const before = base.current ? `${base.current} ` : ''
    if (!text) return
    if (reduce) {
      change(before + text)
      return
    }
    let shown = 0
    const tick = () => {
      shown += 1
      change(before + text.slice(0, shown))
      if (shown < text.length) typing.current = setTimeout(tick, TYPE_MS)
    }
    tick()
  }
  useEffect(
    () => () => {
      clearTimeout(typing.current)
      recorder.current?.stop()
    },
    [],
  )

  const listen = () => {
    base.current = value
    discard.current = false
    clearTimeout(typing.current)
    setClosing(false)
    if (transcribe) {
      setUnheard(null)
      setRecording(true)
    } else start()
  }

  const finish = async () => {
    const ticket = ++pending.current
    const audio = await recorded()
    let text = ''
    try {
      text = (await transcribe?.(audio)) ?? ''
    } catch {
      text = ''
    }
    if (ticket !== pending.current) return
    setRecording(false)
    setClosing(false)
    typeOut(text.trim())
  }

  const [closing, setClosing] = useState(false)
  const [settle, setSettle] = useState(false)
  const keep = () => {
    if (closing) return
    setClosing(true)
    if (transcribe) {
      void finish()
      return
    }
    setSettle(true)
    window.setTimeout(() => setSettle(false), SETTLE_MS)
    stop()
  }
  useEffect(() => {
    if (closing && !listening && !settle) setClosing(false)
  }, [closing, listening, settle])
  const dictating = listening || closing

  const cancel = () => {
    discard.current = true
    change(base.current)
    if (transcribe) {
      pending.current += 1
      void recorded()
      setRecording(false)
      setClosing(false)
      return
    }
    stop()
  }

  const deck = useRef<HTMLDivElement>(null)
  const leading = useRef<HTMLDivElement>(null)
  const controls = useRef<HTMLDivElement>(null)
  const line = useRef<HTMLSpanElement>(null)
  const [tall, setTall] = useState(hasToolbarExtras)

  useLayoutEffect(() => {
    const box = deck.current

    if (!box || dictating) return

    const measure = (eased: boolean) => {
      const room =
        box.clientWidth -
        (leading.current?.offsetWidth ?? 0) -
        (controls.current?.offsetWidth ?? 0) -
        2 * DECK_GAP -
        FIELD_INSET
      const width = line.current?.getBoundingClientRect().width ?? 0

      const next =
        hasToolbarExtras || value.includes('\n') || width > (tall ? room - TALL_SLACK : room)
      if (next === tall) return

      setTall(next)
      if (eased) setMorphing(true)
    }

    measure(true)

    const observer = new ResizeObserver(() => {
      measure(false)
    })
    observer.observe(box)
    if (leading.current) observer.observe(leading.current)
    if (controls.current) observer.observe(controls.current)
    return () => {
      observer.disconnect()
    }
  }, [value, placeholder, dictating, tall, hasToolbarExtras])

  const [morphing, setMorphing] = useState(false)

  useEffect(() => {
    if (!morphing) return

    const done = setTimeout(
      () => {
        setMorphing(false)
      },
      MORPH.duration * 1000 + 40,
    )
    return () => {
      clearTimeout(done)
    }
  }, [morphing])

  const wasDictating = useRef(dictating)
  useLayoutEffect(() => {
    if (wasDictating.current === dictating) return
    wasDictating.current = dictating
    setMorphing(true)
  }, [dictating])

  const frame = useRef<HTMLDivElement>(null)
  const [deckHeight, setDeckHeight] = useState<number>()

  useLayoutEffect(() => {
    const box = deck.current
    if (!box) return

    const measure = () => {
      setDeckHeight(box.offsetHeight + FRAME_INSET * 2)
    }

    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(box)
    if (field.current) observer.observe(field.current)
    return () => {
      observer.disconnect()
    }

  }, [value, listening, tall, attachments.length])

  const shelf = useRef<HTMLDivElement>(null)
  const [shelfHeight, setShelfHeight] = useState(0)

  useLayoutEffect(() => {
    const box = shelf.current
    if (!box) return

    const measure = () => {
      setShelfHeight(box.offsetHeight)
    }

    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(box)
    return () => {
      observer.disconnect()
    }
  }, [attachments.length])

  const sizer = useRef<HTMLSpanElement>(null)
  const [nameWidth, setNameWidth] = useState<number>()
  const name = current ? (current.short ?? current.label) : ''

  const pillWidth = nameWidth === undefined ? (place?.width ?? MENU_PILL) : nameWidth + 40

  useLayoutEffect(() => {
    setNameWidth(sizer.current?.getBoundingClientRect().width)
  }, [name])

  const [voice, setVoice] = useState(false)
  const [processing, setProcessing] = useState(false)
  const busy = voice && processing
  const [session, setSession] = useState(0)
  const since = useRef(0)
  const dark = useDarkTheme()
  const script = useMemo(() => scriptFor(voiceCaption), [voiceCaption])
  const elapsed = useCallback(() => (performance.now() - since.current) / 1000, [])
  const speaking = useCallback(() => speakingLevel(elapsed(), script), [elapsed, script])
  const microphone = useMicrophoneLevel()

  const startVoice = () => {
    since.current = performance.now()
    setProcessing(false)
    setSession((count) => count + 1)
    setVoice(true)
    if (level === undefined && !reduce) void microphone.open()
    onVoice?.()
  }

  const endVoice = () => {
    if (processing) return
    microphone.close()
    setProcessing(true)
  }

  useEffect(() => {
    if (!processing) return
    const done = voice
      ? setTimeout(() => {
          setVoice(false)
        }, PROCESSING_MS)
      : setTimeout(() => {
          setProcessing(false)
        }, GLOW_FADE_MS)
    return () => {
      clearTimeout(done)
    }
  }, [voice, processing])

  const send = () => {
    const prompt = value.trim()
    if (!prompt && attachments.length === 0) return

    onSubmit?.(
      prompt,
      attachments.map((entry) => entry.file),
    )
    for (const entry of attachments) {
      URL.revokeObjectURL(entry.previewUrl)
      clearTimeout(uploads.current.get(entry.id))
      uploads.current.delete(entry.id)
    }
    setAttachments([])
    if (controlled === undefined) setOwn('')
  }

  return (
    <form
      data-slot="chat-input"
      data-skills={skillsOpen ? '' : undefined}
      data-missed={skillsMissed ? '' : undefined}
      onSubmit={(event) => {
        event.preventDefault()
        send()
      }}
      className={cn(

        '@container group/composer relative isolate w-full rounded-[24px] border border-border bg-muted dark:border-transparent',

        'transition-[border-radius] duration-100 ease-(--ease-exit) data-missed:duration-75 data-missed:ease-(--ease-out) data-skills:rounded-t-none data-skills:duration-200 data-skills:ease-(--ease-out) motion-reduce:transition-none',
        '[--voice:oklch(0.55_0.18_255)] dark:[--voice:oklch(0.58_0.19_255)]',
        className,
      )}
      {...props}
    >
      <VoiceBeam
        level={reduce ? 0.6 : (level ?? (microphone.heard ? microphone.level : speaking))}
        active={voice}
        brightness={dark ? 1.2 : 0.92}
        saturation={dark ? 1.35 : 2}
        bloomOpacity={dark ? 1.15 : 1.25}
        idle={0.28}
        attack={0.26}
        release={0.7}
        theme={dark ? 'dark' : 'light'}
        borderRadius={23}
        className="flex flex-col p-1.5"
      >

        <div
          style={{ height: shelfHeight }}
          className="overflow-hidden transition-[height] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
        >
          <div
            ref={shelf}
            className={cn(
              'relative flex flex-wrap gap-2',
              attachments.length > 0 && 'px-1 pt-1 pb-1.5',
            )}
          >
            <AnimatePresence initial={false} mode="popLayout">
              {attachments.map((entry) => (
                <motion.div
                  key={entry.id}
                  layout={reduce ? false : 'position'}
                  initial={reduce ? false : { opacity: 0, scale: 0.9, filter: 'blur(4px)' }}
                  animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
                  exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.9, filter: 'blur(4px)' }}
                  transition={reduce ? { duration: 0 } : MORPH}
                  className="relative"
                >
                  <ChatAttachmentCard
                    entry={entry}
                    uploading={!uploaded.has(entry.id)}
                    onRemove={() => {
                      detach(entry.id)
                    }}
                  />
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        </div>

        <div
          ref={frame}
          data-morph={morphing ? '' : undefined}
          style={{ height: deckHeight }}

          className="-m-1.5 overflow-hidden p-1.5 transition-[height] duration-0 ease-[cubic-bezier(0.22,1,0.36,1)] data-morph:duration-200 motion-reduce:transition-none"
        >
          <div
            ref={deck}
            data-tall={tall ? '' : undefined}
            className="group/deck relative grid grid-cols-[auto_1fr_auto] items-end gap-x-1 data-tall:gap-y-1.5"
          >
            <span
              ref={line}
              aria-hidden
              className="invisible absolute text-base leading-6 whitespace-pre"
            >

              {value || placeholder}
            </span>
            <input
              ref={picker}
              type="file"
              multiple
              tabIndex={-1}
              className="hidden"
              onChange={(event) => {
                attach([...(event.target.files ?? [])])

                event.target.value = ''
              }}
            />
            <motion.div
              ref={leading}
              layout={reduce || !morphing ? false : 'position'}
              transition={morphing ? MORPH : INSTANT}
              className="col-start-1 row-start-1 flex shrink-0 items-center gap-0.5 group-data-tall/deck:row-start-2"
            >
              <button
                type="button"
                onClick={() => picker.current?.click()}
                disabled={disabled}
                aria-label="Add files"
                className={ROUND}
              >
                <Plus className="size-4" />
              </button>
              {currentMode && modes ? (
                <DropdownMenu>
                  <DropdownMenuTrigger
                    disabled={disabled}
                    aria-label="Agent mode"
                    className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full ps-2 pe-1.5 text-xs font-medium text-muted-foreground transition-[color,background-color,box-shadow] duration-150 ease-out outline-none select-none hover:bg-foreground/[0.06] hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-40 data-popup-open:bg-foreground/[0.06] data-popup-open:text-foreground dark:hover:bg-foreground/10 dark:data-popup-open:bg-foreground/10"
                  >
                    {ActiveModeIcon ? <ActiveModeIcon className="size-[15px] shrink-0" /> : null}
                    <span className="hidden max-w-24 truncate @[25rem]:inline">
                      {currentMode.label}
                    </span>
                    <ChevronDown className="size-3.5 shrink-0 opacity-75" />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent
                    side="top"
                    align="start"
                    className="w-60 max-w-[calc(100vw-1.5rem)]"
                  >
                    <DropdownMenuRadioGroup
                      value={currentMode.value}
                      onValueChange={(nextMode) => {
                        const chosen = String(nextMode)
                        if (controlledMode === undefined) setOwnMode(chosen)
                        onModeChange?.(chosen)
                      }}
                    >
                      {modes.map((item) => {
                        const ItemIcon = item.icon
                        return (
                          <DropdownMenuRadioItem key={item.value} value={item.value}>
                            {ItemIcon ? <ItemIcon className="size-4 shrink-0 text-muted-foreground" /> : null}
                            <div className="flex min-w-0 flex-col">
                              <span className="truncate font-medium">{item.label}</span>
                              {item.description ? (
                                <span className="line-clamp-2 text-xs text-muted-foreground">
                                  {item.description}
                                </span>
                              ) : null}
                            </div>
                          </DropdownMenuRadioItem>
                        )
                      })}
                    </DropdownMenuRadioGroup>
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : null}
              {afterPlus}
            </motion.div>

            {dictating ? (

              <div className="col-start-2 row-start-1 h-9 min-w-0 overflow-hidden px-1 text-foreground group-data-tall/deck:col-span-3 group-data-tall/deck:col-start-1">

                {failure ? (
                  <p
                    role="status"
                    data-error={failure}
                    className="flex h-full items-center px-1.5 text-base text-muted-foreground"
                  >
                    {DICTATION_FAILURE[failure] ?? 'Dictation stopped.'}
                  </p>
                ) : (
                  <LiveWaveform
                    active={!closing}
                    processing={closing}
                    mode={closing ? 'static' : 'scrolling'}
                    processingGain={PROCESSING_GAIN}
                    historySize={WAVEFORM_HISTORY}
                    fadeWidth={WAVEFORM_FADE}
                    sensitivity={WAVEFORM_SENSITIVITY}
                    onStreamReady={transcribe ? record : undefined}
                    onError={transcribe ? unrecorded : undefined}
                    height="100%"
                  />
                )}
              </div>
            ) : (
              <>
                {tagged ? (
                  <motion.div
                    ref={mirror}
                    aria-hidden
                    dir="auto"
                    layout={reduce || !morphing ? false : 'position'}
                    transition={morphing ? MORPH : INSTANT}

                    className="pointer-events-none col-start-2 row-start-1 max-h-40 min-h-9 overflow-hidden py-1.5 ps-1 pe-2 text-base leading-6 break-words whitespace-pre-wrap text-foreground group-data-tall/deck:col-span-3 group-data-tall/deck:col-start-1 group-data-tall/deck:px-[9px]"
                  >
                    {pieces.map((piece, index) =>
                      typeof piece === 'string' ? (
                        piece
                      ) : (
                        <Tag
                          key={index}
                          person={piece.person}
                          name={piece.name}
                          joinedBefore={
                            pieces[index - 1] === ' ' && typeof pieces[index - 2] === 'object'
                          }
                          joinedAfter={
                            pieces[index + 1] === ' ' && typeof pieces[index + 2] === 'object'
                          }
                        />
                      ),
                    )}
                    {'\u200b'}
                  </motion.div>
                ) : null}
                <motion.textarea
                  rows={1}
                  ref={field}

                  layout={reduce || !morphing ? false : 'position'}
                  transition={morphing ? MORPH : INSTANT}
                  value={value}
                  onChange={(event) => {
                    change(event.target.value)
                    setCaret(event.target.selectionStart)
                  }}
                  onFocus={() => {
                    setFocused(true)
                  }}
                  onSelect={(event) => {
                    setCaret(event.currentTarget.selectionStart)
                  }}
                  onBlur={() => {
                    setFocused(false)
                  }}
                  onScroll={(event) => {
                    if (mirror.current) mirror.current.scrollTop = event.currentTarget.scrollTop
                  }}
                  onPointerMove={hoverTag}
                  onPointerLeave={leaveTag}
                  role={tagged ? 'combobox' : undefined}
                  aria-expanded={tagged ? skillsOpen || mentionsOpen : undefined}
                  aria-controls={tagged ? (mentionsOpen ? mentionsId : skillsId) : undefined}
                  aria-autocomplete={tagged ? 'list' : undefined}
                  aria-activedescendant={
                    skillsOpen
                      ? `${skillsId}-${String(activeSkill)}`
                      : mentionsOpen
                        ? `${mentionsId}-${String(activeMention)}`
                        : undefined
                  }
                  onKeyDown={(event) => {
                    leaveTag()

                    if (event.nativeEvent.isComposing) return
                    if (
                      event.key === 'Tab' &&
                      event.shiftKey &&
                      !skillsOpen &&
                      !mentionsOpen &&
                      modes &&
                      modes.length > 1
                    ) {
                      event.preventDefault()
                      const curIdx = modes.findIndex(
                        (item) => item.value === (currentMode?.value ?? activeModeValue),
                      )
                      const nextMode = modes[(curIdx + 1) % modes.length]
                      if (nextMode) {
                        if (controlledMode === undefined) setOwnMode(nextMode.value)
                        onModeChange?.(nextMode.value)
                      }
                      return
                    }
                    if (skillsOpen) {
                      const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0
                      if (step) {
                        event.preventDefault()
                        point((activeSkill + step + shownSkills.length) % shownSkills.length)
                        return
                      }
                      if ((event.key === 'Enter' && !event.shiftKey) || event.key === 'Tab') {
                        event.preventDefault()
                        const skill = shownSkills[activeSkill]
                        if (skill) pickSkill(skill)
                        return
                      }
                      if (event.key === 'Escape') {
                        event.preventDefault()
                        setHushed(true)
                        return
                      }
                    }
                    if (mentionsOpen) {
                      const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0
                      if (step) {
                        event.preventDefault()
                        pointMention(
                          (activeMention + step + shownMentions.length) % shownMentions.length,
                        )
                        return
                      }
                      if ((event.key === 'Enter' && !event.shiftKey) || event.key === 'Tab') {
                        event.preventDefault()
                        const person = shownMentions[activeMention]
                        if (person) pickMention(person)
                        return
                      }
                      if (event.key === 'Escape') {
                        event.preventDefault()
                        setMentionHushed(true)
                        return
                      }
                    }
                    if (event.key !== 'Enter' || event.shiftKey) return

                    event.preventDefault()
                    send()
                  }}
                  onPaste={(event) => {
                    const files = [...event.clipboardData.files]
                    if (files.length === 0) return

                    event.preventDefault()
                    attach(files)
                  }}
                  placeholder={placeholder}

                  spellCheck={false}
                  autoCorrect="off"
                  aria-label={label}
                  disabled={disabled}
                  dir="auto"

                  className={cn(
                    'col-start-2 row-start-1 field-sizing-content max-h-40 min-h-9 resize-none bg-transparent py-1.5 ps-1 pe-2 text-base leading-6 outline-none group-data-tall/deck:col-span-3 group-data-tall/deck:col-start-1 group-data-tall/deck:px-[9px] placeholder:text-muted-foreground disabled:opacity-50 in-data-morph:caret-transparent',

                    tagged
                      ? 'text-transparent caret-foreground selection:text-transparent'
                      : 'text-foreground',
                  )}
                />
              </>
            )}

            <AnimatePresence initial={false} mode="popLayout">
              {dictating ? (
                <motion.div
                  key="dictating"
                  initial={reduce ? false : { opacity: 0, x: 8 * sideways, filter: 'blur(2px)' }}
                  animate={{ opacity: 1, x: 0, filter: 'blur(0px)' }}
                  exit={
                    reduce ? { opacity: 0 } : { opacity: 0, x: 8 * sideways, filter: 'blur(2px)' }
                  }
                  transition={reduce ? { duration: 0 } : SWAP}
                  className="col-start-3 row-start-1 flex shrink-0 items-center gap-1 group-data-tall/deck:row-start-2"
                >
                  <button
                    type="button"
                    onClick={keep}
                    aria-busy={closing || undefined}
                    aria-label="Keep dictation"
                    className={ROUND}
                  >
                    <AnimatePresence initial={false} mode="popLayout">
                      <motion.span
                        key={closing ? 'busy' : 'keep'}
                        initial={reduce ? false : ICON_HIDDEN}
                        animate={ICON_SHOWN}
                        exit={reduce ? { opacity: 0 } : ICON_HIDDEN}
                        transition={reduce ? { duration: 0 } : ICON_SWAP}
                        className="flex items-center justify-center"
                      >
                        {closing ? (
                          <Spinner variant={reduce ? 'bars' : 'gradient'} className="size-4" />
                        ) : (
                          <Check className="size-4" />
                        )}
                      </motion.span>
                    </AnimatePresence>
                  </button>
                  <button
                    type="button"
                    onClick={cancel}
                    aria-label="Discard dictation"
                    className={ROUND}
                  >
                    <X className="size-4" />
                  </button>
                </motion.div>
              ) : (
                <motion.div
                  key="composing"
                  initial={reduce ? false : { opacity: 0, x: -8 * sideways, filter: 'blur(2px)' }}
                  animate={{ opacity: 1, x: 0, filter: 'blur(0px)' }}
                  exit={
                    reduce ? { opacity: 0 } : { opacity: 0, x: -8 * sideways, filter: 'blur(2px)' }
                  }
                  transition={{
                    ...(reduce ? { duration: 0 } : SWAP),
                    layout: morphing ? MORPH : INSTANT,
                  }}
                  layout={reduce || !morphing ? false : 'position'}
                  ref={controls}
                  className="col-start-3 row-start-1 flex shrink-0 items-center gap-0.5 justify-self-end group-data-tall/deck:row-start-2"
                >
                  <button
                    ref={menuTrigger}
                    type="button"
                    disabled={disabled}
                    aria-haspopup="listbox"
                    aria-expanded={menuOpen}
                    data-popup-open={menuOpen || undefined}
                    onClick={() => {
                      if (menuOpen) closeMenu(false)
                      else openMenu()
                    }}
                    onKeyDown={(event) => {
                      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
                      event.preventDefault()
                      openMenu()
                    }}
                    className={cn(
                      'inline-flex shrink-0 items-center gap-1 rounded-full text-muted-foreground transition-[color,background-color,box-shadow] duration-150 ease-out outline-none select-none hover:bg-foreground/[0.06] hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-40 data-popup-open:bg-foreground/[0.06] data-popup-open:text-foreground dark:hover:bg-foreground/10 dark:data-popup-open:bg-foreground/10',
                      hasToolbarExtras ? 'h-8 ps-2 pe-1.5 text-xs font-medium' : 'h-9 ps-3 pe-2 text-sm',
                    )}
                  >

                    <span
                      className="relative inline-flex max-w-24 justify-end overflow-hidden transition-[width] duration-[180ms] ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none @[25rem]:max-w-none"
                      style={{ width: nameWidth }}
                    >
                      <span
                        ref={sizer}
                        aria-hidden
                        className="invisible absolute end-0 top-0 whitespace-nowrap"
                      >
                        {name}
                      </span>
                      <AnimatePresence initial={false} mode="popLayout">
                        <motion.span
                          key={current?.value}
                          initial={
                            reduce ? false : { opacity: 0, x: 8 * sideways, filter: 'blur(2px)' }
                          }
                          animate={{ opacity: 1, x: 0, filter: 'blur(0px)' }}
                          exit={
                            reduce
                              ? { opacity: 0 }
                              : { opacity: 0, x: -8 * sideways, filter: 'blur(2px)' }
                          }
                          transition={reduce ? { duration: 0 } : SWAP}
                          className="whitespace-nowrap"
                        >
                          {name}
                        </motion.span>
                      </AnimatePresence>
                    </span>
                    <ChevronDown className="size-3.5 opacity-75" />
                  </button>
                  {typeof document === 'undefined'
                    ? null
                    : createPortal(
                        place ? (
                          <div
                            ref={menuFrame}
                            inert={!menuOpen}
                            aria-hidden={!menuOpen || undefined}
                            hidden={!menuShown}
                            data-slot="chat-input-model-menu"

                            dir={sideways === 1 ? 'ltr' : 'rtl'}
                            data-up={place.up || undefined}

                            onMouseLeave={stopReading}
                            style={{
                              insetInlineEnd: place.inline,
                              ...(place.up ? { bottom: place.block } : { top: place.block }),
                            }}
                            className="fixed z-50"
                          >
                            <AnimatePresence>
                              {menuOpen && described && reading ? (
                                <motion.div
                                  key="card"
                                  initial={
                                    reduce
                                      ? { opacity: 0 }
                                      : {
                                          opacity: 0,
                                          filter: 'blur(2px)',
                                          '--card-scale': CARD_SCALE,
                                        }
                                  }
                                  animate={{ opacity: 1, filter: 'blur(0px)', '--card-scale': 1 }}
                                  exit={
                                    reduce
                                      ? { opacity: 0, transition: CARD_LEAVE }
                                      : {
                                          opacity: 0,
                                          filter: 'blur(2px)',
                                          '--card-scale': CARD_SCALE,
                                          transition: CARD_LEAVE,
                                        }
                                  }
                                  transition={CARD_ARRIVE}
                                  style={{

                                    transform: `translateY(max(0px, min(${String(reading.top)}px, calc(${String(reading.room)}px - 100%))))`,
                                    height: cardHeight,
                                  }}
                                  data-flip={reading.flip || undefined}
                                  className="absolute end-full top-0 me-2 hidden w-64 origin-top-right scale-(--card-scale) overflow-hidden rounded-xl bg-popover shadow-md ring-1 ring-foreground/10 transition-[transform,height] duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] data-flip:start-full data-flip:end-auto data-flip:ms-2 data-flip:me-0 data-flip:origin-top-left motion-reduce:transition-none sm:block rtl:origin-top-left rtl:data-flip:origin-top-right"
                                >
                                  <MotionConfig reducedMotion="user">
                                    <AnimatePresence
                                      initial={false}
                                      mode="popLayout"
                                      custom={reading.direction}
                                    >
                                      <motion.div
                                        key={described.value}
                                        ref={measureCard}
                                        custom={reading.direction}
                                        variants={CARD_STEP}
                                        initial="enter"
                                        animate="settled"
                                        exit="exit"
                                        className="p-3"
                                      >
                                        <p className="text-sm font-medium">{described.label}</p>
                                        <p className="mt-0.5 text-sm leading-5 text-muted-foreground">
                                          {described.description}
                                        </p>
                                        <div className="-mx-3 mt-2.5 flex items-center gap-3 border-t border-foreground/10 px-3 pt-2.5 text-xs text-muted-foreground">
                                          {described.reasoning ? (
                                            <Rating
                                              icon={BrainGlyph}
                                              label="Reasoning"
                                              value={described.reasoning}
                                            />
                                          ) : null}
                                          {described.speed ? (
                                            <Rating
                                              icon={BoltGlyph}
                                              label="Speed"
                                              value={described.speed}
                                            />
                                          ) : null}
                                          <p className="ms-auto text-end">{described.context}</p>
                                        </div>
                                      </motion.div>
                                    </AnimatePresence>
                                  </MotionConfig>
                                </motion.div>
                              ) : null}
                            </AnimatePresence>
                            <Combobox
                              inline
                              open
                              inputValue={query}
                              onInputValueChange={(next, details) => {

                                if (
                                  details.reason === 'input-change' ||
                                  details.reason === 'input-clear'
                                )
                                  setQuery(next)
                              }}
                              items={models}
                              value={current ?? null}
                              onValueChange={(next) => {
                                if (next) pickModel(next.value)
                                else closeMenu(true)
                              }}
                              itemToStringLabel={(entry) => entry.label}
                              isItemEqualToValue={(item, chosen) => item.value === chosen.value}
                              filter={(entry, search) =>
                                entry.label.toLowerCase().includes(search.trim().toLowerCase())
                              }
                              autoHighlight
                            >

                              <motion.div
                                initial={false}
                                animate={
                                  menuOpen
                                    ? {
                                        width: Math.max(MENU_WIDTH, place.width),
                                        height: menuHeight,
                                      }
                                    : { width: pillWidth, height: MENU_PILL }
                                }
                                transition={reduce ? INSTANT : menuOpen ? MENU_OPEN : MENU_CLOSE}
                                onAnimationComplete={() => {
                                  if (!menuOpen) setMenuShown(false)
                                }}
                                className={cn(
                                  'flex flex-col overflow-hidden rounded-[18px] text-popover-foreground ring-1 duration-150 ease-out in-data-up:flex-col-reverse',

                                  menuOpen
                                    ? 'bg-popover shadow-md ring-foreground/10 transition-[box-shadow]'
                                    : 'bg-transparent shadow-none ring-transparent transition-[background-color,box-shadow] delay-75 ease-(--ease-exit)',
                                )}
                              >

                                <div className="relative h-9 shrink-0">
                                  <motion.div
                                    initial={false}
                                    inert={!menuOpen}
                                    animate={
                                      menuOpen
                                        ? { opacity: 1, filter: 'blur(0px)', x: 0 }
                                        : {
                                            opacity: 0,
                                            filter: 'blur(2px)',
                                            x: reduce ? 0 : -12 * sideways,
                                          }
                                    }
                                    transition={reduce ? INSTANT : MENU_SWAP}
                                    className="absolute inset-0 [&_[data-slot=combobox-search]]:border-0 in-data-up:[&_[data-slot=combobox-search]]:border-t"
                                  >
                                    <ComboboxSearch
                                      ref={menuSearch}
                                      aria-label="Search models"
                                      placeholder="Search models"
                                      onKeyDown={(event) => {

                                        if (event.key === 'ArrowDown' || event.key === 'ArrowUp')
                                          stopReading()
                                        if (event.key === 'Escape') closeMenu(true)
                                        else if (event.key === 'Tab') closeMenu(false)
                                      }}
                                    />
                                  </motion.div>
                                  <motion.span
                                    aria-hidden
                                    initial={false}
                                    animate={
                                      menuOpen
                                        ? {
                                            opacity: 0,
                                            filter: 'blur(2px)',
                                            x: reduce ? 0 : 12 * sideways,
                                          }
                                        : { opacity: 1, filter: 'blur(0px)', x: 0 }
                                    }
                                    transition={
                                      reduce ? INSTANT : menuOpen ? MENU_SWAP : MENU_SWAP_BACK
                                    }
                                    className="pointer-events-none absolute inset-y-0 end-0 flex items-center gap-1 ps-3 pe-2 text-sm whitespace-nowrap text-muted-foreground"
                                  >
                                    {name}
                                    <ChevronDown className="size-3.5 opacity-75" />
                                  </motion.span>
                                </div>
                                <motion.div
                                  initial={false}
                                  animate={{ opacity: menuOpen ? 1 : 0 }}
                                  transition={
                                    reduce
                                      ? INSTANT
                                      : menuOpen
                                        ? { duration: 0.12, delay: 0.04 }
                                        : MENU_LIST_LEAVE
                                  }
                                  className="border-t border-foreground/10 in-data-up:border-t-0"
                                >
                                  <ComboboxEmpty className="flex empty:hidden">
                                    No models found
                                  </ComboboxEmpty>
                                  <ComboboxList aria-label="Model" className="max-h-80">
                                    {(entry: ChatModel) => (
                                      <ComboboxItem
                                        key={entry.value}
                                        value={entry}
                                        onPointerMove={(event) => {
                                          if (event.pointerType === 'mouse')
                                            read(entry.value, event.currentTarget)
                                        }}
                                        className="gap-2.5 py-1.5"
                                      >

                                        <entry.icon
                                          className="size-4"
                                          style={{ '--mark': entry.tint } as CSSProperties}
                                        />
                                        {entry.label}
                                      </ComboboxItem>
                                    )}
                                  </ComboboxList>
                                </motion.div>
                              </motion.div>
                            </Combobox>
                          </div>
                        ) : null,
                        document.body,
                      )}
                  {currentEffort && efforts ? (
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        disabled={disabled || running}
                        aria-label="Reasoning effort"
                        className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full ps-2 pe-1.5 text-xs font-medium text-muted-foreground transition-[color,background-color,box-shadow] duration-150 ease-out outline-none select-none hover:bg-foreground/[0.06] hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-40 data-popup-open:bg-foreground/[0.06] data-popup-open:text-foreground dark:hover:bg-foreground/10 dark:data-popup-open:bg-foreground/10"
                      >
                        <Gauge className="size-[17px] shrink-0 opacity-95" />
                        <span className="hidden whitespace-nowrap @[27rem]:inline">
                          {currentEffort.short ?? currentEffort.label}
                        </span>
                        <ChevronDown className="size-3.5 shrink-0 opacity-75" />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent
                        side="top"
                        align="end"
                        className="w-44 max-w-[calc(100vw-1.5rem)]"
                      >
                        <DropdownMenuRadioGroup
                          value={currentEffort.value}
                          onValueChange={(nextEffort) => {
                            const chosen = String(nextEffort)
                            if (controlledEffort === undefined) setOwnEffort(chosen)
                            onEffortChange?.(chosen)
                          }}
                        >
                          {efforts.map((item) => (
                            <DropdownMenuRadioItem key={item.value || 'default'} value={item.value}>
                              <span className="truncate">{item.label}</span>
                            </DropdownMenuRadioItem>
                          ))}
                        </DropdownMenuRadioGroup>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  ) : null}
                  {afterModel}
                  {tool ? (
                    <TooltipTrigger
                      handle={tip}
                      payload={tool.label}
                      render={tool.render}
                      aria-label={tool.label}
                      className={cn(ROUND_LIVE, '[&_svg]:size-4')}
                    />
                  ) : supported ? (
                    <TooltipTrigger
                      handle={tip}
                      payload="Dictate"
                      type="button"
                      onClick={listen}
                      disabled={disabled}
                      render={<button disabled={disabled} />}
                      aria-label="Dictate"
                      className={ROUND}
                    >
                      <MicIcon className="size-4" />
                    </TooltipTrigger>
                  ) : null}
                  <TooltipTrigger
                    handle={tip}
                    payload={
                      voice
                        ? 'End voice mode'
                        : ready
                          ? 'Send'
                          : running && onStop
                            ? 'Stop turn'
                            : enableVoice
                              ? 'Voice mode'
                              : 'Send'
                    }
                    type={ready && !voice ? 'submit' : 'button'}
                    onClick={
                      voice
                        ? endVoice
                        : ready
                          ? undefined
                          : running && onStop
                            ? onStop
                            : enableVoice
                              ? startVoice
                              : undefined
                    }
                    disabled={disabled || (!enableVoice && !ready && !(running && Boolean(onStop)) && !voice)}
                    render={
                      <button
                        disabled={
                          disabled ||
                          (!enableVoice && !ready && !(running && Boolean(onStop)) && !voice)
                        }
                      />
                    }
                    aria-label={
                      voice
                        ? 'End voice mode'
                        : ready
                          ? 'Send prompt'
                          : running && onStop
                            ? 'Stop turn'
                            : enableVoice
                              ? 'Start voice mode'
                              : 'Send prompt'
                    }
                    aria-busy={busy || undefined}
                    className={cn(
                      'inline-flex size-8 shrink-0 items-center justify-center rounded-full transition-[color,background-color,box-shadow,scale] duration-200 ease-out outline-none select-none focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-[0.96] disabled:pointer-events-none motion-reduce:transition-none motion-reduce:active:scale-100',
                      (ready || (running && Boolean(onStop))) && !voice
                        ? 'bg-primary text-primary-foreground hover:bg-primary/85 disabled:opacity-40'
                        : enableVoice || voice
                          ? 'bg-(--voice) text-white hover:bg-[color-mix(in_oklch,var(--voice),black_10%)] disabled:opacity-40'
                          : 'bg-foreground/[0.08] text-muted-foreground/60 dark:bg-foreground/10',
                    )}
                  >
                    <AnimatePresence initial={false} mode="popLayout">
                      <motion.span
                        key={
                          busy
                            ? 'busy'
                            : voice
                              ? 'end'
                              : ready || !enableVoice
                                ? running && onStop && !ready
                                  ? 'stop'
                                  : 'send'
                                : running && onStop
                                  ? 'stop'
                                  : 'voice'
                        }
                        initial={reduce ? false : ICON_HIDDEN}
                        animate={ICON_SHOWN}
                        exit={reduce ? { opacity: 0 } : ICON_HIDDEN}
                        transition={reduce ? { duration: 0 } : ICON_SWAP}
                        className="flex items-center justify-center"
                      >
                        {busy ? (
                          <Spinner variant={reduce ? 'bars' : 'gradient'} className="size-4" />
                        ) : voice ? (
                          <Square className="size-3.5" />
                        ) : running && onStop && !ready ? (
                          <Square className="size-3 fill-current" />
                        ) : ready || !enableVoice ? (
                          <ArrowUpIcon className="size-4" />
                        ) : (
                          <VoiceMark className="size-4" />
                        )}
                      </motion.span>
                    </AnimatePresence>
                  </TooltipTrigger>
                  <Tooltip handle={tip}>
                    {({ payload }) => (
                      <TooltipContent>
                        <TooltipViewport>
                          <Caption>{payload ?? ''}</Caption>
                        </TooltipViewport>
                      </TooltipContent>
                    )}
                  </Tooltip>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </VoiceBeam>

      <VoiceCaption key={session} script={script} on={voice && !processing} elapsed={elapsed} />
      {skills.length > 0 ? (
        <>

          <div
            ref={skillsOutline}
            aria-hidden
            data-open={skillsOpen ? '' : undefined}
            data-missed={skillsMissed ? '' : undefined}
            style={{
              height: `calc(100% + 2px + ${String(skillsOpen ? skillsHeight : Math.max(0, skillsHeight - SKILLS_RISE))}px)`,
              transitionDuration: skillsSettled ? '0s' : undefined,
            }}

            className="pointer-events-none absolute -inset-x-px -bottom-px -z-10 rounded-[24px] bg-muted opacity-0 ring-1 ring-border transition-[height,opacity] duration-100 ease-(--ease-exit) ring-inset data-missed:duration-75 data-missed:ease-(--ease-out) data-open:opacity-100 data-open:duration-200 data-open:ease-(--ease-out) motion-reduce:transition-[opacity] dark:ring-transparent"
          />

          <div
            ref={skillsBox}
            data-open={skillsOpen ? '' : undefined}
            data-missed={skillsMissed ? '' : undefined}
            aria-hidden={!skillsOpen}
            inert={!skillsOpen}
            style={{
              height: skillsOpen ? skillsHeight : Math.max(0, skillsHeight - SKILLS_RISE),
              transitionDuration: skillsSettled ? '0s' : undefined,
            }}
            className="group/skills absolute -inset-x-px bottom-full z-10 mb-px overflow-hidden rounded-t-[24px] opacity-0 transition-[height,opacity] duration-100 ease-(--ease-exit) after:absolute after:inset-x-0 after:bottom-0 after:h-px after:bg-border data-missed:duration-75 data-missed:ease-(--ease-out) data-open:opacity-100 data-open:duration-200 data-open:ease-(--ease-out) motion-reduce:transition-[opacity]"
          >
            <div
              ref={skillList}
              id={skillsId}
              role="listbox"
              aria-label="Skills"
              className="mt-2 max-h-72 scroll-py-1.5 overflow-y-auto overscroll-contain px-1.5 pb-1.5"
            >
              {listedSkills.map((skill, index) => (
                <div key={skill.name} role="presentation">
                  {skill.group && skill.group !== listedSkills[index - 1]?.group ? (
                    <p role="presentation" className="px-3 pt-2 pb-1 text-xs text-muted-foreground">
                      {skill.group}
                    </p>
                  ) : null}
                  <div
                    id={`${skillsId}-${String(index)}`}
                    role="option"
                    data-index={index}
                    aria-selected={index === activeSkill}

                    onPointerDown={(event) => {
                      event.preventDefault()
                    }}
                    onPointerMove={() => {
                      if (index !== activeSkill) setPointed({ query: typedSkill ?? '', index })
                    }}
                    onClick={() => {
                      pickSkill(skill)
                    }}
                    className="flex h-9 cursor-default items-center gap-2 rounded-full px-3 text-sm aria-selected:bg-foreground/6"
                  >
                    <span className="shrink-0 text-foreground">/{skill.name}</span>
                    <span className="truncate text-muted-foreground">{skill.description}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </>
      ) : null}
      {mentions.length > 0 ? (
        <div
          data-open={mentionsOpen ? '' : undefined}
          data-missed={mentionsMissed ? '' : undefined}
          aria-hidden={!mentionsOpen}
          inert={!mentionsOpen}
          style={{ insetInlineStart: mentionPlace.start, bottom: mentionPlace.bottom }}

          className={cn(
            'pointer-events-none absolute z-20 origin-bottom-left scale-97 rounded-xl bg-popover p-1 text-popover-foreground opacity-0 shadow-md ring-1 ring-foreground/10 transition-[opacity,scale] duration-75 ease-(--ease-exit) data-missed:duration-75 data-missed:ease-(--ease-out) data-open:pointer-events-auto data-open:scale-100 data-open:opacity-100 data-open:duration-150 data-open:ease-(--ease-out) motion-reduce:transition-[opacity] rtl:origin-bottom-right',
            hasFileMentions ? 'w-72' : 'w-52',
          )}
        >
          <div
            ref={mentionList}
            id={mentionsId}
            role="listbox"
            aria-label={hasFileMentions ? 'Workspace files' : 'Mentions'}
            className="max-h-52 scroll-py-1 overflow-y-auto overscroll-contain"
          >
            {listedMentions.map((person, index) => (
              <div
                key={person.handle}
                id={`${mentionsId}-${String(index)}`}
                role="option"
                aria-selected={mentionsOpen && index === activeMention}
                data-index={index}
                onPointerDown={(event) => {
                  event.preventDefault()
                }}
                onPointerMove={(event) => {
                  if (event.pointerType === 'mouse' && index !== activeMention)
                    setMentionPointed({ query: typedMention ?? '', index })
                }}
                onClick={() => {
                  pickMention(person)
                }}
                className="flex h-8 cursor-default items-center gap-2 rounded-lg px-2 text-sm aria-selected:bg-foreground/6"
              >
                {person.kind === 'file' ? (
                  <>
                    <FileCode2 className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                    <span className="shrink-0 font-mono text-xs font-medium text-foreground">
                      {person.name}
                    </span>
                    {person.subtitle ? (
                      <span className="ms-auto truncate font-mono text-xs text-muted-foreground">
                        {person.subtitle}
                      </span>
                    ) : null}
                  </>
                ) : (
                  <>
                    <Avatar size="xs">
                      {person.avatar ? <AvatarImage src={person.avatar} alt="" /> : null}
                      <AvatarGradient seed={person.handle} />
                    </Avatar>
                    <span className="truncate">{person.name}</span>
                    <span className="ms-auto shrink-0 text-muted-foreground">@{person.handle}</span>
                  </>
                )}
              </div>
            ))}
          </div>
        </div>
      ) : null}
      {typeof document === 'undefined'
        ? null
        : createPortal(
            <AnimatePresence>
              {tagCard ? (
                <motion.div
                  key="tag-card"
                  role="tooltip"
                  dir={sideways === 1 ? 'ltr' : 'rtl'}
                  initial={reduce ? { opacity: 0 } : { opacity: 0, scale: CARD_SCALE, y: 2 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, transition: CARD_LEAVE }}
                  transition={CARD_ARRIVE}
                  style={{

                    left: Math.max(
                      8,
                      Math.min(tagCard.rect.left - 4, document.documentElement.clientWidth - 264),
                    ),
                    bottom: document.documentElement.clientHeight - tagCard.rect.top + 8,
                  }}
                  className={cn(
                    'pointer-events-none fixed z-50 origin-bottom-left rounded-xl bg-popover text-popover-foreground shadow-md ring-1 ring-foreground/10 rtl:origin-bottom-right',
                    tagCard.skill ? 'w-64 p-3' : 'flex items-center gap-2.5 py-2.5 ps-2.5 pe-4',
                  )}
                >
                  {tagCard.skill ? (
                    <>
                      <p className="text-sm text-muted-foreground">/{tagCard.skill.name}</p>
                      <p className="mt-0.5 text-sm leading-5">{tagCard.skill.description}</p>
                    </>
                  ) : tagCard.person.kind === 'file' ? (
                    <>
                      <div className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
                        <FileCode2 className="size-4" aria-hidden />
                      </div>
                      <div className="min-w-0 text-sm leading-5">
                        <p className="truncate font-mono text-xs font-medium">{tagCard.person.name}</p>
                        <p className="truncate font-mono text-xs text-muted-foreground">
                          {tagCard.person.handle}
                        </p>
                      </div>
                    </>
                  ) : (
                    <>
                      <Avatar>
                        {tagCard.person.avatar ? (
                          <AvatarImage src={tagCard.person.avatar} alt="" />
                        ) : null}
                        <AvatarGradient seed={tagCard.person.handle} />
                      </Avatar>
                      <div className="min-w-0 text-sm leading-5">
                        <p className="truncate font-medium">{tagCard.person.name}</p>
                        <p className="truncate text-muted-foreground">@{tagCard.person.handle}</p>
                      </div>
                    </>
                  )}
                </motion.div>
              ) : null}
            </AnimatePresence>,
            document.body,
          )}
    </form>
  )
}

type PlaceholderGlyphProps = Omit<
  import('react').ComponentPropsWithoutRef<'svg'>,
  'stroke' | 'strokeWidth' | 'children'
> & {
  stroke?: number
  size?: number
}

function BoltGlyph({ stroke = 2, ...props }: PlaceholderGlyphProps) {
  return <ZapIcon strokeWidth={stroke} {...props} />
}

function BrainGlyph({ stroke = 2, ...props }: PlaceholderGlyphProps) {
  return <BrainIcon strokeWidth={stroke} {...props} />
}
