import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi } from 'vitest'
import { api, AppError, type Card, type Deck, type Mode, type ReviewInput, type StudyItem, type Voice } from '../../api'
import { RouterProvider } from '../../app/router'
import { SettingsProvider } from '../../app/settings'
import { ToastProvider } from '../../app/toast'
import type { Settings } from '../../domain/settings'
import { stopSpeech } from '../../services/speech'
import { forgetVoiceDownload } from '../../services/voiceDownloads'
import StudyPage from './StudyPage'

const deck = (change: Partial<Deck> = {}) =>
  ({ id: 1, name: 'Inglês', kind: 'language', locale: 'en-US', voiceId: 'us', autoplay: false, ...change }) as Deck
const voice = (id: string, locale: string, installed = true) =>
  ({ id, locale, installed, sizeBytes: 63_000_000 }) as Voice
const item = (id: number, mode: Mode = 'read', card: Partial<Card> = {}): StudyItem => ({
  card: {
    id,
    deckId: 1,
    front: `phrase ${id}`,
    back: `tradução ${id}`,
    example: '',
    exampleTranslation: '',
    notes: '',
    tags: [],
    nextDue: null,
    createdAt: 0,
    ...card,
  },
  mode,
  schedule: null,
})

let saved: ReviewInput[]
beforeEach(() => {
  saved = []
  vi.spyOn(api, 'listVoices').mockResolvedValue([voice('us', 'en-US')])
  vi.spyOn(api, 'synthesize').mockReturnValue(new Promise(() => {}))
  vi.spyOn(api, 'recordReview').mockImplementation(async (r) => void saved.push(r))
  vi.spyOn(api, 'reviewLog').mockImplementation(async () => saved)
})
afterEach(() => {
  act(stopSpeech)
  forgetVoiceDownload('us')
  vi.restoreAllMocks()
})

type Setup = { items: StudyItem[]; decks?: Deck[]; settings?: Partial<Settings>; later?: StudyItem[] }
/** `later` é o que as consultas depois da primeira devolvem: amanhã e "Aprender mais". */
async function open({ items, decks = [deck()], settings, later = [] }: Setup) {
  vi.spyOn(api, 'listDecks').mockResolvedValue(decks)
  vi.spyOn(api, 'studyQueue').mockResolvedValue(later).mockResolvedValueOnce(items)
  render(
    <ToastProvider>
      <SettingsProvider initial={{ sounds: false, ...settings }}>
        <RouterProvider initial={{ name: 'study' }}>
          <StudyPage />
        </RouterProvider>
      </SettingsProvider>
    </ToastProvider>,
  )
  await screen.findByRole('heading', { level: 1 })
  await act(async () => {}) // o título aparece antes de os atalhos e as vozes estarem prontos
}
const heading = () => screen.getByRole('heading', { level: 1 }).textContent
const user = userEvent.setup()
const press = (keys: string) => user.keyboard(keys)
const spoken = () => vi.mocked(api.synthesize).mock.calls

const otherAccent = () =>
  vi.mocked(api.listVoices).mockResolvedValue([voice('uk', 'en-GB'), voice('us', 'en-US', false)])

const tomorrow = (): StudyItem => {
  const due = Date.now() + 86_400_000
  return { ...item(9), schedule: { due, state: 2 } as StudyItem['schedule'] }
}

