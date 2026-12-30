import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Trash, Volume2 } from 'lucide-react'
import {
  api,
  toAppError,
  type AppError,
  type CoverColor,
  type Deck,
  type DeckInput,
  type DeckKind,
  type Mode,
  type Voice,
} from '../../api'
import { useLeaveGuard } from '../../app/LeaveGuard'
import { useRouter } from '../../app/router'
import { useSettings } from '../../app/settings'
import { useToast } from '../../app/toast'
import { TopBar } from '../../app/TopBar'
import { megabytes, plural } from '../../domain/format'
import { allModes, defaultVoice, localeName, modeInfo } from '../../domain/languages'
import { useSpeech } from '../../services/speech'
import {
  Button,
  Cover,
  coverColors,
  Dialog,
  LinkButton,
  Notice,
  Segmented,
  Select,
  SelectField,
  SettingRow,
  TextField,
  Toggle,
} from '../../ui'
import { downloadInBackground } from './downloadVoice'
import { samplePhrase, suggestCover, voiceLabel } from './languageSamples'
import { findDeck, LoadError, useLoad } from '../../app/useLoad'
import './decks.css'

type Props = { deckId?: number; kind?: DeckKind; locale?: string }

export default function DeckFormPage({ deckId, kind, locale }: Props) {
  const load = useCallback(async () => {
    const [deck, voices] = await Promise.all([
      deckId === undefined ? undefined : findDeck(deckId),
      // Sem a lista de vozes ainda dá para criar um baralho geral ou mudar o nome.
      api.listVoices().catch(() => null),
    ])
    return { deck, voices }
  }, [deckId])
  const { data, error, reload } = useLoad(load)
  return (
    <div className="page">
      <TopBar />
      {data ? (
        <DeckForm {...data} kind={kind} locale={locale} />
      ) : (
        <main className="page-body">{error && <LoadError error={error} retry={reload} />}</main>
      )}
    </div>
  )
}

