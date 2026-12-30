import { Component, lazy, Suspense, type ReactNode } from 'react'
import { useReminderSync } from '../services/reminders'
import { Button } from '../ui'
import { RouterProvider, useRouter, type Route } from './router'
import { SettingsProvider, useSettings } from './settings'
import { ToastProvider } from './toast'

const HomePage = lazy(() => import('../features/decks/HomePage'))
const DeckFormPage = lazy(() => import('../features/decks/DeckFormPage'))
const DeckPage = lazy(() => import('../features/cards/DeckPage'))
const CardFormPage = lazy(() => import('../features/cards/CardFormPage'))
const PasteListPage = lazy(() => import('../features/cards/PasteListPage'))
const ImportCsvPage = lazy(() => import('../features/import/ImportCsvPage'))
const StudyPage = lazy(() => import('../features/study/StudyPage'))
const StatsPage = lazy(() => import('../features/stats/StatsPage'))
const VoicesPage = lazy(() => import('../features/voices/VoicesPage'))
const AddLanguagePage = lazy(() => import('../features/voices/AddLanguagePage'))
const SettingsPage = lazy(() => import('../features/settings/SettingsPage'))

function page(route: Route) {
  switch (route.name) {
    case 'home':
      return <HomePage />
    case 'deck-new':
      return <DeckFormPage kind={route.kind} locale={route.locale} />
    case 'deck-edit':
      return <DeckFormPage deckId={route.deckId} />
    case 'deck':
      return <DeckPage deckId={route.deckId} />
    case 'card-new':
      return <CardFormPage deckId={route.deckId} front={route.front} />
    case 'card-edit':
      return <CardFormPage deckId={route.deckId} cardId={route.cardId} />
    case 'paste':
      return <PasteListPage deckId={route.deckId} />
    case 'import':
      return <ImportCsvPage deckId={route.deckId} />
    case 'study':
      return <StudyPage deckId={route.deckId} mode={route.mode} extraNew={route.extraNew} />
    case 'stats':
      return <StatsPage />
    case 'voices':
      return <VoicesPage language={route.language} />
    case 'voices-add':
      return <AddLanguagePage />
    case 'settings':
      return <SettingsPage tab={route.tab} />
  }
}

/** Um defeito em uma tela não derruba o app: mostra o erro e volta ao início. */
class ErrorBoundary extends Component<{ children: ReactNode; onReset: () => void }, { error: Error | null }> {
  state = { error: null as Error | null }
  static getDerivedStateFromError(error: Error) {
    return { error }
  }
  render() {
    if (!this.state.error) return this.props.children
    return (
      <main className="page-body" role="alert" style={{ paddingTop: 80 }}>
        <h1>Esta tela falhou</h1>
        <p style={{ margin: '12px 0 24px' }}>Seus cartões estão salvos. Detalhe: {this.state.error.message}</p>
        <Button onClick={this.props.onReset}>Voltar aos baralhos</Button>
      </main>
    )
  }
}

function CurrentPage() {
  const { route, go } = useRouter()
  return (
    // A chave recria a tela a cada navegação, inclusive entre dois baralhos.
    <ErrorBoundary key={JSON.stringify(route)} onReset={() => go({ name: 'home' })}>
      <Suspense>{page(route)}</Suspense>
    </ErrorBoundary>
  )
}

function Reminders() {
  useReminderSync(useSettings().settings)
  return null
}

export function App() {
  return (
    <ToastProvider>
      <SettingsProvider>
        <Reminders />
        <RouterProvider>
          <CurrentPage />
        </RouterProvider>
      </SettingsProvider>
    </ToastProvider>
  )
}
