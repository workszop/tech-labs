import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, BookOpen, Check, ChevronDown, Coins, Download, FileSearch, Filter, Flag, FlaskConical, FolderTree, GitCompare, Map as MapIcon, Scissors, ShieldAlert, Stethoscope, Tag, Trash2, Wrench } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import { getState, setSettings, setUi, useStore, type AppState, type Settings } from '@/state/store'
import { BATCH_DOC, CHECKS, CURRENT, DRAFT, ragRuns, REGISTER, type GuideQuestions } from '@/state/guideChecks'
import { getCorpus } from '@/data/corpus'
import { ask, previewChunking } from '@/state/actions'
import { experimentBlock, prepareExperiment, type Experiment } from '@/state/guideExperiment'
import { goTo } from '@/state/nav'
import { answerModePatch } from '@/state/answerMode'
import { previewShows } from '@/state/membership'
import { downloadRunsCsv, hasFullRun } from '@/state/benchmark'
import { chatBusy, chatRuns } from '@/state/chatRuns'
import {
  chooseGuideStep, EXTRA_IDS, GUIDE_CLOSING, guideStepPart, isExtra, nextGuideStep, nextLabel, prevGuideStep,
  showGuideStep, STEP_IDS, stripExpansion, wayIn, WORKSHOP_IDS, type GuideStepId, type WayLabel,
} from '@/state/guideSteps'
import { t as dict, useT } from '@/i18n'
import { Badge } from '@/components/ui/badge'
import { IconBadge, LearnCard, SectionCard } from './common'
import { useExplainers } from './explainers'

/**
 * The guide follows the workshop flow "RAG w organizacji" (Rybex, complaints assistant) in eleven steps.
 * Most steps are experiments: their button sets one decision (documents, fragment size, top-k, label),
 * rebuilds the base when needed and asks the step's question, so the team sees what the change does to
 * the answer. Each step ticks itself only when the chat holds the answers that show its effect
 * (state/guideChecks.ts); a ticked step stays ticked.
 * Step logic only; order and parts are in state/guideSteps.ts, texts in the dictionary (`shell.guide.steps[id]`).
 * Choosing a step already opens its part, so a step has its own `run` only when the button does more than that.
 */
interface GuideStep {
  icon: React.ReactNode
  done: (s: AppState, q: GuideQuestions) => boolean
  run?: (q: GuideQuestions) => void | Promise<void>
  /** The button only previews or sets something: it needs no access code and may be used while the base or the chat is busy. */
  light?: boolean
  /** The step's questions, each a one-click chip under the step. */
  asks?: (q: GuideQuestions) => string[]
  topic?: string
}

/** The settings every experiment starts from unless it changes them (the app's defaults). */
const DEFAULTS: Partial<Settings> = { chunkSize: 400, overlap: 60, topK: 3, threshold: null, labelSection: false, labelMeta: false }
const quality = () => getCorpus().documents.filter((d) => d.folder === 'quality').map((d) => d.id)

/**
 * One experiment: set the decisions, tick or untick documents, rebuild the base (only what changed is
 * embedded again), then ask the question in the chat. A build that fails stays on screen in Vector database.
 */
async function experiment(e: Experiment) {
  if (await prepareExperiment(e)) askFromGuide(e.ask)
}

