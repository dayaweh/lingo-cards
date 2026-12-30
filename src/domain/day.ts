/** Dia de estudo: vira no horário escolhido (4h por padrão), não à meia-noite. */
export type DayRange = { start: number; end: number }

/** `offset` anda em dias de calendário, então funciona também quando o horário de verão muda. */
export function dayRange(now: number, startHour: number, offset = 0): DayRange {
  const d = new Date(now)
  const day = d.getDate() - (d.getHours() < startHour ? 1 : 0) + offset
  return {
    start: new Date(d.getFullYear(), d.getMonth(), day, startHour).getTime(),
    end: new Date(d.getFullYear(), d.getMonth(), day + 1, startHour).getTime(),
  }
}

/** Número do dia de estudo. Dias seguidos têm números seguidos. */
export function dayNumber(at: number, startHour: number): number {
  const d = new Date(at)
  const day = d.getDate() - (d.getHours() < startHour ? 1 : 0)
  return Date.UTC(d.getFullYear(), d.getMonth(), day) / 86_400_000
}

/** "hoje", "amanhã" ou "em 3 dias". */
export function describeDue(due: number, now: number, startHour: number): string {
  const days = dayNumber(due, startHour) - dayNumber(now, startHour)
  if (days <= 0) return 'hoje'
  return days === 1 ? 'amanhã' : `em ${days} dias`
}
