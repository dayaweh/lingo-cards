import { useState } from 'react'
import { api, toAppError, type Deck, type Voice, type VoiceProgress } from '../../api'
import { defaultVoice, languageName, regionName } from '../../domain/languages'

/** Voz instalada do mesmo sotaque, de preferência a escolhida no baralho. Nunca de outra variante. */
export function installedVoice(deck: Deck, voices: Voice[]): Voice | undefined {
  if (!deck.locale) return undefined
  const usable = voices.filter((v) => v.installed && v.locale === deck.locale)
  return usable.find((v) => v.id === deck.voiceId) ?? defaultVoice(usable, deck.locale)
}

/** A voz a baixar quando não há nenhuma instalada. */
export function voiceToDownload(deck: Deck, voices: Voice[]): Voice | undefined {
  if (!deck.locale) return undefined
  return voices.find((v) => v.id === deck.voiceId && v.locale === deck.locale) ?? defaultVoice(voices, deck.locale)
}

/** "francês da França", "inglês dos Estados Unidos" */
export function accentName(locale: string): string {
  const region = regionName(locale)
  const withoutArticle = ['Portugal', 'Luxemburgo']
  let of = 'do'
  if (withoutArticle.includes(region)) of = 'de'
  else if (region.endsWith('os')) of = 'dos'
  else if (region.endsWith('a')) of = 'da'
  return `${languageName(locale).toLowerCase()} ${of} ${region}`
}

export function useVoices(initial: Voice[]) {
  const [voices, setVoices] = useState(initial)
  const [progress, setProgress] = useState<VoiceProgress | null>(null)
  const [error, setError] = useState<string | null>(null)

  const download = async (voice: Voice) => {
    setError(null)
    setProgress({ voiceId: voice.id, received: 0, total: voice.sizeBytes })
    let stopListening: (() => void) | undefined
    try {
      stopListening = await api.onVoiceProgress((p) => {
        if (p.voiceId === voice.id) setProgress(p)
      })
      await api.downloadVoice(voice.id)
      setVoices(await api.listVoices())
    } catch (e) {
      setError(toAppError(e).message)
    } finally {
      stopListening?.()
      setProgress(null)
    }
  }
  return { voices, progress, error, download }
}
