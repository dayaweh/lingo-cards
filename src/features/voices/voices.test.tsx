import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi } from 'vitest'
import { api, AppError, type Deck, type Voice, type VoiceProgress } from '../../api'
import { RouterProvider, useRouter, type Route } from '../../app/router'
import { SettingsProvider } from '../../app/settings'
import { ToastProvider } from '../../app/toast'
import AddLanguagePage from './AddLanguagePage'
import { cancelVoiceDownload, downloadVoice, forgetVoiceDownload } from '../../services/voiceDownloads'
import VoicesPage from './VoicesPage'

const voice = (id: string, label: string, installed = false, license = 'CC0'): Voice => ({
  id,
  name: id.split('-')[1]!,
  locale: id.split('-')[0]!.replace('_', '-'),
  label,
  license,
  sizeBytes: 63_000_000,
  installed,
})
const windows: Voice = {
  ...voice('pt_BR-Maria-x', 'Brasil', true, 'Do sistema'),
  id: 'system:maria',
  sizeBytes: 0,
}
const kristin = voice('en_US-Kristin-medium', 'Estados Unidos', true)
const joe = voice('en_US-Joe-medium', 'Estados Unidos')
const catalog = [
  kristin,
  joe,
  voice('en_GB-Cori-medium', 'Reino Unido'),
  voice('sv_SE-Nst-medium', 'Suécia', false, 'Ver licença'),
  voice('nl_NL-Pim-medium', 'Países Baixos'),
  voice('nl_BE-Rdh-medium', 'Bélgica'),
  voice('kk_KZ-Raya-x_low', 'Cazaquistão', true),
  windows,
]

let installed: Set<string>
let chosen: Record<string, string>
let emit: (p: VoiceProgress) => void
/** Termina o download em andamento, com ou sem erro. */
let finish: Record<string, (error?: AppError) => void>

// A escuta do progresso é feita uma vez por módulo, então a simulação vale para o arquivo inteiro.
vi.spyOn(api, 'onVoiceProgress').mockImplementation(async (handler) => {
  emit = handler
  return () => {}
})

beforeEach(() => {
  installed = new Set(catalog.filter((v) => v.installed).map((v) => v.id))
  finish = {}
  chosen = {}
  vi.spyOn(api, 'getSettings').mockImplementation(async () => ({ defaultVoices: { ...chosen } }))
  vi.spyOn(api, 'setDefaultVoice').mockImplementation(async (locale, id) => {
    if (id) chosen[locale] = id
    else delete chosen[locale]
    return id ? 2 : 0
  })
  vi.spyOn(api, 'listVoices').mockImplementation(async () =>
    catalog.map((v) => ({ ...v, installed: installed.has(v.id) })),
  )
  vi.spyOn(api, 'listDecks').mockRejectedValue(new AppError('internal', 'sem baralhos'))
  vi.spyOn(api, 'deleteVoice').mockImplementation(async (id) => void installed.delete(id))
  vi.spyOn(api, 'downloadVoice').mockImplementation(
    (id) =>
      new Promise((resolve, reject) => {
        finish[id] = (error) => {
          if (error) return reject(error)
          installed.add(id)
          resolve()
        }
      }),
  )
  vi.spyOn(api, 'cancelDownload').mockImplementation(async (id) => finish[id]?.(new AppError('cancelled', '')))
})
afterEach(() => {
  for (const v of catalog) forgetVoiceDownload(v.id)
})

function Pages() {
  const { route } = useRouter()
  if (route.name === 'voices') return <VoicesPage key={route.language} language={route.language} />
  if (route.name === 'voices-add') return <AddLanguagePage />
  return <p>outra tela</p>
}
const open = (route: Route) =>
  render(
    <ToastProvider>
      <SettingsProvider>
        <RouterProvider initial={route}>
          <Pages />
        </RouterProvider>
      </SettingsProvider>
    </ToastProvider>,
  )
const row = (name: string) => screen.getByText(name).closest('li')!

