import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronDown, Languages, Layers, Play, Plus } from 'lucide-react'
import { api, toAppError, type CoverColor, type Deck, type StudyCount } from '../../api'
import { useRouter } from '../../app/router'
import { useSettings } from '../../app/settings'
import { useToast } from '../../app/toast'
import { TopBar } from '../../app/TopBar'
import { dayNumber, dayRange } from '../../domain/day'
import { plural } from '../../domain/format'
import { allModes, modeInfo } from '../../domain/languages'
import { progress } from '../../domain/progress'
import { createSampleDeck } from '../../services/sample'
import { Button, Cover, LinkButton } from '../../ui'
import { describeNext, describeToday, goalTiles, sumCounts } from './today'
import { LoadError, useLoad } from '../../app/useLoad'
import './decks.css'

const advanceBy = 10

/** Estudo de hoje. Uma leitura que falhe não esconde o resto. */
async function loadToday(decks: Deck[], startHour: number) {
  const now = Date.now()
  const day = dayRange(now, startHour)
  const [counts, log] = await Promise.all([api.studyCounts(day).catch(() => null), api.reviewLog().catch(() => [])])
  const base = { counts, done: progress(log, now, startHour), next: '', canAdvance: false }
  if (!counts || sumCounts(counts) > 0) return base
  const [cards, extra] = await Promise.all([
    Promise.all(decks.map((d) => api.listCards(d.id))).catch(() => null),
    api.studyQueue({ extraNew: advanceBy }, day).catch(() => []),
  ])
  return { ...base, next: cards ? describeNext(cards.flat(), day, startHour) : '', canAdvance: extra.length > 0 }
}

export default function HomePage() {
  const { data: decks, error, reload } = useLoad(api.listDecks)
  if (decks?.length === 0) return <FirstUse />
  return (
    <div className="page">
      {decks ? (
        <DeckList decks={decks} />
      ) : (
        <>
          <TopBar />
          <main className="page-body">{error && <LoadError error={error} retry={reload} />}</main>
        </>
      )}
    </div>
  )
}

function DeckList({ decks }: { decks: Deck[] }) {
  const { go } = useRouter()
  const { dayStartHour } = useSettings().settings
  const { data: today, reload } = useLoad(useCallback(() => loadToday(decks, dayStartHour), [decks, dayStartHour]))
  // O app pode ficar aberto de um dia para o outro.
  useEffect(() => {
    let day = dayNumber(Date.now(), dayStartHour)
    const timer = setInterval(() => {
      const now = dayNumber(Date.now(), dayStartHour)
      if (now !== day) void reload()
      day = now
    }, 60_000)
    window.addEventListener('focus', reload)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', reload)
    }
  }, [reload, dayStartHour])
  return (
    <>
      <div className="on-stage">
        <TopBar />
        <div className="home-stage">{today && <TodayPanel decks={decks} today={today} />}</div>
      </div>
      <main className="page-body home-decks">
        <div className="row">
          <h2>Baralhos</h2>
          <Button kind="ghost" size="sm" icon={Plus} className="push" onClick={() => go({ name: 'deck-new' })}>
            Novo baralho
          </Button>
        </div>
        <ul className="deck-grid">
          {decks.map((deck) => (
            <li key={deck.id}>
              <button type="button" className="deck-tile" onClick={() => go({ name: 'deck', deckId: deck.id })}>
                <Cover word={deck.coverWord} color={deck.coverColor} />
                <strong>{deck.name}</strong>
                <DeckStatus deck={deck} counts={today?.counts} />
              </button>
            </li>
          ))}
        </ul>
      </main>
    </>
  )
}

function DeckStatus({ deck, counts }: { deck: Deck; counts?: StudyCount[] | null }) {
  if (!deck.cardCount) return <span className="muted">Nenhum cartão ainda</span>
  const due = counts ? sumCounts(counts, { deckId: deck.id }) : null
  return (
    <span className="deck-status">
      {due !== null && <b className={due ? 'due' : undefined}>{due ? `${due} para hoje` : 'Em dia'}</b>}
      <span>{plural(deck.cardCount, 'cartão', 'cartões')}</span>
    </span>
  )
}

