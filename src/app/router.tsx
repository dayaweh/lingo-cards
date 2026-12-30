import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import type { DeckKind, Mode } from '../api/types'
import { stopSpeech } from '../services/speech'

export type SettingsTab = 'study' | 'reminder' | 'look' | 'translation' | 'data' | 'about'
export type Route =
  | { name: 'home' }
  | { name: 'deck-new'; kind?: DeckKind; locale?: string }
  | { name: 'deck-edit'; deckId: number }
  | { name: 'deck'; deckId: number }
  | { name: 'card-new'; deckId: number; front?: string }
  | { name: 'card-edit'; deckId: number; cardId: number }
  | { name: 'paste'; deckId: number }
  | { name: 'import'; deckId: number }
  /** Sem `deckId`, estuda todos os baralhos; sem `mode`, todos os modos ligados. */
  | { name: 'study'; deckId?: number; mode?: Mode; extraNew?: number }
  | { name: 'stats' }
  | { name: 'voices'; language?: string }
  | { name: 'voices-add' }
  | { name: 'settings'; tab?: SettingsTab }

type Router = {
  route: Route
  go: (route: Route) => void
  /** Troca a tela atual sem guardar no histórico (ex.: depois de salvar um formulário). */
  replace: (route: Route) => void
  back: () => void
}
const RouterContext = createContext<Router | null>(null)

export function RouterProvider({ initial = { name: 'home' }, children }: { initial?: Route; children: ReactNode }) {
  const [history, setHistory] = useState<Route[]>([initial])
  const move = useCallback((change: (h: Route[]) => Route[]) => {
    stopSpeech()
    setHistory(change)
  }, [])
  const value = useMemo<Router>(
    () => ({
      route: history.at(-1)!,
      go: (route) => move((h) => (route.name === 'home' ? [route] : [...h, route])),
      replace: (route) => move((h) => [...h.slice(0, -1), route]),
      back: () => move((h) => (h.length > 1 ? h.slice(0, -1) : [{ name: 'home' }])),
    }),
    [history, move],
  )
  return <RouterContext value={value}>{children}</RouterContext>
}

export function useRouter(): Router {
  const router = useContext(RouterContext)
  if (!router) throw new Error('useRouter precisa de RouterProvider')
  return router
}
