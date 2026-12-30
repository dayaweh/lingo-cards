import { createEmptyCard, fsrs, type Card } from 'ts-fsrs'
import type { Rating, Schedule } from '../api/types'
import type { Settings } from './settings'

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

export const ratings: Rating[] = [1, 2, 3, 4]
export type Forecast = Record<Rating, Schedule>

/**
 * O ts-fsrs conta os dias entre revisões pela meia-noite UTC, que no Brasil cai às 21h.
 * Este relógio adiantado faz a virada dele coincidir com a do dia de estudo.
 */
const studyClock = (at: number, startHour: number) => at - new Date(at).getTimezoneOffset() * MINUTE - startHour * HOUR

export function toCard(schedule: Schedule | null, now: number, startHour: number): Card {
  if (!schedule) return createEmptyCard(new Date(studyClock(now, startHour)))
  return {
    due: new Date(studyClock(schedule.due, startHour)),
    stability: schedule.stability,
    difficulty: schedule.difficulty,
    scheduled_days: schedule.scheduledDays,
    learning_steps: schedule.learningSteps,
    reps: schedule.reps,
    lapses: schedule.lapses,
    state: schedule.state as Card['state'],
    last_review: schedule.lastReview === null ? undefined : new Date(studyClock(schedule.lastReview, startHour)),
  }
}

/** `card` é o resultado de uma revisão feita em `now`. */
export function toSchedule(card: Card, now: number, startHour: number): Schedule {
  return {
    due: now + card.due.getTime() - studyClock(now, startHour),
    stability: card.stability,
    difficulty: card.difficulty,
    scheduledDays: card.scheduled_days,
    learningSteps: card.learning_steps,
    reps: card.reps,
    lapses: card.lapses,
    state: card.state,
    lastReview: now,
  }
}

/** A agenda que cada nota daria. A variação sorteada depende de `now`: grave uma destas, não calcule de novo. */
export function forecast(
  schedule: Schedule | null,
  now: number,
  { retention, dayStartHour }: Pick<Settings, 'retention' | 'dayStartHour'>,
): Forecast {
  const scheduler = fsrs({ request_retention: retention, enable_fuzz: true })
  const next = scheduler.repeat(toCard(schedule, now, dayStartHour), new Date(studyClock(now, dayStartHour)))
  const at = (rating: Rating) => toSchedule(next[rating].card, now, dayStartHour)
  return { 1: at(1), 2: at(2), 3: at(3), 4: at(4) }
}

/** Mantém o intervalo mostrado no botão, contado a partir do momento da avaliação. */
export function gradedAt(predicted: Schedule, now: number): Schedule {
  return { ...predicted, due: predicted.due + now - predicted.lastReview!, lastReview: now }
}

const amount = (n: number, one: string, many: string) => {
  const rounded = Math.round(n * 10) / 10
  return `${rounded.toLocaleString('pt-BR')} ${rounded < 2 ? one : many}`
}

/** "menos de 1 min", "10 min", "8 dias", "3 meses". */
export function intervalText(schedule: Schedule): string {
  const ms = schedule.due - schedule.lastReview!
  if (ms <= MINUTE) return 'menos de 1 min'
  if (ms < HOUR) return `${Math.round(ms / MINUTE)} min`
  if (ms < DAY) return `${Math.round(ms / HOUR)} h`
  const days = Math.round(ms / DAY)
  if (days < 31) return amount(days, 'dia', 'dias')
  if (days < 365) return amount(days < 60 ? days / 30.4 : Math.round(days / 30.4), 'mês', 'meses')
  return amount(days / 365, 'ano', 'anos')
}