function DeckForm({ deck, voices, kind, locale }: { deck?: Deck; voices: Voice[] | null } & Omit<Props, 'deckId'>) {
  const { back, forget, replace } = useRouter()
  const { defaultVoices } = useSettings().settings
  const toast = useToast()
  const form = useRef<HTMLFormElement>(null)
  const [input, setInput] = useState<DeckInput>(() => {
    if (deck) return { ...deck, locale: deck.locale ?? 'en-US' }
    const start = locale ?? 'en-US'
    return {
      name: '',
      kind: kind ?? 'language',
      locale: start,
      voiceId: defaultVoice(voices ?? [], start, defaultVoices)?.id ?? null,
      coverWord: '',
      coverColor: 'blue',
      autoplay: false,
      newPerDay: 10,
      modes: ['read'],
    }
  })
  // Enquanto a pessoa não mexe na capa, ela acompanha o idioma ou o nome.
  const [ownWord, setOwnWord] = useState(deck?.coverWord)
  const [ownColor, setOwnColor] = useState<CoverColor | undefined>(deck?.coverColor)
  const [submitted, setSubmitted] = useState(false)
  const [saving, setSaving] = useState(false)
  const [failure, setFailure] = useState<AppError>()
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    if (!deck) form.current?.querySelector<HTMLInputElement>('[name=name]')?.focus()
  }, [deck])

  const [start] = useState(input)
  const dirty =
    JSON.stringify(input) !== JSON.stringify(start) || ownWord !== deck?.coverWord || ownColor !== deck?.coverColor
  const { askToLeave, leaveDialog } = useLeaveGuard(dirty, 'O que você mudou neste baralho será perdido.')

  const change = (part: Partial<DeckInput>) => setInput((i) => ({ ...i, ...part }))
  const isLanguage = input.kind === 'language'
  const suggested = suggestCover(input.kind, input.locale!, input.name)
  const word = ownWord ?? suggested.word
  const color = ownColor ?? suggested.color
  const voice = voices?.find((v) => v.id === input.voiceId)
  const noName = !input.name.trim()
  const noMode = isLanguage && !input.modes.length

  async function save(e: FormEvent) {
    e.preventDefault()
    setSubmitted(true)
    if (noName) form.current?.querySelector<HTMLInputElement>('[name=name]')?.focus()
    if (noName || noMode || saving) return
    setSaving(true)
    const result: DeckInput = {
      ...input,
      locale: isLanguage ? input.locale : null,
      voiceId: isLanguage ? input.voiceId : null,
      coverWord: word,
      coverColor: color,
    }
    try {
      const saved = await (deck ? api.updateDeck(deck.id, result) : api.createDeck(result))
      if (isLanguage && voice && !voice.installed) void downloadInBackground(voice, toast)
      if (deck) back()
      else replace({ name: 'deck', deckId: saved.id })
    } catch (error) {
      setFailure(toAppError(error))
      setSaving(false)
    }
  }

  const typeAndName = (
    <>
      {!deck?.cardCount && (
        <Segmented
          label="Tipo de baralho"
          value={input.kind}
          options={[
            { value: 'language', label: 'Idioma' },
            { value: 'general', label: 'Geral' },
          ]}
          onChange={(k) =>
            change({
              kind: k,
              // Um baralho geral não tem voz: ao virar de idioma, ganha a sugerida.
              voiceId: input.voiceId ?? defaultVoice(voices ?? [], input.locale!, defaultVoices)?.id ?? null,
            })
          }
        />
      )}
      <TextField
        label="Nome"
        name="name"
        maxLength={80}
        value={input.name}
        error={submitted && noName ? 'Dê um nome ao baralho.' : undefined}
        onChange={(e) => change({ name: e.target.value })}
      />
    </>
  )
  const cover = (
    <>
      <div className="cover-picker">
        <Cover word={word} color={color} />
        <fieldset>
          <legend>Capa</legend>
          <div className="swatches">
            {coverColors.map((c) => (
              <label key={c.value} title={c.label}>
                <input
                  type="radio"
                  name="color"
                  aria-label={c.label}
                  checked={c.value === color}
                  onChange={() => setOwnColor(c.value)}
                />
                <span className={c.value} style={{ background: `var(--cover-${c.value})` }} />
              </label>
            ))}
          </div>
        </fieldset>
      </div>
      <TextField label="Palavra da capa" maxLength={24} value={word} onChange={(e) => setOwnWord(e.target.value)} />
    </>
  )

  return (
    <form ref={form} className="form-flow" noValidate onSubmit={save}>
      <main className="page-body deck-form">
        <h1>{deck?.name ?? 'Novo baralho'}</h1>
        {failure && (
          <Notice bad title="O baralho não foi salvo">
            {failure.message}
          </Notice>
        )}
        <div className="columns">
          <div className="stack">
            {typeAndName}
            {isLanguage ? (
              <VoiceFields input={input} voices={voices} editing={!!deck} change={change} />
            ) : (
              <p className="about">Para qualquer matéria: frente, verso e revisão espaçada. Sem voz nem tradução.</p>
            )}
            {deck && (
              <div>
                {isLanguage && (
                  <SettingRow title="Tocar ao abrir o cartão" detail="Desligado, você tenta ler antes">
                    <Toggle
                      label="Tocar ao abrir o cartão"
                      checked={input.autoplay}
                      onChange={(autoplay) => change({ autoplay })}
                    />
                  </SettingRow>
                )}
                <SettingRow title="Cartões novos por dia">
                  <Select
                    label="Cartões novos por dia"
                    value={String(input.newPerDay)}
                    options={newPerDayOptions(deck.newPerDay)}
                    onChange={(e) => change({ newPerDay: Number(e.target.value) })}
                  />
                </SettingRow>
              </div>
            )}
          </div>
          <div className="stack">
            {deck && isLanguage && (
              <Modes modes={input.modes} change={(modes) => change({ modes })} missing={submitted && noMode} />
            )}
            {cover}
            {!deck && isLanguage && voice?.installed && <TryVoice voice={voice} />}
          </div>
        </div>
      </main>
      <footer className="form-footer">
        {deck ? (
          <LinkButton tone="danger" icon={Trash} onClick={() => setDeleting(true)}>
            Excluir baralho
          </LinkButton>
        ) : (
          isLanguage && <span className="muted">Os modos de estudo podem ser mudados depois.</span>
        )}
        <LinkButton className="push" onClick={askToLeave}>
          Cancelar
        </LinkButton>
        <Button type="submit" disabled={saving}>
          {deck ? 'Salvar' : 'Criar baralho'}
        </Button>
      </footer>
      {leaveDialog}
      {deck && deleting && (
        <DeleteDeck
          deck={deck}
          onClose={() => setDeleting(false)}
          onDeleted={() => forget((r) => 'deckId' in r && r.deckId === deck.id, { name: 'home' })}
        />
      )}
    </form>
  )
}

const newPerDayOptions = (current: number) =>
  [...new Set([0, 5, 10, 15, 20, 30, 50, current])]
    .toSorted((a, b) => a - b)
    .map((n) => ({ value: String(n), label: String(n) }))

