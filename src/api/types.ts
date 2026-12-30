/** Tipos trocados com o Rust. Espelham `src-tauri/src/model.rs`. Datas em milissegundos UTC. */

export type DeckKind = 'language' | 'general'
/** Baralhos gerais usam só `read`, sem áudio. */
export type Mode = 'read' | 'listen' | 'produce' | 'dictation'
export type CoverColor = 'blue' | 'sun' | 'coral' | 'navy' | 'mint'
/** 1 Errei, 2 Difícil, 3 Bom, 4 Fácil. */
export type Rating = 1 | 2 | 3 | 4

export type DeckInput = {
  name: string
  kind: DeckKind
  /** Ex.: "en-US". `null` nos baralhos gerais. */
  locale: string | null
  voiceId: string | null
  coverWord: string
  coverColor: CoverColor
  autoplay: boolean
  newPerDay: number
  modes: Mode[]
}
export type Deck = DeckInput & { id: number; cardCount: number; createdAt: number }

export type CardInput = {
  front: string
  back: string
  example: string
  exampleTranslation: string
  notes: string
  tags: string[]
}
export type Card = CardInput & { id: number; deckId: number; nextDue: number | null; createdAt: number }
export type CreateCardsResult = {
  created: number[]
  /** Posições (a partir de 0) das entradas ignoradas por serem repetidas. */
  duplicates: number[]
}

/** Estado do FSRS para um cartão em um modo. */
export type Schedule = {
  due: number
  stability: number
  difficulty: number
  scheduledDays: number
  learningSteps: number
  reps: number
  lapses: number
  /** 0 novo, 1 aprendendo, 2 em revisão, 3 reaprendendo. */
  state: number
  lastReview: number | null
}

export type StudyFilter = { deckId?: number; mode?: Mode; extraNew?: number }
export type StudyItem = { card: Card; mode: Mode; schedule: Schedule | null }
export type StudyCount = { deckId: number; mode: Mode; count: number }
export type ReviewInput = {
  cardId: number
  mode: Mode
  rating: Rating
  reviewedAt: number
  durationMs: number
  before: Schedule | null
  after: Schedule
}
export type ReviewLogEntry = Pick<ReviewInput, 'cardId' | 'mode' | 'rating' | 'reviewedAt' | 'durationMs'>

export type Voice = {
  id: string
  name: string
  locale: string
  /** País da variante, em português. */
  label: string
  license: string
  sizeBytes: number
  installed: boolean
}
export type VoiceProgress = { voiceId: string; received: number; total: number }

export type TranslationUsage = { used: number; limit: number }
export type Reminder = { at: number; title: string; body: string }
export type PickedText = { name: string; content: string }
export type BackupInfo = { token: string; savedAt: number; decks: number; cards: number }

export type ErrorCode =
  | 'invalid'
  | 'not_found'
  | 'conflict'
  | 'no_voice'
  | 'offline'
  | 'quota'
  | 'too_long'
  | 'corrupt'
  | 'cancelled'
  | 'internal'

export class AppError extends Error {
  code: ErrorCode
  constructor(code: ErrorCode, message: string) {
    super(message)
    this.name = 'AppError'
    this.code = code
  }
}
