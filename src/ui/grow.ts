import { useLayoutEffect, useRef } from 'react'

/**
 * O campo cresce com o texto. Onde o CSS `field-sizing` não existe (o motor do Mac e o do Linux),
 * a altura é medida a cada mudança de `value`.
 */
export function useGrow(value: unknown, on = true) {
  const ref = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => {
    const field = ref.current
    if (!on || !field || globalThis.CSS?.supports('field-sizing', 'content')) return
    field.style.height = 'auto'
    field.style.height = `${field.scrollHeight + field.offsetHeight - field.clientHeight}px`
    // `value` não é lido aqui, mas é ele que muda a altura.
    // oxlint-disable-next-line react/exhaustive-effect-dependencies
  }, [value, on])
  return ref
}