describe('Vozes', () => {
  it('mostra os idiomas fixos, os instalados e o total, mesmo sem conseguir ler os baralhos', async () => {
    open({ name: 'voices' })
    await screen.findByText(/3 instaladas, 126 MB/)
    const names = within(screen.getByRole('navigation', { name: 'Idiomas' })).getAllByRole('button')
    expect(names.map((b) => b.textContent)).toEqual([
      'Inglês1 instalada',
      'Espanhol',
      'Francês',
      'Cazaque1 instalada',
      'Português1 instalada',
      'Mais idiomas',
    ])
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      'Estados Unidos',
      'Reino Unido',
    ])
  })

  it('abre no idioma pedido e inclui os idiomas dos baralhos', async () => {
    vi.mocked(api.listDecks).mockResolvedValue([{ locale: 'nl-NL' }, { locale: null }] as Deck[])
    open({ name: 'voices', language: 'sv' })
    await screen.findByText('Nst')
    expect(screen.getByRole('button', { name: 'Sueco' }).getAttribute('aria-current')).toBe('true')
    await screen.findByRole('button', { name: 'Holandês' })
    const license = screen.getByRole('link', { name: 'Ver licença da voz Nst' })
    expect(license.getAttribute('href')).toMatch('/sv/sv_SE/Nst/medium/MODEL_CARD')
  })

  it('só toca vozes instaladas, com a frase do idioma', async () => {
    const synthesize = vi.spyOn(api, 'synthesize').mockRejectedValue(new AppError('internal', 'motor falhou'))
    open({ name: 'voices' })
    await screen.findByText('Joe')
    expect(screen.getByRole('button', { name: 'Ouvir Joe' })).toHaveProperty('disabled', true)
    await userEvent.click(screen.getByRole('button', { name: 'Ouvir Kristin' }))
    expect(synthesize).toHaveBeenCalledWith(kristin.id, 'Hello, how are you today?', false)
    expect(within(row('Kristin')).getByRole('alert').textContent).toBe('motor falhou')
  })

  it('pede a frase nos idiomas sem amostra', async () => {
    const synthesize = vi.spyOn(api, 'synthesize').mockRejectedValue(new AppError('internal', ''))
    open({ name: 'voices', language: 'kk-KZ' })
    const listen = await screen.findByRole('button', { name: 'Ouvir Raya' })
    expect(listen).toHaveProperty('disabled', true)
    await userEvent.type(screen.getByLabelText('Frase para ouvir'), 'Сәлем')
    await userEvent.click(listen)
    expect(synthesize).toHaveBeenCalledWith('kk_KZ-Raya-x_low', 'Сәлем', false)
  })

  it('a voz do Windows não pode ser apagada', async () => {
    open({ name: 'voices', language: 'pt' })
    await screen.findByText('Voz do sistema')
    expect(within(row('Maria')).queryByRole('button', { name: /Apagar/ })).toBeNull()
  })

  it('o progresso continua certo ao sair e voltar, e o foco segue o teclado', async () => {
    const first = open({ name: 'voices' })
    await userEvent.click(await screen.findByRole('button', { name: 'Baixar Joe, 63 MB' }))
    act(() => emit({ voiceId: joe.id, received: 20e6, total: 63e6 }))
    expect(row('Joe').textContent).toContain('20 de 63 MB')
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Cancelar o download de Joe')
    first.unmount()
    act(() => emit({ voiceId: joe.id, received: 40e6, total: 63e6 }))

    open({ name: 'voices' })
    await screen.findByText('40 de 63 MB')
    expect(screen.getByRole('progressbar')).toHaveProperty('value', 40e6)
    await act(async () => finish[joe.id]!())
    expect(row('Joe').textContent).toContain('Instalada')
    expect(screen.getByText(/4 instaladas, 189 MB/)).toBeTruthy()
    act(() => emit({ voiceId: joe.id, received: 63e6, total: 63e6 }))
    expect(screen.queryByRole('progressbar')).toBeNull()
  })

  it('cancelar volta ao botão de baixar, sem aviso', async () => {
    open({ name: 'voices' })
    await userEvent.click(await screen.findByRole('button', { name: 'Baixar Joe, 63 MB' }))
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar o download de Joe' }))
    expect(api.cancelDownload).toHaveBeenCalledWith(joe.id)
    await screen.findByRole('button', { name: 'Baixar Joe, 63 MB' })
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('avisa sobre download com defeito e baixa de novo', async () => {
    open({ name: 'voices' })
    await userEvent.click(await screen.findByRole('button', { name: 'Baixar Joe, 63 MB' }))
    await act(async () => finish[joe.id]!(new AppError('corrupt', 'O arquivo chegou com defeito e foi descartado.')))
    expect(screen.getByRole('alert').textContent).toContain('A voz não foi baixada por completo')
    await userEvent.click(screen.getByRole('button', { name: 'Baixar Joe de novo' }))
    expect(screen.queryByRole('alert')).toBeNull()
    expect(api.downloadVoice).toHaveBeenCalledTimes(2)
    await act(async () => finish[joe.id]!())
  })

  it('mostra um só aviso sem internet, que some na próxima tentativa', async () => {
    open({ name: 'voices' })
    for (const name of ['Joe', 'Cori']) {
      await userEvent.click(await screen.findByRole('button', { name: `Baixar ${name}, 63 MB` }))
    }
    await act(async () => {
      for (const end of Object.values(finish)) end(new AppError('offline', ''))
    })
    expect(screen.getAllByText('Sem internet')).toHaveLength(1)
    await userEvent.click(screen.getByRole('button', { name: 'Baixar Joe, 63 MB' }))
    expect(screen.queryByText('Sem internet')).toBeNull()
    await act(async () => finish[joe.id]!())
  })

  it('confirma antes de apagar e avisa quais baralhos usam a voz', async () => {
    vi.mocked(api.listDecks).mockResolvedValue([
      { name: 'Viagem', voiceId: kristin.id, locale: 'en-US' },
      { name: 'Outro', voiceId: joe.id, locale: 'en-US' },
    ] as Deck[])
    open({ name: 'voices' })
    await userEvent.click(await screen.findByRole('button', { name: 'Apagar Kristin' }))
    const dialog = screen.getByRole('dialog', { name: 'Apagar a voz Kristin?' })
    await waitFor(() => expect(dialog.textContent).toContain('O baralho "Viagem" usa esta voz'))
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }))
    expect(api.deleteVoice).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Apagar Kristin' }))
    await userEvent.click(screen.getByRole('button', { name: 'Apagar voz' }))
    const again = await screen.findByRole('button', { name: 'Baixar Kristin, 63 MB' })
    await waitFor(() => expect(document.activeElement).toBe(again))
  })

  it('oferece tentar de novo se a lista falhar', async () => {
    vi.mocked(api.listVoices).mockRejectedValueOnce(new AppError('internal', 'pasta bloqueada'))
    open({ name: 'voices' })
    await screen.findByText('pasta bloqueada')
    await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    await screen.findByText('Kristin')
    expect(screen.queryByText('pasta bloqueada')).toBeNull()
  })
})

