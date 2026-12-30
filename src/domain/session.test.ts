import type { Card, Mode, Schedule, StudyItem } from '../api/types'
import { cardDuration, rate, sessionProgress, skip, startSession, summary, type Session } from './session'

const MIN = 60_000
const schedule = (state: number, due: number) => ({ state, due }) as Schedule
const item = (id: number, s: Schedule | null = null, mode: Mode = 'read'): StudyItem => ({
  card: { id, front: `frase ${id}` } as Card,
  mode,
  schedule: s,
})
const id = (s: Session) => s.current?.card.id
const again = (s: Session, now: number) => rate(s, 1, schedule(1, now + MIN), 1000, now)
const good = (s: Session, now: number) => rate(s, 3, schedule(2, now + 1e9), 1000, now)

it('segue a ordem da fila e termina', () => {
  let s = startSession([item(1), item(2)], 0)
  expect([id(s), sessionProgress(s)]).toEqual([1, { done: 0, total: 2 }])
  s = good(s, 0)
  expect(id(s)).toBe(2)
  s = good(s, 0)
  expect([id(s), sessionProgress(s)]).toEqual([undefined, { done: 2, total: 2 }])
})

it('cartão errado volta na hora marcada, no meio da fila', () => {
  let s = again(startSession([item(1), item(2), item(3)], 0), 0)
  expect([id(s), sessionProgress(s)]).toEqual([2, { done: 1, total: 4 }])
  s = good(s, 2 * MIN)
  expect(id(s)).toBe(1)
  expect(s.current?.schedule?.due).toBe(MIN)
})

it('sem mais nada na fila, volta antes da hora e não repete o mesmo se houver outro', () => {
  let s = again(startSession([item(1), item(2)], 0), 0)
  s = rate(s, 3, schedule(1, 10 * MIN), 0, 10)
  expect(id(s)).toBe(1)
  s = again(s, 20)
  expect(id(s)).toBe(2)
  s = good(s, 30)
  s = again(s, 40)
  expect(id(s)).toBe(1)
  expect(id(good(s, 50))).toBeUndefined()
})

it('quem só volta depois de 20 minutos fica para outra sessão', () => {
  const s = rate(startSession([item(1)], 0), 1, schedule(3, 21 * MIN), 0, 0)
  expect(s.current).toBeNull()
})

it('aprendendo com hora futura espera os outros', () => {
  const s = startSession([item(1, schedule(1, 5 * MIN)), item(2, schedule(3, 0)), item(3)], 1)
  expect(id(s)).toBe(2)
  expect(id(good(s, 1))).toBe(3)
  expect(id(good(good(s, 1), 1))).toBe(1)
})

it('pular não conta como revisão', () => {
  const items = [item(1, null, 'listen'), item(2, null, 'listen'), item(3)]
  const one = skip(startSession(items, 0), 0)
  expect([id(one), sessionProgress(one)]).toEqual([2, { done: 0, total: 2 }])
  const all = skip(startSession(items, 0), 0, (i) => i.mode === 'listen')
  expect(id(all)).toBe(3)
  expect(summary(all).cards).toBe(0)
})

it('resume lembrados de primeira e mais difíceis', () => {
  let s = startSession([item(1), item(2), item(3), item(4)], 0)
  s = good(s, 0)
  s = rate(s, 2, schedule(2, 1e9), 500, 0)
  s = again(s, 0)
  s = rate(s, 2, schedule(2, 1e9), 0, 0)
  s = good(s, 0)
  expect(summary(s)).toEqual({ cards: 4, firstTry: 3, durationMs: 3500, hardest: ['frase 3', 'frase 2'] })
})

it('limita o tempo de cada cartão', () => {
  expect(cardDuration(0, 5000)).toBe(5000)
  expect(cardDuration(0, 3_600_000)).toBe(60_000)
  expect(cardDuration(10, 0)).toBe(0)
})
