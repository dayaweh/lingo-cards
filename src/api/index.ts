import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import type { DayRange } from '../domain/day'
import type { Settings } from '../domain/settings'
import {
  AppError,
  type BackupInfo,
  type Card,
  type CardInput,
  type CreateCardsResult,
  type Deck,
  type DeckInput,
  type Mode,
  type PickedText,
  type Reminder,
  type ReviewInput,
  type ReviewLogEntry,
  type StudyCount,
  type StudyFilter,
  type StudyItem,
  type TranslationUsage,
  type Voice,
  type VoiceProgress,
} from './types'

export * from './types'

export function toAppError(e: unknown): AppError {
  if (e instanceof AppError) return e
  if (e && typeof e === 'object' && 'code' in e && 'message' in e) {
    return new AppError(e.code as AppError['code'], String(e.message))
  }
  return new AppError('internal', e instanceof Error ? e.message : String(e))
}

async function call<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  try {
    return await invoke<T>(command, args)
  } catch (e) {
    throw toAppError(e)
  }
}

/** Única porta para o Rust. As telas não chamam `invoke` diretamente. */
export const api = {
  getSettings: () => call<Partial<Settings>>('get_settings'),
  saveSettings: (settings: Settings) => call<void>('save_settings', { settings }),

  listDecks: () => call<Deck[]>('list_decks'),
  /** Sem voz, volta à sugestão do app. Devolve quantos baralhos mudaram de voz. */
  setDefaultVoice: (locale: string, voiceId: string | null) => call<number>('set_default_voice', { locale, voiceId }),
  createDeck: (input: DeckInput) => call<Deck>('create_deck', { input }),
  updateDeck: (id: number, input: DeckInput) => call<Deck>('update_deck', { id, input }),
  deleteDeck: (id: number) => call<void>('delete_deck', { id }),

  listCards: (deckId: number, search = '', tag: string | null = null) =>
    call<Card[]>('list_cards', { deckId, search, tag }),
  getCard: (id: number) => call<Card>('get_card', { id }),
  createCards: (deckId: number, cards: CardInput[]) => call<CreateCardsResult>('create_cards', { deckId, cards }),
  updateCard: (id: number, input: CardInput) => call<Card>('update_card', { id, input }),
  deleteCard: (id: number) => call<void>('delete_card', { id }),
  listTags: (deckId: number) => call<string[]>('list_tags', { deckId }),

  studyQueue: (filter: StudyFilter, day: DayRange) => call<StudyItem[]>('study_queue', { filter, day }),
  studyCounts: (day: DayRange, mode: Mode | null = null) => call<StudyCount[]>('study_counts', { day, mode }),
  recordReview: (review: ReviewInput) => call<void>('record_review', { review }),
  reviewLog: (since = 0) => call<ReviewLogEntry[]>('review_log', { since }),

  listVoices: () => call<Voice[]>('list_voices'),
  downloadVoice: (voiceId: string) => call<void>('download_voice', { voiceId }),
  cancelDownload: (voiceId: string) => call<void>('cancel_download', { voiceId }),
  deleteVoice: (voiceId: string) => call<void>('delete_voice', { voiceId }),
  synthesize: (voiceId: string, text: string, slow: boolean) =>
    call<ArrayBuffer>('synthesize', { voiceId, text, slow }),
  audioCacheSize: () => call<number>('audio_cache_size'),
  clearAudioCache: () => call<void>('clear_audio_cache'),
  onVoiceProgress: (handler: (p: VoiceProgress) => void) =>
    listen<VoiceProgress>('voice-progress', (e) => handler(e.payload)),

  translate: (text: string, from: string) => call<string>('translate', { text, from }),
  translationUsage: () => call<TranslationUsage>('translation_usage'),

  syncReminders: (reminders: Reminder[]) => call<void>('sync_reminders', { reminders }),

  pickCsv: () => call<PickedText | null>('pick_csv'),
  saveCsv: (suggestedName: string, content: string) => call<string | null>('save_csv', { suggestedName, content }),
  createBackup: () => call<string | null>('create_backup'),
  pickBackup: () => call<BackupInfo | null>('pick_backup'),
  restoreBackup: (token: string) => call<void>('restore_backup', { token }),
}
