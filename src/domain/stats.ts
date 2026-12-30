import type { Mode, ReviewLogEntry } from '../api/types'
import { dayNumber } from './day'
import { allModes } from './languages'
import { progress, type Progress } from './progress'

export type Rate = { right: number; total: number }
export type Stats = {
  progress: Progress
  today: Rate
  month: Rate
  /** Só os modos estudados nos últimos 30 dias. */
  modes: { mode: Mode; rate: Rate }[]
  /** Os últimos 7 dias de estudo, do mais antigo até hoje. `day` é o número de `dayNumber`. */
  week: { day: number; cards: number }[]
}

/**
 * Conta cartões, não avaliações, como a meta: cada cartão vale uma vez por modo e por dia.
 * É acerto quando a primeira nota daquele dia foi maior que 1 (Errei).
 */
export function stats(log: ReviewLogEntry[], now: number, startHour: number): Stats {
  const today = dayNumber(now, startHour)
  const first = new Map<string, { day: number; mode: Mode; right: boolean }>()
  for (const r of log.toSorted((a, b) => a.reviewedAt - b.reviewedAt)) {
    const day = dayNumber(r.reviewedAt, startHour)
    const key = `${day}:${r.cardId}:${r.mode}`
    if (!first.has(key)) first.set(key, { day, mode: r.mode, right: r.rating > 1 })
  }
  const month = [...first.values()].filter((c) => c.day > today - 30 && c.day <= today)
  const rate = (cards: typeof month): Rate => ({ right: cards.filter((c) => c.right).length, total: cards.length })
  const onDay = (day: number) => month.filter((c) => c.day === day)
  return {
    progress: progress(log, now, startHour),
    today: rate(onDay(today)),
    month: rate(month),
    modes: allModes
      .map((mode) => ({ mode, rate: rate(month.filter((c) => c.mode === mode)) }))
      .filter((m) => m.rate.total > 0),
    week: Array.from({ length: 7 }, (_, i) => today - 6 + i).map((day) => ({ day, cards: onDay(day).length })),
  }
}

export const percent = ({ right, total }: Rate) => `${Math.round((right / total) * 100)}%`
