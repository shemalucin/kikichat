import { ArrowLeft, BookOpen, ClipboardList, LifeBuoy, MessageSquareText, ShieldCheck, Sparkles } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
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
  const [tabHistory, setTabHistory] = useState<TabId[]>([])

  const switchTab = useCallback((next: TabId) => {
    setTab((prev) => {
      if (prev === next) return prev
      setTabHistory((h) => [...h, prev])
      return next
    })
  }, [])

  const handleBack = useCallback((e: React.MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault()
    if (tabHistory.length > 0) {
      const prevTab = tabHistory[tabHistory.length - 1]
      setTabHistory((h) => h.slice(0, -1))
      setTab(prevTab)
      return
    }
    if (tab !== 'home') {
      switchTab('home')
      return
    }
    if (window.location.pathname === '/help' || window.location.pathname === '/help-center') {
      if (window.history.length > 1 && document.referrer && new URL(document.referrer).origin === window.location.origin) {
        window.history.back()
      } else {
        window.location.assign('/')
      }
      return
    }
    if (window.location.hash && window.location.hash !== '#/' && window.location.hash !== '#') {
      window.location.hash = '#/'
      return
    }
    if (window.history.length > 1) {
      window.history.back()
    } else {
      window.location.assign('/')
    }
  }, [tab, tabHistory])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && tabHistory.length > 0) {
        const prevTab = tabHistory[tabHistory.length - 1]
        setTabHistory((h) => h.slice(0, -1))
        setTab(prevTab)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [tabHistory])
  const [faqId, setFaqId] = useState('')
  const [aiSeed, setAiSeed] = useState({ id: 0, text: '' })
  const [trackSeed, setTrackSeed] = useState<{ id: number; reference: string; email: string } | null>(null)
  const seedId = useRef(0)

  const openFaq = useCallback((slug: string) => {
    setFaqId(slug)
    switchTab('home')
  }, [])

  const askAi = useCallback((text: string) => {
    seedId.current += 1
    setAiSeed({ id: seedId.current, text })
    switchTab('ai')
  }, [])

  const track = useCallback((reference: string, email: string) => {
    seedId.current += 1
    setTrackSeed({ id: seedId.current, reference, email })
    switchTab('track')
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
          <a
            className="hcx-back"
            href="/"
            onClick={handleBack}
            aria-label={tabHistory.length > 0 || tab !== 'home' ? 'Back to previous Help Center section' : 'Back to previous page'}
          >
            <ArrowLeft size={15} aria-hidden="true" /> {tabHistory.length > 0 || tab !== 'home' ? 'Back' : 'Back to app'}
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
              onClick={() => switchTab(id)}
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
              onReport={() => switchTab('report')}
              onTrack={() => switchTab('track')}
              onContact={() => switchTab('contact')}
            />
          )}
          {tab === 'ai' && <HelpAi seed={aiSeed} onOpenFaq={openFaq} onReport={() => switchTab('report')} />}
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
