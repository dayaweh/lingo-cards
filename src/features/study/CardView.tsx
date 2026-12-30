import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Download, Plus, X } from 'lucide-react'
import { toAppError, type AppError, type Deck, type Rating, type Schedule, type StudyItem } from '../../api'
import { ctrl } from '../../app/platform'
import { useSettings } from '../../app/settings'
import { correct, type Correction } from '../../domain/dictation'
import { megabytes } from '../../domain/format'
import { forecast, gradedAt, intervalText, ratings, type Forecast } from '../../domain/fsrs'
import { languageName } from '../../domain/languages'
import { cardDuration } from '../../domain/session'
import { playSpeech, stopSpeech } from '../../services/speech'
import { Button, LinkButton, Notice, SpeakButton } from '../../ui'
import { useGrow } from '../../ui/grow'
import { AudioButtons, KeyHint, NoVoiceButton, StudyFooter, StudyHeader, textSize, useCardAudio } from './parts'
import { useShortcuts } from './shortcuts'
import { accentName, installedVoice, voiceToDownload, type useVoices } from './voice'

const gradeNames: Record<Rating, string> = { 1: 'Errei', 2: 'Difícil', 3: 'Bom', 4: 'Fácil' }

type Answer = { forecast: Forecast; correction: Correction | null }
type Props = {
  item: StudyItem
  deck: Deck
  voices: ReturnType<typeof useVoices>
  progress: { done: number; total: number }
  /** A pessoa escolheu seguir sem áudio neste baralho. */
  silent: boolean
  /** Cartões da sessão que só têm áudio e este baralho não pode tocar. */
  unplayable: number
  /** Há uma janela aberta por cima. */
  paused: boolean
  onSilent: () => void
  onOpenVoices: () => void
  /** Rejeita se não conseguir gravar; o cartão continua na tela. */
  onGrade: (rating: Rating, after: Schedule, durationMs: number, now: number) => Promise<void>
  onSkip: () => void
  onSkipUnplayable: () => void
  onExit: () => void
}

