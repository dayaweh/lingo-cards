import type { Mode, Rating, ReviewLogEntry } from '../api/types'
import { percent, stats } from './stats'

const at = (month: number, day: number, hour = 12) => new Date(2026, month - 1, day, hour).getTime()
const review = (reviewedAt: number, cardId: number, rating: Rating = 3, mode: Mode = 'read'): ReviewLogEntry => ({
  cardId,
  mode,
  rating,
  reviewedAt,
  durationMs: 0,
})

afterEach(() => vi.unstubAllEnvs())

describe('estatísticas', () => {
  it('conta cada cartão uma vez por modo e por dia, pela primeira nota', () => {
    const now = at(12, 10, 20)
    const s = stats(
      [
        review(at(12, 10, 10), 1, 3),
        review(at(12, 10, 9), 1, 1),
        review(at(12, 10, 9), 2, 2),
        review(at(12, 10, 11), 2, 1),
        review(at(12, 10, 9), 1, 4, 'listen'),
        review(at(12, 9), 1, 3),
      ],
      now,
      4,
    )
    expect(s.today).toEqual({ right: 2, total: 3 })
    expect(s.month).toEqual({ right: 3, total: 4 })
    expect(s.modes).toEqual([
      { mode: 'read', rate: { right: 2, total: 3 } },
      { mode: 'listen', rate: { right: 1, total: 1 } },
    ])
    expect(s.week.at(-1)!.cards).toBe(s.progress.today)
  })

  it('a madrugada é do dia anterior, também na virada do mês', () => {
    const s = stats([review(at(12, 1, 3), 1), review(at(12, 1, 4), 2), review(at(11, 25), 3)], at(12, 1, 12), 4)
    expect(s.week.map((d) => d.cards)).toEqual([1, 0, 0, 0, 0, 1, 1])
    expect(s.today.total).toBe(1)
  })

  it('30 dias incluem hoje e deixam de fora o 31º', () => {
    const s = stats([review(at(11, 11), 1), review(at(11, 10), 2), review(at(10, 1), 3, 3, 'dictation')], at(12, 10), 4)
    expect(s.month.total).toBe(1)
    expect(s.modes.map((m) => m.mode)).toEqual(['read'])
    expect(s.progress).toEqual({ today: 0, streak: 0, bestStreak: 2 })
  })

  it.each([
    ['começa', 3, 8],
    ['acaba', 11, 1],
  ])('não pula nem repete dias quando o horário de verão %s', (_, month, day) => {
    vi.stubEnv('TZ', 'America/New_York')
    expect(new Date(at(month, day, 0)).getTimezoneOffset()).not.toBe(new Date(at(month, day, 12)).getTimezoneOffset())
    const log = [-1, 0, 1].flatMap((d) => [review(at(month, day + d, 4), 1), review(at(month, day + d + 1, 3), 2)])
    const s = stats(log, at(month, day + 1, 23), 4)
    expect(s.week.map((d) => d.cards)).toEqual([0, 0, 0, 0, 2, 2, 2])
    expect(s.progress.streak).toBe(3)
  })

  it('arredonda a porcentagem', () => {
    expect(percent({ right: 7, total: 8 })).toBe('88%')
  })
})
