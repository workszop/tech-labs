import { Component, type ReactNode } from 'react'
import { useT } from '../i18n'

class Boundary extends Component<{ children: ReactNode; fallback: (retry: () => void) => ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch(e: unknown) { console.error(e) }
  render() { return this.state.failed ? this.props.fallback(() => this.setState({ failed: false })) : this.props.children }
}

/** Keeps an error in one part of the lab from blanking the whole page. */
export function ErrorBoundary({ children }: { children: ReactNode }) {
  const t = useT()
  return (
    <Boundary fallback={(retry) => (
      <div className="crash" role="alert">
        <h2>{t.app.crashTitle}</h2><p>{t.app.crashText}</p>
        <div className="toolbar"><button className="btn primary" onClick={retry}>{t.app.retry}</button><button className="btn" onClick={() => location.reload()}>{t.app.reload}</button></div>
      </div>
    )}>{children}</Boundary>
  )
}