/** Um cartão, da frente à avaliação. Montado de novo a cada apresentação. */
export function CardView({ item, deck, voices, progress, silent, unplayable, paused, ...on }: Props) {
  const { card, mode } = item
  const { settings } = useSettings()
  const [shownAt] = useState(() => Date.now())
  const [typed, setTyped] = useState('')
  const [answer, setAnswer] = useState<Answer | null>(null)
  const [failure, setFailure] = useState<{ rating: Rating; error: AppError } | null>(null)
  const saving = useRef(false)
  const root = useRef<HTMLDivElement>(null)
  const typing = useGrow(typed)

  const isLanguage = deck.kind === 'language'
  const voice = installedVoice(deck, voices.voices, settings.defaultVoices)
  const audio = useCardAudio(voice?.id, card.front)
  const audioOnly = mode === 'listen' || mode === 'dictation'
  const blocked = isLanguage && !voice && audioOnly
  const askForVoice = blocked || (isLanguage && !voice && mode === 'read' && !silent)
  const revealed = answer !== null

  // Em Produção o áudio é a resposta, então só toca depois dela.
  const playNow = deck.autoplay && (mode !== 'produce' || revealed)
  const voiceId = voice?.id
  useEffect(() => {
    if (playNow && voiceId) void playSpeech({ voiceId, text: card.front })
  }, [playNow, voiceId, card.front])

  // Levar o foco ao título faz o leitor de tela anunciar o cartão e a resposta.
  let focusOn = mode === 'dictation' && !blocked ? 'field' : 'title'
  if (revealed) focusOn = 'answer'
  useEffect(() => {
    if (!paused) root.current?.querySelector<HTMLElement>(`[data-focus=${focusOn}]`)?.focus({ preventScroll: true })
  }, [paused, focusOn])

  const reveal = () => {
    if (answer) return
    setAnswer({
      forecast: forecast(item.schedule, Date.now(), settings),
      correction: mode === 'dictation' ? correct(typed, card.front) : null,
    })
  }
  const grade = async (rating: Rating) => {
    if (!answer || saving.current) return
    saving.current = true
    const now = Date.now()
    try {
      await on.onGrade(rating, gradedAt(answer.forecast[rating], now), cardDuration(shownAt, now), now)
    } catch (e) {
      setFailure({ rating, error: toAppError(e) })
    } finally {
      saving.current = false
    }
  }

  useShortcuts((action) => {
    if (action === 'exit') on.onExit()
    else if (action === 'listen' || action === 'slow') {
      if (revealed || mode !== 'produce') audio.toggle(action === 'slow')
    } else if (action !== 'main') void grade(action)
    else if (blocked) on.onSkipUnplayable()
    else reveal()
  })

  const phraseLang = deck.locale ?? undefined
  const header = <StudyHeader {...progress} onExit={on.onExit} />

  if (answer) {
    return (
      <div className="study back" ref={root}>
        {header}
        <main className="study-main scroll">
          {answer.correction ? (
            <DictationResult correction={answer.correction} typed={typed} lang={phraseLang}>
              <div className="phrase-pair">
                <SpeakButton voiceId={voiceId ?? null} text={card.front} />
                <div>
                  <p className="phrase" lang={phraseLang}>
                    {card.front}
                  </p>
                  {card.back && <p className="translation">{card.back}</p>}
                </div>
              </div>
            </DictationResult>
          ) : (
            <Solution item={item} lang={phraseLang} voiceId={voiceId ?? null} />
          )}
          <Details item={item} lang={phraseLang} voiceId={voiceId ?? null} divided={!answer.correction} />
        </main>
        <footer className="grades">
          {failure && (
            <Notice
              bad
              title="A avaliação não foi salva"
              action={
                <>
                  {(failure.error.code === 'conflict' || failure.error.code === 'not_found') && (
                    <LinkButton onClick={on.onSkip}>Pular cartão</LinkButton>
                  )}
                  <LinkButton onClick={() => void grade(failure.rating)}>Tentar de novo</LinkButton>
                </>
              }
            >
              {failure.error.message}
            </Notice>
          )}
          <fieldset className="grade-row" aria-label="Como foi?">
            {ratings.map((rating) => (
              <button
                key={rating}
                type="button"
                className={(answer.correction?.suggested ?? 3) === rating ? 'grade suggested' : 'grade'}
                data-rating={rating}
                onClick={() => void grade(rating)}
              >
                <span>
                  <strong>{gradeNames[rating]}</strong> <small>{intervalText(answer.forecast[rating])}</small>
                </span>
                <KeyHint>{rating}</KeyHint>
              </button>
            ))}
          </fieldset>
        </footer>
      </div>
    )
  }

  const front = {
    read: { title: card.front, hint: isLanguage ? 'Leia, ouça e repita em voz alta' : null },
    listen: { title: 'O que você ouviu?', hint: 'Ouça quantas vezes quiser' },
    produce: {
      title: card.back,
      hint: deck.locale && `Diga em ${languageName(deck.locale).toLowerCase()}, em voz alta`,
    },
    dictation: { title: 'Escreva o que ouvir', hint: null },
  }[mode]
  const footerText = {
    read: isLanguage ? 'Entendeu o que a frase diz?' : deck.name,
    listen: 'O texto aparece na resposta',
    produce: 'Falou a frase inteira?',
    dictation: settings.showShortcuts ? `R só funciona fora do campo. Aqui, use ${ctrl} + R` : null,
  }[mode]
  const size = mode === 'dictation' ? textSize('', 72) : textSize(front.title, 84)

  let controls = null
  if (askForVoice) {
    controls = (
      <MissingVoice
        deck={deck}
        voices={voices}
        onSilent={blocked ? undefined : on.onSilent}
        onOpenVoices={on.onOpenVoices}
      />
    )
  } else if (isLanguage && mode !== 'produce') {
    controls = voice ? (
      <AudioButtons audio={audio} hint={mode !== 'dictation' && <KeyHint>Tecla R</KeyHint>} />
    ) : (
      <NoVoiceButton onClick={on.onOpenVoices} />
    )
  }

  return (
    <div className={`study on-stage front ${mode}`} ref={root}>
      {header}
      <main className="study-main">
        <div className="front-text">
          <h1 style={size} tabIndex={-1} data-focus="title" lang={mode === 'read' ? phraseLang : undefined}>
            {front.title}
          </h1>
        </div>
        {front.hint && !askForVoice && <p className="front-hint">{front.hint}</p>}
        {controls}
        {mode === 'dictation' && !blocked && (
          <div className="dictation-field">
            <textarea
              ref={typing}
              rows={1}
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              aria-label="Sua resposta"
              aria-describedby="dictation-hint"
              data-focus="field"
              lang={phraseLang}
              spellCheck={false}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="off"
            />
            <p id="dictation-hint">Maiúsculas e pontuação não contam.</p>
          </div>
        )}
      </main>
      {blocked ? (
        <StudyFooter
          text="Isso não conta como erro"
          hint="Espaço"
          label={unplayable > 1 ? `Pular ${unplayable} cartões` : 'Pular'}
          onClick={on.onSkipUnplayable}
        />
      ) : (
        <StudyFooter
          text={askForVoice ? 'Isso não conta como erro' : footerText}
          extra={
            audio.error &&
            audioOnly && (
              <LinkButton
                tone="inherit"
                onClick={() => {
                  stopSpeech()
                  on.onSkip()
                }}
              >
                Pular sem avaliar
              </LinkButton>
            )
          }
          hint={mode === 'dictation' ? 'Enter' : 'Espaço'}
          label={mode === 'dictation' ? 'Conferir' : 'Mostrar resposta'}
          onClick={reveal}
        />
      )}
    </div>
  )
}

