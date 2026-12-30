import { useEffect, useRef } from 'react'
import { hasCtrl, isMac } from '../../app/platform'
import type { Rating } from '../../api'

/** `main` é a ação do rodapé: mostrar a resposta, conferir, concluir. */
export type Action = 'main' | 'listen' | 'slow' | 'exit' | Rating

/** O que a tecla pede. Notas são ignoradas por quem chama enquanto não há resposta na tela. */
export function actionFor(e: KeyboardEvent): Action | null {
  if (e.isComposing || e.altKey || (e.metaKey && !isMac)) return null
  const key = e.key.toLowerCase()
  if (key === 'r' && hasCtrl(e)) return e.shiftKey ? 'slow' : 'listen'
  if (hasCtrl(e)) return null
  if (key === 'escape') return 'exit'

  const target = e.target instanceof Element ? e.target : null
  if (target?.closest('input, textarea, select, [contenteditable]')) return key === 'enter' ? 'main' : null
  if (key === ' ' || key === 'enter') {
    // Num botão focado, a tecla já aciona o próprio botão.
    return target?.closest('button, a') ? null : 'main'
  }
  if (key === 'r') return e.shiftKey ? 'slow' : 'listen'
  if (key === 'd') return 'slow'
  if (/^[1-4]$/.test(key)) return Number(key) as Rating
  return null
}

export function useShortcuts(onAction: (action: Action) => void) {
  const latest = useRef(onAction)
  useEffect(() => {
    latest.current = onAction
  })
  useEffect(() => {
    /** Tecla que já agiu e continua presa: não avalia o cartão seguinte nem escreve no campo dele. */
    let held: string | null = null
    const down = (e: KeyboardEvent) => {
      if (document.querySelector('dialog[open]')) return
      const activates = e.key === 'Enter' || e.key === ' '
      const onButton = e.target instanceof Element && !!e.target.closest('button, a')
      if (e.repeat) {
        if (e.key === held || (activates && onButton) || actionFor(e) !== null) e.preventDefault()
        return
      }
      held = null
      const action = actionFor(e)
      if (action === null) {
        if (activates && onButton) held = e.key
        return
      }
      e.preventDefault()
      held = e.key
      latest.current(action)
    }
    const up = () => {
      held = null
    }
    document.addEventListener('keydown', down)
    document.addEventListener('keyup', up)
    return () => {
      document.removeEventListener('keydown', down)
      document.removeEventListener('keyup', up)
    }
  }, [])
}
