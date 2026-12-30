import type { Rating, Schedule, StudyItem } from '../api/types'

/** Quem volta em até 20 minutos ainda é visto nesta sessão, mesmo antes da hora se não restar mais nada. */
const LEARN_AHEAD_MS = 20 * 60_000
/** Uma pausa no meio do cartão não conta como estudo. */
const MAX_CARD_MS = 60_000

type Result = { front: string; first: Rating; again: number; hard: number }
export type Session = {
  current: StudyItem | null
  queue: StudyItem[]
  /** Cartões aprendendo, que voltam no `due` de cada um. */
  waiting: StudyItem[]
  results: Map<string, Result>
  reviews: number
  durationMs: number
}

export const itemKey = (item: StudyItem) => `${item.card.id}:${item.mode}`
const isLearning = (schedule: Schedule | null) => schedule?.state === 1 || schedule?.state === 3
export const cardDuration = (shownAt: number, now: number) => Math.min(Math.max(0, now - shownAt), MAX_CARD_MS)

function advance(session: Session, now: number): Session {
  const last = session.current && itemKey(session.current)
  const waiting = session.waiting.toSorted((a, b) => a.schedule!.due - b.schedule!.due)
  const ready = waiting[0] && waiting[0].schedule!.due <= now ? waiting[0] : undefined
  const current = ready ?? session.queue[0] ?? waiting.find((item) => itemKey(item) !== last) ?? waiting[0] ?? null
  return {
    ...session,
    current,
    queue: session.queue.filter((item) => item !== current),
    waiting: waiting.filter((item) => item !== current),
  }
}

export function startSession(items: StudyItem[], now: number): Session {
  const early = (item: StudyItem) => isLearning(item.schedule) && item.schedule!.due > now
  const empty = { current: null, results: new Map(), reviews: 0, durationMs: 0 }
  return advance({ ...empty, queue: items.filter((i) => !early(i)), waiting: items.filter(early) }, now)
}

export function rate(session: Session, rating: Rating, after: Schedule, durationMs: number, now: number): Session {
  const item = session.current
  if (!item) return session
  const previous = session.results.get(itemKey(item)) ?? { front: item.card.front, first: rating, again: 0, hard: 0 }
  const result = {
    ...previous,
    again: previous.again + (rating === 1 ? 1 : 0),
    hard: previous.hard + (rating === 2 ? 1 : 0),
  }
  const returns = isLearning(after) && after.due - now <= LEARN_AHEAD_MS
  return advance(
    {
      ...session,
      waiting: returns ? [...session.waiting, { ...item, schedule: after }] : session.waiting,
      results: new Map(session.results).set(itemKey(item), result),
      reviews: session.reviews + 1,
      durationMs: session.durationMs + durationMs,
    },
    now,
  )
}

/** Tira da sessão, sem avaliar, o cartão atual e os que `alsoSkip` escolher. */
export function skip(session: Session, now: number, alsoSkip: (item: StudyItem) => boolean = () => false): Session {
  const keep = (item: StudyItem) => !alsoSkip(item)
  return advance({ ...session, queue: session.queue.filter(keep), waiting: session.waiting.filter(keep) }, now)
}

/** Cada avaliação anda um passo. Um cartão que volta aumenta o total. */
export function sessionProgress(session: Session): { done: number; total: number } {
  const left = session.queue.length + session.waiting.length + (session.current ? 1 : 0)
  return { done: session.reviews, total: session.reviews + left }
}

export function summary(session: Session) {
  const results = [...session.results.values()]
  const hardest = results
    .filter((r) => r.again + r.hard > 0)
    .toSorted((a, b) => b.again - a.again || b.hard - a.hard)
    .map((r) => r.front)
  return {
    cards: results.length,
    firstTry: results.filter((r) => r.first > 1).length,
    durationMs: session.durationMs,
    hardest: [...new Set(hardest)].slice(0, 2),
  }
}
