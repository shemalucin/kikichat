import { CalendarDays, Clapperboard, Compass, MessageCircle, Sparkles, Users } from 'lucide-react'
import { revealDelay } from './useAboutMotion'

const features = [
  {
    icon: MessageCircle,
    title: 'Meaningful conversations',
    body: 'Stay close to the people who matter through one-to-one and group conversations.',
  },
  {
    icon: Sparkles,
    title: 'Share your moments',
    body: 'Create posts and stories, express yourself, and let your personality shine.',
  },
  {
    icon: Clapperboard,
    title: 'Watch & discover',
    body: 'Explore short-form videos and discover creators and ideas from the community.',
  },
  {
    icon: Users,
    title: 'Find your people',
    body: 'Connect with others, follow creators, and take part in communities.',
  },
  {
    icon: CalendarDays,
    title: 'Come together',
    body: 'Discover events and share experiences with people around common interests.',
  },
  {
    icon: Compass,
    title: 'Explore new ideas',
    body: 'Find content and conversations that help you discover something new.',
  },
]

export function AboutFeatures() {
  return (
    <section className="about-section about-features" id="features" aria-labelledby="about-features-title">
      <div className="about-inner">
        <div className="about-section-head">
          <div>
            <p className="about-kicker" data-reveal>
              02 · What makes us special
            </p>
            <h2 id="about-features-title" data-reveal style={revealDelay(60)}>
              Everything starts
              <br />
              with a <em>connection.</em>
            </h2>
          </div>
          <p className="about-section-intro" data-reveal style={revealDelay(140)}>
            One thoughtful space for all the ways people connect, create and discover.
          </p>
        </div>

        <div className="about-feature-grid">
          {features.map(({ icon: Icon, title, body }, index) => (
            <article className="about-feature" key={title} data-reveal style={revealDelay(60 + (index % 3) * 90)}>
              <span className="about-feature-icon" aria-hidden="true">
                <Icon size={22} />
              </span>
              <h3>{title}</h3>
              <p>{body}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  )
}
