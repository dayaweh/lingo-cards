import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { Check, X } from 'lucide-react'
import { IconButton, LinkButton, Notice } from '../ui'

export type Toast = { title: string; text?: string; bad?: boolean; action?: { label: string; run: () => void } }
const ToastContext = createContext<((toast: Toast) => void) | null>(null)

/** Aviso passageiro no rodapé. Some em 6 segundos, ou em 3 se for só o título; erros ficam até serem fechados. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null)
  const show = useCallback((t: Toast) => setToast(t), [])
  useEffect(() => {
    if (!toast || toast.bad) return
    const timer = setTimeout(() => setToast(null), toast.text || toast.action ? 6000 : 3000)
    return () => clearTimeout(timer)
  }, [toast])
  return (
    <ToastContext value={show}>
      {children}
      {toast && (
        <Notice
          className="toast"
          title={toast.title}
          bad={toast.bad}
          icon={toast.bad ? undefined : Check}
          action={
            <>
              {toast.action && (
                <LinkButton
                  onClick={() => {
                    toast.action!.run()
                    setToast(null)
                  }}
                >
                  {toast.action.label}
                </LinkButton>
              )}
              <IconButton icon={X} label="Fechar aviso" onClick={() => setToast(null)} />
            </>
          }
        >
          {toast.text}
        </Notice>
      )}
    </ToastContext>
  )
}

export function useToast() {
  const show = useContext(ToastContext)
  if (!show) throw new Error('useToast precisa de ToastProvider')
  return show
}
