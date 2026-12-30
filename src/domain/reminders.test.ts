import { planReminders } from './reminders'
import { defaultSettings, type Settings } from './settings'

const at = (month: number, day: number, hour: number, minute = 0) =>
  new Date(2026, month - 1, day, hour, minute).getTime()
const plan = (now: number, change: Partial<Settings> = {}, done = 8, streak = 5) =>
  planReminders({ ...defaultSettings, ...change }, { today: done, streak, bestStreak: 12 }, now)
const noon = at(12, 9, 12)

afterEach(() => vi.unstubAllEnvs())

describe('lembretes', () => {
  it('agenda 14 dias e só o de hoje fala do progresso', () => {
    const list = plan(noon)
    expect(list.map((r) => r.at)).toEqual(Array.from({ length: 14 }, (_, i) => at(12, 9 + i, 19)))
    expect(list[0]).toMatchObject({
      title: 'Vamos estudar?',
      body: '12 cartões e sua sequência está em 5 dias.',
    })
    expect(new Set(list.slice(1).map((r) => r.body))).toEqual(new Set(['A meta é de 20 cartões por dia.']))
  })

  it('não agenda horário que já passou', () => {
    expect(plan(at(12, 9, 19))[0]!.at).toBe(at(12, 10, 19))
    expect(plan(at(12, 9, 19))).toHaveLength(14)
    expect(plan(at(12, 9, 18, 59))[0]!.at).toBe(at(12, 9, 19))
  })

  it('com a meta batida, hoje não avisa e amanhã avisa', () => {
    expect(plan(noon, {}, 20)[0]!.at).toBe(at(12, 10, 19))
    expect(plan(noon, { skipReminderWhenDone: false }, 20)[0]).toMatchObject({
      at: at(12, 9, 19),
      body: 'A meta de hoje já foi batida.',
    })
  })

  it('sem sequência, fala só do que falta', () => {
    expect(plan(noon, {}, 0, 0)[0]!.body).toBe('Faltam 20 cartões para a meta de hoje.')
    expect(plan(noon, {}, 19, 0)[0]!.body).toBe('Falta 1 cartão para a meta de hoje.')
  })

  it('respeita os dias da semana e o desligado', () => {
    // 9 de dezembro de 2026 é quarta.
    expect(plan(noon, { reminderDays: [0, 3] }).map((r) => new Date(r.at).getDate())).toEqual([9, 13, 16, 20])
    expect(plan(noon, { reminderDays: [] })).toEqual([])
    expect(plan(noon, { reminderOn: false })).toEqual([])
  })

  it('um lembrete de madrugada pertence ao dia de estudo que ainda não virou', () => {
    const list = plan(at(12, 9, 22), { reminderTime: '02:00' }, 20)
    expect(list[0]!.at).toBe(at(12, 11, 2))
    expect(plan(at(12, 9, 22), { reminderTime: '02:00' })[0]!.body).toContain('12 cartões')
  })

  it('atravessa o ano', () => {
    expect(plan(at(12, 25, 12)).at(-1)!.at).toBe(new Date(2027, 0, 7, 19).getTime())
  })

  it.each([
    ['começa', 3, 5],
    ['acaba', 10, 29],
  ])('mantém a hora local quando o horário de verão %s', (_, month, day) => {
    vi.stubEnv('TZ', 'America/New_York')
    const list = plan(at(month, day, 12))
    expect(new Set(list.map((r) => new Date(r.at).getTimezoneOffset())).size).toBe(2)
    expect(list.map((r) => new Date(r.at).getHours())).toEqual(Array(14).fill(19))
    expect(list).toHaveLength(14)
  })

  it('hora que não existe na mudança vira a seguinte', () => {
    vi.stubEnv('TZ', 'America/New_York')
    const list = plan(at(3, 7, 12), { reminderTime: '02:30' })
    expect(list[0]!.at).toBe(at(3, 8, 3, 30))
    expect(list[1]!.at).toBe(at(3, 9, 2, 30))
  })
})
