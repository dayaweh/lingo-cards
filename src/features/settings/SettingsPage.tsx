import type { SettingsTab } from '../../app/router'
import { TopBar } from '../../app/TopBar'

export default function SettingsPage(_props: { tab?: SettingsTab }) {
  return (
    <div className="page">
      <TopBar />
      <main className="page-body">
        <h1>Ajustes</h1>
      </main>
    </div>
  )
}
