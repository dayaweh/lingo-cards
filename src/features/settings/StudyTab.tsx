import { useSettings } from '../../app/settings'
import { plural } from '../../domain/format'
import { Select, SettingRow, Toggle } from '../../ui'

/** Inclui o valor salvo mesmo quando ele não está entre os sugeridos. */
const choices = (values: number[], current: number, label: (n: number) => string) =>
  [...new Set([...values, current])].toSorted((a, b) => a - b).map((n) => ({ value: String(n), label: label(n) }))

export function StudyTab() {
  const { settings, update } = useSettings()
  return (
    <>
      <SettingRow title="Meta diária" detail="Cartões revisados por dia">
        <Select
          label="Meta diária"
          options={choices([5, 10, 15, 20, 30, 50, 100], settings.dailyGoal, (n) => plural(n, 'cartão', 'cartões'))}
          value={settings.dailyGoal}
          onChange={(e) => update({ dailyGoal: Number(e.target.value) })}
        />
      </SettingRow>
      <SettingRow title="Novo dia começa às" detail="Estudar de madrugada ainda conta para o dia anterior">
        <Select
          label="Novo dia começa às"
          options={choices([0, 1, 2, 3, 4, 5, 6], settings.dayStartHour, (n) => `${n}h`)}
          value={settings.dayStartHour}
          onChange={(e) => update({ dayStartHour: Number(e.target.value) })}
        />
      </SettingRow>
      <SettingRow title="Memória desejada" detail="Quanto maior, mais revisões. 90% serve para quase todo mundo">
        <Select
          label="Memória desejada"
          options={choices([0.8, 0.85, 0.9, 0.95], settings.retention, (n) => `${Math.round(n * 100)}%`)}
          value={settings.retention}
          onChange={(e) => update({ retention: Number(e.target.value) })}
        />
      </SettingRow>
      <SettingRow title="Mostrar atalhos na tela" detail="Espaço, 1 a 4 e R">
        <Toggle
          label="Mostrar atalhos na tela"
          checked={settings.showShortcuts}
          onChange={(showShortcuts) => update({ showShortcuts })}
        />
      </SettingRow>
    </>
  )
}
