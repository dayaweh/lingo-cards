import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { useLeaveGuard } from './LeaveGuard'
import { RouterProvider, useRouter, type Route } from './router'
import { TopBar } from './TopBar'

const user = userEvent.setup()
const targets: Record<string, Route> = {
  baralho: { name: 'deck', deckId: 1 },
  estudo: { name: 'study', deckId: 1 },
  cartão: { name: 'card-edit', deckId: 1, cardId: 9 },
  colar: { name: 'paste', deckId: 1 },
}

function Page() {
  const { route, go, replace, forget } = useRouter()
  const [dirty, setDirty] = useState(false)
  const { leaveDialog } = useLeaveGuard(dirty, 'Texto perdido.')
  return (
    <>
      <TopBar />
      <output>{JSON.stringify(route)}</output>
      {Object.entries(targets).map(([name, to]) => (
        <button key={name} onClick={() => go(to)}>
          {name}
        </button>
      ))}
      <button onClick={() => setDirty(true)}>mudar</button>
      <button onClick={() => replace(targets.baralho!)}>salvar lista</button>
      <button onClick={() => forget((r) => 'cardId' in r && r.cardId === 9)}>excluir cartão</button>
      <button onClick={() => forget((r) => 'deckId' in r && r.deckId === 1, { name: 'home' })}>excluir baralho</button>
      <button onClick={() => forget(() => true)}>restaurar</button>
      {leaveDialog}
    </>
  )
}
const open = () =>
  render(
    <RouterProvider>
      <Page />
    </RouterProvider>,
  )
const click = (...names: string[]) =>
  names.reduce(async (before, name) => {
    await before
    await user.click(screen.getByRole('button', { name }))
  }, Promise.resolve())
const route = () => (JSON.parse(screen.getByRole('status').textContent!) as Route).name
const arrow = () => screen.queryByRole('button', { name: 'Voltar' })

it('volta página por página, inclusive a partir do início', async () => {
  open()
  expect(arrow()).toBeNull()
  await click('baralho', 'Vozes', 'Vozes', 'Baralhos')
  await click('Voltar')
  expect(route()).toBe('voices')
  await click('Voltar')
  expect(route()).toBe('deck')
  await click('Voltar')
  expect(route()).toBe('home')
  expect(arrow()).toBeNull()
})

it('teclado e botão lateral do mouse também voltam', async () => {
  open()
  await click('Vozes', 'Ajustes')
  fireEvent.keyDown(document.body, { key: 'ArrowLeft' })
  expect(route()).toBe('settings')
  fireEvent.keyDown(document.body, { key: 'ArrowLeft', altKey: true })
  expect(route()).toBe('voices')
  fireEvent.mouseUp(document.body, { button: 3 })
  expect(route()).toBe('home')
})

it('pergunta antes de perder texto e não volta duas vezes', async () => {
  open()
  await click('Vozes', 'cartão', 'mudar', 'Voltar')
  expect(route()).toBe('card-edit')
  fireEvent.keyDown(document.body, { key: 'ArrowLeft', altKey: true })
  expect(screen.getAllByRole('dialog')).toHaveLength(1)
  await click('Sair sem salvar')
  expect(route()).toBe('voices')
})

it('nunca volta a uma sessão de estudo', async () => {
  open()
  await click('baralho', 'estudo', 'Baralhos', 'Voltar')
  expect(route()).toBe('deck')
})

it('salvar uma lista não deixa o mesmo baralho duas vezes', async () => {
  open()
  await click('baralho', 'colar', 'salvar lista', 'Voltar')
  expect(route()).toBe('home')
})

it('esquece o que foi excluído ou trocado por um backup', async () => {
  open()
  await click('baralho', 'cartão', 'Vozes', 'baralho', 'cartão', 'excluir cartão')
  expect(route()).toBe('deck')
  await click('Voltar', 'Voltar')
  expect(route()).toBe('deck')
  await click('Ajustes', 'baralho', 'excluir baralho')
  expect(route()).toBe('home')
  await click('Voltar')
  expect(route()).toBe('settings')
  await click('Vozes', 'restaurar')
  expect(route()).toBe('home')
  expect(arrow()).toBeNull()
})
