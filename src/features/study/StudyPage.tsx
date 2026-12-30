import type { Mode } from '../../api'
import { TopBar } from '../../app/TopBar'

export default function StudyPage(_props: { deckId?: number; mode?: Mode; extraNew?: number }) {
  return (
    <div className="page">
      <TopBar />
      <main className="page-body">
        <h1>Estudo</h1>
      </main>
    </div>
  )
}