const STEPS: Record<GuideStepId, GuideStep> = {
  sources: {
    icon: <FolderTree />,
    done: CHECKS.sources,
    // The team ticks the documents themselves: choosing the sources is the first decision of the workshop.
    asks: (q) => [q.guiding],
    topic: 'failures',
  },
  refund: {
    icon: <Coins />,
    done: CHECKS.refund,
    // Small fragments and one fragment in the context: the draft's paragraph with 300 zł wins.
    run: (q) => experiment({ settings: { ...DEFAULTS, chunkSize: 200, overlap: 30, topK: 1 }, add: [DRAFT, CURRENT], ask: q.refund }),
    asks: (q) => [q.refund],
    topic: 'cosine',
  },
  outdated: {
    icon: <Trash2 />,
    done: CHECKS.outdated,
    // Untick the draft, back to the default split and top-k, rebuild, ask the guiding question; the refund one is a chip.
    run: (q) => experiment({ settings: DEFAULTS, add: [CURRENT], remove: [DRAFT], ask: q.guiding }),
    asks: (q) => [q.guiding, q.refund],
  },
  personal: {
    icon: <ShieldAlert />,
    done: CHECKS.personal,
    // First the phone question with the register in the base, then the same question without it.
    run: (q) => {
      const withReg = ragRuns(getState()).some((r) => r.question === q.phone && r.index!.docIds.includes(REGISTER))
      return experiment(withReg ? { remove: [REGISTER], ask: q.phone } : { add: [REGISTER], ask: q.phone })
    },
    asks: (q) => [q.phone],
  },
  split: {
    icon: <Scissors />,
    light: true,
    // Only the split preview counts (building the index also chunks, but into `job`).
    done: (s) => previewShows(s.preview, CURRENT),
    run: async () => {
      goTo('vectors')
      // Preview the procedure alone at the team's current split settings: a team that comes back to this
      // step after choosing another size keeps its decision. The tick (membership) stays the team's too.
      await previewChunking([CURRENT])
    },
    topic: 'chunking',
  },
  size: {
    icon: <FileSearch />,
    done: CHECKS.size,
    // Each press is the next experiment: top-k 3 (skipped when step "outdated" already asked it), then top-k 5, then fragments of 800 at top-k 3.
    run: (q) => {
      const runs = ragRuns(getState()).filter((r) => r.question === q.guiding && !r.index!.docIds.includes(DRAFT))
      const base = runs.some((r) => r.topK <= 3 && (r.index!.chunkSize ?? 400) < 800)
      const settings = !base ? DEFAULTS : !runs.some((r) => r.topK >= 5) ? { ...DEFAULTS, topK: 5 } : { ...DEFAULTS, chunkSize: 800, overlap: 100 }
      return experiment({ settings, add: [CURRENT], remove: [DRAFT], ask: q.guiding })
    },
    asks: (q) => [q.guiding],
    topic: 'cosine',
  },
  label: {
    icon: <Tag />,
    done: CHECKS.label,
    // The section heading only: with version, date and status added, the fragment with the 24 hours drops out again.
    run: (q) => experiment({ settings: { ...DEFAULTS, labelSection: true, labelMeta: false }, add: [CURRENT], remove: [DRAFT], ask: q.guiding }),
    asks: (q) => [q.guiding],
  },
  diagnose: {
    icon: <Stethoscope />,
    done: CHECKS.diagnose,
    // The Quality folder joins the base; the default settings, so the failure is the team's to diagnose.
    run: (q) => experiment({ settings: DEFAULTS, add: quality(), remove: [DRAFT, REGISTER], ask: q.batch }),
    asks: (q) => [q.batch],
    topic: 'failures',
  },
  fixes: {
    icon: <Wrench />,
    done: CHECKS.fixes,
    // Each press is the next fix: top-k 8, then fragments of 800, then the section label (which brings the archived version).
    run: (q) => {
      const runs = ragRuns(getState()).filter((r) => r.question === q.batch && r.index!.docIds.includes(BATCH_DOC))
      const settings = !runs.some((r) => r.topK >= 8)
        ? { ...DEFAULTS, topK: 8 }
        : !runs.some((r) => (r.index!.chunkSize ?? 400) >= 800)
          ? { ...DEFAULTS, chunkSize: 800, overlap: 100 }
          : { ...DEFAULTS, labelSection: true }
      return experiment({ settings, add: quality(), remove: [DRAFT, REGISTER], ask: q.batch })
    },
    asks: (q) => [q.batch],
  },
  tests: {
    icon: <FlaskConical />,
    // One full run, by the same definition the benchmark screens use.
    done: (s) => hasFullRun(s.bench.runs, s),
    topic: 'failures',
  },
  log: {
    icon: <Download />,
    // The runs CSV is the workshop's evidence; the chat's test log stays in Case as an extra.
    done: (s) => s.ui.benchExported,
  },
  // Extra explorations outside the workshop flow.
  map: {
    icon: <MapIcon />,
    // The map lives only in the Tech face of Vector database; only the user flips the switch. It ticks when
    // the map is really drawn there: it needs at least 3 chunks (MAP_MIN_CHUNKS in EmbeddingMap.tsx), fewer
    // show an empty state. Whether the participant scrolled down to it is not observed.
    done: (s) => s.ui.part === 'vectors' && s.settings.view === 'tech' && s.index.chunks.length >= 3,
    topic: 'embedding',
  },
  compare: {
    icon: <GitCompare />,
    light: true,
    done: (s) => chatRuns(s.runs).some((r) => r.baseline?.status === 'completed'),
    run: () => {
      // The decision lives in Generator; the step sets it there and opens the chat to ask again.
      setSettings(answerModePatch('both'))
      goToChat()
    },
    topic: 'compare',
  },
  threshold: {
    icon: <Filter />,
    done: CHECKS.threshold,
    // Threshold 0.6: no fragment of the refund rule is similar enough, so nothing reaches the model.
    run: (q) => experiment({ settings: { ...DEFAULTS, threshold: 0.6 }, add: [CURRENT], remove: [DRAFT], ask: q.refund }),
    asks: (q) => [q.refund],
    topic: 'cosine',
  },
}

