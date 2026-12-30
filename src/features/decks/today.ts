import type { Card, Deck, StudyCount } from '../../api'
import { describeDue, type DayRange } from '../../domain/day'
import { plural } from '../../domain/format'
import type { Progress } from '../../domain/progress'

const maxTiles = 20

/** Cartõezinhos da meta. Acima de 20, cada um vale uma fração da meta e só fica cheio quando ela se completa. */
export function goalTiles(done: number, goal: number): { total: number; filled: number } {
  const total = Math.min(goal, maxTiles)
  return { total, filled: Math.min(total, Math.floor((done * total) / goal)) }
}

export type Action = 'study' | 'advance' | 'create' | null
export type Today = { title: string; text: string; action: Action }

/** O que a faixa azul diz. `pending` é nulo se a contagem falhou: nesse caso o estudo continua disponível. */
export function describeToday(o: {
  decks: Deck[]
  pending: number | null
  progress: Progress
  goal: number
  /** Frase da próxima revisão. Só é usada quando não há nada para hoje. */
  next: string
  canAdvance: boolean
}): Today {
  const { today, streak } = o.progress
  const missing = o.goal - today
  const done = today ? `Você já fez ${today} dos ${o.goal} de hoje.` : `A meta de hoje é ${o.goal}.`
  const streakText = streak ? ` Sequência de ${plural(streak, 'dia', 'dias')}.` : ''
  if (o.decks.every((d) => d.cardCount === 0))
    return {
      title: 'Faltam os cartões',
      text: 'Escreva uma frase, cole uma lista ou traga uma planilha para começar.',
      action: 'create',
    }
  if (o.pending === 0)
    return {
      title: 'Tudo em dia',
      text: missing > 0 ? `Hoje você fez ${today} de ${o.goal}. ${o.next}` : o.next,
      action: o.canAdvance ? 'advance' : missing > 0 ? 'create' : null,
    }
  if (missing > 0)
    return {
      title: `${missing === 1 ? 'Falta' : 'Faltam'} ${plural(missing, 'cartão', 'cartões')}`,
      text: done + streakText,
      action: 'study',
    }
  return {
    title: 'Meta batida',
    text: (o.pending ? `Ainda há ${plural(o.pending, 'cartão', 'cartões')} para hoje.` : done) + streakText,
    action: 'study',
  }
}

/** "A próxima revisão é amanhã, com 14 cartões." */
export function describeNext(cards: Card[], day: DayRange, startHour: number): string {
  const later = cards.flatMap((c) => (c.nextDue !== null && c.nextDue >= day.end ? [c.nextDue] : []))
  if (!later.length) return 'Nenhuma revisão marcada.'
  const when = (due: number) => describeDue(due, day.start, startHour)
  const first = when(later.reduce((a, b) => Math.min(a, b)))
  const count = later.filter((due) => when(due) === first).length
  return `A próxima revisão é ${first}, com ${plural(count, 'cartão', 'cartões')}.`
}

export const sumCounts = (counts: StudyCount[], where: Partial<StudyCount> = {}) =>
  counts
    .filter((c) => (where.deckId ?? c.deckId) === c.deckId && (where.mode ?? c.mode) === c.mode)
    .reduce((sum, c) => sum + c.count, 0)
