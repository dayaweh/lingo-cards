import { useSettings } from '../../app/settings'
import type { Theme } from '../../domain/settings'
import { Segmented, SettingRow, Toggle } from '../../ui'

const themes: { value: Theme; label: string }[] = [
  { value: 'system', label: 'Do sistema' },
  { value: 'light', label: 'Claro' },
  { value: 'dark', label: 'Escuro' },
]

export function LookTab() {
  const { settings, update } = useSettings()
  return (
    <>
      <SettingRow title="Tema">
        <Segmented label="Tema" value={settings.theme} options={themes} onChange={(theme) => update({ theme })} />
      </SettingRow>
      <SettingRow title="Sons do app" detail="Ao acertar e ao terminar a sessão">
        <Toggle label="Sons do app" checked={settings.sounds} onChange={(sounds) => update({ sounds })} />
      </SettingRow>
      <SettingRow title="Comemoração" detail="Confetes quando você bate a meta">
        <Toggle label="Comemoração" checked={settings.celebrate} onChange={(celebrate) => update({ celebrate })} />
      </SettingRow>
      <SettingRow title="Menos animações" detail="Vira o cartão sem movimento">
        <Toggle
          label="Menos animações"
          checked={settings.reduceMotion}
          onChange={(reduceMotion) => update({ reduceMotion })}
        />
      </SettingRow>
    </>
  )
}