function TodayPanel({ decks, today }: { decks: Deck[]; today: Awaited<ReturnType<typeof loadToday>> }) {
  const { go } = useRouter()
  const { settings } = useSettings()
  const goal = Math.max(1, settings.dailyGoal)
  const { done } = today
  const { title, text, action } = describeToday({
    decks,
    pending: today.counts && sumCounts(today.counts),
    progress: done,
    goal,
    next: today.next,
    canAdvance: today.canAdvance,
  })
  const tiles = goalTiles(done.today, goal)
  return (
    <>
      <div>
        <h1>{title}</h1>
        <p>{text}</p>
        <div className="row">
          {action === 'study' && (
            <>
              <Button kind="sun" size="lg" onClick={() => go({ name: 'study' })}>
                Estudar agora
              </Button>
              <ModeMenu />
            </>
          )}
          {action === 'advance' && (
            <Button kind="stage" size="lg" onClick={() => go({ name: 'study', extraNew: advanceBy })}>
              Adiantar cartões novos
            </Button>
          )}
          {action === 'create' && (
            <Button kind="sun" size="lg" onClick={() => go({ name: 'deck', deckId: decks.at(-1)!.id })}>
              Criar cartões
            </Button>
          )}
        </div>
      </div>
      <div className="goal-tiles" aria-hidden>
        {Array.from({ length: tiles.total }, (_, i) => (
          <span key={i} className={i < tiles.filled ? 'filled' : undefined} />
        ))}
      </div>
    </>
  )
}

function ModeMenu() {
  const { go } = useRouter()
  const { dayStartHour } = useSettings().settings
  const { data: counts } = useLoad(
    useCallback(async () => {
      const day = dayRange(Date.now(), dayStartHour)
      // Um modo que falhe fica sem número, mas continua disponível.
      return Promise.all(
        allModes.map((mode) =>
          api.studyCounts(day, mode).then(
            (c) => sumCounts(c),
            () => null,
          ),
        ),
      )
    }, [dayStartHour]),
  )
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLUListElement>(null)
  useEffect(() => {
    if (open) list.current?.querySelector<HTMLButtonElement>('button:enabled')?.focus()
  }, [open])
  return (
    <div
      className="mode-menu"
      role="presentation"
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || !open) return
        setOpen(false)
        button.current?.focus()
      }}
    >
      <button
        ref={button}
        type="button"
        className="link-btn inherit"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <ChevronDown size={20} aria-hidden />
        Escolher um modo
      </button>
      {open && (
        // No Mac, apertar o mouse num botão tira o foco daqui, e o menu fecharia antes do clique.
        <ul ref={list} role="presentation" onMouseDown={(e) => e.preventDefault()}>
          {allModes.map((mode, i) => {
            const count = counts?.[i] ?? null
            return (
              <li key={mode}>
                <button type="button" disabled={count === 0} onClick={() => go({ name: 'study', mode })}>
                  <span>
                    <strong>{modeInfo[mode].name}</strong>
                    <small>{modeInfo[mode].description}</small>
                  </span>
                  {count !== null && <b>{count ? `${count} hoje` : 'nada hoje'}</b>}
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

const starters: { locale: string; name: string; word: string; color: CoverColor }[] = [
  { locale: 'en-US', name: 'Inglês', word: 'hello', color: 'navy' },
  { locale: 'es-ES', name: 'Espanhol', word: '¡hola!', color: 'sun' },
  { locale: 'fr-FR', name: 'Francês', word: 'bonjour', color: 'coral' },
]

function FirstUse() {
  const { go } = useRouter()
  const { settings } = useSettings()
  const toast = useToast()
  const [creating, setCreating] = useState(false)

  async function openSample() {
    setCreating(true)
    try {
      go({ name: 'deck', deckId: await createSampleDeck(settings.defaultVoices['en-US']) })
    } catch (e) {
      toast({ title: 'O exemplo não foi criado', text: toAppError(e).message, bad: true })
      setCreating(false)
    }
  }

  return (
    <div className="page on-stage">
      <TopBar />
      <main className="page-body first-use">
        <h1>Qual idioma você quer ouvir primeiro?</h1>
        <p>Escolha um para criar o baralho. A voz é baixada uma vez, cerca de 63 MB, e depois funciona sem internet.</p>
        <div className="starters">
          {starters.map((s) => (
            <button
              key={s.locale}
              type="button"
              onClick={() => go({ name: 'deck-new', kind: 'language', locale: s.locale })}
            >
              <Cover flat word={s.word} color={s.color} />
              <strong>{s.name}</strong>
            </button>
          ))}
        </div>
        <div className="starter-links">
          <LinkButton tone="inherit" icon={Languages} onClick={() => go({ name: 'voices-add' })}>
            Outro idioma
          </LinkButton>
          <LinkButton tone="inherit" icon={Layers} onClick={() => go({ name: 'deck-new', kind: 'general' })}>
            Baralho sem idioma
          </LinkButton>
          <LinkButton tone="inherit" icon={Play} disabled={creating} onClick={openSample}>
            Abrir o exemplo com 20 frases em inglês
          </LinkButton>
        </div>
      </main>
    </div>
  )
}
