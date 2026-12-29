import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useStore } from '@/state/store'
import { PARTS, goTo, partMark, partMarkText } from '@/state/nav'
import { guideStepPart } from '@/state/guideSteps'
import { useT } from '@/i18n'

/**
 * The five parts in a row, by name (they are parts of the stack, not steps); the active one solid yellow,
 * the part of the current guide step with a small ink dot. Scrolls sideways on narrow screens: an arrow on a fade
 * shows that there are more parts, and the active part is brought into view (again when a mark changes its width).
 */
export function PartsBar() {
  const current = useStore((s) => s.ui.part)
  const stepHere = useStore((s) => guideStepPart(s.ui.guideStep))
  const tx = useT().shell
  // Serialise in the selector so the snapshot is a stable primitive.
  const marks: ({ short: string; long: string } | null)[] = JSON.parse(
    useStore((s) => JSON.stringify(PARTS.map((p) => {
      const m = partMark(p, s)
      return m ? partMarkText(m, tx.partMarks) : null
    }))),
  )
  const nav = useRef<HTMLElement>(null)
  const [more, setMore] = useState({ left: false, right: false })
  const measure = () => {
    const el = nav.current
    if (!el) return
    const next = { left: el.scrollLeft > 4, right: el.scrollLeft + el.clientWidth < el.scrollWidth - 4 }
    setMore((m) => (m.left === next.left && m.right === next.right ? m : next))
  }
  // After every render too: a mark ("4 documents") changes the width of the bar.
  useEffect(measure)
  useEffect(() => {
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [])
  useEffect(() => {
    const el = nav.current
    const tab = el?.querySelector<HTMLElement>('[aria-current=page]')
    if (!el || !tab) return
    // Room for the arrow on either side, so the tab next to the active one shows its beginning.
    const room = 44
    if (tab.offsetLeft - room < el.scrollLeft) el.scrollLeft = tab.offsetLeft - room
    else if (tab.offsetLeft + tab.offsetWidth + room > el.scrollLeft + el.clientWidth) el.scrollLeft = tab.offsetLeft + tab.offsetWidth + room - el.clientWidth
  }, [current, marks.join()])
  return (
    <div className="relative shrink-0">
      {/* `relative`: the screen-reader texts (absolutely positioned) stay inside the bar's own scroll box; without it,
          a mark far to the right in a narrow window widened the whole page. */}
      <nav ref={nav} onScroll={measure} aria-label={tx.partsAria} className="scroll-thin relative flex shrink-0 gap-1 overflow-x-auto border-b bg-card px-2 py-1.5 sm:px-4" data-testid="parts-bar">
        {PARTS.map((id, i) => {
          const active = id === current
          const mark = marks[i]
          return (
            <button
              key={id}
              onClick={() => goTo(id)}
              aria-current={active ? 'page' : undefined}
              data-testid={`nav-${id}`}
              data-step-here={id === stepHere || undefined}
              className={cn(
                'flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-1.5 text-[13px] transition-colors cursor-pointer',
                active ? 'bg-primary font-semibold text-primary-foreground' : 'text-[var(--ink-2)] hover:bg-muted',
              )}
            >
              <span>{tx.parts[id]}</span>
              {id === stepHere && (
                <>
                  <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-foreground" data-testid={`step-here-${id}`} />
                  <span className="sr-only">{`, ${tx.guide.stepHere}`}</span>
                </>
              )}
              {mark && (
                <>
                  <span aria-hidden="true" className={cn('rounded-full px-1.5 py-px font-mono text-[10.5px] tabular-nums', active ? 'bg-card text-foreground' : 'bg-subtle text-foreground')} data-testid={`mark-${id}`}>
                    {mark.short}
                  </span>
                  <span className="sr-only">{`, ${mark.long}`}</span>
                </>
              )}
            </button>
          )
        })}
      </nav>
      {/* For the pointer only: the tabs themselves take the focus and scroll into view. */}
      {(['left', 'right'] as const).map((side) =>
        more[side] ? (
          <button
            key={side}
            type="button"
            tabIndex={-1}
            aria-hidden="true"
            onClick={() => nav.current?.scrollBy({ left: side === 'right' ? 160 : -160, behavior: 'smooth' })}
            className={cn('absolute inset-y-0 grid w-10 cursor-pointer place-items-center from-card from-60% to-transparent', side === 'right' ? 'right-0 bg-linear-to-l pl-3' : 'left-0 bg-linear-to-r pr-3')}
            data-testid={`parts-more-${side}`}
          >
            {side === 'right' ? <ChevronRight className="size-5" /> : <ChevronLeft className="size-5" />}
          </button>
        ) : null,
      )}
    </div>
  )
}
