import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { api } from '../api'
import { defaultSettings, type Settings } from '../domain/settings'
import { useToast } from './toast'

type SettingsStore = { settings: Settings; update: (change: Partial<Settings>) => void; reload: () => Promise<void> }
const SettingsContext = createContext<SettingsStore | null>(null)

/** `initial` é para testes: pula a leitura do banco. */
export function SettingsProvider({ initial, children }: { initial?: Partial<Settings>; children: ReactNode }) {
  const [settings, setSettings] = useState<Settings | null>(initial ? { ...defaultSettings, ...initial } : null)
  const toast = useToast()

  const reload = useCallback(async () => {
    try {
      setSettings({ ...defaultSettings, ...(await api.getSettings()) })
    } catch {
      setSettings(defaultSettings)
      toast({ title: 'Não foi possível ler os ajustes', text: 'Usando os valores padrão.', bad: true })
    }
  }, [toast])

  useEffect(() => {
    if (!initial) void reload()
  }, [initial, reload])

  const theme = settings?.theme
  const reduceMotion = settings?.reduceMotion
  useEffect(() => {
    const system = window.matchMedia?.('(prefers-color-scheme: dark)')
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'system' && system?.matches)
      document.documentElement.dataset.theme = dark ? 'dark' : 'light'
      document.documentElement.dataset.motion = reduceMotion ? 'reduce' : 'normal'
    }
    apply()
    system?.addEventListener('change', apply)
    return () => system?.removeEventListener('change', apply)
  }, [theme, reduceMotion])

  const value = useMemo<SettingsStore | null>(
    () =>
      settings && {
        settings,
        reload,
        update: (change) => {
          const next = { ...settings, ...change }
          setSettings(next)
          api
            .saveSettings(next)
            .catch((e: Error) => toast({ title: 'O ajuste não foi salvo', text: e.message, bad: true }))
        },
      },
    [settings, reload, toast],
  )
  return value && <SettingsContext value={value}>{children}</SettingsContext>
}

export function useSettings(): SettingsStore {
  const store = useContext(SettingsContext)
  if (!store) throw new Error('useSettings precisa de SettingsProvider')
  return store
}
