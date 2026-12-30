import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react'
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
  /** Volta sem perguntar: para Cancelar e depois de salvar. */
  back: () => void
  /** A seta do topo: volta à página anterior, perguntando se houver texto não salvo. */
  previous: () => void
  canGoBack: boolean
  /** Tira do histórico telas que não existem mais. Com `to`, abre essa em seguida. */
  forget: (gone: (route: Route) => boolean, to?: Route) => void
  /** Chamado antes de `go` e `previous`, com a função que segue a navegação. Ver `useLeaveGuard`. */
  guardRef: RefObject<((proceed: () => void) => void) | null>
}
const LIMIT = 50
const same = (a: Route | undefined, b: Route) => JSON.stringify(a) === JSON.stringify(b)
/** Uma sessão de estudo não fica para trás: voltar a ela começaria outra. */
const past = (h: Route[]) => (h.at(-1)?.name === 'study' ? h.slice(0, -1) : h)
/** Voltar para a página já aberta pareceria um botão quebrado. */
const push = (h: Route[], route: Route) => (same(h.at(-1), route) ? h : [...h, route].slice(-LIMIT))
const pop = (h: Route[]): Route[] => (h.length > 1 ? h.slice(0, -1) : [{ name: 'home' }])

const RouterContext = createContext<Router | null>(null)

export function RouterProvider({ initial = { name: 'home' }, children }: { initial?: Route; children: ReactNode }) {
  const [history, setHistory] = useState<Route[]>([initial])
  const guardRef = useRef<((proceed: () => void) => void) | null>(null)
  const move = useCallback((change: (h: Route[]) => Route[]) => {
    stopSpeech()
    setHistory(change)
  }, [])
  const value = useMemo<Router>(() => {
    const guarded = (proceed: () => void) => (guardRef.current ? guardRef.current(proceed) : proceed())
    return {
      route: history.at(-1)!,
      go: (route) => guarded(() => move((h) => push(past(h), route))),
      replace: (route) => move((h) => push(h.slice(0, -1), route)),
      back: () => move(pop),
      previous: () => guarded(() => move(pop)),
      canGoBack: history.length > 1,
      forget: (gone, to) =>
        move((h) => {
          const kept = h.filter((r) => !gone(r)).reduce<Route[]>(push, [])
          return to || !kept.length ? push(kept, to ?? { name: 'home' }) : kept
        }),
      guardRef,
    }
  }, [history, move])
  return <RouterContext value={value}>{children}</RouterContext>
}

export function useRouter(): Router {
  const router = useContext(RouterContext)
  if (!router) throw new Error('useRouter precisa de RouterProvider')
  return router
}