/** Open the Case part and put the cursor in the chat box. */
function goToChat() {
  goTo('case')
  // Wait for the part to render: an element that is not on screen yet cannot take focus.
  // Focus scrolls the box into view, which matters below 1024 px where the chat sits under the guide.
  requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-panel="chat"] textarea')?.focus())
}

function askFromGuide(q: string) {
  goToChat()
  void ask(q)
}

/**
 * Records steps the moment they are done, wherever the user is (mounted once in App): a step such as
 * the vector map is done in another part. A step that was done once stays ticked, even after the team
 * changes the index again. It only adds ticks: the ticks and the current step restored from the stored
 * preferences are kept as they are, and the current step changes only when the participant moves.
 */
export function GuideTracker() {
  const doneNow = useStore(doneNowKey)
  const sticky = useStore((s) => s.ui.guideDone)
  useEffect(() => {
    const live = splitKey(doneNow)
    const newly = STEP_IDS.filter((id) => !sticky.includes(id) && live.includes(id))
    if (newly.length) setUi({ guideDone: [...sticky, ...newly] })
  }, [doneNow, sticky])
  return null
}

/**
 * The steps whose check holds right now, as one string ("sources,split"). Components select this
 * primitive instead of the whole store, so a streamed token re-renders nothing unless a step's state changes.
 */
function doneNowKey(s: AppState): string {
  const q = questionsOf(dict().shell.guide)
  return STEP_IDS.filter((id) => STEPS[id].done(s, q)).join(',')
}

/** The guide's questions in the current language. */
function questionsOf(tx: { guiding: string; questions: Omit<GuideQuestions, 'guiding'> }): GuideQuestions {
  return { guiding: tx.guiding, ...tx.questions }
}
const splitKey = (k: string): string[] => (k ? k.split(',') : [])

// ---------------------------------------------------------------- the current step

type StepText = { module?: string; title: string; body: string; action?: string }

/** Everything the strip and the cards show about the current step. */
function useCurrentStep() {
  const i = useStore((s) => s.ui.guideStep)
  const sticky = useStore((s) => s.ui.guideDone)
  const doneNow = useStore(doneNowKey)
  const authed = useStore((s) => s.auth.status === 'active')
  const busy = useStore((s) => chatBusy(s.runs))
  const block = useStore(experimentBlock)
  const hasRuns = useStore((s) => s.bench.runs.length > 0)
  const t = useT()
  const tx = t.shell.guide
  const id = STEP_IDS[i] as GuideStepId | undefined
  const live = splitKey(doneNow)
  const isDone = (sid: GuideStepId) => sticky.includes(sid) || live.includes(sid)
  const part = guideStepPart(i)
  return {
    i,
    id,
    def: id ? STEPS[id] : null,
    text: id ? (tx.steps[id] as StepText) : null,
    done: id ? isDone(id) : false,
    isDone,
    doneCount: WORKSHOP_IDS.filter(isDone).length,
    closing: i === GUIDE_CLOSING,
    extra: isExtra(i),
    part,
    partName: part ? t.shell.parts[part] : '',
    partNames: t.shell.parts,
    authed,
    busy,
    block,
    benchBlocked: t.lab.vectors.buildBlockedByBench,
    hasRuns,
    tx,
    q: questionsOf(tx),
  }
}
type Current = ReturnType<typeof useCurrentStep>

/** "Step 3 of 11" or "If you have time 1 of 3". */
function countText(c: Current): string {
  if (c.closing) return c.tx.closingLabel
  return c.extra ? c.tx.extraCount(c.i - WORKSHOP_IDS.length + 1, EXTRA_IDS.length) : c.tx.stepCount(c.i + 1, WORKSHOP_IDS.length)
}

