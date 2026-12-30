import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { api, AppError } from '../../api'
import { destination, mockApi, renderPage } from '../../app/testing'
import SettingsPage from './SettingsPage'

vi.mock('@tauri-apps/api/app', () => ({ getVersion: async () => '1.2.3' }))

beforeEach(() => mockApi({ translationUsage: async () => ({ used: 640, limit: 5000 }) }))
afterEach(() => vi.restoreAllMocks())

const saved = () => vi.mocked(api.saveSettings).mock.lastCall?.[0]

test('troca de aba pelo teclado e marca a atual', async () => {
  const user = userEvent.setup()
  renderPage(<SettingsPage />)
  const tabs = within(screen.getByRole('navigation', { name: 'Seções dos ajustes' }))
  expect(tabs.getByRole('button', { name: 'Estudo' }).getAttribute('aria-current')).toBe('true')
  const look = tabs.getByRole('button', { name: 'Aparência e sons' })
  look.focus()
  await user.keyboard('{Enter}')
  expect(look.getAttribute('aria-current')).toBe('true')
  expect(document.activeElement).toBe(look)
  expect(within(screen.getByRole('region', { name: 'Aparência e sons' })).getByText('Tema')).toBeTruthy()
})

test('cada ajuste de estudo é salvo na hora, sem perder os outros', async () => {
  const user = userEvent.setup()
  renderPage(<SettingsPage />, { dailyGoal: 12 })
  const goal = screen.getByRole<HTMLSelectElement>('combobox', { name: 'Meta diária' })
  expect(goal.selectedOptions[0]!.text).toBe('12 cartões')
  await user.selectOptions(goal, '30 cartões')
  expect(saved()).toMatchObject({ dailyGoal: 30 })
  await user.selectOptions(screen.getByRole('combobox', { name: 'Novo dia começa às' }), '0h')
  await user.selectOptions(screen.getByRole('combobox', { name: 'Memória desejada' }), '95%')
  await user.click(screen.getByRole('switch', { name: 'Mostrar atalhos na tela' }))
  expect(saved()).toMatchObject({ dailyGoal: 30, dayStartHour: 0, retention: 0.95, showShortcuts: false })
})

test('tema, sons, comemoração e animações', async () => {
  const user = userEvent.setup()
  renderPage(<SettingsPage tab="look" />)
  await user.click(screen.getByRole('radio', { name: 'Escuro' }))
  expect(document.documentElement.dataset.theme).toBe('dark')
  for (const name of ['Sons do app', 'Comemoração', 'Menos animações'])
    await user.click(screen.getByRole('switch', { name }))
  expect(saved()).toMatchObject({ theme: 'dark', sounds: false, celebrate: false, reduceMotion: true })
})

test('mostra o uso do dia e deixa desfazer o aviso da tradução', async () => {
  const user = userEvent.setup()
  renderPage(<SettingsPage tab="translation" />, { translationAccepted: true })
  expect(await screen.findByText('640 de 5.000')).toBeTruthy()
  await user.click(screen.getByRole('switch', { name: 'Enviar frases ao MyMemory' }))
  expect(saved()).toMatchObject({ translationAccepted: false })
})

test('sem o uso do dia, o resto da aba continua', async () => {
  mockApi({ translationUsage: () => Promise.reject(new AppError('internal', 'Erro no banco de dados.')) })
  renderPage(<SettingsPage tab="translation" />)
  expect(await screen.findByText('Indisponível')).toBeTruthy()
  expect(screen.getByText('Erro no banco de dados.')).toBeTruthy()
  expect(screen.getByText('Português do Brasil')).toBeTruthy()
})

test('sobre: versão, links para o navegador e licenças das vozes', async () => {
  const user = userEvent.setup()
  renderPage(<SettingsPage tab="about" />)
  await waitFor(() => expect(screen.getByText('Versão 1.2.3')).toBeTruthy())
  for (const link of screen.getAllByRole<HTMLAnchorElement>('link')) {
    expect(link.href).toMatch(/^https:/)
    expect(link.target).toBe('_blank')
  }
  await user.click(screen.getByRole('button', { name: 'Ver licenças' }))
  expect(await destination()).toEqual({ name: 'voices' })
})
