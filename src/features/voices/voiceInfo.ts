import type { Voice } from '../../api/types'
import { languageOf } from '../../domain/languages'

/** Só idiomas com frase conferida. Nos demais, a pessoa escreve a sua. */
const samples: Record<string, string> = {
  en: 'Hello, how are you today?',
  es: 'Hola, ¿cómo estás hoy?',
  fr: 'Bonjour, comment allez-vous ?',
  de: 'Hallo, wie geht es Ihnen heute?',
  it: 'Ciao, come stai oggi?',
  pt: 'Bom dia, como está o tempo hoje?',
  nl: 'Hallo, hoe gaat het vandaag?',
  pl: 'Dzień dobry, co słychać?',
  ru: 'Здравствуйте, как у вас дела?',
  sv: 'Hej, hur mår du idag?',
  tr: 'Merhaba, bugün nasılsınız?',
  cs: 'Dobrý den, jak se máte?',
  da: 'Hej, hvordan har du det i dag?',
  no: 'Hei, hvordan har du det i dag?',
  fi: 'Hei, mitä kuuluu?',
  ro: 'Bună ziua, ce mai faceți?',
  uk: 'Добрий день, як у вас справи?',
  el: 'Γεια σας, τι κάνετε;',
  ko: '안녕하세요, 잘 지내세요?',
}
export const sampleFor = (locale: string): string | undefined => samples[languageOf(locale)]

const qualities: Record<string, string> = {
  high: 'Qualidade alta',
  medium: 'Qualidade média',
  low: 'Qualidade baixa',
  x_low: 'Qualidade muito baixa',
}
export const isSystemVoice = (voice: Voice) => voice.id.startsWith('system:')
export const voiceDetail = (voice: Voice) =>
  isSystemVoice(voice) ? 'Voz do Windows' : (qualities[voice.id.split('-').at(-1)!] ?? '')

/** Ficha da voz no repositório do Piper, para as licenças que o catálogo não resume. */
export function licenseUrl(voice: Voice) {
  const [code, name, quality] = voice.id.split('-')
  return `https://huggingface.co/rhasspy/piper-voices/blob/main/${languageOf(voice.locale)}/${code}/${name}/${quality}/MODEL_CARD`
}

export function groupVoices(voices: Voice[], keyOf: (voice: Voice) => string): Map<string, Voice[]> {
  const groups = new Map<string, Voice[]>()
  for (const voice of voices) {
    const key = keyOf(voice)
    groups.set(key, [...(groups.get(key) ?? []), voice])
  }
  return groups
}
