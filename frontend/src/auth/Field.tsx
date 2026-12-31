import { EmojiField } from '../emoji/EmojiField'
import { useId, type InputHTMLAttributes, type ReactNode } from 'react'
import { Eye, EyeOff, type LucideIcon } from 'lucide-react'

type Props = InputHTMLAttributes<HTMLInputElement> & {
  label: string
  icon: LucideIcon
  error?: string
  hint?: ReactNode
  trailing?: ReactNode
  /** Adds an emoji button. Not for emails, usernames or passwords. */
  emoji?: boolean
}

export function Field({ label, icon: Icon, error, hint, trailing, emoji, ...input }: Props) {
  const id = useId()
  return (
    <div className={`au-field ${error ? 'invalid' : ''}`}>
      <label htmlFor={id}>{label}</label>
      <div className="au-control">
        <Icon size={17} aria-hidden="true" />
        {emoji ? <EmojiField grow><input id={id} aria-invalid={Boolean(error)} aria-describedby={error || hint ? `${id}-note` : undefined} {...input} /></EmojiField>
          : <input id={id} aria-invalid={Boolean(error)} aria-describedby={error || hint ? `${id}-note` : undefined} {...input} />}
        {trailing}
      </div>
      {(error || hint) && <div className="au-note" id={`${id}-note`}>{error || hint}</div>}
    </div>
  )
}

export function RevealButton({ shown, onToggle }: { shown: boolean; onToggle: () => void }) {
  return (
    <button type="button" className="au-reveal" onClick={onToggle} aria-pressed={shown} aria-label={shown ? 'Hide password' : 'Show password'}>
      {shown ? <EyeOff size={17} /> : <Eye size={17} />}
    </button>
  )
}
