import { Check } from 'lucide-react'
import { revealDelay } from './useAboutMotion'

const promises = [
  {
    title: 'Real people first',
    body: 'Profiles, follows and group chats keep the focus on people, not just content.',
  },
  {
    title: 'Kindness by default',
    body: 'Community guidelines apply to every chat, post and comment.',
  },
  {
    title: 'Tools to feel safe',
    body: 'Reporting and blocking tools sit one tap away when something feels off.',
  },
  {
    title: 'Room for everyone',
    body: 'From one-to-one chats to group events, every voice has a place at the table.',
  },
]

const values = ['Authenticity', 'Respect', 'Creativity', 'Community', 'Responsible sharing']

export function AboutCommunity() {
  return (
    <section className="about-section about-community" id="community" aria-labelledby="about-community-title">
      <div className="about-inner about-community-grid">
        <figure className="about-community-media" data-reveal="left" style={revealDelay(80)}>
          <div className="about-photo" data-parallax="18">
            <img
              src="/about/community-group.webp"
              alt="A group of friends laughing together during a night-time party"
              width={1000}
              height={750}
              loading="lazy"
              decoding="async"
            />
          </div>
          <figcaption>Different people, one table, endless stories.</figcaption>
        </figure>

        <div className="about-community-copy">
          <p className="about-kicker" data-reveal>
            03 · Community &amp; communication
          </p>
          <h2 id="about-community-title" data-reveal style={revealDelay(60)}>
            Respect is part of <em>every connection.</em>
          </h2>
          <p data-reveal style={revealDelay(120)}>
            A healthy community is built by the people in it. Be thoughtful about what you share, respect other
            people’s boundaries, and use reporting and blocking tools whenever something doesn’t feel right. We want
            KikiChat to be a place where everyone can join in with confidence.
          </p>

          <ul className="about-promises">
            {promises.map((promise, index) => (
              <li key={promise.title} data-reveal style={revealDelay(140 + index * 70)}>
                <span className="about-check" aria-hidden="true">
                  <Check size={13} strokeWidth={3} />
                </span>
                <div>
                  <strong>{promise.title}</strong>
                  <span>{promise.body}</span>
                </div>
              </li>
            ))}
          </ul>

          <div className="about-values" data-reveal style={revealDelay(420)}>
            <span className="about-values-label">What we stand for</span>
            <ul>
              {values.map((value) => (
                <li key={value}>{value}</li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  )
}
