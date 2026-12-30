import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { api, type Card } from '../../api'
import { card, deck, destination, mockApi, renderPage } from '../../app/testing'
import DeckPage from './DeckPage'

const user = userEvent.setup()
let intersect: (() => void) | undefined
beforeEach(() => {
  intersect = undefined
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(callback: (entries: unknown[]) => void) {
        intersect = () => callback([{ isIntersecting: true }])
      }
      observe() {}
      disconnect() {}
    },
  )
})

it('baralho vazio oferece os três caminhos', async () => {
  mockApi({ listDecks: async () => [deck(1, { cardCount: 0 })] })
  renderPage(<DeckPage deckId={1} />)
  expect(await screen.findByRole('button', { name: 'Colar lista' })).toBeTruthy()
  expect(screen.queryByRole('button', { name: /^Estudar/ })).toBeNull()
  await user.click(screen.getByRole('button', { name: 'Escrever um cartão' }))
  expect(await destination()).toEqual({ name: 'card-new', deckId: 1 })
})

it('descarta a resposta atrasada de uma busca antiga', async () => {
  const answers: Record<string, (cards: Card[]) => void> = {}
  mockApi({
    listDecks: async () => [deck(1)],
    listCards: (_deck, search = '') =>
      search ? new Promise((resolve) => (answers[search] = resolve)) : Promise.resolve([card(1, 'primeiro')]),
  })
  renderPage(<DeckPage deckId={1} />)
  const field = await screen.findByLabelText('Buscar nos cartões')
  await user.type(field, 'a')
  await waitFor(() => expect(answers.a).toBeDefined())
  await user.type(field, 'b')
  await waitFor(() => expect(answers.ab).toBeDefined())
  await act(async () => answers.ab!([card(3, 'recente')]))
  await act(async () => answers.a!([card(2, 'antigo')]))
  expect(screen.getByText('recente')).toBeTruthy()
  expect(screen.queryByText('antigo')).toBeNull()
})

it('busca sem resultado propõe criar o cartão', async () => {
  mockApi({
    listDecks: async () => [deck(1)],
    listTags: async () => ['viagem'],
    listCards: async (_deck, search) => (search ? [] : [card(1, 'a')]),
  })
  renderPage(<DeckPage deckId={1} />)
  await user.selectOptions(await screen.findByLabelText('Filtrar por tag'), 'viagem')
  await user.type(screen.getByLabelText('Buscar nos cartões'), 'umbrella')
  expect(await screen.findByText('Nenhum cartão com "umbrella" na tag viagem')).toBeTruthy()
  expect(api.listCards).toHaveBeenLastCalledWith(1, 'umbrella', 'viagem')
  await user.click(screen.getByRole('button', { name: 'Criar cartão com "umbrella"' }))
  expect(await destination()).toEqual({ name: 'card-new', deckId: 1, front: 'umbrella' })
})

it('mostra listas grandes aos poucos', async () => {
  const cards = Array.from({ length: 250 }, (_, i) => card(i, `frase ${i}`))
  mockApi({ listDecks: async () => [deck(1, { cardCount: 250 })], listCards: async () => cards })
  renderPage(<DeckPage deckId={1} />)
  await screen.findByText('frase 0')
  expect(screen.getAllByRole('listitem')).toHaveLength(100)
  // O observador nasce num efeito, logo depois de a lista aparecer.
  await waitFor(() => expect(intersect).toBeDefined())
  act(() => intersect!())
  expect(screen.getAllByRole('listitem')).toHaveLength(200)
})

it('só mostra áudio com a voz do baralho instalada', async () => {
  mockApi({ listDecks: async () => [deck(1)], listCards: async () => [card(1, 'a')] })
  const { unmount } = renderPage(<DeckPage deckId={1} />)
  expect(await screen.findByRole('button', { name: 'Ouvir' })).toBeTruthy()
  unmount()
  mockApi({
    listDecks: async () => [deck(1, { kind: 'general', locale: null, voiceId: null })],
    listCards: async () => [card(1, 'a')],
  })
  renderPage(<DeckPage deckId={1} />)
  await screen.findByText('novo')
  expect(screen.queryByRole('button', { name: 'Ouvir' })).toBeNull()
})

it('exclui só depois de confirmar', async () => {
  const deleteCard = vi.fn(async () => {})
  mockApi({ listDecks: async () => [deck(1)], listCards: async () => [card(5, 'adeus')], deleteCard })
  renderPage(<DeckPage deckId={1} />)
  await user.click(await screen.findByRole('button', { name: 'Excluir cartão' }))
  expect(screen.getByText('"adeus"')).toBeTruthy()
  expect(deleteCard).not.toHaveBeenCalled()
  await user.click(screen.getAllByRole('button', { name: 'Excluir cartão' }).at(-1)!)
  await waitFor(() => expect(deleteCard).toHaveBeenCalledWith(5))
  await waitFor(() => expect(screen.queryByText('Excluir este cartão?')).toBeNull())
})

it('com a voz do baralho só em outro computador, usa a instalada do mesmo sotaque', async () => {
  mockApi({
    listDecks: async () => [deck(1, { voiceId: 'system:Zira' })],
    listCards: async () => [card(1, 'Hi')],
    listVoices: async () => [
      {
        id: 'us',
        name: 'Kristin',
        locale: 'en-US',
        label: 'Estados Unidos',
        license: 'CC0',
        sizeBytes: 1,
        files: [],
        installed: true,
      },
    ],
  })
  renderPage(<DeckPage deckId={1} />)
  expect(await screen.findByText(/voz Kristin/)).toBeTruthy()
  expect(await screen.findByRole('button', { name: /^Ouvir/ })).toBeTruthy()
})
