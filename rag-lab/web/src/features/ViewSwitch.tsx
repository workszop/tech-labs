import { setSettings, useStore, type View } from '@/state/store'
import { useT } from '@/i18n'
import { SEG, segItem } from './common'

const VIEWS: View[] = ['students', 'tech']

const KEYS: Record<string, -1 | 1> = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }

/**
 * Students / Tech switch. The app never flips it on its own; only the user's click (or arrow key, the
 * radio-group keyboard pattern) on it does. Roving tabindex: Tab reaches the checked option only.
 */
export function ViewSwitch() {
  const view = useStore((s) => s.settings.view)
  const tx = useT().shell.view
  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = KEYS[e.key]
    if (!step) return
    e.preventDefault()
    const next = VIEWS[(VIEWS.indexOf(view) + step + VIEWS.length) % VIEWS.length]
    setSettings({ view: next })
    e.currentTarget.querySelector<HTMLButtonElement>(`[data-testid="view-${next}"]`)?.focus()
  }
  return (
    <div role="radiogroup" aria-label={tx.aria} className={`${SEG} shrink-0`} data-testid="view-switch" onKeyDown={onKeyDown}>
      {VIEWS.map((v) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={view === v}
          tabIndex={view === v ? 0 : -1}
          className={segItem(view === v)}
          onClick={() => setSettings({ view: v })}
          data-testid={`view-${v}`}
        >
          {tx[v]}
        </button>
      ))}
    </div>
  )
}
