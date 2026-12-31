import { ArrowLeft, BookOpen, ClipboardList, LifeBuoy, MessageSquareText, ShieldCheck, Sparkles } from 'lucide-react'
import { useCallback, useRef, useState } from 'react'
import { HelpAi } from './help/HelpAi'
import { HelpContact } from './help/HelpContact'
import { HelpHome } from './help/HelpHome'
import { HelpReport } from './help/HelpReport'
import { HelpTrack } from './help/HelpTrack'
import './help-center.css'

type TabId = 'home' | 'ai' | 'report' | 'track' | 'contact'

const TABS: { id: TabId; label: string; icon: typeof LifeBuoy }[] = [
  { id: 'home', label: 'Questions', icon: BookOpen },
  { id: 'ai', label: 'KIKI AI', icon: Sparkles },
  { id: 'report', label: 'Report a problem', icon: ShieldCheck },
  { id: 'track', label: 'Track report', icon: ClipboardList },
  { id: 'contact', label: 'Contact us', icon: MessageSquareText },
]

export function HelpCenterPage() {
  const [tab, setTab] = useState<TabId>('home')
  const [faqId, setFaqId] = useState('')
  const [aiSeed, setAiSeed] = useState({ id: 0, text: '' })
  const [trackSeed, setTrackSeed] = useState<{ id: number; reference: string; email: string } | null>(null)
  const seedId = useRef(0)

  const openFaq = useCallback((slug: string) => {
    setFaqId(slug)
    setTab('home')
  }, [])

  const askAi = useCallback((text: string) => {
    seedId.current += 1
    setAiSeed({ id: seedId.current, text })
    setTab('ai')
  }, [])

  const track = useCallback((reference: string, email: string) => {
    seedId.current += 1
    setTrackSeed({ id: seedId.current, reference, email })
    setTab('track')
  }, [])

  return (
    <main className="hc hcx">
      <header className="hcx-top">
        <div className="hcx-top-inner">
          <a className="hcx-brand" href="#/">
            <span className="hcx-mark" aria-hidden="true">
              k
            </span>
            <span>
              KikiChat <i aria-hidden="true">/</i> <em>Help Center</em>
            </span>
          </a>
          <a className="hcx-back" href="#/">
            <ArrowLeft size={15} aria-hidden="true" /> Back to app
          </a>
        </div>
      </header>

      <div className="hcx-body">
        {tab === 'home' && (
          <div className="hcx-intro">
            <h1>
              How can we <em>help you</em> today?
            </h1>
          </div>
        )}

        <nav className="hcx-tabs" aria-label="Help Center sections">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              className={tab === id ? 'is-active' : undefined}
              aria-current={tab === id ? 'true' : undefined}
              onClick={() => setTab(id)}
            >
              <Icon size={16} aria-hidden="true" /> {label}
            </button>
          ))}
        </nav>

        <div className="hcx-view" key={tab}>
          {tab === 'home' && (
            <HelpHome
              focusId={faqId}
              onAskAi={askAi}
              onReport={() => setTab('report')}
              onTrack={() => setTab('track')}
              onContact={() => setTab('contact')}
            />
          )}
          {tab === 'ai' && <HelpAi seed={aiSeed} onOpenFaq={openFaq} onReport={() => setTab('report')} />}
          {tab === 'report' && <HelpReport onTrack={track} onAskAi={askAi} />}
          {tab === 'track' && <HelpTrack seed={trackSeed} onAskAi={askAi} />}
          {tab === 'contact' && <HelpContact />}
        </div>
      </div>

      <footer className="hcx-foot">
        <span>KikiChat Help Center</span>
        <span>KIKI AI is an automated assistant. Never share passwords, codes or ID numbers in chat.</span>
      </footer>
    </main>
  )
}
