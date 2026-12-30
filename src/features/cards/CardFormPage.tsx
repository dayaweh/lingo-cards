import { TopBar } from '../../app/TopBar'

export default function CardFormPage(_props: { deckId: number; cardId?: number; front?: string }) {
  return (
    <div className="page">
      <TopBar />
      <main className="page-body">
        <h1>Cartão</h1>
      </main>
    </div>
  )
}
