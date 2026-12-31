import { ArrowRight } from 'lucide-react'
import { revealDelay } from './useAboutMotion'

export function AboutJoin() {
  return (
    <section className="about-section about-join" id="join" aria-labelledby="about-join-title">
      <div className="about-inner">
        <div className="about-join-panel" data-reveal="zoom" style={revealDelay(60)}>
          <div className="about-join-copy">
            <p className="about-kicker about-kicker--ink">Ready when you are</p>
            <h2 id="about-join-title">
              Your people are <em>already here.</em>
            </h2>
            <p>
              Join KikiChat to chat, share and stay close to the people who matter most — one message, one story,
              one laugh at a time.
            </p>
            <div className="about-join-actions">
              <a className="about-btn about-btn--ink" href="/">
                Join the community <ArrowRight size={18} aria-hidden="true" />
              </a>
              <a className="about-join-link" href="/">
                Already a member? Sign in
              </a>
            </div>
          </div>

          <figure className="about-join-media" data-reveal="up" style={revealDelay(160)}>
            <img
              src="/about/closing-join.webp"
              alt="A smiling woman waving at friends on a group video call"
              width={826}
              height={1100}
              loading="lazy"
              decoding="async"
            />
          </figure>
        </div>
      </div>
    </section>
  )
}
