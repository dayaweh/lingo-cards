import type { CoverColor, DeckKind, Voice } from '../../api'
import { languageName, languageOf } from '../../domain/languages'

type Sample = { cover: string; color?: CoverColor; phrase: string }
const samples: Record<string, Sample> = {
  en: { cover: 'hello', color: 'blue', phrase: 'Hi, how are you?' },
  es: { cover: '¡hola!', color: 'sun', phrase: 'Hola, ¿cómo estás?' },
  fr: { cover: 'bonjour', color: 'coral', phrase: 'Bonjour, comment ça va ?' },
  de: { cover: 'hallo', phrase: 'Hallo, wie geht es dir?' },
  it: { cover: 'ciao', phrase: 'Ciao, come stai?' },
  nl: { cover: 'hallo', phrase: 'Hallo, hoe gaat het?' },
  pl: { cover: 'cześć', phrase: 'Cześć, jak się masz?' },
  pt: { cover: 'olá', phrase: 'Olá, como vai?' },
  ru: { cover: 'привет', phrase: 'Привет, как дела?' },
  sv: { cover: 'hej', phrase: 'Hej, hur mår du?' },
  tr: { cover: 'merhaba', phrase: 'Merhaba, nasılsın?' },
}

export const samplePhrase = (locale: string) => samples[languageOf(locale)]?.phrase

export function suggestCover(kind: DeckKind, locale: string, name: string): { word: string; color: CoverColor } {
  if (kind === 'general') return { word: name.trim().split(/\s+/)[0]!, color: 'navy' }
  const sample = samples[languageOf(locale)]
  return { word: sample?.cover ?? languageName(locale).toLocaleLowerCase('pt-BR'), color: sample?.color ?? 'mint' }
}

const qualities: Record<string, string> = { high: 'alta', medium: 'média', low: 'baixa', x_low: 'baixa' }
/** "Kristin, qualidade média" */
export function voiceLabel(voice: Voice): string {
  const quality = qualities[voice.id.split('-').at(-1)!]
  return quality ? `${voice.name}, qualidade ${quality}` : voice.name
}
