import { screen, within, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { api, AppError } from '../../api'
import { card, deck, destination, mockApi, renderPage } from '../../app/testing'
import ImportCsvPage from './ImportCsvPage'

const user = userEvent.setup()
const open = (content: string, commands: Partial<typeof api> = {}) => {
  mockApi({
    listDecks: async () => [deck(1)],
    listCards: async () => [card(1, 'Nice to meet you.')],
    pickCsv: async () => ({ name: 'frases.csv', content }),
    createCards: async (_id, cards) => ({ created: cards.map((_, i) => i + 2), duplicates: [] }),
    ...commands,
  })
  renderPage(<ImportCsvPage deckId={1} />)
}
const rows = () =>
  within(screen.getByRole('table'))
    .getAllByRole('row')
    .slice(1)
    .map((r) => [...r.querySelectorAll('td')].map((c) => c.textContent))

it('mostra o resultado de cada linha e só grava ao confirmar', async () => {
  open(
    'frase;tradução;tema\nWhere is it?;Onde fica?;viagem\n;Quero um táxi.\nnice to  MEET you.;Prazer\nwhere is it?;x\n"I;y',
  )
  expect(await screen.findByText('1 pronto, 2 com erro, 2 repetidos')).toBeTruthy()
  expect(rows()).toEqual([
    ['2', 'Where is it?', 'Onde fica?', 'Será criado'],
    ['3', '', 'Quero um táxi.', 'Falta a frente'],
    ['4', 'nice to  MEET you.', 'Prazer', 'Já existe no baralho'],
    ['5', 'where is it?', 'x', 'Repetido no arquivo'],
    ['6', '"I', 'y', 'Aspas sem fechar'],
  ])
  await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Coluna da frente')))
  expect(api.createCards).not.toHaveBeenCalled()
  await user.click(screen.getByRole('button', { name: 'Importar 1 cartão' }))
  expect(await destination()).toEqual({ name: 'deck', deckId: 1 })
  expect(api.createCards).toHaveBeenCalledWith(1, [
    expect.objectContaining({ front: 'Where is it?', back: 'Onde fica?', tags: ['viagem'] }),
  ])
})

it('trocar a coluna refaz a prévia', async () => {
  open('Oi;Hi\nTchau;Bye')
  await user.selectOptions(await screen.findByLabelText('Coluna da frente'), 'Coluna B')
  await user.selectOptions(screen.getByLabelText('Coluna do verso'), 'Coluna A')
  expect(rows()[0]).toEqual(['1', 'Hi', 'Oi', 'Será criado'])
  expect(screen.queryByLabelText('Notas')).toBeNull()
})

it('mostra notas e tradução do exemplo quando o arquivo tem', async () => {
  open('frente;verso;notas\na;b;c')
  expect((await screen.findByLabelText<HTMLSelectElement>('Notas')).value).toBe('2')
})

it('num arquivo grande, dá para ver só as linhas que não entram', async () => {
  open(Array.from({ length: 300 }, (_, i) => (i === 250 ? ';sem frente' : `f${i};v`)).join('\n'))
  await screen.findByText('299 prontos, 1 com erro')
  expect(rows()).toHaveLength(100)
  await user.click(screen.getByRole('button', { name: 'Ver só as que não entram' }))
  expect(rows()).toEqual([['251', '', 'sem frente', 'Falta a frente']])
})

it('cancelar a janela de escolha volta', async () => {
  open('', { pickCsv: async () => null })
  expect(await destination()).toEqual({ name: 'home' })
})

it('arquivo vazio ou ilegível oferece escolher outro', async () => {
  const pickCsv = vi
    .fn<typeof api.pickCsv>()
    .mockRejectedValueOnce(new AppError('corrupt', 'O texto não pôde ser lido.'))
    .mockResolvedValueOnce({ name: 'vazio.csv', content: '\n' })
    .mockResolvedValueOnce({ name: 'bom.csv', content: 'a;b' })
  open('', { pickCsv })
  expect(await screen.findByText('O texto não pôde ser lido.')).toBeTruthy()
  await user.click(screen.getByRole('button', { name: 'Escolher outro' }))
  expect(await screen.findByText('Não há cartões neste arquivo')).toBeTruthy()
  await user.click(screen.getByRole('button', { name: 'Escolher outro' }))
  expect(await screen.findByRole('button', { name: 'Importar 1 cartão' })).toBeTruthy()
})

it('falha ao gravar mantém a prévia', async () => {
  open('a;b', { createCards: async () => Promise.reject(new AppError('internal', 'Disco cheio.')) })
  await user.click(await screen.findByRole('button', { name: 'Importar 1 cartão' }))
  expect(await screen.findByText('Disco cheio.')).toBeTruthy()
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Importar 1 cartão' }).disabled).toBe(false)
})
