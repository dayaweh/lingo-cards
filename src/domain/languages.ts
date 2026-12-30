import type { Mode, Voice } from '../api/types'

const languageNames = new Intl.DisplayNames('pt-BR', { type: 'language' })
const regionNames = new Intl.DisplayNames('pt-BR', { type: 'region' })
const capitalize = (s: string) => s.charAt(0).toLocaleUpperCase('pt-BR') + s.slice(1)

export const languageOf = (locale: string) => locale.split('-')[0]!
/** "Inglês" */
export const languageName = (locale: string) => capitalize(languageNames.of(languageOf(locale)) ?? locale)
/** "Estados Unidos" */
export const regionName = (locale: string) => regionNames.of(locale.split('-').at(-1)!) ?? locale
/** "Inglês, Estados Unidos" */
export const localeName = (locale: string) => `${languageName(locale)}, ${regionName(locale)}`

/** Vozes escolhidas na prova de voz. As demais variantes usam a primeira do catálogo. */
const preferred: Record<string, string> = {
  'en-US': 'en_US-kristin-medium',
  'en-GB': 'en_GB-cori-medium',
  'es-ES': 'es_ES-davefx-medium',
  'es-MX': 'es_MX-ald-medium',
  'fr-FR': 'fr_FR-gilles-medium',
}

/** `chosen` são as vozes padrão da pessoa. Só da mesma variante: nunca oferece voz de outro sotaque. */
export function defaultVoice(voices: Voice[], locale: string, chosen: Record<string, string> = {}): Voice | undefined {
  const same = voices.filter((v) => v.locale === locale)
  const byId = (id?: string) => same.find((v) => v.id === id)
  return byId(chosen[locale]) ?? byId(preferred[locale]) ?? same.find((v) => v.installed) ?? same[0]
}

export const modeInfo: Record<Mode, { name: string; description: string }> = {
  read: { name: 'Ler e repetir', description: 'Lê, ouve e repete em voz alta' },
  listen: { name: 'Escuta', description: 'Só o áudio, sem ver o texto' },
  produce: { name: 'Produção', description: 'Vê em português e fala no idioma' },
  dictation: { name: 'Ditado', description: 'Ouve e escreve' },
}
export const allModes = Object.keys(modeInfo) as Mode[]
