import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { api, AppError } from '../../api'
import DeckFormPage from './DeckFormPage'
import { deck, destination, mockApi, renderPage, voice } from '../../app/testing'

const user = userEvent.setup()
const voices = [voice('en_US-kristin-medium', 'en-US'), voice('es_MX-ald-medium', 'es-MX', false)]

it('cria com a voz não instalada e baixa sem travar', async () => {
  const downloadVoice = vi.fn(() => Promise.reject(new AppError('internal', 'O arquivo chegou com defeito.')))
  mockApi({ listVoices: async () => voices, createDeck: async (input) => deck(7, input), downloadVoice })
  renderPage(<DeckFormPage />)
  await user.click(await screen.findByRole('button', { name: 'Criar baralho' }))
  expect(screen.getByText('Dê um nome ao baralho.')).toBeTruthy()
  expect(api.createDeck).not.toHaveBeenCalled()

  expect(screen.getByRole('button', { name: 'Ouvir a voz' })).toBeTruthy()
  await user.type(screen.getByLabelText('Nome'), 'Viagem')
  await user.selectOptions(screen.getByLabelText('Idioma e sotaque'), 'Espanhol, México')
  expect(screen.getByText('Será baixada ao criar o baralho, 63 MB.')).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Ouvir a voz' })).toBeNull()
  await user.click(screen.getByRole('button', { name: 'Criar baralho' }))

  expect(await destination()).toEqual({ name: 'deck', deckId: 7 })
  expect(api.createDeck).toHaveBeenCalledWith(
    expect.objectContaining({
      name: 'Viagem',
      locale: 'es-MX',
      voiceId: 'es_MX-ald-medium',
      coverWord: '¡hola!',
      modes: ['read'],
    }),
  )
  await user.click(await screen.findByRole('button', { name: 'Baixar de novo' }))
  expect(downloadVoice).toHaveBeenCalledTimes(2)
})

it('baralho geral não leva idioma nem voz, e a capa escolhida fica', async () => {
  mockApi({ listVoices: async () => voices, createDeck: async (input) => deck(7, input) })
  renderPage(<DeckFormPage kind="general" />)
  await user.type(await screen.findByLabelText('Nome'), 'História')
  expect(screen.queryByLabelText('Voz')).toBeNull()
  await user.clear(screen.getByLabelText('Palavra da capa'))
  await user.type(screen.getByLabelText('Palavra da capa'), '1808')
  await user.click(screen.getByLabelText('Coral'))
  await user.click(screen.getByRole('button', { name: 'Criar baralho' }))
  await waitFor(() =>
    expect(api.createDeck).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'general', locale: null, voiceId: null, coverWord: '1808', coverColor: 'coral' }),
    ),
  )
})

it('edita sem deixar mudar o tipo nem ficar sem modos', async () => {
  mockApi({ listDecks: async () => [deck(1)], updateDeck: async (id, input) => deck(id, input) })
  renderPage(<DeckFormPage deckId={1} />)
  const save = await screen.findByRole('button', { name: 'Salvar' })
  expect(screen.queryByRole('radiogroup', { name: 'Tipo de baralho' })).toBeNull()
  await user.click(screen.getByRole('switch', { name: 'Ler e repetir' }))
  await user.click(screen.getByRole('switch', { name: 'Escuta' }))
  await user.click(save)
  expect(screen.getByRole('alert').textContent).toBe('Ligue pelo menos um modo de estudo.')
  expect(api.updateDeck).not.toHaveBeenCalled()
  await user.click(screen.getByRole('switch', { name: 'Ditado' }))
  await user.click(save)
  await waitFor(() => expect(api.updateDeck).toHaveBeenCalledWith(1, expect.objectContaining({ modes: ['dictation'] })))
})

it('excluir diz quantos cartões serão perdidos', async () => {
  mockApi({ listDecks: async () => [deck(1, { cardCount: 84 })], deleteDeck: vi.fn(async () => {}) })
  renderPage(<DeckFormPage deckId={1} />)
  await user.click(await screen.findByRole('button', { name: 'Excluir baralho' }))
  expect(screen.getByText(/^84 cartões e o histórico de estudo serão apagados/)).toBeTruthy()
  expect(api.deleteDeck).not.toHaveBeenCalled()
  await user.click(screen.getAllByRole('button', { name: 'Excluir baralho' }).at(-1)!)
  await waitFor(() => expect(api.deleteDeck).toHaveBeenCalledWith(1))
})

it('baralho geral que vira de idioma ganha a voz sugerida', async () => {
  const general = deck(1, { kind: 'general', locale: null, voiceId: null, cardCount: 0 })
  mockApi({
    listDecks: async () => [general],
    listVoices: async () => voices,
    updateDeck: async (id, input) => deck(id, input),
  })
  renderPage(<DeckFormPage deckId={1} />)
  await user.click(await screen.findByRole('radio', { name: /Idioma/ }))
  await user.click(screen.getByRole('button', { name: 'Salvar' }))
  await waitFor(() =>
    expect(api.updateDeck).toHaveBeenCalledWith(
      1,
      expect.objectContaining({ kind: 'language', locale: 'en-US', voiceId: 'en_US-kristin-medium' }),
    ),
  )
})

it('pergunta antes de perder um baralho preenchido, e só nesse caso', async () => {
  mockApi({ listVoices: async () => voices })
  renderPage(<DeckFormPage />)
  await user.type(await screen.findByLabelText('Nome'), 'Viagem')
  await user.click(screen.getByRole('button', { name: 'Cancelar' }))
  expect(screen.getByText('O que você mudou neste baralho será perdido.')).toBeTruthy()
  await user.click(screen.getByRole('button', { name: 'Continuar editando' }))
  await user.clear(screen.getByLabelText('Nome'))
  await user.click(screen.getByRole('button', { name: 'Cancelar' }))
  expect(await destination()).toEqual({ name: 'home' })
})
