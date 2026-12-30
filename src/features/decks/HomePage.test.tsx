import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { api } from '../../api'
import HomePage from './HomePage'
import { deck, destination, mockApi, renderPage } from '../../app/testing'

const user = userEvent.setup()

it('primeiro uso leva ao baralho do idioma', async () => {
  mockApi({ listDecks: async () => [] })
  renderPage(<HomePage />)
  await user.click(await screen.findByRole('button', { name: 'Espanhol' }))
  expect(await destination()).toEqual({ name: 'deck-new', kind: 'language', locale: 'es-ES' })
})

it('avisa quando o exemplo não pode ser criado', async () => {
  mockApi({ listDecks: async () => [] })
  renderPage(<HomePage />)
  await user.click(await screen.findByRole('button', { name: /Abrir o exemplo/ }))
  expect(await screen.findByText('O exemplo não foi criado')).toBeTruthy()
})

it('mostra a contagem de cada baralho e o menu de modos', async () => {
  mockApi({
    listDecks: async () => [deck(1), deck(2, { name: 'Em dia' })],
    studyCounts: async (_, mode) =>
      [
        { deckId: 1, mode: 'read' as const, count: 5 },
        { deckId: 1, mode: 'listen' as const, count: 2 },
      ].filter((c) => !mode || c.mode === mode),
  })
  renderPage(<HomePage />)
  expect(await screen.findByText('7 para hoje')).toBeTruthy()
  expect(screen.getByRole('heading', { name: 'Faltam 20 cartões' })).toBeTruthy()
  const toggle = screen.getByRole('button', { name: 'Escolher um modo' })
  await user.click(toggle)
  expect(screen.getByRole<HTMLButtonElement>('button', { name: /Ditado.*nada hoje/ }).disabled).toBe(true)
  await user.keyboard('{Escape}')
  expect(screen.queryByText('Ditado')).toBeNull()
  expect(document.activeElement).toBe(toggle)
  await user.click(toggle)
  await user.click(screen.getByRole('button', { name: /Escuta.*2 hoje/ }))
  expect(await destination()).toEqual({ name: 'study', mode: 'listen' })
})

it('mostra os baralhos mesmo se a contagem falhar', async () => {
  mockApi({ listDecks: async () => [deck(1)], studyCounts: () => Promise.reject(new Error('x')) })
  renderPage(<HomePage />)
  expect(await screen.findByRole('button', { name: /Baralho 1/ })).toBeTruthy()
  expect(await screen.findByRole('button', { name: 'Estudar agora' })).toBeTruthy()
})

it('adianta cartões novos quando não há nada para hoje', async () => {
  mockApi({ listDecks: async () => [deck(1)], studyQueue: async () => [{}] as never })
  renderPage(<HomePage />)
  expect(await screen.findByRole('heading', { name: 'Tudo em dia' })).toBeTruthy()
  await user.click(screen.getByRole('button', { name: 'Adiantar cartões novos' }))
  expect(await destination()).toEqual({ name: 'study', extraNew: 10 })
})

it('oferece tentar de novo se os baralhos não puderem ser lidos', async () => {
  mockApi({
    listDecks: vi
      .fn()
      .mockRejectedValueOnce(new Error('sem banco'))
      .mockResolvedValue([deck(1)]),
  })
  renderPage(<HomePage />)
  await user.click(await screen.findByRole('button', { name: 'Tentar de novo' }))
  expect(await screen.findByRole('button', { name: /Baralho 1/ })).toBeTruthy()
  expect(api.listDecks).toHaveBeenCalledTimes(2)
})

it('atualiza ao voltar para a janela', async () => {
  let count = 0
  mockApi({
    listDecks: async () => [deck(1)],
    studyCounts: async () => (count ? [{ deckId: 1, mode: 'read' as const, count }] : []),
  })
  renderPage(<HomePage />)
  await screen.findByRole('heading', { level: 1 })
  expect(screen.queryByText('3 para hoje')).toBeNull()
  count = 3
  window.dispatchEvent(new Event('focus'))
  expect(await screen.findByText('3 para hoje')).toBeTruthy()
})