describe('teclado', () => {
  it('nota só vale depois da resposta, e o previsto é o gravado', async () => {
    await open({ items: [item(1), item(2)] })
    await press('3')
    expect(saved).toHaveLength(0)
    await press(' ')
    expect(heading()).toBe('tradução 1')
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }))
    const shown = Number(/(\d+) dias/.exec(screen.getByRole('button', { name: /Fácil/ }).textContent!)![1])
    await press('4')
    expect(heading()).toBe('phrase 2')
    expect(saved[0]).toMatchObject({ cardId: 1, mode: 'read', rating: 4, before: null })
    expect(saved[0]!.after.scheduledDays).toBe(shown)
    expect(saved[0]!.after.due - saved[0]!.reviewedAt).toBe(shown * 86_400_000)
  })

  it('tecla presa não avalia o próximo cartão', async () => {
    await open({ items: [item(1), item(2)] })
    fireEvent.keyDown(document.body, { key: 'Enter' })
    fireEvent.keyDown(document.body, { key: 'Enter', repeat: true })
    expect(heading()).toBe('tradução 1')
    await act(async () => void fireEvent.keyDown(document.body, { key: '4' }))
    fireEvent.keyDown(document.body, { key: '4', repeat: true })
    fireEvent.keyDown(document.body, { key: ' ', repeat: true })
    expect(heading()).toBe('phrase 2')
    expect(saved).toHaveLength(1)
  })

  it('Espaço num botão focado só aciona o botão', async () => {
    await open({ items: [item(1)] })
    screen.getByRole('button', { name: 'Ouvir' }).focus()
    await press(' ')
    expect(spoken()).toEqual([['us', 'phrase 1', false]])
    expect(heading()).toBe('phrase 1')
  })

  it('clicar em Ouvir não tira do Espaço a ação de mostrar a resposta', async () => {
    await open({ items: [item(1)] })
    await user.click(screen.getByRole('button', { name: 'Ouvir' }))
    await press(' ')
    expect(spoken()).toHaveLength(1)
    expect(heading()).toBe('tradução 1')
  })

  it('R ouve, D e Shift+R falam devagar, com Ctrl não', async () => {
    await open({ items: [item(1)] })
    await press('r')
    await press('d')
    expect(spoken().map((c) => c[2])).toEqual([false, true])
    fireEvent.keyDown(document.body, { key: 'd', ctrlKey: true })
    fireEvent.keyDown(document.body, { key: '3', altKey: true })
    expect(spoken()).toHaveLength(2)
    act(stopSpeech)
    await press('{Shift>}R{/Shift}')
    expect(spoken().at(-1)![2]).toBe(true)
  })

  it('Esc confirma só se algo já foi avaliado, e a janela bloqueia os atalhos', async () => {
    await open({ items: [item(1), item(2)] })
    await press(' 4')
    await press('{Escape}')
    expect(screen.getByRole('dialog').textContent).toContain('O cartão que você já avaliou está salvo.')
    expect(document.activeElement?.textContent).toBe('Continuar estudando')
    fireEvent.keyDown(document.body, { key: ' ' })
    expect(heading()).toBe('phrase 2')
    await user.click(screen.getByRole('button', { name: 'Continuar estudando' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement?.textContent).toBe('phrase 2')
  })
})

describe('gravação', () => {
  it('falha não avança e permite tentar de novo', async () => {
    await open({ items: [item(1), item(2)] })
    vi.mocked(api.recordReview).mockRejectedValueOnce(new AppError('internal', 'disco cheio'))
    await press(' 2')
    expect(screen.getByRole('alert').textContent).toContain('disco cheio')
    expect(heading()).toBe('tradução 1')
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(saved.map((r) => r.rating)).toEqual([2])
    expect(heading()).toBe('phrase 2')
  })

  it('conflito permite pular o cartão', async () => {
    await open({ items: [item(1), item(2)] })
    vi.mocked(api.recordReview).mockRejectedValue(new AppError('conflict', 'já avaliado'))
    await press(' 4')
    await user.click(screen.getByRole('button', { name: 'Pular cartão' }))
    expect(heading()).toBe('phrase 2')
  })

  it('clique duplo grava uma vez', async () => {
    await open({ items: [item(1), item(2)] })
    let finish!: () => void
    vi.mocked(api.recordReview).mockReturnValue(new Promise((r) => (finish = r)))
    await press(' ')
    await user.dblClick(screen.getByRole('button', { name: /Bom/ }))
    expect(api.recordReview).toHaveBeenCalledTimes(1)
    await act(async () => finish())
    expect(heading()).toBe('phrase 2')
  })
})

