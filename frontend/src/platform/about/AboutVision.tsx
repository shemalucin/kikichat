import { Clapperboard, HeartHandshake, ShieldCheck, Users } from 'lucide-react'
import { revealDelay } from './useAboutMotion'

const goals = [
  {
    icon: Users,
    title: 'Closer communities',
    body: 'Bringing chats, events and creators together, so local scenes and long-distance friendships can grow in one place.',
  },
  {
    icon: Clapperboard,
    title: 'Creator tools for everyone',
    body: 'Photo and video studios, music and editing tools are built right in — sharing something beautiful never needs another app.',
  },
  {
    icon: ShieldCheck,
    title: 'Conversations that feel safer',
    body: 'Stronger privacy controls and better reporting tools, designed to keep every conversation kind.',
  },
  {
    icon: HeartHandshake,
    title: 'A more human feed',
    body: 'More moments from the people you care about and less noise — a feed that feels like a place, not a treadmill.',
  },
]

export function AboutVision() {
  return (
    <section className="about-section about-vision" id="vision" aria-labelledby="about-vision-title">
      <div className="about-inner about-vision-grid">
        <div className="about-vision-copy">
          <p className="about-kicker" data-reveal>
            05 · Vision &amp; future goals
          </p>
          <h2 id="about-vision-title" data-reveal style={revealDelay(60)}>
            Where we’re headed <em>next.</em>
          </h2>
          <p className="about-vision-intro" data-reveal style={revealDelay(120)}>
            A world where creativity, genuine connections and thriving communities have room to grow. Here’s what
            we’re building toward:
          </p>

          <ul className="about-goals">
            {goals.map(({ icon: Icon, title, body }, index) => (
              <li key={title} data-reveal style={revealDelay(140 + index * 80)}>
                <span className="about-goal-icon" aria-hidden="true">
                  <Icon size={21} />
                </span>
                <div>
                  <h3>{title}</h3>
                  <p>{body}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <figure className="about-vision-media" data-reveal="right" style={revealDelay(140)}>
          <div className="about-photo" data-parallax="18">
            <img
              src="/about/vision-night.webp"
              alt="Friends sitting on rooftop steps at night, sharing photos and laughing together"
              width={1200}
              height={676}
              loading="lazy"
              decoding="async"
            />
          </div>
          <figcaption>Looking ahead — together.</figcaption>
        </figure>
      </div>
    </section>
  )
}
