import { useSyncExternalStore } from 'react'
import { api, toAppError, type AppError } from '../api'

export type SpeechRequest = { voiceId: string; text: string; slow?: boolean }
export type SpeechStatus = 'idle' | 'loading' | 'playing' | 'error'
type State = { status: SpeechStatus; request: SpeechRequest | null; error: AppError | null }

/** Um áudio por vez no app inteiro: tocar outro para o anterior. */
let state: State = { status: 'idle', request: null, error: null }
let audio: HTMLAudioElement | null = null
/** Muda a cada pedido; respostas de pedidos antigos são descartadas. */
let turn = 0
const listeners = new Set<() => void>()

function set(next: State) {
  state = next
  for (const listener of listeners) listener()
}

function release() {
  if (!audio) return
  audio.pause()
  URL.revokeObjectURL(audio.src)
  audio = null
}

export function stopSpeech() {
  turn++
  release()
  if (state.status !== 'idle') set({ status: 'idle', request: null, error: null })
}

/** Resolve quando o áudio termina ou é interrompido. Falhas ficam no estado, não viram exceção. */
export async function playSpeech(request: SpeechRequest): Promise<void> {
  const mine = ++turn
  release()
  set({ status: 'loading', request, error: null })
  try {
    const wav = await api.synthesize(request.voiceId, request.text, request.slow ?? false)
    if (mine !== turn) return
    const player = new Audio(URL.createObjectURL(new Blob([wav], { type: 'audio/wav' })))
    audio = player
    const finished = new Promise<void>((resolve, reject) => {
      player.addEventListener('ended', () => resolve())
      player.addEventListener('pause', () => resolve())
      player.addEventListener('error', () => reject(new Error('O áudio não pôde ser tocado.')))
    })
    await player.play()
    if (mine !== turn) return
    set({ status: 'playing', request, error: null })
    await finished
    if (mine === turn) stopSpeech()
  } catch (e) {
    if (mine !== turn) return
    release()
    set({ status: 'error', request, error: toAppError(e) })
  }
}

const same = (a: SpeechRequest | null, b: SpeechRequest) =>
  !!a && a.voiceId === b.voiceId && a.text === b.text && (a.slow ?? false) === (b.slow ?? false)

export function useSpeech() {
  const current = useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => state,
  )
  return {
    ...current,
    play: playSpeech,
    stop: stopSpeech,
    statusOf: (request: SpeechRequest): SpeechStatus => (same(current.request, request) ? current.status : 'idle'),
  }
}
