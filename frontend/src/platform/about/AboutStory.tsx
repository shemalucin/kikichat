import { Heart, Target } from 'lucide-react'
import { revealDelay } from './useAboutMotion'

export function AboutStory() {
  return (
    <section className="about-section about-story" id="story" aria-labelledby="about-story-title">
      <div className="about-inner about-story-grid">
        <div className="about-story-copy">
          <p className="about-kicker" data-reveal>
            01 · Our story
          </p>
          <h2 id="about-story-title" data-reveal style={revealDelay(60)}>
            Connection should feel <em>human.</em>
          </h2>
          <p data-reveal style={revealDelay(120)}>
            KikiChat started from a simple idea: online spaces should bring people closer, not further apart.
            Messaging, sharing, discovery and community all live under one roof, so you can move naturally between
            the moments that matter.
          </p>
          <p data-reveal style={revealDelay(180)}>
            Whether you’re catching up with a friend, sharing a new idea or finding your people, KikiChat gives you
            room to be yourself — at your pace, in your way.
          </p>

          <div className="about-mission" data-reveal style={revealDelay(240)}>
            <span className="about-mission-icon" aria-hidden="true">
              <Target size={22} />
            </span>
            <div>
              <h3>Our mission</h3>
              <p>
                To make digital connection more meaningful by giving everyone a welcoming place to communicate,
                create, share and grow together.
              </p>
            </div>
          </div>
        </div>

        <figure className="about-story-media" data-reveal="right" style={revealDelay(140)}>
          <div className="about-photo" data-parallax="18">
            <img
              src="/about/story-duo.webp"
              alt="Two friends laughing together while reading messages on a phone"
              width={1000}
              height={750}
              loading="lazy"
              decoding="async"
            />
          </div>
          <figcaption>
            <Heart size={14} aria-hidden="true" /> Best friends, one phone, zero plans.
          </figcaption>
        </figure>
      </div>
    </section>
  )
}
