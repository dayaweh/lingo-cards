import { render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { vi } from 'vitest'
import { api, type Card, type Deck, type Voice } from '../api'
import { RouterProvider, useRouter, type Route } from './router'
import { SettingsProvider } from './settings'
import { ToastProvider } from './toast'
import type { Settings } from '../domain/settings'

export const deck = (id: number, change: Partial<Deck> = {}): Deck => ({
  id,
  name: `Baralho ${id}`,
  kind: 'language',
  locale: 'en-US',
  voiceId: 'en_US-kristin-medium',
  coverWord: 'hello',
  coverColor: 'blue',
  autoplay: false,
  newPerDay: 10,
  modes: ['read', 'listen'],
  cardCount: 2,
  createdAt: 0,
  ...change,
})
export const card = (id: number, front: string, change: Partial<Card> = {}): Card => ({
  id,
  deckId: 1,
  front,
  back: '',
  example: '',
  exampleTranslation: '',
  notes: '',
  tags: [],
  nextDue: null,
  createdAt: 0,
  ...change,
})
export const voice = (id: string, locale: string, installed = true): Voice => ({
  id,
  name: id.split('-')[1]!,
  locale,
  label: '',
  license: '',
  sizeBytes: 63_000_000,
  installed,
})

/** Troca os comandos usados pela tela; os demais falham como falhariam sem o Rust. */
export function mockApi(commands: Partial<typeof api>) {
  const defaults: Partial<typeof api> = {
    listVoices: async () => [voice('en_US-kristin-medium', 'en-US')],
    listTags: async () => [],
    listCards: async () => [],
    studyCounts: async () => [],
    studyQueue: async () => [],
    reviewLog: async () => [],
    saveSettings: async () => {},
  }
  for (const [name, run] of Object.entries({ ...defaults, ...commands }))
    vi.spyOn(api, name as keyof typeof api).mockImplementation(run as never)
}

/** Diferente do início de verdade, para ir ao início contar como sair da tela. */
const testPage = { name: 'home', test: true } as Route
function Screen({ page, here }: { page: ReactNode; here: Route }) {
  const { route } = useRouter()
  return route === here ? page : <output data-testid="route">{JSON.stringify(route)}</output>
}

/** Mostra a tela até ela navegar; depois, só o destino em JSON. Voltar leva a `{"name":"home"}`. */
export function renderPage(page: ReactNode, settings: Partial<Settings> = {}, here = testPage) {
  return render(
    <ToastProvider>
      <SettingsProvider initial={settings}>
        <RouterProvider initial={here}>
          <Screen page={page} here={here} />
        </RouterProvider>
      </SettingsProvider>
    </ToastProvider>,
  )
}
export const destination = async () => JSON.parse((await screen.findByTestId('route')).textContent!) as Route