describe('modos', () => {
  it('Escuta esconde a frase até a resposta', async () => {
    await open({ items: [item(1, 'listen')] })
    expect(document.body.textContent).not.toContain('phrase 1')
    expect(spoken()).toHaveLength(0)
    await press(' ')
    expect(heading()).toBe('phrase 1')
  })

  it('Produção não entrega o áudio antes da resposta', async () => {
    await open({ items: [item(1, 'produce')], decks: [deck({ autoplay: true })] })
    expect(heading()).toBe('tradução 1')
    expect(document.body.textContent).toContain('Diga em inglês, em voz alta')
    await press('r')
    expect(spoken()).toHaveLength(0)
    await press(' ')
    expect(spoken()).toHaveLength(1)
  })

  it('toca ao abrir só com autoplay', async () => {
    await open({ items: [item(1)], decks: [deck({ autoplay: true })] })
    // O áudio sai num efeito, logo depois de a tela aparecer.
    await waitFor(() => expect(spoken()).toEqual([['us', 'phrase 1', false]]))
  })

  it('Ditado: digita, ouve com Ctrl+R, confere com Enter e sugere a nota', async () => {
    await open({ items: [item(1, 'dictation', { front: 'I read three red books' })] })
    await press('I read 3 red books r')
    const field = screen.getByLabelText<HTMLTextAreaElement>('Sua resposta')
    expect(field.value).toBe('I read 3 red books r')
    expect(spoken()).toHaveLength(0)
    expect(fireEvent.keyDown(field, { key: 'r', ctrlKey: true })).toBe(false)
    expect(spoken()).toHaveLength(1)
    await press('{Enter}')
    expect(heading()).toBe('Sua resposta tem 2 diferenças')
    expect(screen.getByRole('button', { name: /Difícil/ }).className).toContain('suggested')
    expect(saved).toHaveLength(0)
  })

  it('geral não tem áudio; campos vazios somem', async () => {
    const general = deck({ kind: 'general', locale: null, voiceId: null, name: 'História' })
    await open({ items: [item(1, 'read', { notes: 'nota' })], decks: [general] })
    expect(screen.queryByRole('button', { name: 'Ouvir' })).toBeNull()
    expect(document.body.textContent).toContain('História')
    await press(' ')
    expect(screen.queryByRole('button', { name: 'Ouvir' })).toBeNull()
    expect(screen.getByText('Anotações')).toBeTruthy()
    expect(screen.queryByText('Exemplo')).toBeNull()
  })

  it('sem verso, a frase vira a resposta', async () => {
    await open({ items: [item(1, 'read', { back: '' })] })
    await press(' ')
    expect(heading()).toBe('phrase 1')
  })

  it('esconde as dicas de teclado', async () => {
    await open({ items: [item(1)], settings: { showShortcuts: false } })
    expect(screen.queryByText('Tecla R')).toBeNull()
    expect(screen.queryByText('Espaço')).toBeNull()
  })
})