/** Back and Next. Next is always enabled (the trainer may skip) and becomes the accent button once the step is done. */
function StepNav({ c, move, className }: { c: Current; move: (i: number) => void; className?: string }) {
  const word = nextLabel(c.i)
  const label = word === 'finish' ? c.tx.finish : word === 'closing' ? c.tx.closingLabel : c.tx.next
  return (
    <div className={cn('flex shrink-0 items-center gap-2', className)}>
      <Button size="xs" variant="ghost" onClick={() => move(prevGuideStep(c.i))} disabled={c.i === 0} data-testid="step-prev">
        <ArrowLeft /> {c.tx.back}
      </Button>
      {!c.closing && (
        <Button size="xs" variant={c.done ? 'accent' : 'outline'} onClick={() => move(nextGuideStep(c.i))} data-testid="step-next">
          {label} <ArrowRight />
        </Button>
      )}
    </div>
  )
}

/** The step's own button, the guiding-question chip and the concept link. */
function StepActions({ c, short }: { c: Current; short?: boolean }) {
  const explainers = useExplainers()
  if (!c.def || !c.text) return null
  const showAction = !!(c.def.run && c.text.action)
  const topic = c.def.topic && explainers[c.def.topic] ? c.def.topic : null
  const questions = c.def.asks?.(c.q) ?? []
  if (!showAction && !questions.length && !topic) return null
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      {showAction && (
        <Button size="xs" variant={c.done ? 'outline' : 'accent'} disabled={!c.def.light && c.block !== null} onClick={() => void c.def!.run!(c.q)} data-testid="step-action">
          {c.text.action} <ArrowRight />
        </Button>
      )}
      {showAction && !c.def.light && c.block === 'benchmark' && <span className="text-[11.5px] text-muted-foreground" data-testid="step-blocked">{c.benchBlocked}</span>}
      {questions.length > 0 && (
        <span className="flex flex-wrap items-center gap-1.5" data-testid={`guide-questions-${c.id}`}>
          {questions.map((question) => (
            <button
              key={question}
              disabled={!c.authed || c.busy}
              onClick={() => askFromGuide(question)}
              title={short ? question : undefined}
              className={cn(
                'rounded-full border border-input bg-card px-2.5 py-1 text-left text-xs transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer',
                short && question !== c.tx.guiding && 'max-w-[16rem] truncate',
              )}
            >
              {short ? (question === c.tx.guiding ? c.tx.askGuidingShort : question) : <>{c.tx.ask}: {question}</>}
            </button>
          ))}
          {!c.authed && <span className="text-[11.5px] text-muted-foreground">{c.tx.needCode}</span>}
        </span>
      )}
      {topic && (
        <button className="text-xs font-medium text-doc underline underline-offset-2 cursor-pointer" onClick={() => setUi({ learnTopic: topic })}>
          {explainers[topic].title}
        </button>
      )}
    </div>
  )
}

/** The closing card's content: what was done, the export of the runs, the three extras. */
function ClosingContent({ c, move }: { c: Current; move: (i: number) => void }) {
  return (
    <div className="space-y-2">
      <p className="text-[13.5px] leading-relaxed text-[var(--ink-2)]">{c.tx.closingBody(c.doneCount, WORKSHOP_IDS.length)}</p>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <Button size="xs" variant={c.isDone('log') ? 'outline' : 'accent'} disabled={!c.hasRuns} onClick={downloadRunsCsv} data-testid="step-action">
          <Download /> {c.tx.closingExport}
        </Button>
        <span className="text-xs text-muted-foreground">{c.tx.closingExtras}</span>
        {EXTRA_IDS.map((id, k) => (
          <button key={id} onClick={() => move(WORKSHOP_IDS.length + k)} className="text-xs font-medium text-doc underline underline-offset-2 cursor-pointer" data-testid={`guide-extra-${id}`}>
            {c.tx.steps[id].title}
          </button>
        ))}
      </div>
    </div>
  )
}

