import { Component, type ErrorInfo, type ReactNode } from 'react'

/** Shows a way back instead of a blank screen when something crashes. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[KikiChat] Unhandled UI error:', error, info.componentStack)
  }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <main style={{ minHeight: '100dvh', display: 'grid', placeContent: 'center', gap: 12, background: '#000', color: '#fff', textAlign: 'center', padding: 24 }}>
        <h1>Something went wrong</h1>
        <p>Your data is safe. Reload to continue.</p>
        <button className="primary-button" style={{ background: '#FFFFFF', color: '#000', border: 0, borderRadius: 10, padding: '10px 20px' }} onClick={() => location.reload()}>Reload</button>
      </main>
    )
  }
}
