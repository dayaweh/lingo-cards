import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { api, type Mode, type StudyItem } from '../../api'
import { useRouter } from '../../app/router'
import { useSettings } from '../../app/settings'
import { TopBar } from '../../app/TopBar'
import { dayRange } from '../../domain/day'
import { plural } from '../../domain/format'
import { progress, type Progress } from '../../domain/progress'
import { itemKey, summary, type Session } from '../../domain/session'
import { Button } from '../../ui'
import { Segments, StudyFooter } from './parts'
import { useShortcuts } from './shortcuts'
import { playFinished } from './sounds'

export type Scope = { deckId?: number; mode?: Mode }

/** Quantos cartões já estudados vencem amanhã. A contagem do dia somaria também os novos e os atrasados. */
async function returningTomorrow(now: number, startHour: number): Promise<number> {
  const day = dayRange(now, startHour, 1)
  const items = await api.studyQueue({}, day)
  return items.filter((i) => i.schedule && i.schedule.due >= day.start).length
}

/** Cartões novos que `extraNew` traria, sem contar os pulados nesta sessão. */
async function newAvailable(scope: Scope, extraNew: number, now: number, startHour: number, skipped: Set<string>) {
  if (extraNew <= 0) return 0
  const items: StudyItem[] = await api.studyQueue({ ...scope, extraNew }, dayRange(now, startHour))
  return Math.min(extraNew, items.filter((i) => !i.schedule && !skipped.has(itemKey(i))).length)
}

const CONFETTI = [
  [770, 90, 18],
  [830, 150, -24],
  [1090, 110, 40],
  [1040, 250, 12],
  [800, 310, 60],
  [900, 70, -14],
  [1000, 170, 33],
  [840, 240, 75],
  [1120, 330, -30],
  [770, 220, 8],
  [950, 340, 50],
  [1140, 210, 20],
] as const

function Confetti() {
  return (
    <div className="confetti" aria-hidden>
      {CONFETTI.map(([x, y, turn], i) => (
        <span
          key={x + y}
          style={{ left: `${x / 12}%`, top: y, rotate: `${turn}deg`, animationDelay: `${i * 35}ms` } as CSSProperties}
        />
      ))}
    </div>
  )
}

const useHeadingFocus = (ready: boolean) => {
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (ready) heading.current?.focus()
  }, [ready])
  return heading
}

type FinishProps = { session: Session; skipped: Set<string>; scope: Scope; onMore: (extraNew: number) => void }

