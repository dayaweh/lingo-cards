import { useCallback, useEffect, useRef, useState } from 'react'
import { Languages, Trash, Volume2 } from 'lucide-react'
import { api, toAppError, type AppError, type Card, type CardInput, type Deck, type Voice } from '../../api'
import { useRouter } from '../../app/router'
import { useSettings } from '../../app/settings'
import { TopBar } from '../../app/TopBar'
import { languageName } from '../../domain/languages'
import { Button, Dialog, LinkButton, Notice, SpeakButton, TextArea, TextField } from '../../ui'
import { findDeck, LoadError, useLoad } from '../decks/useLoad'
import { DeleteCard } from './DeleteCard'
import { TranslationConsent, TranslationError } from './translation'
import './cards.css'

type Props = { deckId: number; cardId?: number; front?: string }

export default function CardFormPage({ deckId, cardId, front }: Props) {
  const load = useCallback(async () => {
    const [deck, card, voices] = await Promise.all([
      findDeck(deckId),
      cardId === undefined ? undefined : api.getCard(cardId),
      api.listVoices().catch(() => null),
    ])
    return { deck, card, voices }
  }, [deckId, cardId])
  const { data, error, reload } = useLoad(load)
  return (
    <div className="page">
      <TopBar />
      {data ? (
        <CardForm {...data} front={front} />
      ) : (
        <main className="page-body">{error && <LoadError error={error} retry={reload} />}</main>
      )}
    </div>
  )
}

/** Os campos como são digitados: as tags ficam em um texto só. */
type Fields = Omit<CardInput, 'tags'> & { tags: string }
const empty: Fields = { front: '', back: '', example: '', exampleTranslation: '', notes: '', tags: '' }
const toFields = ({ front, back, example, exampleTranslation, notes, tags }: Card): Fields => ({
  front,
  back,
  example,
  exampleTranslation,
  notes,
  tags: tags.join(', '),
})

