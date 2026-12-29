import { Fragment, useEffect, useRef, useState } from 'react'
import { Loader2, Scissors } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { useCorpus } from '@/data/corpus'
import { docText } from '@/data/docText'
import { previewChunking } from '@/state/actions'
import { CURRENT } from '@/state/guideChecks'
import { STEP_IDS } from '@/state/guideIds'
import { cutDiffers } from '@/state/membership'
import { splitPassages } from '@/state/splitPassages'
import { useStore } from '@/state/store'
import { useLang, useT } from '@/i18n'
import { Alert, ChunkText, SectionCard } from '../common'
import { SplitQuestion } from '../SplitQuestion'

const FIRST = 6

/**
 * Vector database, Students: "see how one document is cut". Splits one ticked document with the
 * current size, overlap and label, locally and without an access code; nothing is embedded.
 * On guide step "split" the complaint procedure opens whole, with the step's two sentences highlighted and in view.
 */
export function SplitPreview() {
  const selection = useStore((s) => s.selection)
  const preview = useStore((s) => s.preview)
  const build = useStore((s) => s.job)
  const settings = useStore((s) => s.settings)
  const { documents } = useCorpus()
  const tx = useT().lab.vectors
  const tc = useT().lab.indexBuilder.chunking
  const [picked, setPicked] = useState<string | null>(null)
  // null: the first fragments, or all of them on step "split".
  const [showAll, setShowAll] = useState<boolean | null>(null)
  const onSplitStep = useStore((s) => STEP_IDS[s.ui.guideStep] === 'split')
  const tech = useStore((s) => s.settings.view === 'tech')
  const lang = useLang()
  // A preview of a single document selects that document; the guide previews the complaint procedure even when it
  // is not ticked, so the previewed document is offered next to the ticked ones.
  const previewed = preview && preview.selection.docs.length === 1 ? preview.selection.docs[0].id : null
  const offered = documents.filter((d) => selection.includes(d.id) || d.id === previewed)
  const isOffered = (id: string | null) => !!id && offered.some((d) => d.id === id)
  const docId = isOffered(picked) ? picked : isOffered(previewed) ? previewed : (offered[0]?.id ?? null)
  const doc = documents.find((d) => d.id === docId)
  // Fragments of the latest preview of this document; else those of the last build that cut it.
  const source = [preview, build].find((j) => !!docId && !!j?.selection.docs.some((d) => d.id === docId)) ?? null
  const failed = !!source && !source.chunking && source.status === 'error'
  const chunking = !!source && !source.chunking && !failed
  const chunks = source?.chunking ? source.chunking.chunks.filter((c) => c.docId === docId) : []
  const passages = onSplitStep && doc && docId === CURRENT && chunks.length > 0 ? splitPassages(docText(doc), lang) : null
  const all = showAll ?? passages !== null
  // Tech has no strip: the step's question stands under the last fragment with the paragraph, where the scroll ends.
  const askAfter = tech && passages ? chunks.filter((c) => c.start <= passages.paragraph.start && c.end > passages.paragraph.start).at(-1)?.id : undefined
  const shown = all ? chunks : chunks.slice(0, FIRST)
  // The fragments on screen were cut with other settings than the ones now chosen above.
  const outdated = chunks.length > 0 && !!source && cutDiffers(source, settings)

  // A new preview shows its own document (one picked before would hide it) and, on step "split", scrolls to the
  // two sentences: the preview starts below the fold. Coming back to a preview made earlier scrolls nothing.
  const root = useRef<HTMLDivElement>(null)
  const ready = preview?.chunking ? preview.id : null
  const seen = useRef(ready)
  useEffect(() => {
    if (!ready || seen.current === ready) return
    seen.current = ready
    setPicked(null)
    setShowAll(null)
  }, [ready])
  const scrolled = useRef(ready)
  useEffect(() => {
    if (!passages || !ready || scrolled.current === ready || docId !== previewed) return
    scrolled.current = ready
    root.current?.querySelector('[data-hit]')?.scrollIntoView({ block: 'start' })
  })

  return (
    <SectionCard icon={<Scissors />} title={tx.previewTitle} explain="chunking" data-testid="split-preview">
      {offered.length === 0 ? (
        <p className="text-[13px] text-muted-foreground">{tx.previewNoTicked}</p>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <select
              className="h-8 min-w-0 max-w-full flex-1 basis-56 rounded-md border border-input bg-card px-2 text-[13px]"
              value={docId ?? ''}
              onChange={(e) => {
                setPicked(e.target.value)
                setShowAll(null)
              }}
              aria-label={tx.previewDocAria}
              data-testid="split-preview-doc"
            >
              {offered.map((d) => (
                <option key={d.id} value={d.id}>{d.title}</option>
              ))}
            </select>
            <Button size="sm" variant="outline" disabled={!docId || build?.status === 'running'} onClick={() => docId && void previewChunking([docId])} data-testid="split-preview-run">
              <Scissors /> {tx.previewRun}
            </Button>
          </div>
          <p className="text-[11.5px] text-muted-foreground">{tx.previewNote}</p>
          {chunking && (
            <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> {tc.loading}</div>
          )}
          {failed && source === preview && <Alert tone="danger">{preview?.error}</Alert>}
          {outdated && (
            <Alert tone="warn" title={tx.previewOutdatedTitle}>
              <span data-testid="split-preview-outdated">{tx.previewOutdated}</span>
            </Alert>
          )}
          {chunks.length > 0 && doc && (
            <div ref={root} className="space-y-2" data-testid="split-preview-chunks">
              <div className="font-mono text-[11.5px] font-medium">{tx.previewCount(doc.title, chunks.length)}</div>
              {shown.map((c) => (
                <Fragment key={c.id}>
                  <div className="rounded-lg border border-hairline bg-subtle p-3">
                    <div className="mb-1.5 flex flex-wrap items-center gap-1.5 text-[11.5px]">
                      <Badge variant="outline" className="font-mono">{tc.chunkNo(c.index + 1)}</Badge>
                      <span className="ml-auto font-mono text-muted-foreground">{tc.chunkSize(c.tokens, c.overlapPrevTokens ?? 0)}</span>
                    </div>
                    <ChunkText text={c.text} labelChars={c.labelChars} overlapPrevChars={c.overlapPrevChars} overlapNextChars={c.overlapNextChars} hits={passages ? [passages.rule, passages.paragraph].map((p) => ({ start: p.start - c.start, end: p.end - c.start })) : undefined} className="text-[var(--ink-2)] [&_[data-hit]]:scroll-mt-12" />
                  </div>
                  {c.id === askAfter && <SplitQuestion />}
                </Fragment>
              ))}
              {chunks.length > FIRST && (
                <Button size="sm" variant="outline" className="w-full" onClick={() => setShowAll(!all)} aria-expanded={all}>
                  {all ? tx.previewShowFewer : tx.previewShowAll(chunks.length)}
                </Button>
              )}
            </div>
          )}
        </div>
      )}
    </SectionCard>
  )
}