it('dois pedidos da mesma voz viram um download só', async () => {
  const both = [downloadVoice(joe), downloadVoice(joe)]
  await waitFor(() => expect(finish[joe.id]).toBeDefined())
  forgetVoiceDownload(joe.id) // em andamento: não tem efeito
  finish[joe.id]!()
  expect(await Promise.all(both)).toEqual([true, true])
  expect(api.downloadVoice).toHaveBeenCalledTimes(1)

  const cancelled = downloadVoice(joe)
  await waitFor(() => expect(api.downloadVoice).toHaveBeenCalledTimes(2))
  await cancelVoiceDownload(joe.id)
  expect(await cancelled).toBe(false)
})

describe('Adicionar idioma', () => {
  it('busca por idioma ou país sem ligar para acentos e abre as vozes', async () => {
    open({ name: 'voices-add' })
    await screen.findByText('Bélgica, Países Baixos')
    const search = screen.getByRole('searchbox', { name: 'Buscar idioma ou país' })
    expect(document.activeElement).toBe(search)
    await userEvent.type(search, 'BELGICA')
    expect(screen.getAllByRole('listitem').map((l) => l.querySelector('strong')!.textContent)).toEqual(['Holandês'])
    await userEvent.clear(search)
    await userEvent.type(search, 'portugues')
    expect(screen.getAllByRole('listitem')).toHaveLength(1)
    await userEvent.clear(search)
    await userEvent.type(search, 'klingon')
    expect(screen.getByText('Nenhum idioma ou país com esse nome.')).toBeTruthy()
    expect(screen.getByText(/Japonês e chinês/)).toBeTruthy()
    await userEvent.clear(search)
    await userEvent.type(search, 'suecia')
    await userEvent.click(screen.getByRole('button', { name: 'Ver vozes: Sueco' }))
    await screen.findByText('Nst')
  })
})

