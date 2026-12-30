import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AppError, type ReviewLogEntry } from '../../api'
import { destination, mockApi, renderPage } from '../../app/testing'
import StatsPage from './StatsPage'

const day = 86_400_000
const review = (cardId: number, daysAgo: number, rating: 1 | 3 = 3): ReviewLogEntry => ({
  cardId,
  mode: 'read',
  rating,
  reviewedAt: Date.now() - daysAgo * day,
  durationMs: 0,
})
afterEach(() => vi.restoreAllMocks())

describe('estatísticas', () => {
  it('mostra sequência, acertos e o gráfico em texto', async () => {
    mockApi({ reviewLog: async () => [review(1, 1), review(1, 0), review(2, 0, 1)] })
    renderPage(<StatsPage />)
    expect(await screen.findByRole('heading', { name: '2 dias seguidos' })).toBeTruthy()
    expect(screen.getByText('É a sua maior sequência até agora.')).toBeTruthy()
    expect(screen.getByText('1 de 2 cartões')).toBeTruthy()
    expect(screen.getByText('2 de 3 cartões')).toBeTruthy()
    expect(screen.getAllByRole('listitem')).toHaveLength(7)
    expect(screen.getByText('hoje: 2 cartões')).toBeTruthy()
  })

  it('sem estudo recente, não inventa 0%', async () => {
    mockApi({ reviewLog: async () => [review(1, 40)] })
    renderPage(<StatsPage />)
    expect(await screen.findByText('Sua maior sequência foi de 1 dia.')).toBeTruthy()
    expect(screen.getByText('Nenhum cartão em 30 dias')).toBeTruthy()
    expect(screen.queryByText(/%/)).toBeNull()
  })

  it('sem revisões, leva aos baralhos', async () => {
    mockApi({})
    renderPage(<StatsPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Ir para os baralhos' }))
    expect(await destination()).toEqual({ name: 'home' })
  })

  it('se a leitura falha, permite tentar de novo', async () => {
    const reviewLog = vi.fn().mockRejectedValueOnce(new AppError('internal', 'Banco ocupado.'))
    mockApi({ reviewLog: reviewLog.mockResolvedValue([review(1, 0)]) })
    renderPage(<StatsPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Tentar de novo' }))
    expect(await screen.findByRole('heading', { name: '1 dia seguido' })).toBeTruthy()
  })
})
