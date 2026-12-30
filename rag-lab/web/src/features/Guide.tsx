import face from '@/assets/face.webp'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, BookOpen, Check, ChevronDown, Coins, Eye, Download, FileSearch, Filter, Flag, FlaskConical, FolderTree, GitCompare, Map as MapIcon, Scissors, ShieldAlert, Stethoscope, Tag, Trash2, Wrench } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import { getState, setSettings, setUi, useStore, type AppState } from '@/state/store'
import { CHECKS, CURRENT, triesDone, type GuideQuestions } from '@/state/guideChecks'
import { TRY_KEYS, tryKey } from '@/state/guideIds'
import { ask, previewChunking } from '@/state/actions'
import { experimentBlock, EXPERIMENTS, prepareExperiment } from '@/state/guideExperiment'
import { goTo } from '@/state/nav'
import { answerModePatch } from '@/state/answerMode'
import { downloadRunsCsv, hasOutgrownRun } from '@/state/benchmark'
import { chatBusy, chatRuns } from '@/state/chatRuns'
import {
  chooseGuideStep, EXTRA_IDS, GUIDE_CLOSING, guideStepPart, isExtra, nextGuideStep, nextLabel, prevGuideStep,
  showGuideStep, STEP_IDS, stripExpansion, wayIn, WORKSHOP_IDS, type GuideStepId, type WayLabel,
} from '@/state/guideSteps'
import { t as dict, useT } from '@/i18n'
import { Badge } from '@/components/ui/badge'
import { IconBadge, LearnCard, SectionCard } from './common'
import { useExplainers } from './explainers'
import { SplitQuestion } from './SplitQuestion'

/**
 * The guide follows the workshop flow "RAG w organizacji" (Rybex, complaints assistant) in eleven steps.
 * Most steps are experiments: their button sets one decision (documents, fragment size, top-k, label),
 * rebuilds the base when needed and asks the step's question, so the team sees what the change does to
 * the answer. A step first asks what the team expects; what they should see is shown once the step is done,
 * or on request (the trainer's way to it). Each step ticks itself only when the chat holds the answers that
 * show its effect, all of its attempts included (state/guideChecks.ts); a ticked step stays ticked.
 * Step logic only; order and parts are in state/guideSteps.ts, texts in the dictionary (`shell.guide.steps[id]`).
 * Choosing a step already opens its part, so a step has its own `run` only when the button does more than that.
 */
interface GuideStep {
  icon: React.ReactNode
  done: (s: AppState, q: GuideQuestions) => boolean
  /** `attempt` counts from 0 in a step with several attempts (their names are the step's `tries` in the dictionary). */
  run?: (q: GuideQuestions, attempt: number) => void | Promise<void>
  /** The button only previews or sets something: it needs no access code and may be used while the base or the chat is busy. */
  light?: boolean
  /** The step's questions, each a one-click chip under the step (not in a step with several attempts: its button asks them). */
  asks?: (q: GuideQuestions) => string[]
  topics?: string[]
}

/**
 * The experiment behind a step's button (state/guideExperiment.ts): set the decisions, tick or untick documents,
 * rebuild the base (only what changed is embedded again), then ask the question in the chat. A build that fails
 * stays on screen in Vector database.
 */
const runExperiment = (id: GuideStepId) => async (q: GuideQuestions, attempt: number) => {
  const e = EXPERIMENTS[id]!(q, attempt)
  if (await prepareExperiment(e)) askFromGuide(e.ask)
}

