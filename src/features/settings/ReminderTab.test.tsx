import { act, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { api, AppError } from '../../api'
import { mockApi, renderPage } from '../../app/testing'
import { defaultSettings } from '../../domain/settings'
import { syncReminders } from '../../services/reminders'
import { ReminderTab } from './ReminderTab'

const saved = () => vi.mocked(api.saveSettings).mock.lastCall![0]
afterEach(() => vi.restoreAllMocks())

describe('aba Lembrete', () => {
  it('muda horário, dias e a opção da meta', async () => {
    mockApi({})
    const user = userEvent.setup()
    renderPage(<ReminderTab />)
    await user.selectOptions(screen.getByLabelText('Horário'), '07:30')
    expect(saved().reminderTime).toBe('07:30')
    await user.click(screen.getByRole('button', { name: 'domingo', pressed: true }))
    expect(saved().reminderDays).toEqual([1, 2, 3, 4, 5, 6])
    await user.click(screen.getByRole('button', { name: 'domingo', pressed: false }))
    expect(saved().reminderDays).toContain(0)
    await user.click(screen.getByRole('switch', { name: 'Não avisar se a meta já foi batida' }))
    expect(saved().skipReminderWhenDone).toBe(false)
  })

  it('desligado, bloqueia o resto; horário fora da lista continua escolhido', () => {
    mockApi({})
    renderPage(<ReminderTab />, { reminderOn: false, reminderTime: '19:07' })
    expect(screen.getByLabelText('Horário')).toHaveProperty('value', '19:07')
    expect(screen.getByLabelText('Horário').matches(':disabled')).toBe(true)
  })

  it('diz quando o Windows bloqueia os avisos e para de dizer quando volta', async () => {
    const sync = vi.fn().mockRejectedValueOnce(new AppError('internal', 'Desligados no Windows.'))
    mockApi({ syncReminders: sync })
    renderPage(<ReminderTab />)
    await act(async () => syncReminders(defaultSettings))
    expect((await screen.findByRole('alert')).textContent).toContain('Desligados no Windows.')
    sync.mockResolvedValue(undefined)
    await act(async () => syncReminders(defaultSettings))
    expect(screen.queryByRole('alert')).toBeNull()
  })
})
