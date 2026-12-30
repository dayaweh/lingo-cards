import { useEffect, useState } from 'react'
import { Button, Dialog, LinkButton } from '../ui'
import { useRouter } from './router'

/** Pergunta antes de sair pelo menu quando há texto não salvo. Para o próprio Cancelar, use `askToLeave`. */
export function useLeaveGuard(dirty: boolean, text: string) {
  const { guardRef, back } = useRouter()
  const [leave, setLeave] = useState<(() => void) | null>(null)

  useEffect(() => {
    guardRef.current = dirty ? (proceed) => setLeave(() => proceed) : null
    return () => {
      guardRef.current = null
    }
  }, [guardRef, dirty])

  return {
    askToLeave: () => (dirty ? setLeave(() => back) : back()),
    leaveDialog: leave && (
      <Dialog
        title="Sair sem salvar?"
        onClose={() => setLeave(null)}
        actions={
          <>
            <LinkButton onClick={leave}>Sair sem salvar</LinkButton>
            <Button size="sm" onClick={() => setLeave(null)}>
              Continuar editando
            </Button>
          </>
        }
      >
        <p className="muted">{text}</p>
      </Dialog>
    ),
  }
}
