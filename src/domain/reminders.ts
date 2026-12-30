import type { Reminder } from '../api/types'
import { dayNumber } from './day'
import { plural } from './format'
import type { Progress } from './progress'
import type { Settings } from './settings'

const title = 'Vamos estudar?'
const cards = (n: number) => plural(n, 'cartão', 'cartões')

/** Vale para qualquer dia: o aviso pode chegar muito depois de escrito. */
export const anyDay = (goal: number) => ({ title, body: `A meta é de ${cards(goal)} por dia.` })

function today({ today: done, streak }: Progress, goal: number) {
  const missing = goal - done
  if (missing <= 0) return { title, body: 'A meta de hoje já foi batida.' }
  return {
    title,
    body: streak
      ? `${cards(missing)} e sua sequência está em ${plural(streak, 'dia', 'dias')}.`
      : `${missing === 1 ? 'Falta' : 'Faltam'} ${cards(missing)} para a meta de hoje.`,
  }
}

/** Os avisos dos próximos 14 dias. Só o do dia de estudo atual fala do progresso. */
export function planReminders(settings: Settings, progress: Progress, now: number): Reminder[] {
  if (!settings.reminderOn) return []
  const { dailyGoal, dayStartHour, reminderDays, reminderTime } = settings
  const [hour, minute] = reminderTime.split(':').map(Number) as [number, number]
  const d = new Date(now)
  // Datas montadas dia a dia mantêm a hora local quando o horário de verão muda.
  const inDays = (days: number, h: number, min: number) =>
    new Date(d.getFullYear(), d.getMonth(), d.getDate() + days, h, min).getTime()
  const end = inDays(14, d.getHours(), d.getMinutes())
  return Array.from({ length: 15 }, (_, i) => inDays(i, hour, minute))
    .filter((at) => at > now && at <= end && reminderDays.includes(new Date(at).getDay()))
    .map((at) => ({ at, isToday: dayNumber(at, dayStartHour) === dayNumber(now, dayStartHour) }))
    .filter(({ isToday }) => !(isToday && settings.skipReminderWhenDone && progress.today >= dailyGoal))
    .map(({ at, isToday }) => ({ at, ...(isToday ? today(progress, dailyGoal) : anyDay(dailyGoal)) }))
}