export function Finish({ session, skipped, scope: { deckId, mode }, onMore }: FinishProps) {
  const { settings } = useSettings()
  const { go } = useRouter()
  const { dailyGoal, dayStartHour } = settings
  const [now] = useState(() => Date.now())
  const [data, setData] = useState<{ day: Progress | null; tomorrow: number; more: number } | null>(null)
  const heading = useHeadingFocus(data !== null)

  useEffect(() => {
    let active = true
    const load = async () => {
      // As revisões já estão gravadas: se um número não puder ser lido, a tela só o omite.
      const day = await api.reviewLog().then(
        (log) => progress(log, now, dayStartHour),
        () => null,
      )
      const [tomorrow, more] = await Promise.all([
        returningTomorrow(now, dayStartHour).catch(() => 0),
        newAvailable({ deckId, mode }, day ? dailyGoal - day.today : 0, now, dayStartHour, skipped).catch(() => 0),
      ])
      if (active) setData({ day, tomorrow, more })
    }
    void load()
    return () => {
      active = false
    }
  }, [deckId, mode, now, dailyGoal, dayStartHour, skipped])

  const { cards, firstTry, durationMs, hardest } = summary(session)
  const studied = cards > 0
  const { sounds } = settings
  useEffect(() => {
    if (sounds && studied) playFinished()
  }, [sounds, studied])

  const leave = () => go({ name: 'home' })
  useShortcuts((action) => {
    if (action === 'main' || action === 'exit') leave()
  })
  if (!data) return <div className="study on-stage" />

  const { day, tomorrow, more } = data
  const reached = studied && day !== null && day.today >= dailyGoal
  const calm = settings.reduceMotion || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  const returning =
    tomorrow > 0 && `Amanhã ${tomorrow === 1 ? 'volta' : 'voltam'} ${plural(tomorrow, 'cartão', 'cartões')}`

  if (day && !reached) {
    const left = dailyGoal - day.today
    const goal = `${left === 1 ? 'Falta' : 'Faltam'} ${plural(left, 'cartão', 'cartões')} para a meta de hoje.`
    return (
      <div className="study on-stage finish">
        <main className="study-main scroll">
          <h1 ref={heading} tabIndex={-1}>
            {studied ? 'Sessão concluída' : 'Nada foi avaliado'}
          </h1>
          <p className="lead">
            {!studied && 'Os cartões pulados continuam na fila. '}
            {left > 0 && goal}
            {day.today > 0 && ' Sua sequência já está garantida.'}
          </p>
          <Segments className="goal-row" done={day.today} total={dailyGoal} />
          {more > 0 && (
            <Button kind="sun" size="lg" onClick={() => onMore(more)}>
              Aprender mais {more}
            </Button>
          )}
        </main>
        <StudyFooter
          text={`${day.today} de ${plural(dailyGoal, 'cartão', 'cartões')} hoje`}
          hint="Enter"
          label="Voltar aos baralhos"
          onClick={leave}
        />
      </div>
    )
  }

  const minutes = Math.max(1, Math.round(durationMs / 60_000))
  return (
    <div className="study on-stage finish">
      {reached && settings.celebrate && !calm && <Confetti />}
      <main className="study-main scroll">
        <h1 ref={heading} tabIndex={-1}>
          {reached ? 'Meta batida.' : 'Sessão concluída'}
          {reached && day.streak > 1 && <span>{day.streak} dias seguidos</span>}
        </h1>
        <dl className="totals">
          {[
            [cards, cards === 1 ? 'cartão revisado' : 'cartões revisados'],
            [firstTry, firstTry === 1 ? 'lembrado de primeira' : 'lembrados de primeira'],
            [`${minutes} min`, 'de estudo'],
          ].map(([value, label]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        {hardest.length > 0 && (
          <p className="hardest">
            Mais difíceis hoje:{' '}
            {hardest.map((f) => `"${f.length > 60 ? `${f.slice(0, 60).trimEnd()}…` : f}"`).join(', ')}
          </p>
        )}
      </main>
      <StudyFooter text={returning} hint="Enter" label="Concluir" onClick={leave} />
    </div>
  )
}

/** Quantos novos a pessoa adianta de cada vez quando não há mais nada para hoje. */
const AHEAD = 5

export function NothingToday({
  scope: { deckId, mode },
  onMore,
}: {
  scope: Scope
  onMore: (extraNew: number) => void
}) {
  const { settings } = useSettings()
  const { go } = useRouter()
  const { dayStartHour } = settings
  const [data, setData] = useState<{ tomorrow: number; more: number } | null>(null)
  const heading = useHeadingFocus(data !== null)
  useEffect(() => {
    let active = true
    const now = Date.now()
    void Promise.all([
      returningTomorrow(now, dayStartHour).catch(() => 0),
      newAvailable({ deckId, mode }, AHEAD, now, dayStartHour, new Set()).catch(() => 0),
    ]).then(([tomorrow, more]) => active && setData({ tomorrow, more }))
    return () => {
      active = false
    }
  }, [deckId, mode, dayStartHour])

  const leave = () => go({ name: 'home' })
  useShortcuts((action) => {
    if (action === 'main' || action === 'exit') leave()
  })
  if (!data) return <div className="study on-stage" />
  return (
    <div className="study on-stage finish nothing">
      <TopBar />
      <main className="study-main scroll">
        <h1 ref={heading} tabIndex={-1}>
          Tudo em dia
        </h1>
        <p className="lead">
          {data.tomorrow > 0
            ? `A próxima revisão é amanhã, com ${plural(data.tomorrow, 'cartão', 'cartões')}.`
            : 'Não há cartões para estudar agora.'}
        </p>
        {data.more > 0 && (
          <Button kind="stage" size="lg" onClick={() => onMore(data.more)}>
            Adiantar cartões novos
          </Button>
        )}
      </main>
      <StudyFooter hint="Enter" label="Voltar aos baralhos" onClick={leave} />
    </div>
  )
}
