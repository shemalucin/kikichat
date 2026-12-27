/** The mascot covers its eyes while you type a password, and peeks when you reveal it. */
export type BunnyMood = 'idle' | 'watching' | 'hiding' | 'peeking'

export function Bunny({ mood }: { mood: BunnyMood }) {
  return (
    <svg className={`bunny ${mood}`} viewBox="0 0 240 270" aria-hidden="true">
      <g className="bunny-ear left">
        <path d="M82 118C54 80 46 22 68 12s48 38 44 100z" fill="#f4f0ff" />
        <path d="M84 100C68 72 62 34 73 30s26 30 27 72z" fill="#f29bd8" />
      </g>
      <g className="bunny-ear right">
        <path d="M158 118c28-38 36-96 14-106s-48 38-44 100z" fill="#f4f0ff" />
        <path d="M156 100c16-28 22-66 11-70s-26 30-27 72z" fill="#f29bd8" />
      </g>
      <ellipse cx="120" cy="170" rx="80" ry="72" fill="#f4f0ff" />
      <ellipse cx="72" cy="190" rx="15" ry="9" fill="#f29bd8" opacity=".55" />
      <ellipse cx="168" cy="190" rx="15" ry="9" fill="#f29bd8" opacity=".55" />
      <g className="bunny-eyes" fill="#1a1650">
        <ellipse cx="90" cy="162" rx="10" ry="13" />
        <ellipse cx="150" cy="162" rx="10" ry="13" />
        <circle cx="94" cy="157" r="3.5" fill="#fff" />
        <circle cx="154" cy="157" r="3.5" fill="#fff" />
      </g>
      <path d="M111 187q9-6 18 0l-9 10z" fill="#c65bc4" />
      <path d="M120 197q-3 12-15 8M120 197q3 12 15 8" fill="none" stroke="#1a1650" strokeWidth="3" strokeLinecap="round" />
      {[['left', 76], ['right', 164]].map(([side, x]) => (
        <g className={`bunny-paw ${side}`} key={side}>
          <ellipse cx={x} cy="252" rx="30" ry="25" fill="#fff" stroke="#cfc3f5" strokeWidth="3" />
          <path d={`M${+x - 9} 232v13M${+x + 9} 232v13`} stroke="#cfc3f5" strokeWidth="3" strokeLinecap="round" />
        </g>
      ))}
    </svg>
  )
}
