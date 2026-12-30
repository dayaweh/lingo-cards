import { useEffect } from 'react'
import { ArrowLeft } from 'lucide-react'
import { IconButton } from '../ui'
import { isMac } from './platform'
import { useRouter, type Route } from './router'

const items: { label: string; route: Route; names: Route['name'][] }[] = [
  {
    label: 'Baralhos',
    route: { name: 'home' },
    names: ['home', 'deck', 'deck-new', 'deck-edit', 'card-new', 'card-edit', 'paste', 'import'],
  },
  { label: 'Estatísticas', route: { name: 'stats' }, names: ['stats'] },
  { label: 'Vozes', route: { name: 'voices' }, names: ['voices', 'voices-add'] },
  { label: 'Ajustes', route: { name: 'settings' }, names: ['settings'] },
]

/** Alt + seta (⌘ + [ no Mac) e o botão lateral do mouse. Só valem onde a seta aparece. */
function useBackShortcuts(enabled: boolean, previous: () => void) {
  useEffect(() => {
    if (!enabled) return
    const act = (e: Event) => {
      e.preventDefault()
      if (!document.querySelector('dialog[open]')) previous()
    }
    const key = (e: KeyboardEvent) => {
      const pressed = isMac ? e.metaKey && e.key === '[' : e.altKey && !e.ctrlKey && e.key === 'ArrowLeft'
      if (pressed && !e.repeat) act(e)
    }
    const mouse = (e: MouseEvent) => {
      if (e.button === 3) act(e)
    }
    document.addEventListener('keydown', key)
    document.addEventListener('mouseup', mouse)
    return () => {
      document.removeEventListener('keydown', key)
      document.removeEventListener('mouseup', mouse)
    }
  }, [enabled, previous])
}

/** Menu do topo. Dentro de `.on-stage` fica branco sobre o azul. */
export function TopBar() {
  const { route, go, previous, canGoBack } = useRouter()
  useBackShortcuts(canGoBack, previous)
  return (
    <header className="topbar">
      {canGoBack && (
        <IconButton
          icon={ArrowLeft}
          label="Voltar"
          title={isMac ? 'Voltar (⌘ + [)' : 'Voltar (Alt + ←)'}
          className="go-back"
          onClick={previous}
        />
      )}
      <span className="brand">Lingo Cards</span>
      <nav aria-label="Principal">
        {items.map((item) => (
          <button
            key={item.label}
            type="button"
            aria-current={item.names.includes(route.name) ? 'page' : undefined}
            onClick={() => go(item.route)}
          >
            {item.label}
          </button>
        ))}
      </nav>
    </header>
  )
}
