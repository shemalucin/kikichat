import './about.css'
import { AboutCommunity } from './about/AboutCommunity'
import { AboutFeatures } from './about/AboutFeatures'
import { AboutFooter } from './about/AboutFooter'
import { AboutFun } from './about/AboutFun'
import { AboutHero } from './about/AboutHero'
import { AboutJoin } from './about/AboutJoin'
import { AboutNav } from './about/AboutNav'
import { AboutStory } from './about/AboutStory'
import { AboutTicker } from './about/AboutTicker'
import { AboutVision } from './about/AboutVision'
import { ScrollProgress } from './about/ScrollProgress'
import {
  useAboutDocumentMeta,
  useAboutParallax,
  usePrefersReducedMotion,
  useRevealObserver,
} from './about/useAboutMotion'

export function AboutPage() {
  const reducedMotion = usePrefersReducedMotion()
  const motion = !reducedMotion

  useAboutDocumentMeta()
  useRevealObserver(motion)
  useAboutParallax(motion)

  return (
    <div className={motion ? 'about-page about-motion' : 'about-page'}>
      <ScrollProgress />
      <AboutNav />
      <main>
        <AboutHero />
        <AboutTicker />
        <AboutStory />
        <AboutFeatures />
        <AboutCommunity />
        <AboutFun />
        <AboutVision />
        <AboutJoin />
      </main>
      <AboutFooter />
    </div>
  )
}
