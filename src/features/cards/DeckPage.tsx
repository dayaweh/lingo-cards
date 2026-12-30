import { useCallback, useEffect, useRef, useState } from 'react'
import { ClipboardList, Ellipsis, FileUp, Pencil, Plus, Search, Trash, X } from 'lucide-react'
import { api, type Card, type Deck, type Voice } from '../../api'
import { useRouter } from '../../app/router'
import { useSettings } from '../../app/settings'
import { TopBar } from '../../app/TopBar'
import { dayRange, describeDue } from '../../domain/day'
import { plural } from '../../domain/format'
import { languageOf, localeName } from '../../domain/languages'
import { useVoiceDownloads } from '../../services/voiceDownloads'
import { installedVoice, voiceToDownload } from '../study/voice'
import { Button, Cover, IconButton, LinkButton, Select, SpeakButton, Tag } from '../../ui'
import { sumCounts } from '../decks/today'
import { findDeck, LoadError, useLoad } from '../../app/useLoad'
import { DeleteCard } from './DeleteCard'
import './cards.css'

export default function DeckPage({ deckId }: { deckId: number }) {
  const { dayStartHour } = useSettings().settings
  const load = useCallback(async () => {
    const [deck, tags, voices, counts] = await Promise.all([
      findDeck(deckId),
      api.listTags(deckId),
      api.listVoices().catch(() => null),
      api.studyCounts(dayRange(Date.now(), dayStartHour)).catch(() => null),
    ])
    return { deck, tags, voices, due: counts && sumCounts(counts, { deckId }) }
  }, [deckId, dayStartHour])
  const { data, error, reload } = useLoad(load)
  return (
    <div className="page">
      <TopBar />
      <main className="page-body deck-page">
        {error && <LoadError error={error} retry={reload} />}
        {data && (
          <>
            <DeckHeader {...data} />
            {data.deck.cardCount ? <Cards {...data} onDeleted={reload} /> : <EmptyDeck deck={data.deck} />}
          </>
        )}
      </main>
    </div>
  )
}

function DeckHeader({ deck, voices, due }: { deck: Deck; voices: Voice[] | null; due: number | null }) {
  const { go } = useRouter()
  const { isInstalled } = useVoiceDownloads()
  const { defaultVoices } = useSettings().settings
  const all = voices?.map((v) => ({ ...v, installed: isInstalled(v) })) ?? []
  const voice = installedVoice(deck, all, defaultVoices) ?? voiceToDownload(deck, all, defaultVoices)
  const installed = !!voice?.installed
  const count = deck.cardCount ? plural(deck.cardCount, 'cartão', 'cartões') : 'Nenhum cartão ainda'
  const voiceText = voice ? `, voz ${voice.name}${installed ? '' : ' ainda não baixada'}` : ''
  return (
    <header className="deck-header">
      <Cover size="sm" word={deck.coverWord} color={deck.coverColor} />
      <div className="text">
        <h1>{deck.name}</h1>
        <p className="muted">
          {deck.locale && `${localeName(deck.locale)}. `}
          {count}
          {deck.cardCount > 0 && voiceText}.
          {deck.cardCount > 0 && voice && !installed && (
            <LinkButton onClick={() => go({ name: 'voices', language: languageOf(voice.locale) })}>
              Ver vozes
            </LinkButton>
          )}
        </p>
      </div>
      <Button kind="ghost" size="sm" onClick={() => go({ name: 'deck-edit', deckId: deck.id })}>
        Editar baralho
      </Button>
      {deck.cardCount > 0 && due !== 0 && (
        <Button kind="sun" size="sm" onClick={() => go({ name: 'study', deckId: deck.id })}>
          {due === null ? 'Estudar' : `Estudar ${due}`}
        </Button>
      )}
    </header>
  )
}

function EmptyDeck({ deck }: { deck: Deck }) {
  const { go } = useRouter()
  const language = deck.kind === 'language'
  return (
    <section className="empty-deck">
      <h2>{language ? 'Qual frase você quer saber falar?' : 'O que você quer lembrar?'}</h2>
      <p className="muted">
        {language
          ? 'Escreva uma, cole várias de uma vez ou traga uma planilha.'
          : 'Escreva um cartão, cole vários de uma vez ou traga uma planilha.'}
      </p>
      <div className="row">
        <Button icon={Plus} onClick={() => go({ name: 'card-new', deckId: deck.id })}>
          Escrever um cartão
        </Button>
        <Button kind="ghost" icon={ClipboardList} onClick={() => go({ name: 'paste', deckId: deck.id })}>
          Colar lista
        </Button>
        <Button kind="ghost" icon={FileUp} onClick={() => go({ name: 'import', deckId: deck.id })}>
          Importar CSV
        </Button>
      </div>
    </section>
  )
}

const searchDelay = 200

