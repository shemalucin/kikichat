import { useEffect, useState } from 'react'

const NAME = 'kikichat'

/** The splash plays on every page load and refresh. */
export function SplashScreen() {
  const [stage, setStage] = useState<'in' | 'out' | 'done'>('in')
  useEffect(() => {
    const fade = setTimeout(() => setStage('out'), 4000)
    const done = setTimeout(() => setStage('done'), 4500)
    return () => { clearTimeout(fade); clearTimeout(done) }
  }, [])
  if (stage === 'done') return null
  return (
    <div className={`splash-screen ${stage === 'out' ? 'fade-out' : ''}`}>
      <div className="splash-logo" aria-hidden="true" />
      <h1 className="splash-name" aria-label={NAME}>
        {[...NAME].map((letter, i) => <span key={i} aria-hidden="true" style={{ animationDelay: `${0.5 + i * 0.16}s` }}>{letter}</span>)}
      </h1>
    </div>
  )
}
