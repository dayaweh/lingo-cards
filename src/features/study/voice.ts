import type { Deck, Voice } from '../../api'
import { defaultVoice, languageName, regionName } from '../../domain/languages'
import { useVoiceDownloads } from '../../services/voiceDownloads'

/** Voz instalada do mesmo sotaque, de preferência a escolhida no baralho. Nunca de outra variante. */
export function installedVoice(deck: Deck, voices: Voice[], chosen: Record<string, string>): Voice | undefined {
  if (!deck.locale) return undefined
  const usable = voices.filter((v) => v.installed && v.locale === deck.locale)
  return usable.find((v) => v.id === deck.voiceId) ?? defaultVoice(usable, deck.locale, chosen)
}

/** A voz a baixar quando não há nenhuma instalada. */
export function voiceToDownload(deck: Deck, voices: Voice[], chosen: Record<string, string>): Voice | undefined {
  if (!deck.locale) return undefined
  return (
    voices.find((v) => v.id === deck.voiceId && v.locale === deck.locale) ?? defaultVoice(voices, deck.locale, chosen)
  )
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

/** As vozes lidas ao abrir a sessão mais as que terminarem de baixar durante ela. */
export function useVoices(initial: Voice[]) {
  const { downloads, download, cancel, isInstalled } = useVoiceDownloads()
  return { voices: initial.map((v) => ({ ...v, installed: isInstalled(v) })), downloads, download, cancel }
}