/** The head line of a step: icon (a tick once done), count, module, title. */
function StepHead({ c, count, compact, headingRef }: { c: Current; count?: boolean; compact?: boolean; headingRef?: React.Ref<HTMLHeadingElement> }) {
  const doneLabel = useT().shell.common.status.completed
  const title = c.closing ? c.tx.closingTitle : c.text!.title
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <IconBadge size="sm" tone={c.done ? 'ok' : 'ink'}>{c.done ? <Check strokeWidth={3} /> : c.closing ? <Flag /> : c.def!.icon}</IconBadge>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2 font-mono text-[10.5px] font-medium uppercase tracking-[0.08em] text-muted-foreground">
          <span className="font-semibold text-foreground" data-testid={count ? 'step-count' : undefined}>{countText(c)}</span>
          {!compact && c.text?.module && <span className="max-sm:hidden">{c.text.module}</span>}
        </div>
        <h3 ref={headingRef} tabIndex={headingRef ? -1 : undefined} className={cn('font-display font-bold leading-tight outline-none', compact ? 'truncate text-[14px]' : 'text-[15px]')}>{title}</h3>
      </div>
      {c.done && <Badge variant="ok" className="max-sm:hidden"><Check strokeWidth={3} /> {doneLabel}</Badge>}
    </div>
  )
}

/**
 * The step strip under the parts bar (Students face, every part): the current step and Back / Next.
 * On the Case part it is one line, because the full step card is on the page.
 */