function CardForm({ deck, card, voices, front }: { deck: Deck; card?: Card; voices: Voice[] | null; front?: string }) {
  const { back } = useRouter()
  const { settings, update } = useSettings()
  const body = useRef<HTMLElement>(null)
  const [saved, setSaved] = useState<Fields>(() => (card ? toFields(card) : empty))
  const [fields, setFields] = useState<Fields>(() => (card ? toFields(card) : { ...empty, front: front ?? '' }))
  const [frontError, setFrontError] = useState<string>()
  const [failure, setFailure] = useState<AppError>()
  const [saving, setSaving] = useState(false)
  const [justSaved, setJustSaved] = useState(false)
  const [asking, setAsking] = useState<'leave' | 'delete'>()
  const [translating, setTranslating] = useState(false)
  const [consent, setConsent] = useState(false)
  const [translationError, setTranslationError] = useState<AppError>()
  /** Muda quando a frente muda; traduções pedidas antes são descartadas. */
  const turn = useRef(0)

  const locale = deck.locale
  const voice = voices?.find((v) => v.id === deck.voiceId)
  const canSpeak = !!deck.voiceId && (!voices || !!voice?.installed)
  const dirty = (Object.keys(fields) as (keyof Fields)[]).some((k) => fields[k] !== saved[k])

  const focus = (name: keyof Fields) => body.current?.querySelector<HTMLElement>(`[name=${name}]`)?.focus()
  const bind = (name: keyof Fields) => ({
    name,
    value: fields[name],
    onChange: (e: { target: { value: string } }) => {
      setFields({ ...fields, [name]: e.target.value })
      setJustSaved(false)
      if (name === 'front') {
        turn.current++
        setTranslating(false)
        setFrontError(undefined)
        setTranslationError(undefined)
      }
    },
  })

  useEffect(() => {
    body.current?.querySelector<HTMLElement>('[name=front]')?.focus()
  }, [])

  async function save() {
    if (saving) return
    if (!fields.front.trim()) {
      setFrontError('Escreva a frente do cartão.')
      focus('front')
      return
    }
    setSaving(true)
    setFailure(undefined)
    const input: CardInput = { ...fields, tags: fields.tags.split(',') }
    try {
      if (card) {
        await api.updateCard(card.id, input)
        back()
        return
      }
      const { duplicates } = await api.createCards(deck.id, [input])
      if (duplicates.length) {
        setFrontError('Já existe um cartão com esta frente no baralho.')
      } else {
        turn.current++
        setTranslating(false)
        setConsent(false)
        setTranslationError(undefined)
        setSaved(empty)
        setFields(empty)
        setJustSaved(true)
      }
      focus('front')
    } catch (e) {
      setFailure(toAppError(e))
    }
    setSaving(false)
  }

  async function translate(accepted = settings.translationAccepted) {
    if (!locale || translating) return
    if (!fields.front.trim()) {
      setFrontError(`Escreva a frase em ${languageName(locale).toLowerCase()} primeiro.`)
      focus('front')
      return
    }
    if (!accepted) {
      setConsent(true)
      return
    }
    const mine = ++turn.current
    const asked = fields
    // Só preenche se o campo ainda está como no momento do pedido.
    const fill = (target: 'back' | 'exampleTranslation', source: 'front' | 'example', text: string) =>
      setFields((now) =>
        now[target] === asked[target] && now[source] === asked[source] ? { ...now, [target]: text } : now,
      )
    setTranslating(true)
    setTranslationError(undefined)
    try {
      const text = await api.translate(asked.front.trim(), locale)
      if (mine !== turn.current) return
      fill('back', 'front', text)
      if (asked.example.trim() && !asked.exampleTranslation.trim()) {
        const example = await api.translate(asked.example.trim(), locale)
        if (mine !== turn.current) return
        fill('exampleTranslation', 'example', example)
      }
    } catch (e) {
      if (mine === turn.current) setTranslationError(toAppError(e))
    }
    if (mine === turn.current) setTranslating(false)
  }

  const redo = !!fields.back.trim()
  return (
    <div
      className="form-flow"
      role="presentation"
      onKeyDown={(e) => {
        if (e.key !== 'Enter' || !e.ctrlKey || e.repeat || asking) return
        e.preventDefault()
        void save()
      }}
    >
      <main ref={body} className="page-body card-form">
        <div className="title">
          <h1>{card ? 'Editar cartão' : 'Novo cartão'}</h1>
          <span>{deck.name}</span>
        </div>
        <div className="columns">
          <div className="stack">
            <div className="with-button">
              <TextField
                big
                label={locale ? `Frente, em ${languageName(locale).toLowerCase()}` : 'Frente'}
                error={frontError}
                {...bind('front')}
              />
              {locale &&
                (canSpeak && fields.front.trim() ? (
                  <SpeakButton voiceId={deck.voiceId} text={fields.front.trim()} />
                ) : (
                  <button
                    type="button"
                    className="speak"
                    disabled
                    aria-label="Ouvir"
                    title={canSpeak ? 'Escreva a frente para ouvir' : 'A voz deste baralho ainda não foi baixada'}
                  >
                    <Volume2 aria-hidden />
                  </button>
                ))}
            </div>
            <div className="with-button">
              <TextField
                big
                label={locale ? 'Verso, em português' : 'Verso'}
                placeholder={locale ? 'Escreva ou clique em Traduzir' : 'Resposta'}
                {...bind('back')}
              />
              {locale && (
                <Button
                  kind={redo ? 'ghost' : 'main'}
                  icon={Languages}
                  disabled={translating}
                  onClick={() => translate()}
                >
                  {translating ? 'Traduzindo' : redo ? 'Refazer' : 'Traduzir'}
                </Button>
              )}
            </div>
            {consent && (
              <TranslationConsent
                onAccept={() => {
                  update({ translationAccepted: true })
                  setConsent(false)
                  focus('back')
                  void translate(true)
                }}
                onDecline={() => {
                  setConsent(false)
                  focus('back')
                }}
              />
            )}
            {translationError && <TranslationError error={translationError} />}
            <div className="examples">
              <TextField label="Exemplo de uso" placeholder="Opcional" {...bind('example')} />
              {locale && (
                <TextField label="Tradução do exemplo" placeholder="Opcional" {...bind('exampleTranslation')} />
              )}
            </div>
            {failure && (
              <Notice bad title="O cartão não foi salvo">
                {failure.message}
              </Notice>
            )}
          </div>
          <div className="stack">
            <TextArea label="Anotações" placeholder="Opcional" {...bind('notes')} />
            <TextField label="Tags" placeholder="Separe por vírgula" {...bind('tags')} />
          </div>
        </div>
      </main>
      <footer className="form-footer">
        {card ? (
          <LinkButton tone="danger" icon={Trash} onClick={() => setAsking('delete')}>
            Excluir cartão
          </LinkButton>
        ) : (
          <output className="muted">{justSaved && 'Cartão salvo. '}Ctrl + Enter salva e abre o próximo</output>
        )}
        <LinkButton className="push" onClick={() => (dirty ? setAsking('leave') : back())}>
          Cancelar
        </LinkButton>
        <Button disabled={saving} onClick={save}>
          {card ? 'Salvar' : 'Salvar e criar outro'}
        </Button>
      </footer>
      {asking === 'delete' && card && <DeleteCard card={card} onClose={() => setAsking(undefined)} onDeleted={back} />}
      {asking === 'leave' && (
        <Dialog
          title="Sair sem salvar?"
          onClose={() => setAsking(undefined)}
          actions={
            <>
              <LinkButton onClick={back}>Sair sem salvar</LinkButton>
              <Button size="sm" onClick={() => setAsking(undefined)}>
                Continuar editando
              </Button>
            </>
          }
        >
          <p className="muted">O que você mudou neste cartão será perdido.</p>
        </Dialog>
      )}
    </div>
  )
}
