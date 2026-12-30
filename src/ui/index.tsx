import {
  useEffect,
  useId,
  useRef,
  type ButtonHTMLAttributes,
  type CSSProperties,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react'
import { CircleAlert, LoaderCircle, Square, Volume2, type LucideIcon } from 'lucide-react'
import type { CoverColor } from '../api/types'
import { useSpeech } from '../services/speech'
import { useGrow } from './grow'
import './tokens.css'
import './ui.css'

const cx = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(' ')

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  kind?: 'main' | 'sun' | 'ghost' | 'danger' | 'stage' | 'white'
  size?: 'sm' | 'md' | 'lg'
  icon?: LucideIcon
}
export function Button({ kind = 'main', size = 'md', icon: Icon, className, children, ...props }: ButtonProps) {
  return (
    <button type="button" className={cx('btn', kind, size, className)} {...props}>
      {Icon && <Icon size={size === 'lg' ? 26 : 21} aria-hidden />}
      {children}
    </button>
  )
}

type LinkButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  icon?: LucideIcon
  tone?: 'link' | 'danger' | 'inherit'
}
export function LinkButton({ icon: Icon, tone = 'link', className, children, ...props }: LinkButtonProps) {
  return (
    <button type="button" className={cx('link-btn', tone, className)} {...props}>
      {Icon && <Icon size={20} aria-hidden />}
      {children}
    </button>
  )
}

/** Botão só com ícone: o `label` é lido por leitores de tela e aparece ao passar o mouse. */
export function IconButton({
  icon: Icon,
  label,
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { icon: LucideIcon; label: string }) {
  return (
    <button type="button" className={cx('icon-btn', className)} aria-label={label} title={label} {...props}>
      <Icon size={20} aria-hidden />
    </button>
  )
}

/** Botão pequeno de áudio. Clicar de novo para. Não aparece sem voz ou sem texto. */
export function SpeakButton({ voiceId, text }: { voiceId: string | null; text: string }) {
  const speech = useSpeech()
  if (!voiceId || !text.trim()) return null
  const status = speech.statusOf({ voiceId, text })
  const Icon = { idle: Volume2, loading: LoaderCircle, playing: Square, error: CircleAlert }[status]
  const label = { idle: 'Ouvir', loading: 'Gerando áudio', playing: 'Parar', error: 'O áudio falhou. Tentar de novo' }[
    status
  ]
  return (
    <button
      type="button"
      className="speak"
      aria-label={label}
      title={label}
      onClick={() => (status === 'playing' ? speech.stop() : void speech.play({ voiceId, text }))}
    >
      <Icon size={24} aria-hidden className={status === 'loading' ? 'spin' : undefined} />
    </button>
  )
}

type FieldProps = { label: string; hint?: ReactNode; error?: string; big?: boolean }
function Field({ label, hint, error, id, children }: FieldProps & { id: string; children: ReactNode }) {
  return (
    <div className="field">
      <label className="label" htmlFor={id}>
        {label}
      </label>
      {children}
      {(error || hint) && (
        <div className={cx('hint', !!error && 'error')} id={`${id}-hint`} role={error ? 'alert' : undefined}>
          {error || hint}
        </div>
      )}
    </div>
  )
}
const describe = (id: string, { hint, error }: FieldProps) => ({
  id,
  'aria-describedby': hint || error ? `${id}-hint` : undefined,
  'aria-invalid': error ? true : undefined,
})

export function TextField({ label, hint, error, big, ...props }: FieldProps & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId()
  const field = { label, hint, error }
  return (
    <Field {...field} id={id}>
      <input className={cx('control', big && 'big')} autoComplete="off" {...describe(id, field)} {...props} />
    </Field>
  )
}

/** `grow` começa com uma linha e cresce com o texto. */
export function TextArea({
  label,
  hint,
  error,
  big,
  grow,
  ...props
}: FieldProps & { grow?: boolean } & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const area = useGrow(props.value, !!grow)
  const id = useId()
  const field = { label, hint, error }
  return (
    <Field {...field} id={id}>
      <textarea
        ref={area}
        rows={grow ? 1 : undefined}
        className={cx('control', big && 'big', grow && 'grow')}
        {...describe(id, field)}
        {...props}
      />
    </Field>
  )
}

export type Option = { value: string; label: string }
const optionList = (options: Option[]) =>
  options.map((o) => (
    <option key={o.value} value={o.value}>
      {o.label}
    </option>
  ))

export function SelectField({
  label,
  hint,
  error,
  options,
  ...props
}: FieldProps & SelectHTMLAttributes<HTMLSelectElement> & { options: Option[] }) {
  const id = useId()
  const field = { label, hint, error }
  return (
    <Field {...field} id={id}>
      <select className="control" {...describe(id, field)} {...props}>
        {optionList(options)}
      </select>
    </Field>
  )
}

/** Lista compacta sem rótulo visível, para usar dentro de `SettingRow` e barras. */
export function Select({
  label,
  options,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement> & { label: string; options: Option[] }) {
  return (
    <select className="control sm" style={{ width: 'auto' }} aria-label={label} {...props}>
      {optionList(options)}
    </select>
  )
}

export function Toggle({
  label,
  checked,
  onChange,
  disabled,
}: {
  label: string
  checked: boolean
  onChange: (on: boolean) => void
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      role="switch"
      className="toggle"
      aria-label={label}
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
    />
  )
}

export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  disabled,
}: {
  label: string
  value: T
  options: { value: T; label: string }[]
  onChange: (value: T) => void
  disabled?: boolean
}) {
  const name = useId()
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <label key={o.value}>
          <input
            type="radio"
            name={name}
            checked={o.value === value}
            disabled={disabled}
            onChange={() => onChange(o.value)}
          />
          {o.label}
        </label>
      ))}
    </div>
  )
}

