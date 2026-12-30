import { useEffect, useSyncExternalStore } from 'react'
import { api, toAppError, type AppError, type Reminder } from '../api'
import { progress } from '../domain/progress'
import { planReminders } from '../domain/reminders'
import type { Settings } from '../domain/settings'

type Status = { next: Reminder | null; error: AppError | null }

let status: Status = { next: null, error: null }
const listeners = new Set<() => void>()
let waiting: Settings | null = null
let running = false

async function run() {
  running = true
  while (waiting) {
    const settings = waiting
    waiting = null
    try {
      const log = settings.reminderOn ? await api.reviewLog() : []
      const now = Date.now()
      const reminders = planReminders(settings, progress(log, now, settings.dayStartHour), now)
      status = { next: reminders[0] ?? null, error: null }
      await api.syncReminders(reminders)
    } catch (e) {
      status = { ...status, error: toAppError(e) }
    }
    for (const listener of listeners) listener()
  }
  running = false
}

/**
 * Refaz os avisos agendados. Começa na hora, porque a pessoa pode fechar o app logo após a última nota;
 * pedidos feitos durante uma sincronização viram uma só, com os ajustes mais novos.
 * Uma falha nunca chega a quem chamou: só aparece na aba Lembrete.
 */
export function syncReminders(settings: Settings) {
  waiting = settings
  if (!running) void run()
}

/** Sincroniza ao abrir, a cada mudança nos ajustes (ou backup restaurado) e ao voltar para a janela. */
export function useReminderSync(settings: Settings) {
  useEffect(() => {
    const sync = () => syncReminders(settings)
    sync()
    window.addEventListener('focus', sync)
    return () => window.removeEventListener('focus', sync)
  }, [settings])
}

export const useReminderStatus = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => status,
  )
