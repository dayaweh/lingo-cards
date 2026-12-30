import type { ReviewLogEntry } from '../api/types'
import { dayNumber } from './day'

export type Progress = {
  /** Cartões diferentes por modo revisados hoje: errar e repetir o mesmo conta uma vez. */
  today: number
  /** Dias seguidos com pelo menos um cartão. Hoje ainda sem estudo não quebra a sequência. */
  streak: number
  bestStreak: number
}

export function countCards(log: ReviewLogEntry[]): number {
  return new Set(log.map((r) => `${r.cardId}:${r.mode}`)).size
}

export function progress(log: ReviewLogEntry[], now: number, startHour: number): Progress {
  const today = dayNumber(now, startHour)
  const days = [...new Set(log.map((r) => dayNumber(r.reviewedAt, startHour)))].toSorted((a, b) => a - b)
  let run = 0
  let best = 0
  let previous = Number.NaN
  for (const day of days) {
    run = day === previous + 1 ? run + 1 : 1
    best = Math.max(best, run)
    previous = day
  }
  return {
    today: countCards(log.filter((r) => dayNumber(r.reviewedAt, startHour) === today)),
    streak: previous >= today - 1 ? run : 0,
    bestStreak: best,
  }
}
