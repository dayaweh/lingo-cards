import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Check,
  CircleAlert,
  Download,
  Ellipsis,
  LoaderCircle,
  Play,
  Plus,
  Square,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react'
import { api, toAppError, type AppError, type Deck, type Voice } from '../../api'
import { useRouter } from '../../app/router'
import { useSettings } from '../../app/settings'
import { useToast } from '../../app/toast'
import { TopBar } from '../../app/TopBar'
import { megabytes, plural } from '../../domain/format'
import { defaultVoice, languageName, languageOf, localeName } from '../../domain/languages'
import { useSpeech } from '../../services/speech'
import { Button, Dialog, IconButton, LinkButton, Notice, TextField } from '../../ui'
import { useVoiceDownloads } from '../../services/voiceDownloads'
import { groupVoices, isSystemVoice, licenseUrl, sampleFor, voiceDetail } from './voiceInfo'
import { VoiceMenu, type MenuItem, type MenuPlace } from './VoiceMenu'
import './voices.css'

const alwaysShown = ['en', 'es', 'fr']

/** Quem escolhe outra voz durante um download fica com a última escolha, não com a que terminar depois. */
const lastChoice = new Map<string, string>()

export default function VoicesPage({ language }: { language?: string }) {
  const { go } = useRouter()
  const toast = useToast()
  const { settings, reload: reloadSettings } = useSettings()
  const { downloads, download, forget, isInstalled } = useVoiceDownloads()
  const [voices, setVoices] = useState<Voice[] | null>(null)
  const [error, setError] = useState<AppError | null>(null)
  /** Só complementa a tela: sem os baralhos, as vozes funcionam do mesmo jeito. */
  const [decks, setDecks] = useState<Deck[]>([])
  const [selected, setSelected] = useState(language ? languageOf(language) : 'en')
  const [phrase, setPhrase] = useState('')
  const [deleting, setDeleting] = useState<Voice | null>(null)

  const load = useCallback(async () => {
    try {
      setVoices(await api.listVoices())
      setError(null)
    } catch (e) {
      setError(toAppError(e))
    }
  }, [])
  useEffect(() => {
    void load()
    api.listDecks().then(setDecks, () => {})
  }, [load])

  /** A troca só acontece com a voz pronta: se o download falhar, tudo fica como estava. */
  async function makeDefault(voice: Voice) {
    lastChoice.set(voice.locale, voice.id)
    if (!isInstalled(voice) && !(await download(voice))) return
    if (lastChoice.get(voice.locale) !== voice.id) return
    try {
      const changed = await api.setDefaultVoice(voice.locale, voice.id)
      await reloadSettings()
      toast({
        title: `${voice.name} agora é a voz de ${localeName(voice.locale)}`,
        text: changed
          ? `${plural(changed, 'baralho atualizado', 'baralhos atualizados')}. Os novos também vão usar esta voz.`
          : 'Os baralhos novos vão usar esta voz.',
      })
      api.listDecks().then(setDecks, () => {})
    } catch (e) {
      toast({ title: 'A voz padrão não mudou', text: toAppError(e).message, bad: true })
    }
  }

  async function remove(voice: Voice) {
    setDeleting(null)
    try {
      await api.deleteVoice(voice.id)
      forget(voice.id)
      if (settings.defaultVoices[voice.locale] === voice.id) {
        await api.setDefaultVoice(voice.locale, null)
        await reloadSettings()
      }
      await load()
    } catch (e) {
      toast({ title: 'A voz não foi apagada', text: toAppError(e).message, bad: true })
    }
  }

  const all = voices ?? []
  const installed = all.filter(isInstalled)
  const countIn = (code: string) => installed.filter((v) => languageOf(v.locale) === code).length
  const others = [selected, ...installed.map((v) => v.locale), ...decks.flatMap((d) => d.locale ?? [])]
    .map(languageOf)
    .filter((code) => !alwaysShown.includes(code))
  const languages = [
    ...alwaysShown,
    ...[...new Set(others)].toSorted((a, b) => languageName(a).localeCompare(languageName(b), 'pt-BR')),
  ]
  const shown = all.filter((v) => languageOf(v.locale) === selected)
  const variants = groupVoices(shown, (v) => v.locale)
  const sample = sampleFor(selected)
  const total = installed.reduce((sum, v) => sum + v.sizeBytes, 0)

  return (
    <div className="page">
      <TopBar />
      <main className="page-body voices">
        <h1>Vozes</h1>
        <p className="intro muted">
          Ficam no seu computador e funcionam sem internet.
          {voices &&
            (installed.length
              ? ` ${plural(installed.length, 'instalada', 'instaladas')}, ${megabytes(total)}.`
              : ' Nenhuma instalada.')}
        </p>
        {error && (
          <Notice
            bad
            title="Não foi possível listar as vozes"
            action={<LinkButton onClick={() => void load()}>Tentar de novo</LinkButton>}
          >
            {error.message}
          </Notice>
        )}
        <DownloadFailures voices={all} />
        <div className="columns">
          <nav className="side-nav" aria-label="Idiomas">
            {languages.map((code) => (
              <button
                key={code}
                type="button"
                aria-current={code === selected || undefined}
                onClick={() => {
                  setSelected(code)
                  setPhrase('')
                }}
              >
                {languageName(code)}
                {countIn(code) > 0 && <span>{plural(countIn(code), 'instalada', 'instaladas')}</span>}
              </button>
            ))}
            <LinkButton icon={Plus} onClick={() => go({ name: 'voices-add' })}>
              Mais idiomas
            </LinkButton>
          </nav>
          <div className="variants">
            {!sample && shown.some(isInstalled) && (
              <TextField
                label="Frase para ouvir"
                hint={`Escreva algo no idioma: ${languageName(selected).toLocaleLowerCase('pt-BR')}.`}
                maxLength={200}
                value={phrase}
                onChange={(e) => setPhrase(e.target.value)}
              />
            )}
            {voices && shown.length === 0 && <p className="muted">Ainda não há vozes para este idioma.</p>}
            {[...variants].map(([locale, list]) => (
              <section key={locale} aria-label={list[0]!.label}>
                <h2>{list[0]!.label}</h2>
                <ul>
                  {list.map((voice) => (
                    <VoiceRow
                      key={voice.id}
                      voice={voice}
                      phrase={sample ?? phrase.trim()}
                      isDefault={defaultVoice(all, locale, settings.defaultVoices)?.id === voice.id}
                      onDefault={() => void makeDefault(voice)}
                      onDownload={() => void download(voice)}
                      onDelete={() => setDeleting(voice)}
                    />
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </div>
      </main>
      {deleting && (
        <Dialog
          title={`Apagar a voz ${deleting.name}?`}
          onClose={() => setDeleting(null)}
          actions={
            <>
              <LinkButton onClick={() => setDeleting(null)}>Cancelar</LinkButton>
              <Button kind="danger" onClick={() => void remove(deleting)}>
                Apagar voz
              </Button>
            </>
          }
        >
          <p className="muted">Libera {megabytes(deleting.sizeBytes)}. Você pode baixar de novo quando quiser.</p>
          <DeckWarning names={decks.filter((d) => d.voiceId === deleting.id).map((d) => d.name)} />
        </Dialog>
      )}
      {/* Lido por leitores de tela quando um download termina. */}
      <output className="sr-only">
        {all.filter((v) => downloads[v.id]?.status === 'done').map((v) => `Voz ${v.name} instalada. `)}
      </output>
    </div>
  )
}

function DeckWarning({ names }: { names: string[] }) {
  if (!names.length) return null
  const list = new Intl.ListFormat('pt-BR').format(names.map((n) => `"${n}"`))
  return (
    <p className="deck-warning">
      {names.length === 1
        ? `O baralho ${list} usa esta voz e vai ficar sem áudio nas frases novas.`
        : `Os baralhos ${list} usam esta voz e vão ficar sem áudio nas frases novas.`}
    </p>
  )
}

/** Avisos da tela 41. Um só para "sem internet", por mais vozes que tenham falhado. */
function DownloadFailures({ voices }: { voices: Voice[] }) {
  const { downloads, download, forget } = useVoiceDownloads()
  const failures = voices.flatMap((voice) => {
    const d = downloads[voice.id]
    return d?.status === 'failed' ? [{ voice, error: d.error }] : []
  })
  const others = failures.filter((f) => f.error.code !== 'offline')
  return (
    <>
      {failures.length > others.length && (
        <Notice icon={WifiOff} title="Sem internet">
          Traduzir e baixar vozes voltam quando a conexão voltar. Estudar funciona normalmente.
        </Notice>
      )}
      {others.map(({ voice, error }) => (
        <Notice
          key={voice.id}
          bad
          icon={Download}
          title={
            error.code === 'corrupt' ? 'A voz não foi baixada por completo' : `A voz ${voice.name} não foi baixada`
          }
          action={
            <>
              <LinkButton aria-label={`Baixar ${voice.name} de novo`} onClick={() => void download(voice)}>
                Baixar de novo
              </LinkButton>
              <IconButton icon={X} label="Fechar aviso" onClick={() => forget(voice.id)} />
            </>
          }
        >
          {error.message}
        </Notice>
      ))}
    </>
  )
}

function VoiceRow({
  voice,
  phrase,
  isDefault,
  onDefault,
  onDownload,
  onDelete,
}: {
  voice: Voice
  phrase: string
  isDefault: boolean
  onDefault: () => void
  onDownload: () => void
  onDelete: () => void
}) {
  const { downloads, cancel, isInstalled } = useVoiceDownloads()
  const speech = useSpeech()
  const installed = isInstalled(voice)
  const current = downloads[voice.id]
  const downloading = current?.status === 'downloading' ? current : null
  const request = { voiceId: voice.id, text: phrase }

  const [menu, setMenu] = useState<MenuPlace | null>(null)
  const items: MenuItem[] = [{ label: 'Usar como padrão', icon: Check, run: onDefault }]
  if (installed && phrase) items.push({ label: 'Ouvir', icon: Play, run: () => void speech.play(request) })
  if (!installed && !downloading) items.push({ label: 'Baixar', icon: Download, run: onDownload })
  if (installed && !isSystemVoice(voice)) items.push({ label: 'Apagar', icon: Trash2, run: onDelete, danger: true })

  // O botão usado some quando o estado muda; sem isto, o teclado voltaria ao começo da tela.
  const actions = useRef<HTMLDivElement>(null)
  const hadFocus = useRef(false)
  useEffect(() => {
    if (hadFocus.current && document.activeElement === document.body) actions.current?.querySelector('button')?.focus()
  })

  return (
    // O mesmo menu abre pelo botão "Mais opções", ao alcance do teclado.
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <li
      className="voice"
      onContextMenu={(e) => {
        e.preventDefault()
        setMenu({ x: e.clientX, y: e.clientY })
      }}
    >
      <SampleButton name={voice.name} request={request} installed={installed} />
      <div className="who">
        <strong>
          {voice.name}
          {isDefault && <em>Padrão</em>}
        </strong>
        <span>{voiceDetail(voice)}</span>
      </div>
      <span className="license">
        {voice.license === 'Ver licença' ? (
          <a href={licenseUrl(voice)} target="_blank" rel="noreferrer" aria-label={`Ver licença da voz ${voice.name}`}>
            Ver licença
          </a>
        ) : (
          voice.license
        )}
      </span>
      <div
        ref={actions}
        className="actions"
        onFocus={() => (hadFocus.current = true)}
        onBlur={(e) => {
          // Ir para a janela de confirmação não conta como sair daqui.
          if (e.relatedTarget && !e.relatedTarget.closest('dialog')) hadFocus.current = false
        }}
      >
        {downloading ? (
          <>
            <Progress name={voice.name} received={downloading.received} total={downloading.total} />
            <IconButton icon={X} label={`Cancelar o download de ${voice.name}`} onClick={() => void cancel(voice.id)} />
          </>
        ) : installed ? (
          <>
            <span className="installed">Instalada</span>
            {!isSystemVoice(voice) && <IconButton icon={Trash2} label={`Apagar ${voice.name}`} onClick={onDelete} />}
          </>
        ) : (
          <Button
            kind="ghost"
            size="sm"
            aria-label={`Baixar ${voice.name}, ${megabytes(voice.sizeBytes)}`}
            onClick={onDownload}
          >
            Baixar {megabytes(voice.sizeBytes)}
          </Button>
        )}
        <IconButton
          icon={Ellipsis}
          label={`Mais opções de ${voice.name}`}
          aria-haspopup="menu"
          aria-expanded={!!menu}
          onClick={(e) => {
            const { left, bottom } = e.currentTarget.getBoundingClientRect()
            setMenu({ x: left, y: bottom + 4 })
          }}
        />
      </div>
      {menu && <VoiceMenu label={`Voz ${voice.name}`} place={menu} items={items} onClose={() => setMenu(null)} />}
      {speech.statusOf(request) === 'error' && (
        <p className="failed" role="alert">
          {speech.error?.message}
        </p>
      )}
    </li>
  )
}

function SampleButton({
  name,
  request,
  installed,
}: {
  name: string
  request: { voiceId: string; text: string }
  installed: boolean
}) {
  const speech = useSpeech()
  const status = speech.statusOf(request)
  const Icon = { idle: Play, loading: LoaderCircle, playing: Square, error: CircleAlert }[status]
  const label = {
    idle: `Ouvir ${name}`,
    loading: 'Gerando áudio',
    playing: 'Parar',
    error: 'O áudio falhou. Tentar de novo',
  }[status]
  const hint = !installed ? 'Baixe a voz para ouvir' : request.text || 'Escreva uma frase para ouvir'
  return (
    <button
      type="button"
      className="sample"
      aria-label={label}
      title={hint}
      disabled={!installed || !request.text}
      onClick={() => (status === 'playing' ? speech.stop() : void speech.play(request))}
    >
      <Icon size={20} aria-hidden className={status === 'loading' ? 'spin' : undefined} />
    </button>
  )
}

function Progress({ name, received, total }: { name: string; received: number; total: number }) {
  return (
    <>
      <progress aria-label={`Baixando ${name}`} value={received} max={total} />
      <span className="amount">
        {Math.round(received / 1e6)} de {megabytes(total)}
      </span>
    </>
  )
}
