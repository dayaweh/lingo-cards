import { api } from '../../api'
import { useSettings } from '../../app/settings'
import { useLoad } from '../../app/useLoad'
import { SettingRow, Toggle } from '../../ui'

const count = (n: number) => n.toLocaleString('pt-BR')

export function TranslationTab() {
  const { settings, update } = useSettings()
  const { data: usage, error } = useLoad(api.translationUsage)
  return (
    <>
      <SettingRow title="Serviço" detail="Gratuito, sem cadastro. 5.000 caracteres por dia">
        <strong>MyMemory</strong>
      </SettingRow>
      <SettingRow title="Usado hoje" detail={error?.message}>
        <strong>{usage ? `${count(usage.used)} de ${count(usage.limit)}` : error && 'Indisponível'}</strong>
      </SettingRow>
      <SettingRow title="Chave de API" detail="O MyMemory não precisa">
        <span className="muted">Não usada</span>
      </SettingRow>
      <SettingRow title="Traduzir para">
        <strong>Português do Brasil</strong>
      </SettingRow>
      <SettingRow
        title="Enviar frases ao MyMemory"
        detail="Só a frase e o idioma vão pela internet, e o serviço pode guardá-los. Evite dados pessoais. Desligado, o app pergunta antes de traduzir"
      >
        <Toggle
          label="Enviar frases ao MyMemory"
          checked={settings.translationAccepted}
          onChange={(translationAccepted) => update({ translationAccepted })}
        />
      </SettingRow>
    </>
  )
}
