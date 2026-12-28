import { useEffect, useMemo, useRef, useState } from 'react'
import { CalendarDays, CheckSquare, Database, FilePen, History, ShieldAlert, Square, User } from 'lucide-react'
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { docText, toggleSelect } from '@/state/actions'
import { useCorpus } from '@/data/corpus'
import { useT } from '@/i18n'
import { setUi, useStore } from '@/state/store'
import { FolderDot, docFlag } from './common'
import { docSegments } from './docSegments'
import { cn } from '@/lib/utils'

export function DocumentDialog() {
  const docId = useStore((s) => s.ui.previewDocId)
  const highlight = useStore((s) => s.ui.previewHighlight)
  const selected = useStore((s) => (docId ? s.selection.includes(docId) : false))
  const allChunks = useStore((s) => s.index.chunks)
  const [showChunks, setShowChunks] = useState(false)
  const markRef = useRef<HTMLElement>(null)
  const { docById, folders } = useCorpus()
  const tx = useT().shell.documentDialog
  const tc = useT().shell.common
  const td = useT().lab.data
  const doc = docId ? docById[docId] : null
  const chunks = useMemo(() => allChunks.filter((c) => c.docId === docId).sort((a, b) => a.chunkIndex - b.chunkIndex), [allChunks, docId])

  useEffect(() => {
    if (highlight) setTimeout(() => markRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 80)
  }, [highlight, docId])

  if (!doc) return null
  const full = docText(doc)
  // Offsets of chunks refer to docText(doc). Boundaries on: every chunk; otherwise only the highlighted passage.
  const boundaries = showChunks && chunks.length > 0
  const spans = boundaries ? chunks : highlight ? [highlight] : []
  const segments = docSegments(full, spans)
  const isHit = (k: number) => !!highlight && (boundaries ? chunks[k].id === highlight.chunkId : true)
  const firstHit = segments.findIndex((seg) => seg.chunks.some(isHit))

  return (
    <Dialog open onOpenChange={(o) => !o && setUi({ previewDocId: null, previewHighlight: null })}>
      <DialogContent wide>
        <DialogHeader>
          <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-muted-foreground">
            <FolderDot folder={doc.folder} /> {folders.find((f) => f.id === doc.folder)?.name ?? doc.folder}
            <span>·</span> <User className="size-3" /> {doc.owner}
            <span>·</span> {tx.version(doc.version)}
            <span>·</span> <CalendarDays className="size-3" /> {tx.effective(doc.effectiveDate)}
            {doc.status === 'outdated' && <Badge variant="warn"><History /> {tx.outdated}</Badge>}
            {doc.status === 'draft' && <Badge variant="warn"><FilePen /> {tx.draft}</Badge>}
            {docFlag(doc.id) === 'personal-data' && <Badge variant="warn"><ShieldAlert /> {td.personalDataTooltip}</Badge>}
            {chunks.length > 0 && <Badge variant="ok"><Database /> {tx.chunksIndexed(chunks.length)}</Badge>}
          </div>
          <DialogTitle className="text-[22px]">{doc.title}</DialogTitle>
          <DialogDescription>{doc.summary}</DialogDescription>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <Button size="xs" variant={selected ? 'secondary' : 'outline'} onClick={() => toggleSelect([doc.id], !selected)} aria-pressed={selected} data-testid="dialog-membership">
              {selected ? <CheckSquare /> : <Square />} {selected ? tx.removeFromBase : tx.addToBase}
            </Button>
            {chunks.length > 0 && (
              <label className="flex items-center gap-2 text-xs text-[var(--ink-2)]">
                <Switch checked={showChunks} onCheckedChange={setShowChunks} /> {tx.showBoundaries}
              </label>
            )}
            {highlight && <Badge variant="ok">{tx.highlighted(chunkNumber(highlight.chunkId))}</Badge>}
          </div>
        </DialogHeader>
        <DialogBody>
          <article className="mx-auto max-w-[68ch] whitespace-pre-wrap text-[14.5px] leading-[1.75] text-foreground">
            {segments.map((seg, i) => {
              const hit = seg.chunks.some(isHit)
              if (!boundaries) return hit ? <mark key={i} ref={markRef} className="mark-hit text-inherit">{seg.text}</mark> : <span key={i}>{seg.text}</span>
              if (!seg.chunks.length) return <span key={i}>{seg.text}</span>
              // Text shared by two neighbours is marked as overlap, the same yellow as in the split preview.
              const shared = seg.chunks.length > 1
              return (
                <span
                  key={i}
                  ref={i === firstHit ? markRef : undefined}
                  title={shared ? tc.overlapPrev : undefined}
                  data-overlap={shared || undefined}
                  className={cn('rounded-sm px-0.5', shared ? 'mark-overlap' : hit ? 'mark-hit' : seg.chunks[0] % 2 ? 'bg-doc-soft' : 'bg-query-soft')}
                >
                  {seg.starts.map((k) => (
                    <sup key={k} className="mr-0.5 select-none font-mono text-[9px] font-semibold text-foreground">{tx.chunkStart(chunks[k].chunkIndex + 1)}</sup>
                  ))}
                  {seg.text}
                </span>
              )
            })}
          </article>
        </DialogBody>
      </DialogContent>
    </Dialog>
  )
}

/** The number people see for a chunk id: `proces-04#0` is chunk 1, as everywhere else in the app. */
function chunkNumber(chunkId: string): string {
  const m = /#(\d+)$/.exec(chunkId)
  return m ? String(Number(m[1]) + 1) : chunkId
}
