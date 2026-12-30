import { fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { api, AppError } from '../../api'
import { card, deck, destination, mockApi, renderPage } from '../../app/testing'
import PasteListPage from './PasteListPage'

const user = userEvent.setup()
const accepted = { translationAccepted: true }
const paste = async (text: string) =>
  fireEvent.change(await screen.findByLabelText('Frases, uma por linha'), { target: { value: text } })

it('mostra a prévia e cria só as novas', async () => {
  mockApi({
    listDecks: async () => [deck(1)],
    listCards: async () => [card(1, 'Hello')],
    createCards: async () => ({ created: [2, 3], duplicates: [] }),
  })
  renderPage(<PasteListPage deckId={1} />)
  await paste('How much is it?;Quanto custa?\nI am lost.\nhello\ni am lost.')
  expect(screen.getByText('Quanto custa?')).toBeTruthy()
  expect(screen.getAllByText('Repetida, não será criada')).toHaveLength(2)
  expect(screen.getByText('2 cartões novos, 2 repetidas')).toBeTruthy()
  await user.click(screen.getByRole('button', { name: 'Criar 2 cartões' }))
  expect(await destination()).toEqual({ name: 'deck', deckId: 1 })
  expect(api.createCards).toHaveBeenCalledWith(1, [
    expect.objectContaining({ front: 'How much is it?', back: 'Quanto custa?' }),
    expect.objectContaining({ front: 'I am lost.', back: '' }),
  ])
})

it('para no limite de tradução e mantém o que já foi feito', async () => {
  const translate = vi
    .fn()
    .mockResolvedValueOnce('um')
    .mockRejectedValueOnce(new AppError('too_long', 'x'))
    .mockResolvedValueOnce('três')
    .mockRejectedValueOnce(new AppError('not_found', 'x'))
    .mockRejectedValueOnce(new AppError('quota', 'x'))
  mockApi({ listDecks: async () => [deck(1)], translate })
  renderPage(<PasteListPage deckId={1} />, accepted)
  await paste('one\ntwo\nthree\nfour\nfive\nsix;seis')
  await user.click(screen.getByRole('button', { name: 'Traduzir as que faltam' }))
  expect(await screen.findByText('Limite de tradução de hoje atingido')).toBeTruthy()
  expect(translate.mock.calls.map(([text]) => text)).toEqual(['one', 'two', 'three', 'four', 'five'])
  expect(screen.getByText('um')).toBeTruthy()
  expect(screen.getByText('três')).toBeTruthy()
  await waitFor(() =>
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Criar 6 cartões' }).disabled).toBe(false),
  )
})

it('parar interrompe a sequência', async () => {
  const translate = vi.fn(() => new Promise<string>(() => {}))
  mockApi({ listDecks: async () => [deck(1)], translate })
  renderPage(<PasteListPage deckId={1} />, accepted)
  await paste('one\ntwo')
  await user.click(screen.getByRole('button', { name: 'Traduzir as que faltam' }))
  expect(await screen.findByText('Traduzindo 1 de 2')).toBeTruthy()
  await user.click(screen.getByRole('button', { name: 'Parar' }))
  expect(screen.getByText('2 cartões novos')).toBeTruthy()
  expect(translate).toHaveBeenCalledTimes(1)
})
