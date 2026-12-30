import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { api, AppError } from '../../api'
import { card, deck, destination, mockApi, renderPage, voice } from '../../app/testing'
import { downloadVoice, forgetVoiceDownload } from '../../services/voiceDownloads'
import CardFormPage from './CardFormPage'

const user = userEvent.setup()
const accepted = { translationAccepted: true }
const input = (label: RegExp | string) => screen.getByLabelText<HTMLInputElement>(label)
const listDecks = async () => [deck(1)]

function later<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((r) => (resolve = r))
  return { promise, resolve }
}

it('Ctrl+Enter salva e volta o foco para uma frente vazia', async () => {
  mockApi({ listDecks, createCards: async () => ({ created: [1], duplicates: [] }) })
  renderPage(<CardFormPage deckId={1} />)
  await user.type(await screen.findByLabelText('Frente, em inglês'), 'Hi')
  await user.type(input('Tags'), 'conversa, viagem')
  await user.keyboard('{Control>}{Enter}{/Control}')
  await waitFor(() => expect(input(/^Frente/).value).toBe(''))
  expect(document.activeElement).toBe(input(/^Frente/))
  expect(screen.getByText(/Cartão salvo/)).toBeTruthy()
  expect(api.createCards).toHaveBeenCalledWith(1, [
    expect.objectContaining({ front: 'Hi', tags: ['conversa', ' viagem'] }),
  ])
})

it('mantém o que foi digitado se a frente já existe', async () => {
  mockApi({ listDecks, createCards: async () => ({ created: [], duplicates: [0] }) })
  renderPage(<CardFormPage deckId={1} front="Hi" />)
  await user.click(await screen.findByRole('button', { name: 'Salvar e criar outro' }))
  expect(await screen.findByText('Já existe um cartão com esta frente no baralho.')).toBeTruthy()
  expect(input(/^Frente/).value).toBe('Hi')
})

it('avisa antes de perder alterações', async () => {
  mockApi({ listDecks, getCard: async () => card(3, 'Hi') })
  renderPage(<CardFormPage deckId={1} cardId={3} />)
  await user.type(await screen.findByLabelText(/^Verso/), 'Oi')
  await user.click(screen.getByRole('button', { name: 'Cancelar' }))
  expect(screen.getByText('Sair sem salvar?')).toBeTruthy()
  await user.click(screen.getByRole('button', { name: 'Continuar editando' }))
  expect(input(/^Verso/).value).toBe('Oi')
})

it('pede o aceite na primeira tradução e traduz também o exemplo', async () => {
  const translate = vi.fn(async (text: string) => `pt: ${text}`)
  mockApi({ listDecks, translate })
  renderPage(<CardFormPage deckId={1} front="Hi" />)
  await user.type(await screen.findByLabelText('Exemplo de uso'), 'Hi there')
  await user.click(screen.getByRole('button', { name: 'Traduzir' }))
  expect(translate).not.toHaveBeenCalled()
  await user.click(screen.getByRole('button', { name: 'Entendi, traduzir' }))
  await waitFor(() => expect(input('Tradução do exemplo').value).toBe('pt: Hi there'))
  expect(input(/^Verso/).value).toBe('pt: Hi')
  expect(api.saveSettings).toHaveBeenCalledWith(expect.objectContaining(accepted))
  expect(translate).toHaveBeenCalledWith('Hi', 'en-US')
})

it('descarta a tradução se a frente mudou', async () => {
  const answer = later<string>()
  mockApi({ listDecks, translate: () => answer.promise })
  renderPage(<CardFormPage deckId={1} front="Hi" />, accepted)
  await user.click(await screen.findByRole('button', { name: 'Traduzir' }))
  await user.type(input(/^Frente/), ' there')
  await act(async () => answer.resolve('Oi'))
  expect(input(/^Verso/).value).toBe('')
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Traduzir' }).disabled).toBe(false)
})

it('não sobrescreve o que foi digitado durante a tradução, só com Refazer', async () => {
  const answer = later<string>()
  const translate = vi.fn().mockReturnValueOnce(answer.promise).mockResolvedValue('Olá')
  mockApi({ listDecks, translate })
  renderPage(<CardFormPage deckId={1} front="Hi" />, accepted)
  await user.click(await screen.findByRole('button', { name: 'Traduzir' }))
  await user.type(input(/^Verso/), 'E aí')
  await act(async () => answer.resolve('Oi'))
  expect(input(/^Verso/).value).toBe('E aí')
  await user.click(screen.getByRole('button', { name: 'Refazer' }))
  await waitFor(() => expect(input(/^Verso/).value).toBe('Olá'))
})

it.each([
  ['offline', 'Sem internet'],
  ['quota', 'Limite de tradução de hoje atingido'],
  ['too_long', 'Frase longa demais para traduzir'],
] as const)('explica o erro %s', async (code, title) => {
  mockApi({ listDecks, translate: () => Promise.reject(new AppError(code, 'x')) })
  renderPage(<CardFormPage deckId={1} front="Hi" />, accepted)
  await user.click(await screen.findByRole('button', { name: 'Traduzir' }))
  expect(await screen.findByText(title)).toBeTruthy()
})

it('baralho geral não tem áudio nem tradução', async () => {
  mockApi({ listDecks: async () => [deck(1, { kind: 'general', locale: null, voiceId: null })] })
  renderPage(<CardFormPage deckId={1} front="1808" />)
  await screen.findByLabelText('Frente')
  for (const name of ['Traduzir', 'Ouvir']) expect(screen.queryByRole('button', { name })).toBeNull()
  expect(screen.queryByLabelText('Tradução do exemplo')).toBeNull()
})

it('excluir volta ao baralho', async () => {
  mockApi({ listDecks, getCard: async () => card(3, 'Hi'), deleteCard: vi.fn(async () => {}) })
  renderPage(<CardFormPage deckId={1} cardId={3} />, {}, { name: 'card-edit', deckId: 1, cardId: 3 })
  await user.click(await screen.findByRole('button', { name: 'Excluir cartão' }))
  await user.click(screen.getAllByRole('button', { name: 'Excluir cartão' }).at(-1)!)
  expect(await destination()).toEqual({ name: 'home' })
  expect(api.deleteCard).toHaveBeenCalledWith(3)
})

it('editar mantém as quebras de linha', async () => {
  mockApi({
    listDecks,
    getCard: async () => card(3, 'run', { back: 'correr\ngerir' }),
    updateCard: async () => card(3, 'run'),
  })
  renderPage(<CardFormPage deckId={1} cardId={3} />)
  await user.type(await screen.findByLabelText(/^Verso/), '!')
  await user.click(screen.getByRole('button', { name: 'Salvar' }))
  await waitFor(() =>
    expect(api.updateCard).toHaveBeenCalledWith(3, expect.objectContaining({ back: 'correr\ngerir!' })),
  )
})

const speak = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Ouvir' })

it('libera o áudio quando a voz termina de baixar com a tela aberta', async () => {
  const kristin = voice('en_US-kristin-medium', 'en-US', false)
  mockApi({ listDecks, listVoices: async () => [kristin], downloadVoice: async () => {} })
  renderPage(<CardFormPage deckId={1} front="Hi" />)
  await screen.findByLabelText(/^Frente/)
  expect(speak().disabled).toBe(true)
  await act(() => downloadVoice(kristin))
  expect(speak().disabled).toBe(false)
  act(() => forgetVoiceDownload(kristin.id))
})
