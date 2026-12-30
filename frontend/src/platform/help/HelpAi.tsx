import { ArrowUp, BookOpen, Copy, MessageCircle, Plus, ShieldCheck, Sparkles, Square } from 'lucide-react'
import { Fragment, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { authedCall, json } from './api'
import { SUGGESTED_AI_QUESTIONS } from './helpContent'

type Source = { title: string; category: string; slug: string }
type Message = { role: 'user' | 'assistant'; content: string; sources?: Source[] }

type Props = {
  /** A new seed id prefills the composer (for example when a FAQ card sends a question here). */
  seed: { id: number; text: string }
  onOpenFaq: (slug: string) => void
  onReport: () => void
}

function RichText({ text }: { text: string }) {
  return (
    <>
      {text.split('**').map((part, index) =>
        index % 2 ? <strong key={index}>{part}</strong> : <Fragment key={index}>{part}</Fragment>,
      )}
    </>
  )
}

function prefersReducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export function HelpAi({ seed, onOpenFaq, onReport }: Props) {
  const [messages, setMessages] = useState<Message[]>([])
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const stopRef = useRef<AbortController | null>(null)
  const endRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const lastSeed = useRef(0)

  useEffect(() => {
    if (!seed.id || seed.id === lastSeed.current) return
    lastSeed.current = seed.id
    setDraft(seed.text)
    setError('')
    inputRef.current?.focus()
  }, [seed])

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'nearest', behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
  }, [messages.length, busy])

  const ask = async (text: string) => {
    const message = text.trim()
    if (message.length < 2 || busy) return
    const before = messages
    const asked: Message[] = [...before, { role: 'user', content: message }]
    const controller = new AbortController()
    stopRef.current = controller
    setMessages(asked)
    setDraft('')
    setError('')
    setBusy(true)
    try {
      const history = before.slice(-8).map((item) => ({ role: item.role, content: item.content.slice(0, 4000) }))
      const reply = await authedCall<{ answer: string; sources?: Source[] }>('/help/chat', {
        ...json({ message, history }),
        signal: controller.signal,
      })
      setMessages([...asked, { role: 'assistant', content: reply.answer, sources: reply.sources }])
    } catch (failure) {
      setMessages(before)
      setDraft(message)
      if (!controller.signal.aborted) {
        setError(failure instanceof Error ? failure.message : 'KIKI AI could not answer. Please try again.')
      }
    } finally {
      if (stopRef.current === controller) stopRef.current = null
      setBusy(false)
      inputRef.current?.focus()
    }
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    void ask(draft)
  }

  const onComposerKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Enter' || event.shiftKey) return
    // Enter confirms CJK composition in IMEs (and Safari reports keyCode 229 while composing).
    if (event.nativeEvent.isComposing || event.keyCode === 229) return
    event.preventDefault()
    void ask(draft)
  }

  return (
    <section className="hcx-panel hcx-ai-panel" aria-labelledby="hcx-ai-heading">
      <div className="hcx-section-head">
        <div>
          <p className="hcx-kicker">
            <Sparkles size={14} aria-hidden="true" /> KIKI AI
          </p>
          <h2 id="hcx-ai-heading">
            Your KikiChat <em>assistant.</em>
          </h2>
          <p className="hcx-sub">
            Ask anything about KikiChat — chats, posts, videos, settings or reporting an account problem. KIKI AI answers
            from the Help Center knowledge base.
          </p>
        </div>
      </div>

      {messages.length === 0 ? (
        <div className="hcx-ai-start">
          <p className="hcx-side-label">Popular questions</p>
          <div className="hcx-ai-prompts">
            {SUGGESTED_AI_QUESTIONS.map((question) => (
              <button key={question} type="button" disabled={busy} onClick={() => void ask(question)}>
                <MessageCircle size={15} aria-hidden="true" />
                <span>{question}</span>
              </button>
            ))}
          </div>
          <p className="hcx-ai-note">
            <ShieldCheck size={15} aria-hidden="true" />
            <span>
              KIKI AI never asks for passwords or codes. For a lost account, use{' '}
              <button type="button" className="hcx-linkbtn" onClick={onReport}>
                Report a problem
              </button>
              .
            </span>
          </p>
        </div>
      ) : (
        <div className="hcx-chat" aria-live="polite">
          {messages.map((item, index) => (
            <div key={index} className={`hcx-msg hcx-msg--${item.role}`}>
              {item.role === 'assistant' && (
                <span className="hcx-msg-avatar" aria-hidden="true">
                  <Sparkles size={14} />
                </span>
              )}
              <div className="hcx-msg-body">
                {item.role === 'assistant' && (
                  <span className="hcx-msg-name">
                    KIKI AI
                  </span>
                )}
                <p>
                  <RichText text={item.content} />
                </p>
                {item.role === 'assistant' && (
                  <div className="hcx-msg-tools">
                    <button
                      type="button"
                      className="hcx-copy"
                      onClick={() => void navigator.clipboard?.writeText(item.content)}
                    >
                      <Copy size={13} aria-hidden="true" /> Copy
                    </button>
                    {item.sources?.map((source) => (
                      <button
                        key={source.slug}
                        type="button"
                        className="hcx-source"
                        onClick={() => onOpenFaq(source.slug)}
                      >
                        <BookOpen size={13} aria-hidden="true" /> {source.title}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}
          {busy && (
            <div className="hcx-msg hcx-msg--assistant">
              <span className="hcx-msg-avatar" aria-hidden="true">
                <Sparkles size={14} />
              </span>
              <div className="hcx-msg-body">
                <span className="hcx-msg-name">
                  KIKI AI
                </span>
                <p className="hcx-thinking">
                  <span />
                  <span />
                  <span />
                  Thinking…
                </p>
              </div>
            </div>
          )}
          <div ref={endRef} />
        </div>
      )}

      {error && (
        <p className="hcx-error" role="alert">
          {error}
        </p>
      )}

      <form className="hcx-composer" onSubmit={submit}>
        <textarea
          ref={inputRef}
          rows={2}
          maxLength={4000}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={onComposerKeyDown}
          placeholder="Ask KIKI AI anything about KikiChat…"
          aria-label="Ask KIKI AI"
        />
        <div className="hcx-composer-foot">
          <span className="hcx-composer-hint">Enter to send · Shift + Enter for a new line</span>
          <div className="hcx-composer-actions">
            {messages.length > 0 && (
              <button
                type="button"
                className="hcx-btn hcx-btn--ghost"
                disabled={busy}
                onClick={() => {
                  setMessages([])
                  setError('')
                  setDraft('')
                }}
              >
                <Plus size={15} aria-hidden="true" /> New chat
              </button>
            )}
            {busy ? (
              <button type="button" className="hcx-btn hcx-btn--primary" onClick={() => stopRef.current?.abort()}>
                <Square size={13} aria-hidden="true" /> Stop
              </button>
            ) : (
              <button type="submit" className="hcx-btn hcx-btn--primary" disabled={draft.trim().length < 2}>
                Send <ArrowUp size={15} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </form>

      <p className="hcx-ai-foot">
        KIKI AI is an automated assistant and can make mistakes. Check important details before acting on
        an answer.
      </p>
    </section>
  )
}
