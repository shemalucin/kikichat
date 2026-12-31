import {
  ArrowRight,
  ChevronDown,
  ClipboardList,
  Lightbulb,
  MessageSquareText,
  Search,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { HELP_FAQ, SUGGESTED_AI_QUESTIONS } from './helpContent'

type Props = {
  focusId: string
  onAskAi: (question: string) => void
  onReport: () => void
  onTrack: () => void
  onContact: () => void
}

export function HelpHome({ focusId, onAskAi, onReport, onTrack, onContact }: Props) {
  const [query, setQuery] = useState('')
  const [openId, setOpenId] = useState(focusId)

  useEffect(() => {
    if (focusId) setOpenId(focusId)
  }, [focusId])

  const term = query.trim().toLowerCase()
  const filtered = HELP_FAQ.filter((item) =>
    term
      ? [item.question, item.summary, item.category, item.tip ?? '', ...item.steps].join(' ').toLowerCase().includes(term)
      : true,
  )

  return (
    <div className="hcx-home">
      <section className="hcx-ask" aria-label="Ask KIKI AI">
        <form onSubmit={(event) => { event.preventDefault(); onAskAi(String(new FormData(event.currentTarget).get('question') ?? '').trim()) }}>
          <Sparkles size={18} aria-hidden="true" />
          <input name="question" maxLength={4000} placeholder="Ask in any language…" aria-label="Ask KIKI AI" />
          <button type="submit" className="hcx-btn hcx-btn--primary">Ask</button>
        </form>
        <ul>
          {SUGGESTED_AI_QUESTIONS.slice(0, 3).map((question) => (
            <li key={question}><button type="button" onClick={() => onAskAi(question)}>{question}</button></li>
          ))}
        </ul>
      </section>

      <section className="hcx-faq" aria-labelledby="hcx-faq-title">
        <div className="hcx-section-head">
          <div>
            <h2 id="hcx-faq-title">Common questions</h2>
          </div>
          <label className="hcx-search">
            <Search size={17} aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search help topics…"
              aria-label="Search help topics"
            />
          </label>
        </div>
        <div className="hcx-faq-list">
          {filtered.map((item) => {
            const open = openId === item.id
            return (
              <article key={item.id} className={open ? 'hcx-faq-item is-open' : 'hcx-faq-item'}>
                <h3>
                  <button
                    type="button"
                    id={`hcx-faq-btn-${item.id}`}
                    aria-expanded={open}
                    aria-controls={`hcx-faq-panel-${item.id}`}
                    onClick={() => setOpenId(open ? '' : item.id)}
                  >
                    <span className="hcx-faq-q">{item.question}</span>
                    <ChevronDown size={18} className="hcx-faq-chevron" aria-hidden="true" />
                  </button>
                </h3>
                {open && (
                  <div
                    className="hcx-faq-panel"
                    id={`hcx-faq-panel-${item.id}`}
                    role="region"
                    aria-labelledby={`hcx-faq-btn-${item.id}`}
                  >
                    <p className="hcx-faq-summary">{item.summary}</p>
                    <ol className="hcx-faq-steps">
                      {item.steps.map((step) => (
                        <li key={step}>
                          <span>{step}</span>
                        </li>
                      ))}
                    </ol>
                    {item.tip && (
                      <p className="hcx-faq-tip">
                        <Lightbulb size={15} aria-hidden="true" />
                        <span>{item.tip}</span>
                      </p>
                    )}
                    <div className="hcx-faq-actions">
                      <button type="button" className="hcx-linkbtn" onClick={() => onAskAi(item.question)}>
                        <Sparkles size={14} aria-hidden="true" /> Ask KIKI AI about this
                      </button>
                    </div>
                  </div>
                )}
              </article>
            )
          })}
        </div>

        {!filtered.length && (
          <div className="hcx-empty">
            <p>No question matches “{query.trim()}”. KIKI AI can still help.</p>
            <button type="button" className="hcx-btn hcx-btn--primary" onClick={() => onAskAi(query.trim())}>
              Ask KIKI AI <ArrowRight size={16} aria-hidden="true" />
            </button>
          </div>
        )}
      </section>

      <section className="hcx-next" aria-labelledby="hcx-next-title">
        <div className="hcx-section-head">
          <div>
            <h2 id="hcx-next-title">Still need help?</h2>
          </div>
        </div>
        <div className="hcx-next-grid">
          <button type="button" className="hcx-next-card" onClick={onReport}>
            <span className="hcx-next-icon" aria-hidden="true">
              <ShieldCheck size={20} />
            </span>
            <strong>Report an account problem</strong>
            <span>Lost access or account taken over? Verify your identity and send a secure report to the administrators.</span>
            <i>
              Start a report <ArrowRight size={14} aria-hidden="true" />
            </i>
          </button>
          <button type="button" className="hcx-next-card" onClick={onTrack}>
            <span className="hcx-next-icon" aria-hidden="true">
              <ClipboardList size={20} />
            </span>
            <strong>Track a report</strong>
            <span>Already submitted a report? Check its status, response period and messages from the administrator.</span>
            <i>
              Check status <ArrowRight size={14} aria-hidden="true" />
            </i>
          </button>
          <button type="button" className="hcx-next-card" onClick={onContact}>
            <span className="hcx-next-icon" aria-hidden="true">
              <MessageSquareText size={20} />
            </span>
            <strong>Contact the administrator</strong>
            <span>Have a general question or found a bug? Send a message and follow the replies in one place.</span>
            <i>
              Send a message <ArrowRight size={14} aria-hidden="true" />
            </i>
          </button>
        </div>
      </section>
    </div>
  )
}