export function StepStrip() {
  const c = useCurrentStep()
  const part = useStore((s) => s.ui.part)
  const compact = part === 'case'
  const [expanded, setExpanded] = useState(false)
  const [overflows, setOverflows] = useState(false)
  const body = useRef<HTMLParagraphElement>(null)
  const section = useRef<HTMLElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  // Opens by itself the first time a step is shown on its own part (not on a phone), closes when the
  // step changes otherwise: the rule is stripExpansion in state/guideSteps.ts.
  const seen = useRef(new Set<number>())
  const lastStep = useRef(c.i)
  useEffect(() => {
    const stepChanged = lastStep.current !== c.i
    lastStep.current = c.i
    const r = stripExpansion({ step: c.i, stepChanged, part, seen: seen.current.has(c.i), width: window.innerWidth })
    if (r.markSeen) seen.current.add(c.i)
    if (r.expanded !== null) setExpanded(r.expanded)
    // A step change from the strip (Next on the last step disappears) or with the focus lost: the focus goes
    // to the new step's title, so the keyboard stays in the strip instead of falling to the page.
    if (stepChanged) {
      const active = document.activeElement
      if (!active || active === document.body || section.current?.contains(active)) heading.current?.focus({ preventScroll: true })
    }
  }, [c.i, part])
  // "Show all" only when the collapsed text really is cut (measured, so it follows the window width).
  useLayoutEffect(() => {
    const measure = () => {
      const el = body.current
      if (el && !expanded) setOverflows(el.scrollHeight > el.clientHeight + 1)
    }
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [expanded, c.i, compact])
  const move = (i: number) => chooseGuideStep(i)
  const go = way(c)
  return (
    <section
      ref={section}
      aria-label={c.tx.stripAria}
      data-testid="step-strip"
      data-expanded={!compact && !c.closing && expanded}
      data-guide-step={c.id ?? 'closing'}
      data-done={c.done}
      data-compact={compact}
      className="shrink-0 border-b bg-background px-2 py-1.5 sm:px-4"
    >
      {/* Read out when the step changes: its count and title. */}
      <div className="sr-only" aria-live="polite" aria-atomic="true" data-testid="step-announce">
        {countText(c)}: {c.closing ? c.tx.closingTitle : c.text!.title}
      </div>
      <div className="mx-auto max-w-[72rem] rounded-xl border-2 border-[var(--yellow)] bg-card px-3 py-2 sm:px-4">
        {compact ? (
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1"><StepHead c={c} count compact headingRef={heading} /></div>
            {/* The page below shows the step in full with its progress dots; here only the way into the step's part. */}
            {c.closing ? (
              <StepNav c={c} move={move} />
            ) : (
              <Button size="xs" variant="accent" onClick={() => chooseGuideStep(go.target)} data-testid={go.next ? 'step-next' : 'strip-go'}>
                <span className="max-sm:hidden">{go.label}</span>
                {/* Short on a phone; towards the closing card the same word as Next in the full strip. */}
                <span className="sm:hidden">{go.next ? (go.target === GUIDE_CLOSING ? go.label : c.tx.next) : c.tx.goShort}</span>
                <ArrowRight />
              </Button>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:gap-4">
            <div className="min-w-0 flex-1 space-y-1.5">
              <StepHead c={c} count headingRef={heading} />
              {c.closing ? (
                <ClosingContent c={c} move={move} />
              ) : (
                <>
                  <div>
                    <p
                      ref={body}
                      className={cn('whitespace-pre-line text-[13px] leading-relaxed text-[var(--ink-2)]', expanded ? 'scroll-thin max-h-32 overflow-y-auto' : 'line-clamp-2')}
                      data-testid="step-body"
                    >
                      {c.text!.body}
                    </p>
                    {(overflows || expanded) && (
                      <button onClick={() => setExpanded(!expanded)} aria-expanded={expanded} className="mt-0.5 inline-flex items-center gap-1 text-xs font-medium text-doc underline underline-offset-2 cursor-pointer" data-testid="step-toggle">
                        {expanded ? c.tx.hide : c.tx.showAll}
                        <ChevronDown className={cn('size-3.5 transition-transform', expanded && 'rotate-180')} />
                      </button>
                    )}
                  </div>
                  <StepActions c={c} short />
                </>
              )}
            </div>
            <StepNav c={c} move={move} className="max-sm:justify-end" />
          </div>
        )}
      </div>
    </section>
  )
}

/** Small numbered dots (one per workshop step) with done ticks; each jumps to its step. Titles are names and tooltips, not text on the page. */
function ProgressDots({ c, pick }: { c: Current; pick: (i: number) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <ol aria-label={c.tx.progressAria} className="flex flex-wrap items-center gap-1.5" data-testid="guide-dots">
        {WORKSHOP_IDS.map((id, k) => {
          const done = c.isDone(id)
          const current = k === c.i
          const title = c.tx.steps[id].title
          return (
            <li key={id}>
              <Tooltip content={title}>
                <button
                  onClick={() => pick(k)}
                  aria-label={c.tx.dotLabel(k + 1, title, done)}
                  aria-current={current ? 'step' : undefined}
                  data-dot={id}
                  data-done={done}
                  className={cn(
                    'grid size-7 place-items-center rounded-full border-2 font-mono text-[11.5px] font-semibold transition-colors cursor-pointer [&_svg]:size-3.5',
                    done ? 'border-ok bg-ok text-white' : 'border-input bg-card text-foreground hover:bg-muted',
                    current && 'ring-[3px] ring-[var(--yellow)] ring-offset-1',
                  )}
                >
                  {done ? <Check strokeWidth={3} /> : k + 1}
                </button>
              </Tooltip>
            </li>
          )
        })}
      </ol>
      <span className="font-mono text-xs text-foreground" data-testid="guide-progress">{c.tx.progress(c.doneCount, WORKSHOP_IDS.length)}</span>
    </div>
  )
}

/** The Students face's way forward (rule in state/guideSteps.ts `wayIn`), in words. */
function way(c: Current): { target: number; label: string; next: boolean } {
  const w = wayIn(c.i, c.done, c.doneCount)
  return { ...w, label: wayWords(c, w.label) }
}
function wayWords(c: Current, l: WayLabel): string {
  const parts = c.partNames
  switch (l.kind) {
    case 'start':
      return c.tx.start
    case 'finish':
      return c.tx.finish
    case 'closing':
      return c.tx.closingLabel
    case 'openPart':
      return c.tx.openPart(parts[l.part])
    case 'continueWith':
      return c.tx.continueWith(l.step, parts[l.part])
  }
}

/** The one current-step card of the Case part: full text, the step's own button, then the way in (Students) or Back / Next (Tech). */
function StepCard({ c, face, move }: { c: Current; face: 'students' | 'tech'; move: (i: number) => void }) {
  // Tech: the card's button opens the current step's part (Back / Next stay in the tab). Students: the way in, or on.
  const go = face === 'tech' ? { target: c.i, label: c.tx.openPart(c.partName) } : way(c)
  return (
    <section
      data-testid="guide-step-card"
      data-guide-step={c.id ?? 'closing'}
      data-done={c.done}
      className="overflow-hidden rounded-xl border-2 border-[var(--yellow)] bg-card shadow-sm"
    >
      <div className="border-b border-hairline bg-subtle px-4 py-2.5"><StepHead c={c} /></div>
      <div className="space-y-3 px-4 py-3">
        {c.closing ? (
          <ClosingContent c={c} move={move} />
        ) : (
          <>
            {c.text!.module && <div className="font-mono text-[10.5px] font-medium uppercase tracking-[0.08em] text-muted-foreground sm:hidden">{c.text!.module}</div>}
            <p className="whitespace-pre-line text-[13.5px] leading-relaxed text-[var(--ink-2)]">{c.text!.body}</p>
            <StepActions c={c} />
          </>
        )}
      </div>
      {(!c.closing || face === 'tech') && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-dashed px-4 py-2.5">
          {!c.closing && (
            <Button size="sm" variant={face === 'tech' && c.done ? 'outline' : 'accent'} onClick={() => chooseGuideStep(go.target)} data-testid="step-go">
              {go.label} <ArrowRight />
            </Button>
          )}
          {face === 'tech' && <StepNav c={c} move={move} className="ml-auto" />}
        </div>
      )}
    </section>
  )
}

/** Collapsed by default: the three extras, the RAG explainer and the concepts. */
function GuideMore({ c, move }: { c: Current; move: (i: number) => void }) {
  const explainers = useExplainers()
  return (
    <details className="group rounded-xl border bg-card" data-testid="guide-more">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-2.5 font-display text-[14.5px] font-bold [&::-webkit-details-marker]:hidden">
        <ChevronDown className="size-4 transition-transform group-open:rotate-180" /> {c.tx.more}
      </summary>
      <div className="space-y-4 border-t px-4 py-3.5">
        <LearnCard topic="rag" />
        <div>
          <h3 className="mb-1.5 font-display text-[14px] font-bold">{c.tx.extrasTitle}</h3>
          <div className="flex flex-wrap gap-1.5">
            {EXTRA_IDS.map((id, k) => (
              <button key={id} onClick={() => move(WORKSHOP_IDS.length + k)} className="inline-flex items-center gap-1.5 rounded-full border border-input bg-card px-2.5 py-1 text-xs font-medium transition-colors hover:bg-muted cursor-pointer" data-testid={`guide-more-${id}`}>
                {c.isDone(id) && <Check className="size-3.5 text-ok" strokeWidth={3} />}
                {c.tx.steps[id].title}
              </button>
            ))}
          </div>
        </div>
        <SectionCard icon={<BookOpen />} title={c.tx.concepts}>
          <div className="flex flex-wrap gap-1.5">
            {Object.entries(explainers).map(([k, e]) => (
              <button key={k} onClick={() => setUi({ learnTopic: k })} className="rounded-full border border-input bg-card px-2.5 py-1 text-xs font-medium transition-colors hover:bg-muted cursor-pointer">
                {e.title}
              </button>
            ))}
          </div>
        </SectionCard>
      </div>
    </details>
  )
}

/**
 * The guide in the Case part. Students: the start page of the exercise (the case brief, the progress
 * dots, one card with the current step and the way into its part, "More" collapsed). Tech (the Guide
 * tab): the dots and the same single card with Back / Next, which change the step without leaving the tab.
 */
export function Guide({ face }: { face: 'students' | 'tech' }) {
  const c = useCurrentStep()
  const tx = c.tx
  // Students: a step opens its part. Tech: the Guide tab stays, the card's button opens the part.
  const move = face === 'students' ? chooseGuideStep : showGuideStep
  return (
    <div className={cn('mx-auto max-w-[54rem] space-y-4 px-4 sm:px-8', face === 'students' ? 'py-5 sm:py-6' : 'py-5')}>
      {face === 'students' && (
        <div className="border-b pb-4">
          <h2 className="font-display text-[clamp(1.35rem,2.4vw,1.7rem)] font-extrabold leading-[1.15] tracking-[-0.02em]">{tx.title}</h2>
          <p className="mt-2 text-[14.5px] leading-relaxed text-[var(--ink-2)]">
            {tx.introBefore}<b className="font-semibold text-foreground">{tx.introCompany}</b>{tx.introAfter}
          </p>
          <p className="mt-2 text-[14px] leading-relaxed text-[var(--ink-2)]">{tx.introQuestion} <b className="font-semibold text-foreground">{tx.quote(tx.guiding)}</b></p>
        </div>
      )}
      <ProgressDots c={c} pick={move} />
      <StepCard c={c} face={face} move={move} />
      <GuideMore c={c} move={move} />
    </div>
  )
}
