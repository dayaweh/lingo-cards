import { TopBar } from '../../app/TopBar'

export default function ImportCsvPage(_props: { deckId: number }) {
  return (
    <div className="page">
      <TopBar />
      <main className="page-body">
        <h1>Importar CSV</h1>
      </main>
    </div>
  )
}
