import { useState } from 'react'
import { api, toAppError, type AppError, type Card } from '../../api'
import { Button, Dialog, LinkButton } from '../../ui'

export function DeleteCard({ card, onClose, onDeleted }: { card: Card; onClose: () => void; onDeleted: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<AppError>()
  async function remove() {
    setBusy(true)
    try {
      await api.deleteCard(card.id)
      onDeleted()
    } catch (e) {
      setError(toAppError(e))
      setBusy(false)
    }
  }
  return (
    <Dialog
      title="Excluir este cartão?"
      onClose={onClose}
      actions={
        <>
          <LinkButton onClick={onClose}>Cancelar</LinkButton>
          <Button kind="danger" size="sm" disabled={busy} onClick={remove}>
            Excluir cartão
          </Button>
        </>
      }
    >
      <p className="muted">"{card.front}"</p>
      {error && <p role="alert">{error.message}</p>}
    </Dialog>
  )
}
