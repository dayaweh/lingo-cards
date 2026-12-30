import { api, AppError, type Reminder } from '../api'
import { defaultSettings } from '../domain/settings'
import { syncReminders } from './reminders'

const settings = { ...defaultSettings, reminderTime: '23:59', dayStartHour: 0 }
const settle = () => new Promise((r) => setTimeout(r))
afterEach(() => vi.restoreAllMocks())

describe('sincronização dos lembretes', () => {
  it('junta pedidos próximos e termina com os ajustes mais novos', async () => {
    vi.spyOn(api, 'reviewLog').mockResolvedValue([])
    const releases: (() => void)[] = []
    const sent: Reminder[][] = []
    vi.spyOn(api, 'syncReminders').mockImplementation((list) => {
      sent.push(list)
      return new Promise((r) => releases.push(r))
    })
    syncReminders(settings)
    await settle()
    for (const dailyGoal of [5, 6, 7]) syncReminders({ ...settings, dailyGoal })
    await settle()
    expect(sent).toHaveLength(1)
    releases[0]!()
    await settle()
    expect(sent).toHaveLength(2)
    expect(sent[1]!.at(-1)!.body).toBe('A meta é de 7 cartões por dia.')
    releases[1]!()
    await settle()
    expect(sent).toHaveLength(2)
  })

  it('desligado, limpa a agenda mesmo sem conseguir ler o histórico', async () => {
    vi.spyOn(api, 'reviewLog').mockRejectedValue(new AppError('internal', 'x'))
    const sync = vi.spyOn(api, 'syncReminders').mockResolvedValue()
    syncReminders(settings)
    await settle()
    expect(sync).not.toHaveBeenCalled()
    syncReminders({ ...settings, reminderOn: false })
    await settle()
    expect(sync).toHaveBeenCalledWith([])
  })
})
