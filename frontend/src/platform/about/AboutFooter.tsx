import { AboutBrand } from './AboutNav'

export function AboutFooter() {
  return (
    <footer className="about-footer">
      <div className="about-inner about-footer-inner">
        <div className="about-footer-brand">
          <AboutBrand />
          <p>Connect. Share. Belong.</p>
        </div>
        <nav className="about-footer-links" aria-label="Footer">
          <a href="/">Home</a>
          <a href="#story">About</a>
          <a href="/help">Help &amp; Support</a>
          <a href="/privacy">Privacy</a>
          <a href="/terms">Terms</a>
        </nav>
        <small>© {new Date().getFullYear()} KikiChat. Made for meaningful connections.</small>
      </div>
    </footer>
  )
}
