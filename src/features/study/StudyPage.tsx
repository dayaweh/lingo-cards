import { useEffect, useRef, useState } from 'react'
import {
  api,
  toAppError,
  type Deck,
  type Mode,
  type Rating,
  type Schedule,
  type StudyItem,
  type Voice,
} from '../../api'
import { useRouter } from '../../app/router'
import { useSettings } from '../../app/settings'
import { dayRange } from '../../domain/day'
import { languageOf } from '../../domain/languages'
import { itemKey, rate, sessionProgress, skip, startSession } from '../../domain/session'
import { stopSpeech } from '../../services/speech'
import { Button, Dialog, LinkButton } from '../../ui'
import { CardView } from './CardView'
import { Finish, NothingToday, type Scope } from './Finish'
import { playCorrect } from './sounds'
import { installedVoice, useVoices } from './voice'
import './study.css'

type Props = { deckId?: number; mode?: Mode; extraNew?: number }

export default function StudyPage({ deckId, mode, extraNew }: Props) {
  // "Aprender mais" começa outra sessão sem sair da tela.
  const [round, setRound] = useState({ id: 0, extraNew })
  return (
    <StudyRound
      key={round.id}
      scope={{ deckId, mode }}
      extraNew={round.extraNew}
      onRestart={(more) => setRound({ id: round.id + 1, extraNew: more })}
    />
  )
}

type RoundProps = { scope: Scope; extraNew?: number; onRestart: (extraNew?: number) => void }
type Loaded = { items: StudyItem[]; decks: Map<number, Deck>; voices: Voice[] }

function StudyRound({ scope, extraNew, onRestart }: RoundProps) {
  const { deckId, mode } = scope
  const { go } = useRouter()
  const { dayStartHour } = useSettings().settings
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    Promise.all([
      api.studyQueue({ deckId, mode, extraNew }, dayRange(Date.now(), dayStartHour)),
      api.listDecks(),
      api.listVoices(),
    ]).then(
      ([items, list, voices]) => {
        const decks = new Map(list.map((d) => [d.id, d]))
        if (active) setLoaded({ items: items.filter((i) => decks.has(i.card.deckId)), decks, voices })
      },
      (e) => active && setError(toAppError(e).message),
    )
    return () => {
      active = false
    }
  }, [deckId, mode, extraNew, dayStartHour])

  if (error) {
    return (
      <div className="study on-stage finish">
        <main className="study-main scroll" role="alert">
          <h1>O estudo não abriu</h1>
          <p className="lead">{error}</p>
          <div className="row">
            <Button kind="sun" size="lg" onClick={() => onRestart(extraNew)}>
              Tentar de novo
            </Button>
            <LinkButton tone="inherit" onClick={() => go({ name: 'home' })}>
              Voltar aos baralhos
            </LinkButton>
          </div>
        </main>
      </div>
    )
  }
  if (!loaded) return <div className="study on-stage" aria-busy />
  if (loaded.items.length === 0) return <NothingToday scope={scope} onMore={onRestart} />
  return <SessionView {...loaded} scope={scope} onMore={onRestart} />
}

function SessionView({
  items,
  decks,
  voices: initialVoices,
  scope,
  onMore,
}: Loaded & { scope: Scope; onMore: (extraNew: number) => void }) {
  const { settings } = useSettings()
  const router = useRouter()
  const [session, setSession] = useState(() => startSession(items, Date.now()))
  const [skipped, setSkipped] = useState<Set<string>>(new Set())
  const [silentDecks, setSilentDecks] = useState<Set<number>>(new Set())
  const [leaving, setLeaving] = useState(false)
  const voices = useVoices(initialVoices)

  const item = session.current
  if (!item) return <Finish session={session} skipped={skipped} scope={scope} onMore={onMore} />
  const deck = decks.get(item.card.deckId)!

  const grade = async (rating: Rating, after: Schedule, durationMs: number, now: number) => {
    await api.recordReview({
      cardId: item.card.id,
      mode: item.mode,
      rating,
      reviewedAt: now,
      durationMs,
      before: item.schedule,
      after,
    })
    stopSpeech()
    const next = rate(session, rating, after, durationMs, now)
    if (settings.sounds && rating > 1 && next.current) playCorrect()
    setSession(next)
  }

  const isUnplayable = (i: StudyItem) =>
    i.card.deckId === deck.id && (i.mode === 'listen' || i.mode === 'dictation') && !installedVoice(deck, voices.voices)
  const unplayable = [item, ...session.queue, ...session.waiting].filter(isUnplayable)
  const skipItems = (gone: StudyItem[]) => {
    const keys = new Set(gone.map(itemKey))
    setSkipped(new Set([...skipped, ...keys]))
    setSession(skip(session, Date.now(), (i) => keys.has(itemKey(i))))
  }

  return (
    // Clicar num botão não tira o foco de onde está: Espaço continua mostrando a resposta e o ditado continua no campo.
    // oxlint-disable-next-line jsx-a11y/no-static-element-interactions
    <div
      className="study-root"
      onMouseDown={(e) => {
        if ((e.target as Element).closest('button')) e.preventDefault()
      }}
    >
      <CardView
        key={`${itemKey(item)}:${session.reviews}`}
        item={item}
        deck={deck}
        voices={voices}
        progress={sessionProgress(session)}
        silent={silentDecks.has(deck.id)}
        unplayable={unplayable.length}
        paused={leaving}
        onSilent={() => setSilentDecks(new Set([...silentDecks, deck.id]))}
        onOpenVoices={() => router.go({ name: 'voices', language: languageOf(deck.locale!) })}
        onGrade={grade}
        onSkip={() => skipItems([item])}
        onSkipUnplayable={() => skipItems(unplayable)}
        onExit={() => (session.reviews > 0 ? setLeaving(true) : router.back())}
      />
      {leaving && <ExitDialog reviewed={session.results.size} onStay={() => setLeaving(false)} onLeave={router.back} />}
    </div>
  )
}

function ExitDialog({ reviewed, onStay, onLeave }: { reviewed: number; onStay: () => void; onLeave: () => void }) {
  const stay = useRef<HTMLSpanElement>(null)
  // O <dialog> focaria "Sair", o primeiro botão.
  useEffect(() => stay.current?.querySelector('button')?.focus(), [])
  return (
    <Dialog
      title="Sair da sessão?"
      onClose={onStay}
      actions={
        <>
          <LinkButton onClick={onLeave}>Sair</LinkButton>
          <span ref={stay}>
            <Button onClick={onStay}>Continuar estudando</Button>
          </span>
        </>
      }
    >
      <p className="muted">
        {reviewed === 1
          ? 'O cartão que você já avaliou está salvo.'
          : `Os ${reviewed} cartões que você já avaliou estão salvos.`}
      </p>
    </Dialog>
  )
}