export function SettingRow({ title, detail, children }: { title: string; detail?: ReactNode; children?: ReactNode }) {
  return (
    <div className="setting">
      <div className="text">
        <strong>{title}</strong>
        {detail && <span>{detail}</span>}
      </div>
      {children}
    </div>
  )
}

export const Tag = ({ children }: { children: ReactNode }) => <span className="tag">{children}</span>

export const coverColors: { value: CoverColor; label: string }[] = [
  { value: 'blue', label: 'Azul' },
  { value: 'sun', label: 'Amarelo' },
  { value: 'coral', label: 'Coral' },
  { value: 'navy', label: 'Azul-escuro' },
  { value: 'mint', label: 'Verde' },
]
/** Montinho de cartões do baralho. Decorativa: o nome do baralho fica sempre ao lado. */
export function Cover({ word, color, size, flat }: { word: string; color: CoverColor; size?: 'sm'; flat?: boolean }) {
  const style = {
    '--cover': `var(--cover-${color})`,
    '--cover-edge': color === 'navy' ? 'var(--navy-edge)' : undefined,
    '--cover-ink': color === 'sun' ? 'var(--navy)' : '#fff',
  } as CSSProperties
  // Palavras longas encolhem para caber.
  const scale = Math.min(1, 11 / Math.max(1, word.length))
  return (
    <span className={cx('cover', size, flat && 'flat')} style={style} aria-hidden>
      <span style={{ fontSize: `${scale}em` }}>{word}</span>
    </span>
  )
}

/**
 * Janela modal. `Esc` e o botão de cancelar chamam `onClose`.
 * O foco começa na opção que não perde nada: o botão principal ou, se ele for de excluir ou `risky`, o cancelar.
 */
export function Dialog({
  title,
  onClose,
  children,
  actions,
  risky,
}: {
  title: string
  onClose: () => void
  risky?: boolean
  children?: ReactNode
  actions: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    const main = risky ? null : dialog.querySelector<HTMLElement>('.actions .btn:not(.danger)')
    ;(main ?? dialog.querySelector<HTMLElement>('.actions button'))?.focus()
    return () => dialog.close()
  }, [risky])
  return (
    <dialog
      ref={ref}
      className="dialog"
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
    >
      <h2 id={id}>{title}</h2>
      {children}
      <div className="actions">{actions}</div>
    </dialog>
  )
}

export function Notice({
  icon: Icon = CircleAlert,
  title,
  bad,
  action,
  className,
  children,
}: {
  icon?: LucideIcon
  title: string
  bad?: boolean
  action?: ReactNode
  className?: string
  children?: ReactNode
}) {
  return (
    <div className={cx('notice', bad && 'bad', className)} role={bad ? 'alert' : 'status'}>
      <Icon size={28} aria-hidden />
      <div className="text">
        <strong>{title}</strong>
        {children}
      </div>
      {action}
    </div>
  )
}