const STEPS: Record<GuideStepId, GuideStep> = {
  sources: {
    icon: <FolderTree />,
    done: CHECKS.sources,
    // The team ticks the documents themselves: choosing the sources is the first decision of the workshop.
    asks: (q) => [q.guiding],
    topics: ['failures'],
  },
  refund: {
    icon: <Coins />,
    done: CHECKS.refund,
    run: runExperiment('refund'),
    asks: (q) => [q.refund],
    topics: ['chunk', 'topk'],
  },
  outdated: {
    icon: <Trash2 />,
    done: CHECKS.outdated,
    run: runExperiment('outdated'),
  },
  personal: {
    icon: <ShieldAlert />,
    done: CHECKS.personal,
    run: runExperiment('personal'),
  },
  split: {
    icon: <Scissors />,
    light: true,
    // The answer to the step's question counts, right or wrong (its explanation follows), not the preview alone.
    done: (s) => s.ui.splitAnswer !== null,
    run: async () => {
      goTo('vectors')
      // Preview the procedure alone at the team's current split settings: a team that comes back to this
      // step after choosing another size keeps its decision. The tick (membership) stays the team's too.
      await previewChunking([CURRENT])
    },
    topics: ['chunking'],
  },
  size: {
    icon: <FileSearch />,
    done: CHECKS.size,
    run: runExperiment('size'),
    topics: ['cosine'],
  },
  label: {
    icon: <Tag />,
    done: CHECKS.label,
    run: runExperiment('label'),
    asks: (q) => [q.guiding],
  },
  diagnose: {
    icon: <Stethoscope />,
    done: CHECKS.diagnose,
    run: runExperiment('diagnose'),
    asks: (q) => [q.batch],
    topics: ['failures'],
  },
  fixes: {
    icon: <Wrench />,
    done: CHECKS.fixes,
    run: runExperiment('fixes'),
  },
  tests: {
    icon: <FlaskConical />,
    // Two full runs with different settings, by the same definition of "full" the benchmark screens use.
    done: CHECKS.tests,
    topics: ['failures'],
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
    topics: ['embedding'],
  },
  compare: {
    icon: <GitCompare />,
    light: true,
    done: (s) => chatRuns(s.runs).some((r) => r.baseline?.status === 'completed'),
    run: () => {
      // The decision lives in Generator; the step sets it there and opens the chat to ask again.
      // A threshold left from the extra below could keep every fragment away from the answer "with documents".
      setSettings({ ...answerModePatch('both'), threshold: null })
      goToChat()
    },
    topics: ['compare'],
  },
  threshold: {
    icon: <Filter />,
    done: CHECKS.threshold,
    run: runExperiment('threshold'),
    asks: (q) => [q.refund],
    topics: ['cosine'],
  },
}

/** Open the Case part and put the cursor in the chat box. */
function goToChat() {
  goTo('case')
  // Wait for the part to render: an element that is not on screen yet cannot take focus.
  // Focus scrolls the box into view, which matters below 1024 px where the chat sits under the guide.
  requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-panel="chat"] textarea')?.focus())
}

/** A guide question is about the documents: "Without documents" left in Generator would answer it past them, and the step would not count it. */
function askFromGuide(q: string) {
  if (!getState().settings.ragEnabled) setSettings(answerModePatch('with'))
  goToChat()
  void ask(q)
}

/**
 * Records steps the moment they are done, wherever the user is (mounted once in App): a step such as
 * the vector map is done in another part. A step that was done once stays ticked, even after the team
 * changes the index again; so does a finished attempt of a step with several. It only
 * adds ticks: the ticks and the current step restored from the stored preferences are kept as they are, and the current step changes only when the participant moves.
 */
export function GuideTracker() {
  const doneNow = useStore(doneNowKey)
  const sticky = useStore((s) => s.ui.guideDone)
  const triesNow = useStore(triesNowKey)
  const tries = useStore((s) => s.ui.guideTries)
  useEffect(() => {
    const live = splitKey(doneNow)
    const newly = STEP_IDS.filter((id) => !sticky.includes(id) && live.includes(id))
    const newTries = splitKey(triesNow).filter((k) => !tries.includes(k) && TRY_KEYS.includes(k))
    if (newly.length) setUi({ guideDone: [...sticky, ...newly] })
    if (newTries.length) setUi({ guideTries: [...tries, ...newTries] })
  }, [doneNow, sticky, triesNow, tries])
  return null
}

