const TESTS: [string, (v: string) => boolean][] = [
  ['8+ characters', (v) => v.length >= 8],
  ['Uppercase', (v) => /[A-Z]/.test(v)],
  ['Lowercase', (v) => /[a-z]/.test(v)],
  ['Number', (v) => /[0-9]/.test(v)],
  ['Symbol', (v) => /[^A-Za-z0-9\s]/.test(v)],
]
const LABELS = ['', 'Weak', 'Weak', 'Medium', 'Strong', 'Very Strong']

export function PasswordStrength({ value }: { value: string }) {
  const score = TESTS.filter(([, test]) => test(value)).length
  return (
    <div className="au-strength" data-score={score}>
      <div className="au-bars" aria-hidden="true">{TESTS.map(([name], i) => <i key={name} className={i < score ? 'on' : ''} />)}</div>
      <p aria-live="polite">{value ? LABELS[score] || 'Weak' : 'Use 8+ characters with a letter and a number'}</p>
      <ul>{TESTS.map(([name, test]) => <li key={name} className={test(value) ? 'met' : ''}>{name}</li>)}</ul>
    </div>
  )
}
