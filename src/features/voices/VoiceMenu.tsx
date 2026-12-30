import { useEffect, useLayoutEffect, useRef } from 'react'
import type { LucideIcon } from 'lucide-react'

export type MenuItem = { label: string; icon: LucideIcon; run: () => void; danger?: boolean }
export type MenuPlace = { x: number; y: number }

/** Menu do botão direito. Fecha ao escolher, clicar fora, rolar ou apertar Esc, e devolve o foco a quem o abriu. */
export function VoiceMenu({
  label,
  place,
  items,
  onClose,
}: {
  label: string
  place: MenuPlace
  items: MenuItem[]
  onClose: () => void
}) {
  const menu = useRef<HTMLDivElement>(null)
  const close = useRef(onClose)
  useEffect(() => {
    close.current = onClose
  })

  // Perto da borda, o menu abre para dentro da janela.
  useLayoutEffect(() => {
    const el = menu.current!
    const { width, height } = el.getBoundingClientRect()
    el.style.left = `${Math.max(8, Math.min(place.x, window.innerWidth - width - 8))}px`
    el.style.top = `${Math.max(8, place.y + height + 8 > window.innerHeight ? place.y - height : place.y)}px`
  }, [place])

  useEffect(() => {
    const opener = document.activeElement
    menu.current!.querySelector('button')?.focus()
    const outside = (e: Event) => {
      if (!(e.target instanceof Node && menu.current?.contains(e.target))) close.current()
    }
    const leave = () => close.current()
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('scroll', leave, true)
    window.addEventListener('blur', leave)
    window.addEventListener('resize', leave)
    return () => {
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('scroll', leave, true)
      window.removeEventListener('blur', leave)
      window.removeEventListener('resize', leave)
      // Clicar em outro campo já moveu o foco; aí ele fica onde a pessoa clicou.
      if (document.activeElement === document.body && opener instanceof HTMLElement) opener.focus()
    }
  }, [])

  return (
    <div
      ref={menu}
      className="voice-menu"
      role="menu"
      aria-label={label}
      tabIndex={-1}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        if (e.key === 'Escape' || e.key === 'Tab') {
          e.preventDefault()
          onClose()
          return
        }
        const all = [...menu.current!.querySelectorAll('button')]
        const at = all.indexOf(document.activeElement as HTMLButtonElement)
        const next = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: -1 }[e.key]
        if (next === undefined) return
        e.preventDefault()
        all.at(next % all.length)?.focus()
      }}
    >
      {items.map(({ label: text, icon: Icon, run, danger }) => (
        <button
          key={text}
          type="button"
          role="menuitem"
          tabIndex={-1}
          className={danger ? 'danger' : undefined}
          onClick={() => {
            onClose()
            run()
          }}
        >
          <Icon size={20} aria-hidden />
          {text}
        </button>
      ))}
    </div>
  )
}