/** Finished attempts of every step as one string ("size:0,size:1,tests:0"), for the same reason as doneNowKey. */
function triesNowKey(s: AppState): string {
  const q = questionsOf(dict().shell.guide)
  return STEP_IDS.flatMap((id) => triesDone(s, q, id).flatMap((ok, k) => (ok ? [tryKey(id, k)] : []))).join(',')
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

/** `predict` and `expected` go on after their labels; `rule` is a line of its own; `tries` name the attempts. */
type StepText = { module?: string; title: string; body: string; predict?: string; rule?: string; expected?: string; action?: string; tries?: string[] }

/** Everything the strip and the cards show about the current step. */
function useCurrentStep() {
  const i = useStore((s) => s.ui.guideStep)
  const sticky = useStore((s) => s.ui.guideDone)
  const doneNow = useStore(doneNowKey)
  const authed = useStore((s) => s.auth.status === 'active')
  const busy = useStore((s) => chatBusy(s.runs))
  const block = useStore(experimentBlock)
  const hasRuns = useStore((s) => s.bench.runs.length > 0)
  const triesNow = useStore(triesNowKey)
  const outgrown = useStore((s) => hasOutgrownRun(s.bench.runs, s))
  const shown = useStore((s) => s.ui.guideShown)
  const t = useT()
  const tx = t.shell.guide
  const id = STEP_IDS[i] as GuideStepId | undefined
  const live = splitKey(doneNow)
  const isDone = (sid: GuideStepId) => sticky.includes(sid) || live.includes(sid)
  const part = guideStepPart(i)
  const text = id ? (tx.steps[id] as StepText) : null
  const done = id ? isDone(id) : false
  const finished = splitKey(triesNow)
  return {
    i,
    id,
    def: id ? STEPS[id] : null,
    text,
    done,
    /** The attempts with their state; a step ticked by an earlier version counts as having done them all. */
    tries: (text?.tries ?? []).map((name, k) => ({ name, done: done || finished.includes(tryKey(id!, k)) })),
    /** Is the expected result on screen: the step is done, or someone asked for it. */
    revealed: done || (!!id && shown.includes(id)),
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
    /** A full run exists, but it lacks a question that was switched on after it. */
    outgrown,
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

/** Under the instruction: what do you expect? With the way to the expected result for whoever needs it now (a trainer, a stuck team). */
function Predict({ c, onShow }: { c: Current; onShow?: () => void }) {
  if (!c.text?.predict || c.revealed) return null
  const show = (e: React.MouseEvent<HTMLButtonElement>) => {
    // The button goes away: the focus moves to the text it opened, so the keyboard stays here and a screen reader reads it.
    const step = e.currentTarget.closest('[data-guide-step]')
    requestAnimationFrame(() => step?.querySelector<HTMLElement>('[data-testid=step-expected]')?.focus())
    setUi({ guideShown: [...getState().ui.guideShown, c.id!] })
    onShow?.()
  }
  return (
    <p className="text-[13px] leading-relaxed" data-testid="step-predict">
      <b className="font-semibold">{c.tx.predictLabel}</b> {c.text.predict}{' '}
      <button onClick={show} className="whitespace-nowrap text-xs font-medium text-doc underline underline-offset-2 cursor-pointer" data-testid="step-show-expected">
        <Eye className="mr-1 inline size-3.5 align-[-2px]" />{c.tx.showExpected}
      </button>
    </p>
  )
}

/** What the team should have seen; only after the answers, or on request. */
function Expected({ c }: { c: Current }) {
  if (!c.text?.expected || !c.revealed) return null
  return (
    // Takes the focus from "show"; a background marks it, because the text's own scroll box cuts the focus ring.
    <span className="mt-1.5 block rounded-[var(--r-xs)] focus-visible:bg-subtle focus-visible:shadow-none!" tabIndex={-1} data-testid="step-expected">
      <b className="font-semibold text-foreground">{c.tx.expectedLabel}</b> {c.text.expected}
    </span>
  )
}

/** The full instruction of a step: what to do, the rule to judge by, the expected result once it may be seen. */
function StepBody({ c }: { c: Current }) {
  return (
    <>
      {c.text!.body}
      {c.text!.rule && <span className="mt-1.5 block font-medium text-foreground" data-testid="step-rule">{c.text!.rule}</span>}
      <Expected c={c} />
    </>
  )
}

/** The step's own button (in a step with several attempts it names the next one), the question chips and the concept links. */
function StepActions({ c, short }: { c: Current; short?: boolean }) {
  const explainers = useExplainers()
  if (!c.def || !c.text) return null
  const total = c.tries.length
  const next = c.tries.findIndex((x) => !x.done)
  const action = total === 0 ? c.text.action : next >= 0 ? c.tx.tryLabel(next + 1, total, c.tries[next].name) : undefined
  const showAction = !!(c.def.run && action)
  // Attempts already made: each can be repeated. The benchmark has no button here, its attempts are runs.
  const made = c.def.run ? c.tries.flatMap((x, k) => (x.done ? [{ ...x, k }] : [])) : []
  const topics = (c.def.topics ?? []).filter((id) => explainers[id])
  const questions = c.def.asks?.(c.q) ?? []
  const blocked = !c.def.light && c.block !== null
  if (!showAction && !total && !questions.length && !topics.length) return null
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      {showAction && (
        <Button size="xs" variant={c.done ? 'outline' : 'accent'} disabled={blocked} onClick={() => void c.def!.run!(c.q, Math.max(0, next))} data-testid="step-action" className="h-auto min-h-7 max-w-full whitespace-normal py-1 text-left">
          {action} <ArrowRight />
        </Button>
      )}
      {!c.def.run && next >= 0 && <span className="text-[12.5px] font-medium" data-testid="step-progress">{c.tx.runLabel(next + 1, total, c.tries[next].name)}</span>}
      {c.id === 'tests' && next === 0 && c.outgrown && <span className="text-[12.5px] text-muted-foreground" data-testid="step-outgrown">{c.tx.runOutgrown}</span>}
      {made.length > 0 && (
        <span className="flex flex-wrap items-center gap-1.5 text-[11.5px] text-muted-foreground" data-testid="step-tries" data-made={made.length}>
          {c.tx.triesDone}
          {made.map((x) => (
            <button
              key={x.k}
              disabled={blocked}
              onClick={() => void c.def!.run!(c.q, x.k)}
              title={c.tx.repeatTry(x.name)}
              aria-label={c.tx.repeatTry(x.name)}
              className="inline-flex items-center gap-1 rounded-full border border-input bg-card px-2 py-0.5 text-left text-xs text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
            >
              <Check className="size-3 shrink-0 text-ok" strokeWidth={3} /> {x.name}
            </button>
          ))}
        </span>
      )}
      {(showAction || made.length > 0) && !c.def.light && c.block === 'benchmark' && <span className="text-[11.5px] text-muted-foreground" data-testid="step-blocked">{c.benchBlocked}</span>}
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
        </span>
      )}
      {!c.authed && (questions.length > 0 || (showAction && !c.def.light)) && <span className="text-[11.5px] text-muted-foreground">{c.tx.needCode}</span>}
      {topics.map((id) => (
        <button key={id} className="text-xs font-medium text-doc underline underline-offset-2 cursor-pointer" onClick={() => setUi({ learnTopic: id })}>
          {explainers[id].title}
        </button>
      ))}
    </div>
  )
}

