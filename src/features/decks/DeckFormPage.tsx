import type { DeckKind } from '../../api'
import { TopBar } from '../../app/TopBar'

export default function DeckFormPage(_props: { deckId?: number; kind?: DeckKind; locale?: string }) {
  return (
    <div className="page">
      <TopBar />
      <main className="page-body">
        <h1>Baralho</h1>
      </main>
    </div>
  )
}
