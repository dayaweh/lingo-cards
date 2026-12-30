import { useSettings } from '../../app/settings'
import { anyDay } from '../../domain/reminders'
import { useReminderStatus } from '../../services/reminders'
import { Notice, Select, SettingRow, Toggle } from '../../ui'
import './reminder.css'

const days = [
  { day: 1, name: 'segunda-feira' },
  { day: 2, name: 'terça-feira' },
  { day: 3, name: 'quarta-feira' },
  { day: 4, name: 'quinta-feira' },
  { day: 5, name: 'sexta-feira' },
  { day: 6, name: 'sábado' },
  { day: 0, name: 'domingo' },
]
const halfHours = Array.from(
  { length: 48 },
  (_, i) => `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`,
)

export function ReminderTab() {
  const { settings, update } = useSettings()
  const { reminderOn, reminderTime, reminderDays, skipReminderWhenDone, dailyGoal } = settings
  const { next, error } = useReminderStatus()
  const times = halfHours.includes(reminderTime) ? halfHours : [...halfHours, reminderTime].toSorted()
  const sample = (reminderOn && next) || anyDay(dailyGoal)
  const toggleDay = (day: number) =>
    update({
      reminderDays: reminderDays.includes(day) ? reminderDays.filter((d) => d !== day) : [...reminderDays, day],
    })

  return (
    <div className="reminder-tab">
      {reminderOn && error && (
        <Notice bad title="O lembrete pode não chegar">
          {error.message}
        </Notice>
      )}
      <SettingRow title="Lembrar de estudar" detail="Chega mesmo com o app fechado">
        <Toggle label="Lembrar de estudar" checked={reminderOn} onChange={(on) => update({ reminderOn: on })} />
      </SettingRow>
      <fieldset disabled={!reminderOn} aria-label="Quando lembrar">
        <SettingRow title="Horário">
          <Select
            label="Horário"
            value={reminderTime}
            options={times.map((t) => ({ value: t, label: t }))}
            onChange={(e) => update({ reminderTime: e.target.value })}
          />
        </SettingRow>
        <SettingRow title="Dias" detail={reminderDays.length ? undefined : 'Sem nenhum dia marcado, não há lembrete'}>
          <fieldset className="days" aria-label="Dias">
            {days.map(({ day, name }) => (
              <button
                key={day}
                type="button"
                aria-label={name}
                title={name}
                aria-pressed={reminderDays.includes(day)}
                onClick={() => toggleDay(day)}
              >
                {name[0]!.toUpperCase()}
              </button>
            ))}
          </fieldset>
        </SettingRow>
        <SettingRow title="Não avisar se a meta já foi batida">
          <Toggle
            label="Não avisar se a meta já foi batida"
            checked={skipReminderWhenDone}
            onChange={(on) => update({ skipReminderWhenDone: on })}
          />
        </SettingRow>
      </fieldset>
      <h2>Como o aviso aparece</h2>
      <div className="sample">
        <span className="icon" aria-hidden />
        <div>
          <strong>{sample.title}</strong>
          <span>{sample.body}</span>
        </div>
      </div>
      <p>Os avisos param se você ficar cerca de duas semanas sem abrir o app.</p>
    </div>
  )
}
