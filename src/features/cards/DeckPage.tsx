import { TopBar } from '../../app/TopBar'

export default function DeckPage(_props: { deckId: number }) {
  return (
    <div className="page">
      <TopBar />
      <main className="page-body">
        <h1>Cartões</h1>
      </main>
    </div>
  )
}
