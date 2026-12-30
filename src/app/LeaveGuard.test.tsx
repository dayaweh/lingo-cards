import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { useLeaveGuard } from './LeaveGuard'
import { RouterProvider, useRouter } from './router'

function Form() {
  const { route, go } = useRouter()
  const [dirty, setDirty] = useState(false)
  const { leaveDialog } = useLeaveGuard(dirty, 'Texto perdido.')
  return (
    <>
      <output>{route.name}</output>
      <button onClick={() => setDirty(true)}>mudar</button>
      <button onClick={() => go({ name: 'stats' })}>menu</button>
      {leaveDialog}
    </>
  )
}

const route = () => screen.getByRole('status').textContent

it('segura a saída pelo menu só quando há mudanças', async () => {
  const user = userEvent.setup()
  render(
    <RouterProvider initial={{ name: 'card-new', deckId: 1 }}>
      <Form />
    </RouterProvider>,
  )
  await user.click(screen.getByText('mudar'))
  await user.click(screen.getByText('menu'))
  expect(route()).toBe('card-new')
  expect(document.activeElement?.textContent).toBe('Continuar editando')
  await user.keyboard('{Enter}')
  expect(screen.queryByRole('dialog')).toBeNull()
  await user.click(screen.getByText('menu'))
  await user.click(screen.getByRole('button', { name: 'Sair sem salvar' }))
  expect(route()).toBe('stats')
})