const badge = (name: string) => within(row(name)).queryByText('Padrão')

describe('Voz padrão', () => {
  it('o botão direito define a voz, e o aviso diz quantos baralhos mudaram', async () => {
    installed.add(joe.id)
    open({ name: 'voices' })
    await screen.findByText('Joe')
    expect(badge('Joe')).toBeNull()
    await userEvent.pointer({ keys: '[MouseRight]', target: row('Joe') })
    await userEvent.click(screen.getByRole('menuitem', { name: 'Usar como padrão' }))
    expect(await screen.findByText('Joe agora é a voz de Inglês, Estados Unidos')).toBeTruthy()
    expect(screen.getByText(/2 baralhos atualizados/)).toBeTruthy()
    expect(api.setDefaultVoice).toHaveBeenCalledWith('en-US', joe.id)
    expect(badge('Joe')).toBeTruthy()
    expect(badge('Kristin')).toBeNull()
  })

  it('espera a voz baixar, e uma falha não muda nada', async () => {
    open({ name: 'voices' })
    await screen.findByText('Joe')
    const choose = async () => {
      await userEvent.click(screen.getByRole('button', { name: 'Mais opções de Joe' }))
      await userEvent.click(screen.getByRole('menuitem', { name: 'Usar como padrão' }))
      await waitFor(() => expect(finish[joe.id]).toBeDefined())
    }
    await choose()
    await act(async () => finish[joe.id]!(new AppError('internal', 'caiu')))
    expect(api.setDefaultVoice).not.toHaveBeenCalled()
    delete finish[joe.id]
    await choose()
    await act(async () => finish[joe.id]!())
    await waitFor(() => expect(badge('Joe')).toBeTruthy())
  })

  it('vale a última escolha, mesmo se a voz anterior terminar de baixar depois', async () => {
    open({ name: 'voices' })
    await screen.findByText('Joe')
    for (const name of ['Joe', 'Kristin']) {
      await userEvent.click(screen.getByRole('button', { name: `Mais opções de ${name}` }))
      await userEvent.click(screen.getByRole('menuitem', { name: 'Usar como padrão' }))
    }
    await waitFor(() => expect(api.setDefaultVoice).toHaveBeenCalledTimes(1))
    await act(async () => finish[joe.id]!())
    expect(vi.mocked(api.setDefaultVoice).mock.calls).toEqual([['en-US', kristin.id]])
  })

  it('o menu funciona pelo teclado e devolve o foco', async () => {
    open({ name: 'voices' })
    await screen.findByText('Kristin')
    const more = screen.getByRole('button', { name: 'Mais opções de Kristin' })
    more.focus()
    await userEvent.keyboard('{Enter}')
    const items = screen.getAllByRole('menuitem')
    expect(items.map((i) => i.textContent)).toEqual(['Usar como padrão', 'Ouvir', 'Apagar'])
    expect(document.activeElement).toBe(items[0])
    await userEvent.keyboard('{ArrowUp}')
    expect(document.activeElement).toBe(items[2])
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).toBeNull()
    expect(document.activeElement).toBe(more)
  })

  it('apagar a voz padrão volta à sugestão do app', async () => {
    installed.add(joe.id)
    chosen['en-US'] = joe.id
    open({ name: 'voices' })
    await waitFor(() => expect(badge('Joe')).toBeTruthy())
    await userEvent.click(screen.getByRole('button', { name: 'Apagar Joe' }))
    await userEvent.click(screen.getByRole('button', { name: 'Apagar voz' }))
    await waitFor(() => expect(api.setDefaultVoice).toHaveBeenCalledWith('en-US', null))
    await waitFor(() => expect(badge('Joe')).toBeNull())
  })
})