/** The closing card's content: three conclusions, the pilot decision with its evidence, the export of the runs, the three extras. */
function ClosingContent({ c, move }: { c: Current; move: (i: number) => void }) {
  return (
    <div className="space-y-2">
      <div className="text-[13.5px] leading-relaxed text-[var(--ink-2)]" data-testid="closing-text">
        <p>{c.tx.closingBody(c.doneCount, WORKSHOP_IDS.length)}</p>
        <ul className="my-1 list-disc pl-5">
          {c.tx.closingLessons.map((x) => <li key={x}>{x}</li>)}
        </ul>
        <p><b className="font-semibold text-foreground">{c.tx.closingDecisionLabel}</b> {c.tx.closingDecision}</p>
      </div>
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
  }, [expanded, c.i, compact, c.revealed])
  const move = (i: number) => chooseGuideStep(i)
  const go = way(c)
  // The attempt to offer in the one-line strip: the first one not made yet, once at least one is.
  const againTry = c.def?.run && c.tries.some((x) => x.done) ? c.tries.findIndex((x) => !x.done) : -1
  return (
    <section
      ref={section}
      aria-label={c.tx.stripAria}
      data-testid="step-strip"
      data-expanded={!compact && !c.closing && expanded}
      data-guide-step={c.id ?? 'closing'}
      data-done={c.done}
      data-compact={compact}
      className="shrink-0 px-2 py-1.5 sm:px-4"
    >
      {/* Read out when the step changes: its count and title. */}
      <div className="sr-only" aria-live="polite" aria-atomic="true" data-testid="step-announce">
        {countText(c)}: {c.closing ? c.tx.closingTitle : c.text!.title}
      </div>
      <div className="mx-auto paint-note max-w-[72rem] rounded-xl px-3 py-2 sm:px-4">
        {compact ? (
          <div className="flex items-center gap-3">
            <img src={face} alt="" width={200} height={200} className="paint-face size-11 max-sm:hidden" />
            <div className="min-w-0 flex-1">
              <StepHead c={c} count compact headingRef={heading} />
              {/* The step was finished in the chat here; its expected result is in the card, often out of view. */}
              {c.done && c.text?.expected && (
                <button
                  onClick={() => document.querySelector('[data-testid=part-case] [data-testid=step-expected]')?.scrollIntoView({ block: 'center' })}
                  className="mt-0.5 text-left text-xs font-medium text-doc underline underline-offset-2 cursor-pointer"
                  data-testid="strip-expected"
                >
                  {c.tx.compareExpected}
                </button>
              )}
            </div>
            {/* The page below shows the step in full with its progress dots; here only the way into the step's part. */}
            {c.closing ? (
              <StepNav c={c} move={move} />
            ) : againTry >= 0 ? (
              // Between two attempts the way on is the next attempt; the card's own button for it is below the fold.
              <Button size="xs" variant="accent" disabled={c.block !== null} onClick={() => void c.def!.run!(c.q, againTry)} className="h-auto min-h-7 whitespace-normal py-1 text-left" data-testid="strip-try">
                <span className="max-sm:hidden">{c.tx.tryLabel(againTry + 1, c.tries.length, c.tries[againTry].name)}</span>
                <span className="sm:hidden">{c.tx.tryShort(againTry + 1, c.tries.length)}</span>
                <ArrowRight />
              </Button>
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
            <img src={face} alt="" width={200} height={200} className="paint-face size-11 max-sm:hidden" />
            <div className="min-w-0 flex-1 space-y-1.5">
              <StepHead c={c} count headingRef={heading} />
              {c.closing ? (
                <ClosingContent c={c} move={move} />
              ) : (
                <>
                  <div>
                    <p
                      ref={body}
                      className={cn('whitespace-pre-line text-[13px] leading-relaxed text-[var(--ink-2)]', expanded ? 'scroll-thin max-h-[45vh] overflow-y-auto' : 'line-clamp-2')}
                      data-testid="step-body"
                    >
                      <StepBody c={c} />
                    </p>
                    {(overflows || expanded) && (
                      <button onClick={() => setExpanded(!expanded)} aria-expanded={expanded} className="mt-0.5 inline-flex items-center gap-1 text-xs font-medium text-doc underline underline-offset-2 cursor-pointer" data-testid="step-toggle">
                        {expanded ? c.tx.hide : c.tx.showAll}
                        <ChevronDown className={cn('size-3.5 transition-transform', expanded && 'rotate-180')} />
                      </button>
                    )}
                  </div>
                  <Predict c={c} onShow={() => setExpanded(true)} />
                  <StepActions c={c} short />
                  {c.id === 'split' && part === 'vectors' && <SplitQuestion />}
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
      className="paint-note overflow-hidden rounded-xl"
    >
      <div className="border-b border-hairline bg-subtle px-4 py-2.5"><StepHead c={c} /></div>
      <div className="space-y-3 px-4 py-3">
        {c.closing ? (
          <ClosingContent c={c} move={move} />
        ) : (
          <>
            {c.text!.module && <div className="font-mono text-[10.5px] font-medium uppercase tracking-[0.08em] text-muted-foreground sm:hidden">{c.text!.module}</div>}
            <p className="whitespace-pre-line text-[13.5px] leading-relaxed text-[var(--ink-2)]"><StepBody c={c} /></p>
            <Predict c={c} />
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
          <p className="mt-2 text-[14.5px] leading-relaxed text-[var(--ink-2)]" data-testid="intro-rag">{tx.introRag}</p>
          <p className="mt-2 text-[14px] leading-relaxed text-[var(--ink-2)]">{tx.introQuestion} <b className="font-semibold text-foreground">{tx.quote(tx.guiding)}</b></p>
        </div>
      )}
      <ProgressDots c={c} pick={move} />
      <StepCard c={c} face={face} move={move} />
      <GuideMore c={c} move={move} />
    </div>
  )
}
