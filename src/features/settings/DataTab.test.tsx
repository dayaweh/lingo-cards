import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { api, AppError } from '../../api'
import { card, deck, destination, mockApi, renderPage } from '../../app/testing'
import { DataTab } from './DataTab'

const user = userEvent.setup()
const open = (commands: Partial<typeof api> = {}) => {
  mockApi({
    listDecks: async () => [deck(1), deck(2), deck(3, { cardCount: 0 })],
    audioCacheSize: async () => 38_000_000,
    getSettings: vi.fn(async () => ({ dailyGoal: 7 })),
    ...commands,
  })
  renderPage(<DataTab />)
}
const click = async (name: string) => user.click(await screen.findByRole('button', { name }))
const info = { token: 't', savedAt: new Date(2026, 11, 28, 12).getTime(), decks: 4, cards: 191 }

it('salva o backup e diz onde ficou', async () => {
  open({ createBackup: async () => 'C:\\Users\\x\\Documents\\lingo-cards-2026-12-30.db' })
  await click('Salvar cópia')
  expect(await screen.findByText('Backup salvo')).toBeTruthy()
  expect(screen.getByText('Documentos, lingo-cards-2026-12-30.db')).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Abrir pasta' })).toBeTruthy()
})

it('restaura só depois de confirmar, relê os ajustes e volta ao início', async () => {
  const restoreBackup = vi.fn(async () => {})
  open({ pickBackup: async () => info, restoreBackup })
  await click('Escolher arquivo')
  expect(await screen.findByText(/De 28\/12\/2026, com 4 baralhos e 191 cartões\./)).toBeTruthy()
  expect(restoreBackup).not.toHaveBeenCalled()
  await click('Restaurar')
  expect(await destination()).toEqual({ name: 'home' })
  expect(restoreBackup).toHaveBeenCalledWith('t')
  expect(api.getSettings).toHaveBeenCalledTimes(1)
})

it('cancelar a confirmação ou a janela não muda nada', async () => {
  const restoreBackup = vi.fn(async () => {})
  open({ pickBackup: vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(info), restoreBackup })
  await click('Escolher arquivo')
  expect(screen.queryByText('Restaurar este backup?')).toBeNull()
  await click('Escolher arquivo')
  // Um Enter apressado não pode trocar os dados.
  expect((await screen.findByText('Cancelar')).matches(':focus')).toBe(true)
  await click('Cancelar')
  expect(screen.queryByText('Restaurar este backup?')).toBeNull()
  expect(restoreBackup).not.toHaveBeenCalled()
})

it('explica por que o arquivo foi recusado', async () => {
  open({
    pickBackup: vi
      .fn()
      .mockRejectedValueOnce(new AppError('corrupt', 'Este arquivo não é um backup do Lingo Cards.'))
      .mockRejectedValueOnce(new AppError('invalid', 'Ele é de uma versão mais nova do Lingo Cards. Atualize o app.')),
  })
  await click('Escolher arquivo')
  expect(await screen.findByText('Este arquivo não é um backup do Lingo Cards')).toBeTruthy()
  expect(screen.getByText('Nada foi alterado.')).toBeTruthy()
  await click('Escolher outro')
  expect(await screen.findByText(/versão mais nova do Lingo Cards\. Atualize o app\. Nada foi alterado\./)).toBeTruthy()
})

it('avisa quando a restauração falha', async () => {
  open({
    pickBackup: async () => info,
    restoreBackup: async () => Promise.reject(new AppError('internal', 'Disco cheio.')),
  })
  await click('Escolher arquivo')
  await click('Restaurar')
  expect(await screen.findByText('Disco cheio. Seus dados continuam como estavam.')).toBeTruthy()
  expect(api.getSettings).not.toHaveBeenCalled()
})

it('exporta o baralho escolhido, do mais antigo ao mais novo', async () => {
  const saveCsv = vi.fn(async () => 'C:\\x\\b.csv')
  open({ listCards: async () => [card(2, 'dois'), card(1, 'um')], saveCsv })
  await click('Exportar CSV')
  expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Baralho 1', 'Baralho 2'])
  await user.selectOptions(screen.getByLabelText('Baralho'), 'Baralho 2')
  await click('Exportar')
  expect(await screen.findByText('2 cartões exportados')).toBeTruthy()
  expect(api.listCards).toHaveBeenCalledWith(2)
  expect(saveCsv).toHaveBeenCalledWith('Baralho 2.csv', expect.stringMatching(/\r\num;.*\r\ndois;/))
})

it('com um baralho só, exporta direto', async () => {
  const saveCsv = vi.fn(async () => null)
  open({ listDecks: async () => [deck(1)], listCards: async () => [card(1, 'um')], saveCsv })
  await waitFor(() =>
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Exportar CSV' }).disabled).toBe(false),
  )
  await click('Exportar CSV')
  await waitFor(() => expect(saveCsv).toHaveBeenCalled())
  expect(screen.queryByText(/exportado/)).toBeNull()
})

it('limpa os áudios guardados', async () => {
  const audioCacheSize = vi.fn().mockResolvedValueOnce(38_000_000).mockResolvedValue(0)
  open({ audioCacheSize, clearAudioCache: async () => {} })
  expect(await screen.findByText('38 MB de no máximo 200 MB')).toBeTruthy()
  await click('Limpar')
  expect(await screen.findByText('0 MB de no máximo 200 MB')).toBeTruthy()
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Limpar' }).disabled).toBe(true)
})
