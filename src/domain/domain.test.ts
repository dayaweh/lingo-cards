import type { ReviewLogEntry, Voice } from '../api/types'
import { dayRange, describeDue } from './day'
import { defaultVoice, localeName } from './languages'
import { progress } from './progress'

const at = (day: number, hour = 12, minute = 0) => new Date(2026, 11, day, hour, minute).getTime()
const review = (day: number, hour = 12, cardId = 1): ReviewLogEntry => ({
  cardId,
  mode: 'read',
  rating: 3,
  reviewedAt: at(day, hour),
  durationMs: 0,
})
const voice = (id: string, locale: string, installed = false) => ({ id, locale, installed }) as Voice

describe('dia de estudo', () => {
  it('vira às 4h, não à meia-noite', () => {
    expect(dayRange(at(10, 3, 59), 4)).toEqual({ start: at(9, 4), end: at(10, 4) })
    expect(dayRange(at(10, 4), 4)).toEqual({ start: at(10, 4), end: at(11, 4) })
    expect(dayRange(at(31), 4, 1).start).toBe(new Date(2027, 0, 1, 4).getTime())
  })
  it('descreve a próxima revisão', () => {
    expect(describeDue(at(9), at(10), 4)).toBe('hoje')
    expect(describeDue(at(11, 3), at(10), 4)).toBe('hoje')
    expect(describeDue(at(11, 5), at(10), 4)).toBe('amanhã')
    expect(describeDue(at(13), at(10), 4)).toBe('em 3 dias')
  })
})

describe('progresso', () => {
  it('conta cada cartão uma vez por modo', () => {
    const log = [review(10), review(10), review(10, 13, 2), { ...review(10), mode: 'listen' as const }]
    expect(progress(log, at(10, 20), 4).today).toBe(3)
  })
  it('mantém a sequência enquanto o dia não acabou', () => {
    const log = [review(1), review(2), review(3), review(8), review(9)]
    expect(progress(log, at(10), 4)).toEqual({ today: 0, streak: 2, bestStreak: 3 })
    expect(progress(log, at(11), 4).streak).toBe(0)
  })
  it('estudar de madrugada conta para o dia anterior', () => {
    expect(progress([review(9, 20), review(11, 2)], at(11, 2, 30), 4)).toEqual({ today: 1, streak: 2, bestStreak: 2 })
  })
  it('começa em zero', () => {
    expect(progress([], at(10), 4)).toEqual({ today: 0, streak: 0, bestStreak: 0 })
  })
})

describe('idiomas', () => {
  it('usa a voz preferida e nunca troca o sotaque', () => {
    const voices = [
      voice('es_MX-ald-medium', 'es-MX', true),
      voice('x', 'es-ES'),
      voice('es_ES-davefx-medium', 'es-ES'),
    ]
    expect(defaultVoice(voices, 'es-ES')?.id).toBe('es_ES-davefx-medium')
    expect(defaultVoice(voices, 'es-AR')).toBeUndefined()
    expect(defaultVoice(voices, 'es-ES', { 'es-ES': 'x', 'es-MX': 'y' })?.id).toBe('x')
    expect(defaultVoice(voices, 'es-ES', { 'es-ES': 'es_MX-ald-medium' })?.id).toBe('es_ES-davefx-medium')
  })
  it('dá nome em português', () => {
    expect(localeName('en-US')).toBe('Inglês, Estados Unidos')
    expect(localeName('es-MX')).toBe('Espanhol, México')
  })
})
