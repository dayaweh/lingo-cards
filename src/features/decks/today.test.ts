import { dayRange } from '../../domain/day'
import { suggestCover } from './languageSamples'
import { card, deck } from '../../app/testing'
import { describeNext, describeToday, goalTiles } from './today'

const at = (day: number, hour = 12) => new Date(2026, 11, day, hour).getTime()
const base = {
  decks: [deck(1)],
  pending: 12 as number | null,
  progress: { today: 8, streak: 5, bestStreak: 5 },
  goal: 20,
  next: 'A próxima revisão é amanhã, com 14 cartões.',
  canAdvance: true,
}

describe('faixa de hoje', () => {
  it('diz quanto falta', () => {
    expect(describeToday(base)).toEqual({
      title: 'Faltam 12 cartões',
      text: 'Você já fez 8 dos 20 de hoje. Sequência de 5 dias.',
      action: 'study',
    })
    expect(describeToday({ ...base, progress: { today: 19, streak: 0, bestStreak: 0 } })).toMatchObject({
      title: 'Falta 1 cartão',
      text: 'Você já fez 19 dos 20 de hoje.',
    })
  })
  it('sem a contagem, ainda deixa estudar', () => {
    expect(describeToday({ ...base, pending: null }).action).toBe('study')
  })
  it('meta batida com cartões pendentes', () => {
    const progress = { today: 23, streak: 1, bestStreak: 1 }
    expect(describeToday({ ...base, pending: 1, progress })).toEqual({
      title: 'Meta batida',
      text: 'Ainda há 1 cartão para hoje. Sequência de 1 dia.',
      action: 'study',
    })
  })
  it('nada pendente, com e sem a meta', () => {
    expect(describeToday({ ...base, pending: 0 })).toEqual({
      title: 'Tudo em dia',
      text: `Hoje você fez 8 de 20. ${base.next}`,
      action: 'advance',
    })
    expect(describeToday({ ...base, pending: 0, canAdvance: false }).action).toBe('create')
    const progress = { today: 20, streak: 1, bestStreak: 1 }
    expect(describeToday({ ...base, pending: 0, progress })).toMatchObject({ text: base.next, action: 'advance' })
    expect(describeToday({ ...base, pending: 0, progress, canAdvance: false }).action).toBeNull()
  })
  it('sem nenhum cartão, leva a criar', () => {
    expect(describeToday({ ...base, pending: 0, decks: [deck(1, { cardCount: 0 })] }).action).toBe('create')
  })
})

it('meta grande cabe em 20 cartõezinhos e só enche no fim', () => {
  expect(goalTiles(8, 20)).toEqual({ total: 20, filled: 8 })
  expect(goalTiles(3, 5)).toEqual({ total: 5, filled: 3 })
  expect(goalTiles(99, 100)).toEqual({ total: 20, filled: 19 })
  expect(goalTiles(130, 100)).toEqual({ total: 20, filled: 20 })
})

it('descreve a próxima revisão', () => {
  const day = dayRange(at(10), 4)
  const cards = [at(12), at(11, 9), at(11, 20), at(10)].map((nextDue, i) => card(i, 'a', { nextDue }))
  expect(describeNext(cards, day, 4)).toBe('A próxima revisão é amanhã, com 2 cartões.')
  expect(describeNext([card(1, 'a')], day, 4)).toBe('Nenhuma revisão marcada.')
})

it('sugere a capa pelo idioma ou pelo nome', () => {
  expect(suggestCover('language', 'es-MX', 'x')).toEqual({ word: '¡hola!', color: 'sun' })
  expect(suggestCover('language', 'fi-FI', 'x').word).toBe('finlandês')
  expect(suggestCover('general', 'en-US', ' História do Brasil').word).toBe('História')
})
