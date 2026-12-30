import { useCallback } from 'react'
import { api } from '../../api'
import { useRouter } from '../../app/router'
import { useSettings } from '../../app/settings'
import { TopBar } from '../../app/TopBar'
import { LoadError, useLoad } from '../../app/useLoad'
import { plural } from '../../domain/format'
import { modeInfo } from '../../domain/languages'
import type { Progress } from '../../domain/progress'
import { percent, stats, type Rate, type Stats } from '../../domain/stats'
import { Button } from '../../ui'
import './stats.css'

const days = (n: number) => plural(n, 'dia', 'dias')

export default function StatsPage() {
  const { dayStartHour } = useSettings().settings
  const load = useCallback(async () => {
    const log = await api.reviewLog()
    return log.length ? stats(log, Date.now(), dayStartHour) : null
  }, [dayStartHour])
  const { data, error, reload } = useLoad(load)
  return (
    <div className="page">
      <TopBar />
      <main className="page-body stats">
        {error ? (
          <LoadError error={error} retry={reload} />
        ) : data ? (
          <Numbers data={data} />
        ) : (
          data === null && <Empty />
        )}
      </main>
    </div>
  )
}

function Empty() {
  const { go } = useRouter()
  return (
    <>
      <h1>Nada por aqui ainda</h1>
      <p className="lead">Estude o primeiro cartão para ver sua sequência, seus acertos e os cartões de cada dia.</p>
      <Button onClick={() => go({ name: 'home' })}>Ir para os baralhos</Button>
    </>
  )
}

function Numbers({ data }: { data: Stats }) {
  return (
    <>
      <Streak {...data.progress} />
      <div className="columns">
        <Week week={data.week} />
        <div className="rates">
          <RateBlock title="Acertos hoje" rate={data.today} none="Nenhum cartão hoje" />
          <RateBlock title="Acertos em 30 dias" rate={data.month} none="Nenhum cartão em 30 dias" />
          {data.modes.length > 0 && (
            <section>
              <h2>Por modo, em 30 dias</h2>
              <dl>
                {data.modes.map(({ mode, rate }) => (
                  <div key={mode}>
                    <dt>{modeInfo[mode].name}</dt>
                    <dd>{percent(rate)}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}
        </div>
      </div>
    </>
  )
}

function Streak({ streak, bestStreak }: Progress) {
  return (
    <>
      <h1>{streak ? `${days(streak)} ${streak === 1 ? 'seguido' : 'seguidos'}` : 'Nenhum dia seguido'}</h1>
      <p className="lead">
        {streak === bestStreak
          ? 'É a sua maior sequência até agora.'
          : `Sua maior sequência foi de ${days(bestStreak)}.`}
      </p>
    </>
  )
}

function RateBlock({ title, rate, none }: { title: string; rate: Rate; none: string }) {
  return (
    <section>
      <h2>{title}</h2>
      {rate.total > 0 && <strong>{percent(rate)}</strong>}
      <p>
        {rate.total > 0 ? `${rate.right.toLocaleString('pt-BR')} de ${plural(rate.total, 'cartão', 'cartões')}` : none}
      </p>
    </section>
  )
}

/** `day` conta dias desde 1970, sem fuso. */
const weekday = (day: number, style: 'short' | 'long') =>
  new Date(day * 86_400_000).toLocaleDateString('pt-BR', { weekday: style, timeZone: 'UTC' }).replace('.', '')

function Week({ week }: { week: Stats['week'] }) {
  const { dailyGoal } = useSettings().settings
  const top = Math.max(dailyGoal, ...week.map((d) => d.cards))
  const height = (cards: number) => `${(cards / top) * 100}%`
  return (
    <section className="week">
      <h2>Cartões por dia</h2>
      <p className="sr-only">A meta é de {plural(dailyGoal, 'cartão', 'cartões')} por dia.</p>
      <div className="plot">
        <div className="goal-line" style={{ bottom: height(dailyGoal) }} aria-hidden>
          meta {dailyGoal}
        </div>
        <ol>
          {week.map(({ day, cards }, i) => {
            const today = i === week.length - 1
            return (
              <li key={day} className={today ? 'today' : undefined}>
                <span className="sr-only">
                  {today ? 'hoje' : weekday(day, 'long')}: {plural(cards, 'cartão', 'cartões')}
                </span>
                <div className="bar" aria-hidden>
                  <b>{cards}</b>
                  <div style={{ height: height(cards) }} />
                </div>
                <span aria-hidden>{today ? 'hoje' : weekday(day, 'short')}</span>
              </li>
            )
          })}
        </ol>
      </div>
    </section>
  )
}
