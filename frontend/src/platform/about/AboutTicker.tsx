import { Sparkles } from 'lucide-react'

const words = ['Connect', 'Share', 'Belong', 'Chat', 'Laugh', 'Repeat']

function TickerGroup() {
  return (
    <span className="about-ticker-group">
      {words.map((word) => (
        <span className="about-ticker-item" key={word}>
          {word}
          <Sparkles size={15} aria-hidden="true" />
        </span>
      ))}
    </span>
  )
}

export function AboutTicker() {
  return (
    <div className="about-ticker" aria-hidden="true">
      <div className="about-ticker-track">
        <TickerGroup />
        <TickerGroup />
      </div>
    </div>
  )
}
