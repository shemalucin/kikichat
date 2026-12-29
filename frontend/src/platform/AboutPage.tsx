import { ArrowRight, Heart, MessageCircle, Clapperboard, Users, CalendarDays, ShieldCheck, Sparkles, Globe2, Compass } from 'lucide-react'
import './about.css'

const features = [
  { icon: MessageCircle, title: 'Meaningful conversations', body: 'Stay close to the people who matter through one-to-one and group conversations.' },
  { icon: Sparkles, title: 'Share your moments', body: 'Create posts and stories, express yourself, and let your personality shine.' },
  { icon: Clapperboard, title: 'Watch & discover', body: 'Explore short-form videos and discover creators and ideas from the community.' },
  { icon: Users, title: 'Find your people', body: 'Connect with others, follow creators, and take part in communities.' },
  { icon: CalendarDays, title: 'Come together', body: 'Discover events and share experiences with people around common interests.' },
  { icon: Compass, title: 'Explore new ideas', body: 'Find content and conversations that help you discover something new.' },
]

export function AboutPage() {
  return <main className="about-page">
    <nav className="about-nav"><a className="about-brand" href="/"><span className="about-mark">k</span>KikiChat</a><a className="about-nav-link" href="/">Back to KikiChat <ArrowRight size={15}/></a></nav>
    <section className="about-hero">
      <div className="about-eyebrow"><span/> A PLACE TO CONNECT</div>
      <h1>More than social media.<br/><em>A place to belong.</em></h1>
      <p>KikiChat brings conversations, creativity and community into one welcoming space. Share what matters, discover new perspectives and build connections that feel real.</p>
      <a className="about-cta" href="/">Join the community <ArrowRight size={17}/></a>
      <div className="about-orbit" aria-hidden="true"><div className="about-orbit-core">k</div><span className="orbit-chip chip-one"><MessageCircle size={18}/></span><span className="orbit-chip chip-two"><Heart size={18}/></span><span className="orbit-chip chip-three"><Users size={18}/></span><span className="orbit-chip chip-four"><Sparkles size={18}/></span></div>
      <div className="about-scroll">GET TO KNOW US <span/></div>
    </section>
    <section className="about-story">
      <div className="about-kicker">01 / OUR STORY</div><div><h2>Connection should feel <em>human.</em></h2><p>KikiChat is built around a simple idea: online spaces should help people feel closer, not further apart. It brings messaging, sharing, discovery and community experiences together so you can move naturally between the moments that matter.</p><p>Whether you are catching up with a friend, sharing a new idea or finding a community, KikiChat gives you room to be yourself.</p></div>
    </section>
    <section className="about-features"><div className="about-section-heading"><div className="about-kicker">02 / WHAT YOU CAN DO</div><h2>Everything starts<br/>with a <em>connection.</em></h2><p>One space for the ways people connect, create and discover.</p></div><div className="about-feature-grid">{features.map(({icon:Icon,title,body},i)=><article className="about-feature" key={title}><div className="about-feature-top"><span>0{i+1}</span><Icon size={22}/></div><h3>{title}</h3><p>{body}</p></article>)}</div></section>
    <section className="about-purpose"><div className="about-kicker">03 / WHY WE’RE HERE</div><div className="about-purpose-grid"><article><Globe2/><h2>Our mission</h2><p>To make digital connection more meaningful by giving people a welcoming place to communicate, create, share and grow together.</p></article><article><Sparkles/><h2>Our vision</h2><p>A world where creativity, genuine connections and thriving communities have room to grow.</p></article></div></section>
    <section className="about-trust"><div className="about-trust-icon"><ShieldCheck size={30}/></div><div><div className="about-kicker">04 / COMMUNITY MATTERS</div><h2>Respect is part of<br/><em>every connection.</em></h2><p>A healthy community is built by the people in it. Be thoughtful about what you share, respect other people’s boundaries, and use available reporting and blocking tools when something does not feel right. We want KikiChat to be a space where people can participate with confidence.</p></div></section>
    <section className="about-values"><div className="about-kicker">05 / OUR VALUES</div><div className="about-value-list"><span>Authenticity</span><span>Respect</span><span>Creativity</span><span>Community</span><span>Responsible sharing</span></div></section>
    <footer className="about-footer"><a className="about-brand" href="/"><span className="about-mark">k</span>KikiChat</a><p>Connect. Share. Belong.</p><div><a href="/">Home</a><a href="/help">Help & Support</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a></div><small>© {new Date().getFullYear()} KikiChat. Made for meaningful connections.</small></footer>
  </main>
}
