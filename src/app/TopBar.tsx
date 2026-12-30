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

/** Menu do topo. Dentro de `.on-stage` fica branco sobre o azul. */
export function TopBar() {
  const { route, go } = useRouter()
  return (
    <header className="topbar">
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