function VoiceFields({
  input,
  voices,
  editing,
  change,
}: {
  input: DeckInput
  voices: Voice[] | null
  editing: boolean
  change: (part: Partial<DeckInput>) => void
}) {
  const { defaultVoices } = useSettings().settings
  const locale = input.locale!
  const locales = [...new Set([...(voices ?? []).map((v) => v.locale), locale])]
    .map((value) => ({ value, label: localeName(value) }))
    .toSorted((a, b) => a.label.localeCompare(b.label, 'pt-BR'))
  const options = (voices ?? []).filter((v) => v.locale === locale).map((v) => ({ value: v.id, label: voiceLabel(v) }))
  // Sem a lista, ou se a voz saiu do catálogo, a escolha salva continua valendo.
  if (!options.some((o) => o.value === input.voiceId))
    options.unshift({ value: input.voiceId ?? '', label: input.voiceId ?? 'Nenhuma voz disponível' })
  const voice = voices?.find((v) => v.id === input.voiceId)
  const hint = !voices
    ? 'Não foi possível ler a lista de vozes.'
    : voice && !voice.installed
      ? `Será baixada ao ${editing ? 'salvar' : 'criar o baralho'}, ${megabytes(voice.sizeBytes)}.`
      : undefined
  return (
    <>
      <SelectField
        label="Idioma e sotaque"
        value={locale}
        options={locales}
        onChange={(e) =>
          change({
            locale: e.target.value,
            voiceId: defaultVoice(voices ?? [], e.target.value, defaultVoices)?.id ?? null,
          })
        }
      />
      <SelectField
        label="Voz"
        hint={hint}
        value={input.voiceId ?? ''}
        options={options}
        onChange={(e) => change({ voiceId: e.target.value || null })}
      />
    </>
  )
}

function TryVoice({ voice }: { voice: Voice }) {
  const speech = useSpeech()
  const text = samplePhrase(voice.locale)
  if (!text) return null
  const request = { voiceId: voice.id, text }
  const status = speech.statusOf(request)
  return (
    <div className="row">
      <Button
        kind="ghost"
        size="sm"
        icon={Volume2}
        onClick={() => (status === 'playing' ? speech.stop() : void speech.play(request))}
      >
        {{ idle: 'Ouvir a voz', loading: 'Gerando', playing: 'Parar', error: 'Tentar de novo' }[status]}
      </Button>
      <span className="muted">{status === 'error' ? speech.error?.message : `"${text}"`}</span>
    </div>
  )
}

function Modes({ modes, change, missing }: { modes: Mode[]; change: (modes: Mode[]) => void; missing: boolean }) {
  return (
    <section className="stack">
      <h2>Modos de estudo</h2>
      <div>
        {allModes.map((mode) => (
          <SettingRow key={mode} title={modeInfo[mode].name} detail={modeInfo[mode].description}>
            <Toggle
              label={modeInfo[mode].name}
              checked={modes.includes(mode)}
              onChange={(on) => change(allModes.filter((m) => (m === mode ? on : modes.includes(m))))}
            />
          </SettingRow>
        ))}
      </div>
      {missing ? (
        <p className="field-error" role="alert">
          Ligue pelo menos um modo de estudo.
        </p>
      ) : (
        <p className="about small">Cada modo tem sua própria revisão. Mais modos ligados, mais cartões por dia.</p>
      )}
    </section>
  )
}

function DeleteDeck({ deck, onClose, onDeleted }: { deck: Deck; onClose: () => void; onDeleted: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<AppError>()
  async function remove() {
    setBusy(true)
    try {
      await api.deleteDeck(deck.id)
      onDeleted()
    } catch (e) {
      setError(toAppError(e))
      setBusy(false)
    }
  }
  return (
    <Dialog
      title={`Excluir "${deck.name}"?`}
      onClose={onClose}
      actions={
        <>
          <LinkButton onClick={onClose}>Cancelar</LinkButton>
          <Button kind="danger" size="sm" disabled={busy} onClick={remove}>
            Excluir baralho
          </Button>
        </>
      }
    >
      <p className="muted">
        {deck.cardCount
          ? `${plural(deck.cardCount, 'cartão', 'cartões')} e o histórico de estudo ${deck.cardCount === 1 ? 'será apagado' : 'serão apagados'}. Não dá para desfazer.`
          : 'O baralho está vazio. Não dá para desfazer.'}
      </p>
      {error && <p role="alert">{error.message}</p>}
    </Dialog>
  )
}
