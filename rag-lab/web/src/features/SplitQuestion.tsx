import { Button } from '@/components/ui/button'
import { useCorpus } from '@/data/corpus'
import { docText } from '@/data/docText'
import { CURRENT } from '@/state/guideChecks'
import { previewShows } from '@/state/membership'
import { locatePassages, splitPassages } from '@/state/splitPassages'
import { setUi, useStore } from '@/state/store'
import { useLang, useT } from '@/i18n'

/**
 * The question of step "split", once a preview of the procedure is on screen: are the two highlighted passages in
 * one fragment? The right answer and its explanation come from that preview (they differ by settings and language).
 * Either answer completes the step. Students: in the step strip; Tech, which has no strip: in the preview card.
 */
export function SplitQuestion() {
  const preview = useStore((s) => s.preview)
  const answer = useStore((s) => s.ui.splitAnswer)
  const lang = useLang()
  const doc = useCorpus().docById[CURRENT]
  const tx = useT().shell.guide.splitQuestion
  const passages = splitPassages(docText(doc), lang)
  if (!preview || !passages || !previewShows(preview, CURRENT)) return null
  const at = locatePassages(preview.chunking!.chunks.filter((c) => c.docId === CURRENT), passages)
  const given = answer?.previewId === preview.id ? answer.same : null
  return (
    // `relative` keeps the screen-reader line below inside this box; without it, it made the whole page scroll.
    <div role="group" aria-label={tx.ask} className="relative rounded-lg bg-subtle px-3 py-2 text-[13px] leading-relaxed" data-testid="split-question" data-same={at.same}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span className="min-w-0 font-medium">{tx.ask}</span>
        <span className="flex gap-1.5">
          {[true, false].map((same) => (
            <Button key={String(same)} size="xs" variant={given === same ? 'default' : given === null ? 'accent' : 'outline'} aria-pressed={given === same} onClick={() => setUi({ splitAnswer: { previewId: preview.id, same } })} data-testid={same ? 'split-yes' : 'split-no'}>
              {same ? tx.yes : tx.no}
            </Button>
          ))}
        </span>
      </div>
      <p role="status" className={given === null ? 'sr-only' : 'mt-1.5 text-[var(--ink-2)]'} data-testid="split-result">
        {given !== null && (
          <>
            <b className="font-semibold text-foreground">{given === at.same ? tx.right : tx.wrong}</b> {at.same ? tx.together(at.rule) : tx.apart(at.rule, at.paragraph)}
          </>
        )}
      </p>
    </div>
  )
}
