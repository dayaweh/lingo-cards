import type { Schedule } from '../api/types'
import { forecast, gradedAt, intervalText, ratings, toCard, toSchedule } from './fsrs'

const at = (day: number, hour = 12, minute = 0) => new Date(2026, 5, day, hour, minute).getTime()
const options = { retention: 0.9, dayStartHour: 4 }
const interval = (ms: number) => intervalText({ due: ms, lastReview: 0 } as Schedule)
const MIN = 60_000
const DAY = 1440 * MIN
const learned = (hour: number) => forecast(null, at(10, hour), options)[3]
const stability = (from: number, to: number) => forecast(learned(from), at(10, to), options)[3].stability

/** Cartão em revisão há `days` dias. */
const mature = (days: number): Schedule => ({
  due: at(20),
  stability: days,
  difficulty: 5,
  scheduledDays: days,
  learningSteps: 0,
  reps: 6,
  lapses: 0,
  state: 2,
  lastReview: at(20) - days * DAY,
})

describe('previsão', () => {
  it('cartão novo tem os intervalos das telas', () => {
    const next = forecast(null, at(10), options)
    expect(ratings.slice(0, 3).map((r) => intervalText(next[r]))).toEqual(['menos de 1 min', '6 min', '10 min'])
    expect(intervalText(next[4])).toMatch(/^\d+ dias$/)
    expect(next[3]).toMatchObject({ state: 1, reps: 1, lapses: 0, lastReview: at(10) })
    expect(next[4].state).toBe(2)
  })

  it('é igual para a mesma hora, e a hora da avaliação não muda o intervalo mostrado', () => {
    const shown = forecast(mature(40), at(20), options)
    expect(forecast(mature(40), at(20), options)).toEqual(shown)
    for (const rating of ratings) {
      const saved = gradedAt(shown[rating], at(20, 12, 3))
      expect(intervalText(saved)).toBe(intervalText(shown[rating]))
      expect(saved.lastReview).toBe(at(20, 12, 3))
      expect(saved.due - at(20, 12, 3)).toBe(shown[rating].due - at(20))
    }
  })

  it('varia os intervalos longos, sempre em ordem crescente', () => {
    const days = Array.from({ length: 30 }, (_, i) => forecast(mature(40), at(20) + i, options))
    expect(new Set(days.map((n) => n[3].scheduledDays)).size).toBeGreaterThan(1)
    for (const n of days) {
      expect(n[2].scheduledDays).toBeLessThan(n[3].scheduledDays)
      expect(n[3].scheduledDays).toBeLessThan(n[4].scheduledDays)
    }
  })

  it('errar um cartão maduro leva a reaprender em 10 min', () => {
    const next = forecast(mature(40), at(20), options)[1]
    expect(next).toMatchObject({ state: 3, lapses: 1 })
    expect(intervalText(next)).toBe('10 min')
  })

  it('mais memória desejada, intervalo menor', () => {
    const [high, low] = [0.95, 0.8].map((retention) => forecast(mature(100), at(20), { ...options, retention })[3])
    expect(high!.scheduledDays).toBeLessThan(low!.scheduledDays)
  })

  it('o dia do cálculo vira às 4h, em qualquer fuso', () => {
    // Dentro do mesmo dia de estudo (4h às 28h) a hora não importa.
    const sameDay = stability(5, 6)
    for (let hour = 5; hour < 27; hour++) expect(stability(hour, hour + 1)).toBe(sameDay)
    expect(stability(27, 28)).not.toBe(sameDay)
  })

  it('um modo não interfere no outro', () => {
    const read = Object.freeze(mature(40))
    const alone = forecast(null, at(20), options)
    forecast(read, at(20), options)
    expect(forecast(null, at(20), options)).toEqual(alone)
    expect(read).toEqual(mature(40))
  })

  it('converte sem perder nada', () => {
    const schedule = { ...mature(12), lastReview: at(20), due: at(21) }
    expect(toSchedule(toCard(schedule, at(20), 4), at(20), 4)).toEqual(schedule)
  })
})

it('escreve o intervalo em português', () => {
  const cases: [number, string][] = [
    [30_000, 'menos de 1 min'],
    [6 * MIN, '6 min'],
    [90 * MIN, '2 h'],
    [DAY, '1 dia'],
    [8 * DAY, '8 dias'],
    [45 * DAY, '1,5 mês'],
    [91 * DAY, '3 meses'],
    [365 * DAY, '1 ano'],
    [800 * DAY, '2,2 anos'],
  ]
  for (const [ms, text] of cases) expect(interval(ms)).toBe(text)
})