function MissingVoice({
  deck,
  voices: { voices, downloads, download, cancel },
  onSilent,
  onOpenVoices,
}: {
  deck: Deck
  voices: ReturnType<typeof useVoices>
  onSilent?: () => void
  onOpenVoices: () => void
}) {
  const { defaultVoices } = useSettings().settings
  const voice = voiceToDownload(deck, voices, defaultVoices)
  const state = voice && downloads[voice.id]
  const progress = state?.status === 'downloading' ? state : null
  const error = state?.status === 'failed' ? state.error.message : null
  return (
    <>
      <p className="front-hint">Falta a voz de {accentName(deck.locale!)}. O app não lê com sotaque de outro idioma.</p>
      <div className="missing-voice">
        {voice ? (
          <Button kind="sun" size="lg" icon={Download} disabled={!!progress} onClick={() => void download(voice)}>
            {progress
              ? `Baixando ${megabytes(progress.received)} de ${megabytes(progress.total)}`
              : `Baixar voz, ${megabytes(voice.sizeBytes)}`}
          </Button>
        ) : (
          <Button kind="sun" size="lg" onClick={onOpenVoices}>
            Ver vozes
          </Button>
        )}
        {voice && progress && (
          <Button kind="stage" size="lg" onClick={() => void cancel(voice.id)}>
            Cancelar
          </Button>
        )}
        {onSilent && (
          <Button kind="stage" size="lg" onClick={onSilent}>
            Estudar sem áudio
          </Button>
        )}
      </div>
      {error && (
        <p className="audio-error" role="alert">
          {error}
        </p>
      )}
    </>
  )
}

type SideProps = { item: StudyItem; lang?: string; voiceId: string | null }

/** Pergunta pequena em cima, resposta grande embaixo. Sem verso, a frase ocupa o lugar da resposta. */
function Solution({ item: { card, mode }, lang, voiceId }: SideProps) {
  const phrase = { text: card.front, lang, speak: <SpeakButton voiceId={voiceId} text={card.front} /> }
  const translation = { text: card.back, lang: undefined, speak: null }
  const [question, solution] = mode === 'read' && card.back.trim() ? [phrase, translation] : [translation, phrase]
  return (
    <section className="solution">
      {question.text.trim() && (
        <div className="question">
          {question.speak}
          <p lang={question.lang} style={textSize(question.text, 27)}>
            {question.text}
          </p>
        </div>
      )}
      <div className="answer">
        {solution.speak}
        <h1 tabIndex={-1} data-focus="answer" lang={solution.lang} style={textSize(solution.text, 60)}>
          {solution.text}
        </h1>
      </div>
    </section>
  )
}

function Details({ item: { card }, lang, voiceId, divided }: SideProps & { divided: boolean }) {
  const hasExample = !!(card.example.trim() || card.exampleTranslation.trim())
  if (!hasExample && !card.notes.trim()) return null
  return (
    <section className={divided ? 'details divided' : 'details'}>
      {hasExample && (
        <div className="example">
          <h2>Exemplo</h2>
          <div className="example-phrase">
            <SpeakButton voiceId={voiceId} text={card.example} />
            <p lang={lang}>{card.example}</p>
          </div>
          {card.exampleTranslation && <p className="muted">{card.exampleTranslation}</p>}
        </div>
      )}
      {card.notes.trim() && (
        <div className={hasExample ? 'notes' : 'notes alone'}>
          <h2>Anotações</h2>
          <p>{card.notes}</p>
        </div>
      )}
    </section>
  )
}

function DictationResult({
  correction: { parts, differences },
  typed,
  lang,
  children,
}: {
  correction: Correction
  typed: string
  lang?: string
  children: ReactNode
}) {
  let title = `Sua resposta tem ${differences} ${differences === 1 ? 'diferença' : 'diferenças'}`
  if (differences === 0) title = 'Resposta certa'
  else if (!typed.trim()) title = 'Você não escreveu nada'
  return (
    <section className="correction">
      <h1 tabIndex={-1} data-focus="answer">
        {title}
      </h1>
      <p className="diff" lang={lang}>
        {parts.map((part, i) => {
          if (part.kind === 'equal') return <span key={i}>{part.text} </span>
          const extra = part.kind === 'extra'
          const Tag = extra ? 'del' : 'ins'
          const Icon = extra ? X : Plus
          return (
            <Tag key={i}>
              <Icon size={22} strokeWidth={3} aria-hidden />
              <span className="sr-only" lang="pt-BR">
                {extra ? 'você escreveu ' : 'faltou ou era assim: '}
              </span>
              <span className="word">{part.text}</span>{' '}
            </Tag>
          )
        })}
      </p>
      {differences > 0 && (
        <div className="legend" aria-hidden>
          <span className="extra">
            <X size={18} strokeWidth={3} /> você escreveu
          </span>
          <span className="missing">
            <Plus size={18} strokeWidth={3} /> faltou ou era assim
          </span>
        </div>
      )}
      {children}
    </section>
  )
}
