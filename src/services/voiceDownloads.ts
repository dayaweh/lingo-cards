import { useSyncExternalStore } from 'react'
import { api, toAppError, type AppError, type Voice } from '../api'

export type VoiceDownload =
  | { status: 'downloading'; received: number; total: number }
  | { status: 'done' }
  | { status: 'failed'; error: AppError }

/** Fica fora das telas: o download segue ao sair delas, e quem voltar vê o andamento certo. */
let downloads: Readonly<Record<string, VoiceDownload>> = {}
const running = new Map<string, Promise<boolean>>()
const listeners = new Set<() => void>()
let progressEvents: Promise<unknown> | undefined

function set(voiceId: string, next: VoiceDownload | null) {
  const { [voiceId]: _, ...others } = downloads
  downloads = next ? { ...others, [voiceId]: next } : others
  for (const listener of listeners) listener()
}

function listenToProgress() {
  progressEvents ??= api
    .onVoiceProgress(({ voiceId, received, total }) => {
      // Um aviso atrasado não ressuscita um download que já terminou.
      if (downloads[voiceId]?.status === 'downloading') set(voiceId, { status: 'downloading', received, total })
    })
    .catch(() => (progressEvents = undefined))
  return progressEvents
}

async function run(voice: Voice): Promise<boolean> {
  // A conexão pode ter voltado: os avisos de "sem internet" das outras vozes não valem mais.
  for (const [id, d] of Object.entries(downloads)) {
    if (d.status === 'failed' && d.error.code === 'offline') set(id, null)
  }
  set(voice.id, { status: 'downloading', received: 0, total: voice.sizeBytes })
  try {
    await listenToProgress()
    await api.downloadVoice(voice.id)
    set(voice.id, { status: 'done' })
    return true
  } catch (e) {
    const error = toAppError(e)
    set(voice.id, error.code === 'cancelled' ? null : { status: 'failed', error })
    return false
  } finally {
    running.delete(voice.id)
  }
}

/** Resolve `true` com a voz pronta e `false` se falhou ou foi cancelada; o motivo fica no estado. */
export function downloadVoice(voice: Voice): Promise<boolean> {
  const current = running.get(voice.id) ?? run(voice)
  running.set(voice.id, current)
  return current
}

export const voiceDownload = (voiceId: string): VoiceDownload | undefined => downloads[voiceId]

export async function cancelVoiceDownload(voiceId: string) {
  // Se o pedido falhar, o download continua e a tela segue mostrando o andamento.
  await api.cancelDownload(voiceId).catch(() => {})
}

/** Descarta o resultado guardado. Chamar ao apagar a voz ou ao fechar o aviso de falha. */
export function forgetVoiceDownload(voiceId: string) {
  if (downloads[voiceId]?.status !== 'downloading') set(voiceId, null)
}

export function useVoiceDownloads() {
  const current = useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => downloads,
  )
  return {
    downloads: current,
    download: downloadVoice,
    cancel: cancelVoiceDownload,
    forget: forgetVoiceDownload,
    /** Vale também para listas lidas antes de o download terminar. */
    isInstalled: (voice: Voice) => voice.installed || current[voice.id]?.status === 'done',
  }
}
