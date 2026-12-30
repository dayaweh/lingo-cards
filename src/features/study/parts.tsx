import type { CSSProperties, ReactNode } from 'react'
import { LoaderCircle, RotateCw, Square, Volume2, VolumeX, X } from 'lucide-react'
import { useSettings } from '../../app/settings'
import { stopSpeech, useSpeech } from '../../services/speech'
import { Button } from '../../ui'

/** Dica de tecla, que a pessoa pode esconder nos ajustes. */
export function KeyHint({ children }: { children: ReactNode }) {
  const { settings } = useSettings()
  return settings.showShortcuts ? <span className="key-hint">{children}</span> : null
}

/** Uma casa por cartão, até 20; acima disso, cada casa vale uma fração. */
export function Segments({ done, total, className }: { done: number; total: number; className: string }) {
  const size = Math.min(Math.max(total, 1), 20)
  const filled = total > 0 ? Math.min(size, Math.floor((done / total) * size)) : 0
  return (
    <div className={className} aria-hidden>
      {Array.from({ length: size }, (_, i) => (
        <span key={i} className={i < filled ? 'on' : undefined} />
      ))}
    </div>
  )
}

export function StudyHeader({ done, total, onExit }: { done: number; total: number; onExit: () => void }) {
  return (
    <header className="study-header">
      <button type="button" className="quit" aria-label="Sair da sessão" title="Sair da sessão" onClick={onExit}>
        <X size={28} aria-hidden />
      </button>
      <Segments className="segments" done={done} total={total} />
      <span className="count">
        <span aria-hidden>
          {done}/{total}
        </span>
        <span className="sr-only">
          {done} de {total} avaliados
        </span>
      </span>
    </header>
  )
}

/** Rodapé azul com a ação principal, a mesma da tecla indicada. */
export function StudyFooter({
  text,
  extra,
  hint,
  label,
  onClick,
}: {
  text?: ReactNode
  extra?: ReactNode
  hint: string
  label: string
  onClick: () => void
}) {
  return (
    <footer className="study-footer">
      <span className="text">{text}</span>
      {extra}
      <KeyHint>{hint}</KeyHint>
      <Button kind="white" onClick={onClick}>
        {label}
      </Button>
    </footer>
  )
}

/**
 * Tamanho da letra em faixas, menor para textos longos ou com uma palavra que não caberia na linha.
 * `base` é o tamanho da tela aprovada, para frases curtas.
 */
export function textSize(text: string, base: number): CSSProperties {
  const steps: [number, number][] = [
    [70, 1],
    [120, 0.76],
    [220, 0.57],
    [400, 0.43],
  ]
  const scale = steps.find(([length]) => text.length <= length)?.[1] ?? 0.34
  const longestWord = Math.max(1, ...text.split(/\s+/).map((w) => w.length))
  const size = Math.max(22, Math.min(base * scale, 1000 / (0.58 * longestWord)))
  return { '--size': Math.round(size) } as CSSProperties
}

export function useCardAudio(voiceId: string | undefined, text: string) {
  const speech = useSpeech()
  const status = (slow: boolean) => (voiceId ? speech.statusOf({ voiceId, text, slow }) : 'idle')
  const normal = status(false)
  const slow = status(true)
  return {
    normal,
    slow,
    error: normal === 'error' || slow === 'error' ? speech.error : null,
    /** Toca, ou para se este mesmo áudio estiver tocando. */
    toggle: (asSlow: boolean) => {
      if (!voiceId || status(asSlow) === 'loading') return
      if (status(asSlow) === 'playing') stopSpeech()
      else void speech.play({ voiceId, text, slow: asSlow })
    },
  }
}
export type CardAudio = ReturnType<typeof useCardAudio>

const hearStates = {
  idle: { icon: Volume2, label: 'Ouvir' },
  loading: { icon: LoaderCircle, label: 'Gerando' },
  playing: { icon: Square, label: 'Parar' },
  error: { icon: RotateCw, label: 'De novo' },
}

export function AudioButtons({ audio, hint }: { audio: CardAudio; hint?: ReactNode }) {
  const state = audio.error ? 'error' : audio.normal
  const { icon: Icon, label } = hearStates[state]
  const slowOn = audio.slow === 'loading' || audio.slow === 'playing'
  return (
    <div className="audio">
      <div className="audio-row">
        <button type="button" className="hear" onClick={() => audio.toggle(audio.slow === 'error')}>
          <Icon size={46} aria-hidden className={state === 'loading' ? 'spin' : undefined} />
          {label}
        </button>
        <button
          type="button"
          className="slow"
          aria-pressed={slowOn}
          aria-busy={audio.slow === 'loading'}
          onClick={() => audio.toggle(true)}
        >
          Devagar
        </button>
        {hint}
      </div>
      {audio.error && (
        <p className="audio-error" role="alert">
          {audio.error.message}
        </p>
      )}
    </div>
  )
}

/** No lugar de Ouvir quando a pessoa escolheu estudar sem áudio. */
export function NoVoiceButton({ onClick }: { onClick: () => void }) {
  return (
    <div className="audio">
      <button type="button" className="hear no-voice" onClick={onClick}>
        <VolumeX size={36} aria-hidden />
        Baixar voz
      </button>
    </div>
  )
}