describe('sem áudio', () => {
  it('não usa outro sotaque e deixa estudar sem áudio', async () => {
    otherAccent()
    await open({ items: [item(1)] })
    expect(document.body.textContent).toContain('Falta a voz de inglês dos Estados Unidos.')
    await press('r')
    expect(spoken()).toHaveLength(0)
    await user.click(screen.getByRole('button', { name: 'Estudar sem áudio' }))
    expect(screen.getByRole('button', { name: 'Baixar voz' })).toBeTruthy()
    await press(' ')
    expect(heading()).toBe('tradução 1')
  })

  it('baixa a voz ali mesmo e libera o áudio', async () => {
    otherAccent()
    vi.spyOn(api, 'onVoiceProgress').mockResolvedValue(() => {})
    vi.spyOn(api, 'downloadVoice').mockResolvedValue()
    await open({ items: [item(1)] })
    vi.mocked(api.listVoices).mockResolvedValue([voice('us', 'en-US')])
    await user.click(screen.getByRole('button', { name: 'Baixar voz, 63 MB' }))
    expect(api.downloadVoice).toHaveBeenCalledWith('us')
    expect(await screen.findByRole('button', { name: 'Ouvir' })).toBeTruthy()
  })

  it('Escuta e Ditado sem voz são pulados sem registrar', async () => {
    otherAccent()
    await open({ items: [item(1, 'listen'), item(2, 'dictation'), item(3)] })
    expect(screen.getByRole('button', { name: 'Pular 2 cartões' })).toBeTruthy()
    await press(' ')
    expect(heading()).toBe('phrase 3')
    expect(saved).toHaveLength(0)
  })

  it('áudio que falha mostra o motivo, tenta de novo e pode ser pulado', async () => {
    vi.mocked(api.synthesize).mockRejectedValue(new AppError('internal', 'O motor de voz parou.'))
    await open({ items: [item(1, 'listen'), item(2)] })
    await press('r')
    expect((await screen.findByRole('alert')).textContent).toBe('O motor de voz parou.')
    await user.click(screen.getByRole('button', { name: 'De novo' }))
    expect(spoken()).toHaveLength(2)
    await user.click(await screen.findByRole('button', { name: 'Pular sem avaliar' }))
    expect(heading()).toBe('phrase 2')
    expect(saved).toHaveLength(0)
  })
})

describe('fim da sessão', () => {
  it('meta batida conta só quem volta amanhã', async () => {
    const late = { ...item(8), schedule: { due: 0, state: 2 } as StudyItem['schedule'] }
    await open({ items: [item(1)], settings: { dailyGoal: 1 }, later: [tomorrow(), late, item(7)] })
    await press(' 4')
    expect(await screen.findByText('Meta batida.')).toBeTruthy()
    expect(screen.getByText('Amanhã volta 1 cartão')).toBeTruthy()
    expect(document.querySelectorAll('.confetti span')).toHaveLength(12)
  })

  it('sem confetes com menos animações', async () => {
    await open({ items: [item(1)], settings: { dailyGoal: 1, reduceMotion: true } })
    await press(' 4')
    await screen.findByText('Meta batida.')
    expect(document.querySelector('.confetti')).toBeNull()
  })

  it('falta para a meta: aprende mais sem sair da tela', async () => {
    await open({ items: [item(1)], settings: { dailyGoal: 6 }, later: [item(2), item(3)] })
    await press(' 4')
    expect(await screen.findByText('Sessão concluída')).toBeTruthy()
    expect(document.body.textContent).toContain(
      'Faltam 5 cartões para a meta de hoje. Sua sequência já está garantida.',
    )
    await user.click(screen.getByRole('button', { name: 'Aprender mais 2' }))
    expect(await screen.findByText('phrase 2')).toBeTruthy()
    expect(vi.mocked(api.studyQueue).mock.calls.at(-1)![0]).toEqual({ extraNew: 2 })
  })

  it('sem novos não oferece aprender mais', async () => {
    await open({ items: [item(1)], settings: { dailyGoal: 6 } })
    await press(' 4')
    await screen.findByText('Sessão concluída')
    expect(screen.queryByRole('button', { name: /Aprender mais/ })).toBeNull()
  })

  it('nada para hoje', async () => {
    await open({ items: [], later: [tomorrow(), item(2)] })
    expect(await screen.findByText('Tudo em dia')).toBeTruthy()
    expect(document.body.textContent).toContain('A próxima revisão é amanhã, com 1 cartão.')
    expect(screen.getByRole('button', { name: 'Adiantar cartões novos' })).toBeTruthy()
  })

  it('erro ao abrir permite tentar de novo', async () => {
    vi.mocked(api.listVoices).mockRejectedValueOnce(new AppError('internal', 'falhou'))
    await open({ items: [item(1)], later: [item(1)] })
    expect(screen.getByRole('alert').textContent).toContain('falhou')
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(await screen.findByText('phrase 1')).toBeTruthy()
  })
})
