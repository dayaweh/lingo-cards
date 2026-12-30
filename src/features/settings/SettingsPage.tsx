import { useState, type ComponentType } from 'react'
import type { SettingsTab } from '../../app/router'
import { TopBar } from '../../app/TopBar'
import { AboutTab } from './AboutTab'
import { DataTab } from './DataTab'
import { LookTab } from './LookTab'
import { ReminderTab } from './ReminderTab'
import { StudyTab } from './StudyTab'
import { TranslationTab } from './TranslationTab'
import './settings.css'

const tabs: Record<SettingsTab, { label: string; Content: ComponentType }> = {
  study: { label: 'Estudo', Content: StudyTab },
  reminder: { label: 'Lembrete', Content: ReminderTab },
  look: { label: 'Aparência e sons', Content: LookTab },
  translation: { label: 'Tradução', Content: TranslationTab },
  data: { label: 'Seus dados', Content: DataTab },
  about: { label: 'Sobre', Content: AboutTab },
}

export default function SettingsPage({ tab = 'study' }: { tab?: SettingsTab }) {
  const [selected, setSelected] = useState(tab)
  const { label, Content } = tabs[selected]
  return (
    <div className="page">
      <TopBar />
      <main className="page-body settings">
        <h1>Ajustes</h1>
        <div className="columns">
          <nav className="side-nav" aria-label="Seções dos ajustes">
            {(Object.keys(tabs) as SettingsTab[]).map((key) => (
              <button
                key={key}
                type="button"
                aria-current={key === selected || undefined}
                onClick={() => setSelected(key)}
              >
                {tabs[key].label}
              </button>
            ))}
          </nav>
          <section aria-label={label}>
            <Content />
          </section>
        </div>
      </main>
    </div>
  )
}