function Cards({
  deck,
  tags,
  voices,
  onDeleted,
}: {
  deck: Deck
  tags: string[]
  voices: Voice[] | null
  onDeleted: () => void
}) {
  const { go, forget } = useRouter()
  const [text, setText] = useState('')
  const [search, setSearch] = useState('')
  const [chosenTag, setTag] = useState('')
  const [deleting, setDeleting] = useState<Card>()
  const field = useRef<HTMLInputElement>(null)
  // A tag some da lista quando o último cartão dela é apagado.
  const tag = tags.includes(chosenTag) ? chosenTag : ''

  useEffect(() => {
    const timer = setTimeout(() => setSearch(text.trim()), searchDelay)
    return () => clearTimeout(timer)
  }, [text])

  const { data, error, reload } = useLoad(
    useCallback(
      async () => ({ search, tag, now: Date.now(), cards: await api.listCards(deck.id, search, tag || null) }),
      [deck.id, search, tag],
    ),
  )
  const { isInstalled } = useVoiceDownloads()
  // Sem a lista de vozes, o botão aparece e o próprio áudio avisa se faltar a voz.
  const { defaultVoices } = useSettings().settings
  const usable = voices?.map((v) => ({ ...v, installed: isInstalled(v) }))
  const voiceId = usable ? (installedVoice(deck, usable, defaultVoices)?.id ?? null) : deck.voiceId
  const nothing = data?.cards.length === 0

  function clear() {
    setText('')
    setSearch('')
    setTag('')
    field.current?.focus()
  }

  return (
    <>
      <div className="card-tools">
        <div className="search">
          <Search size={20} aria-hidden />
          <input
            ref={field}
            className="control"
            aria-label="Buscar nos cartões"
            placeholder="Buscar nos cartões"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => e.key === 'Escape' && setText('')}
          />
          {text && (
            <IconButton
              icon={X}
              label="Apagar busca"
              onClick={() => {
                setText('')
                field.current?.focus()
              }}
            />
          )}
        </div>
        {tags.length > 0 && (
          <Select
            label="Filtrar por tag"
            value={tag}
            options={[{ value: '', label: 'Todas as tags' }, ...tags.map((t) => ({ value: t, label: t }))]}
            onChange={(e) => setTag(e.target.value)}
          />
        )}
        <span className="push" />
        {!nothing && (
          <>
            <LinkButton icon={ClipboardList} onClick={() => go({ name: 'paste', deckId: deck.id })}>
              Colar lista
            </LinkButton>
            <LinkButton icon={FileUp} onClick={() => go({ name: 'import', deckId: deck.id })}>
              Importar CSV
            </LinkButton>
          </>
        )}
        <Button size="sm" icon={Plus} onClick={() => go({ name: 'card-new', deckId: deck.id })}>
          Novo cartão
        </Button>
      </div>
      {error && <LoadError error={error} retry={reload} />}
      {data && !nothing && (
        <CardList
          key={`${data.search}\n${data.tag}`}
          cards={data.cards}
          now={data.now}
          voiceId={voiceId}
          onEdit={(card) => go({ name: 'card-edit', deckId: deck.id, cardId: card.id })}
          onDelete={setDeleting}
        />
      )}
      {data && nothing && (
        <section className="no-results" aria-live="polite">
          <h2>
            Nenhum cartão{data.search && ` com "${data.search}"`}
            {data.tag && ` na tag ${data.tag}`}
          </h2>
          <div className="row">
            {data.search && (
              <Button icon={Plus} onClick={() => go({ name: 'card-new', deckId: deck.id, front: data.search })}>
                Criar cartão com "{data.search}"
              </Button>
            )}
            <LinkButton onClick={clear}>Limpar busca</LinkButton>
          </div>
        </section>
      )}
      {deleting && (
        <DeleteCard
          card={deleting}
          onClose={() => setDeleting(undefined)}
          onDeleted={() => {
            forget((r) => 'cardId' in r && r.cardId === deleting.id)
            setDeleting(undefined)
            reload()
            onDeleted()
            field.current?.focus()
          }}
        />
      )}
    </>
  )
}

const pageSize = 100

/** Mostra aos poucos: milhares de linhas de uma vez travariam a busca. */
function CardList({
  cards,
  now,
  voiceId,
  onEdit,
  onDelete,
}: {
  cards: Card[]
  now: number
  voiceId: string | null
  onEdit: (card: Card) => void
  onDelete: (card: Card) => void
}) {
  const { dayStartHour } = useSettings().settings
  const [shown, setShown] = useState(pageSize)
  const more = useRef<HTMLDivElement>(null)
  const hasMore = shown < cards.length
  useEffect(() => {
    if (!hasMore) return
    const observer = new IntersectionObserver(([entry]) => entry?.isIntersecting && setShown((n) => n + pageSize), {
      rootMargin: '800px',
    })
    observer.observe(more.current!)
    return () => observer.disconnect()
  }, [hasMore])
  return (
    <>
      <ul className="card-list">
        {cards.slice(0, shown).map((card) => {
          const due = card.nextDue === null ? 'novo' : describeDue(card.nextDue, now, dayStartHour)
          return (
            <li key={card.id}>
              <SpeakButton voiceId={voiceId} text={card.front} />
              <button type="button" className="texts" onClick={() => onEdit(card)}>
                <strong>{card.front}</strong>
                <span>{card.back}</span>
              </button>
              <span className="tags" title={card.tags.join(', ')}>
                {card.tags.slice(0, 2).map((t) => (
                  <Tag key={t}>{t}</Tag>
                ))}
                {card.tags.length > 2 && <Tag>+{card.tags.length - 2}</Tag>}
              </span>
              <span className={due === 'hoje' ? 'due today' : 'due'}>{due}</span>
              <Ellipsis className="hint-more" size={20} aria-hidden />
              <span className="actions">
                <IconButton icon={Pencil} label="Editar cartão" onClick={() => onEdit(card)} />
                <IconButton icon={Trash} label="Excluir cartão" className="danger" onClick={() => onDelete(card)} />
              </span>
            </li>
          )
        })}
      </ul>
      {hasMore && (
        <div ref={more} className="more">
          <LinkButton onClick={() => setShown(shown + pageSize)}>Mostrar mais cartões</LinkButton>
        </div>
      )}
    </>
  )
}
