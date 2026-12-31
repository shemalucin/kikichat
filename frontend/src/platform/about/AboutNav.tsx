import { ArrowUpRight } from 'lucide-react'

export const aboutSections = [
  { id: 'story', label: 'Our story' },
  { id: 'features', label: 'What’s special' },
  { id: 'community', label: 'Community' },
  { id: 'fun', label: 'Fun zone' },
  { id: 'vision', label: 'Vision' },
]

export function AboutBrand() {
  return (
    <a className="about-brand" href="/">
      <span className="about-mark" aria-hidden="true">k</span>
      KikiChat
    </a>
  )
}

export function AboutNav() {
  return (
    <header className="about-nav">
      <nav className="about-nav-inner" aria-label="About page">
        <AboutBrand />
        <div className="about-nav-links">
          {aboutSections.map((section) => (
            <a key={section.id} href={`#${section.id}`}>
              {section.label}
            </a>
          ))}
        </div>
        <a className="about-nav-cta" href="/">
          Open app <ArrowUpRight size={15} aria-hidden="true" />
        </a>
      </nav>
    </header>
  )
}
