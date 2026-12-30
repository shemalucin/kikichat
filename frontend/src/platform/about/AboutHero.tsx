import { ArrowDown, ArrowRight, Heart } from 'lucide-react'
import { revealDelay } from './useAboutMotion'

const highlights = ['Real-time chats', 'Stories & reels', 'Group conversations', 'Communities', 'Events']

export function AboutHero() {
  return (
    <section className="about-hero" aria-labelledby="about-hero-title">
      <div className="about-inner about-hero-grid">
        <div className="about-hero-copy">
          <p className="about-pill" data-reveal>
            <span className="about-pill-dot" aria-hidden="true" />
            About KikiChat
          </p>
          <h1 id="about-hero-title" data-reveal style={revealDelay(80)}>
            More than an app.
            <span className="about-h1-accent">A place to belong.</span>
          </h1>
          <p className="about-lead" data-reveal style={revealDelay(160)}>
            KikiChat brings conversations, creativity and community into one welcoming space. Share what matters,
            discover new perspectives and build connections that feel real.
          </p>
          <div className="about-hero-actions" data-reveal style={revealDelay(240)}>
            <a className="about-btn about-btn--primary" href="/">
              Join the community <ArrowRight size={18} aria-hidden="true" />
            </a>
            <a className="about-btn about-btn--ghost" href="#fun">
              See the fun side <ArrowDown size={18} aria-hidden="true" />
            </a>
          </div>
          <ul className="about-hero-tags" aria-label="What you can do on KikiChat" data-reveal style={revealDelay(320)}>
            {highlights.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>

        <div className="about-hero-media" data-reveal="zoom" style={revealDelay(140)}>
          <figure className="about-hero-photo" data-parallax="12">
            <img
              src="/about/hero-friends.webp"
              alt="Four friends laughing together while looking at a phone at night"
              width={1200}
              height={676}
              fetchPriority="high"
              decoding="async"
            />
          </figure>

          <aside className="about-chat" aria-label="Preview of a KikiChat group conversation" data-reveal="up">
            <div className="about-chat-head">
              <span className="about-avatars" aria-hidden="true">
                <span>MA</span>
                <span>JK</span>
                <span>LS</span>
              </span>
              <span className="about-chat-title">
                <strong>The Crew</strong>
                <small>4 friends · active now</small>
              </span>
            </div>
            <ul className="about-chat-list">
              <li className="about-bubble about-bubble--in">Who’s still awake?</li>
              <li className="about-bubble about-bubble--out">Okay, this group chat is undefeated.</li>
              <li className="about-bubble about-bubble--in">
                Same time tomorrow?
                <span className="about-bubble-react">
                  <Heart size={11} fill="currentColor" aria-hidden="true" /> 12
                </span>
              </li>
            </ul>
            <p className="about-typing" aria-hidden="true">
              <span />
              <span />
              <span />
              <em>Someone is typing…</em>
            </p>
          </aside>
        </div>
      </div>

      <div className="about-inner">
        <a className="about-scroll-cue" href="#story">
          <span className="about-scroll-line" aria-hidden="true" />
          Scroll to explore
        </a>
      </div>
    </section>
  )
}
