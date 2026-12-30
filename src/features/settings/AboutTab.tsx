import type { ReactNode } from 'react'
import { getVersion } from '@tauri-apps/api/app'
import { useRouter } from '../../app/router'
import { useLoad } from '../../app/useLoad'
import { LinkButton, SettingRow } from '../../ui'

/** Abre no navegador: o plugin opener cuida dos links com `_blank`. */
const Link = ({ href, className, children }: { href: string; className?: string; children: ReactNode }) => (
  <a href={href} className={className} target="_blank" rel="noreferrer">
    {children}
  </a>
)

export function AboutTab() {
  const { go } = useRouter()
  const { data: version } = useLoad(getVersion)
  return (
    <>
      <SettingRow title="Lingo Cards" detail={version && `Versão ${version}`}>
        <Link className="btn ghost sm" href="https://github.com/dayaweh/lingo-cards">
          Ver no GitHub
        </Link>
      </SettingRow>
      <SettingRow title="Licença" detail="GPL-3.0. Você pode usar, estudar, mudar e compartilhar o código">
        <Link className="link-btn" href="https://www.gnu.org/licenses/gpl-3.0.html">
          Ler a licença
        </Link>
      </SettingRow>
      <SettingRow
        title="Voz"
        detail={
          <>
            <Link href="https://github.com/OHF-Voice/piper1-gpl">Piper</Link>, da Open Home Foundation. Cada voz tem sua
            própria licença
          </>
        }
      >
        <LinkButton onClick={() => go({ name: 'voices' })}>Ver licenças</LinkButton>
      </SettingRow>
      <SettingRow title="Tradução" detail="MyMemory, da Translated">
        <Link className="link-btn" href="https://mymemory.translated.net/">
          Ver o serviço
        </Link>
      </SettingRow>
      <SettingRow title="Repetição espaçada" detail="FSRS, o mesmo tipo de cálculo usado no Anki">
        <Link className="link-btn" href="https://github.com/open-spaced-repetition/fsrs4anki/wiki/ABC-of-FSRS">
          Como funciona
        </Link>
      </SettingRow>
    </>
  )
}
