import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Languages } from 'lucide-react'
import { api, toAppError, type AppError, type Deck } from '../../api'
import { useLeaveGuard } from '../../app/LeaveGuard'
import { useRouter } from '../../app/router'
import { useSettings } from '../../app/settings'
import { useToast } from '../../app/toast'
import { TopBar } from '../../app/TopBar'
import { plural } from '../../domain/format'
import { Button, LinkButton, Notice } from '../../ui'
import { findDeck, LoadError, useLoad } from '../../app/useLoad'
import { frontKey, parseList, type PastedLine } from './pasteList'
import { TranslationConsent, TranslationError } from './translation'
import './cards.css'

export default function PasteListPage({ deckId }: { deckId: number }) {
  const load = useCallback(async () => {
    const [deck, cards] = await Promise.all([findDeck(deckId), api.listCards(deckId)])
    return { deck, existing: new Set(cards.map((c) => frontKey(c.front))) }
  }, [deckId])
  const { data, error, reload } = useLoad(load)
  return (
    <div className="page">
      <TopBar />
      {data ? (
        <PasteList {...data} />
      ) : (
        <main className="page-body">{error && <LoadError error={error} retry={reload} />}</main>
      )}
    </div>
  )
}

function PasteList({ deck, existing }: { deck: Deck; existing: Set<string> }) {
  const { replace } = useRouter()
  const { settings, update } = useSettings()
  const toast = useToast()
  const [text, setText] = useState('')
  /** Traduções prontas pela chave da frente: continuam valendo se a lista for editada. */
  const [translations, setTranslations] = useState<Record<string, string>>({})
  const [progress, setProgress] = useState<{ done: number; total: number }>()
  const [consent, setConsent] = useState(false)
  const [translationError, setTranslationError] = useState<AppError>()
  const [failure, setFailure] = useState<AppError>()
  const [saving, setSaving] = useState(false)
  const { askToLeave, leaveDialog } = useLeaveGuard(!!text.trim(), 'As frases que você colou serão perdidas.')
  const run = useRef(0)
  const field = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    field.current?.focus()
  }, [])
  const stop = useCallback(() => {
    run.current++
    setProgress(undefined)
  }, [])
  useEffect(() => stop, [stop])

  const lines = useMemo(
    () => parseList(text, existing).map((l) => ({ ...l, back: l.back || (translations[frontKey(l.front)] ?? '') })),
    [text, existing, translations],
  )
  const cards = lines.filter((l) => l.status === 'new')
  const missing = cards.filter((c) => !c.back)
  const repeated = lines.filter((l) => l.status === 'repeated').length
  const noFront = lines.filter((l) => l.status === 'no-front').length
  const summary = [
    plural(cards.length, 'cartão novo', 'cartões novos'),
    repeated && plural(repeated, 'repetida', 'repetidas'),
    noFront && `${noFront} sem frente`,
  ]
    .filter(Boolean)
    .join(', ')

  async function translateMissing(accepted = settings.translationAccepted) {
    if (!accepted) {
      setConsent(true)
      return
    }
    const mine = ++run.current
    setTranslationError(undefined)
    for (const [done, card] of missing.entries()) {
      setProgress({ done, total: missing.length })
      try {
        const result = await api.translate(card.front, deck.locale!)
        if (mine !== run.current) return
        setTranslations((t) => ({ ...t, [frontKey(card.front)]: result }))
      } catch (e) {
        if (mine !== run.current) return
        const error = toAppError(e)
        setTranslationError(error)
        // Uma frase longa demais ou sem tradução não impede as outras; sem cota ou internet, todas falhariam.
        if (error.code !== 'too_long' && error.code !== 'not_found') break
      }
    }
    setProgress(undefined)
  }

  async function create() {
    setSaving(true)
    setFailure(undefined)
    try {
      const { created } = await api.createCards(
        deck.id,
        cards.map(({ front, back: answer }) => ({
          front,
          back: answer,
          example: '',
          exampleTranslation: '',
          notes: '',
          tags: [],
        })),
      )
      toast({ title: plural(created.length, 'cartão criado', 'cartões criados') })
      replace({ name: 'deck', deckId: deck.id })
    } catch (e) {
      setFailure(toAppError(e))
      setSaving(false)
    }
  }

  return (
    <>
      <main className="page-body paste-page">
        <h1>Colar lista</h1>
        <p className="muted">Uma frase por linha. Se já tiver a tradução, separe com ponto e vírgula.</p>
        {consent && (
          <TranslationConsent
            onAccept={() => {
              update({ translationAccepted: true })
              setConsent(false)
              void translateMissing(true)
            }}
            onDecline={() => setConsent(false)}
          />
        )}
        {translationError && <TranslationError error={translationError} />}
        {failure && (
          <Notice bad title="Os cartões não foram criados">
            {failure.message}
          </Notice>
        )}
        <div className="paste-box">
          <div className="paste-lines">
            <textarea
              ref={field}
              aria-label="Frases, uma por linha"
              wrap="off"
              spellCheck={false}
              rows={lines.length}
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
            <ol aria-label="Prévia">
              {lines.map((line, i) => (
                <li key={i} className={line.status} title={line.back}>
                  {preview(line, !deck.locale)}
                </li>
              ))}
            </ol>
          </div>
        </div>
      </main>
      <footer className="form-footer paste-footer">
        <output>{progress ? `Traduzindo ${progress.done + 1} de ${progress.total}` : text.trim() && summary}</output>
        <LinkButton className="push" onClick={progress ? stop : askToLeave}>
          {progress ? 'Parar' : 'Cancelar'}
        </LinkButton>
        {deck.locale && (
          <Button
            kind="ghost"
            icon={Languages}
            disabled={!missing.length || !!progress || consent}
            onClick={() => translateMissing()}
          >
            Traduzir as que faltam
          </Button>
        )}
        <Button disabled={!cards.length || !!progress || saving} onClick={create}>
          {cards.length ? `Criar ${plural(cards.length, 'cartão', 'cartões')}` : 'Criar cartões'}
        </Button>
      </footer>
      {leaveDialog}
    </>
  )
}

function preview({ status, back }: PastedLine, general: boolean) {
  if (status === 'blank') return ''
  if (status === 'repeated') return 'Repetida, não será criada'
  if (status === 'no-front') return 'Falta a frente, não será criada'
  return back || <span className="muted">{general ? 'Sem verso' : 'Sem tradução'}</span>
}
