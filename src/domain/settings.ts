export type Theme = 'system' | 'light' | 'dark'

export type Settings = {
  dailyGoal: number
  /** Hora em que o dia de estudo vira. */
  dayStartHour: number
  /** Memória desejada do FSRS, de 0.8 a 0.95. */
  retention: number
  showShortcuts: boolean
  reminderOn: boolean
  /** "HH:MM" */
  reminderTime: string
  /** 0 domingo a 6 sábado, como em `Date.getDay()`. */
  reminderDays: number[]
  skipReminderWhenDone: boolean
  theme: Theme
  sounds: boolean
  celebrate: boolean
  reduceMotion: boolean
  /** A pessoa já leu que a tradução envia a frase pela internet. */
  translationAccepted: boolean
  /** Voz escolhida para cada sotaque: { 'en-US': 'en_US-joe-medium' }. */
  defaultVoices: Record<string, string>
}

export const defaultSettings: Settings = {
  dailyGoal: 20,
  dayStartHour: 4,
  retention: 0.9,
  showShortcuts: true,
  reminderOn: true,
  reminderTime: '19:00',
  reminderDays: [0, 1, 2, 3, 4, 5, 6],
  skipReminderWhenDone: true,
  theme: 'system',
  sounds: true,
  celebrate: true,
  reduceMotion: false,
  translationAccepted: false,
  defaultVoices: {},
}
