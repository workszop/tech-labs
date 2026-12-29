// Application state (one object, immutable updates), persistence to IndexedDB, and all actions.
import { useSyncExternalStore } from 'react'
import type { BusinessConfig, ClassId, EpochInfo, EvalSummary, Label, LineRecord, LineSettings, LineStats, ManualResult, Mode, Prediction, Run, Sample, StressKind, TrainConfig } from './types'
import { STRESS_KINDS } from './types'
import { dbAll, dbGet, dbPut, dbSave, dbWipe, whenDeletedElsewhere } from './db'
import { classIndex, classesFor, countBy, injectNoise, isActive, isUsable, isWrong, limitImages, splitByGroup } from './data/dataset'
import { canvasBlob, isStarterScene, loadStudio, photoSamples, renderScene, starterScenes, type Scene } from './data/seed'
import { blobToDataUrl, dataUrlToBlob, download, loadable, releaseUrl } from './data/images'
import { applyExperiment, dropExperimentValues, undoExperiment, type ExperimentId, type ExperimentUndo, type Setup } from './data/experiments'
import { correctReference, oldTest, REFERENCE } from './data/reference'
import { datasetFile, parseDataset, runsCsv, runsJson } from './data/transfer'
import { batch } from './render/load'
import { loadEngine } from './ml/load'
import { clearFeatureCache, forgetFeatures } from './ml/cache'
import { deleteSavedModels } from './ml/saved'
import { slotsOf, toPrediction, type Classifier } from './ml/classifier'
import { summarize } from './ml/metrics'
import { createPersister } from './persist'
import { startLang, writeSharedLang, type Lang } from './lang'

export type StageId = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8
export interface Progress { key: 'seed' | 'features' | 'augment' | 'evaluate' | 'model'; done: number; total: number }
/** prepare: features are extracted; fit: epochs run; finish: the model is saved and tested. */
export interface Training { phase: 'prepare' | 'fit' | 'finish'; epoch: number; epochs: number; live: EpochInfo[]; stop: boolean }
/** recorded: the lab knew exactly what to take back. reselected (only without a record): all pictures were selected again. */
export interface ExperimentEnd { recorded: boolean; reselected: boolean; labelsLeft: boolean; /** The normal line session: its counters are back, or another model is in use and they stay with the old one's run (if it has one). */ line?: 'back' | 'otherRun' | 'gone' | 'mixed'; /** Ended by going back to the standard setup. */ standard?: boolean }
/** The line session from before the experiments. It comes back when they end, if its model is still in use. */
export interface KeptLine { stats: LineStats; runId: string | null }
export type EvalSet = 'test' | StressKind

export interface State {
  ready: boolean
  error: string | null
  lang: Lang
  stage: StageId
  mode: Mode
  samples: Sample[]
  seeded: boolean
  manual: ManualResult | null
  train: TrainConfig
  runs: Run[]
  currentRunId: string | null
  /** The model in use and what it answered for the held-out images. Both are replaced, never changed in place. */
  classifier: Classifier | null
  predictions: ReadonlyMap<string, Prediction>
  /** The model of the last visit is being loaded. */
  restoring: boolean
  /** The image set shown in stage 5. */
  evalSet: EvalSet
  threshold: number
  line: LineSettings
  lineStats: LineStats
  /** The latest tins of the line session, newest first. Not saved: a reload empties it. */
  lineLog: LineRecord[]
  /** Changes whenever the counters start again: tins still on the belt belong to the old session. */
  lineSession: number
  lineKept: KeptLine | null
  lineKeptLog: LineRecord[]
  /** The experiment started before the lab kept sessions apart: its counters may hold normal tins too. */
  lineMixed: boolean
  business: BusinessConfig
  experiment: string | null
  experimentUndo: ExperimentUndo | null
  /** What to say about the experiment that has just ended. Not saved, and gone with the next stage. */
  experimentEnded: ExperimentEnd | null
  backend: string
  /** The graphics card dropped the page; calculations moved to the CPU. */
  gpuLost: boolean
  /** The synthetic starter images are missing: 3D code not downloaded, or not rendered. The lab goes on with the photos. */
  seedFailed: false | 'download' | 'render'
  saveFailed: boolean
  /** The model in use could not be stored. Separate from saveFailed: the state may well be saved after that. */
  modelSaveFailed: boolean
  /** The model of the last visit could not be loaded. */
  restoreFailed: boolean
  progress: Progress | null
  training: Training | null
  lowQualityFound: number
  /** Say that the reference of five photos was corrected in this lab, until the student closes the message. */
  corrected: boolean
  /** Stages 5 and 7 count as done once they were opened with a model. */
  seen: StageId[]
}

export const DEFAULT_TRAIN: TrainConfig = { epochs: 30, learningRate: 0.001, batchSize: 16, valSplit: 0.2, augment: false, maxImages: 0, balance: false, seed: 7 }
export const DEFAULT_THRESHOLD = 0.5
export const DEFAULT_LINE: LineSettings = { running: true, speed: 40, defectRate: 20, lighting: 'normal', elevation: 27, pan: 0, designs: ['szprot', 'makrela'], yawJitter: 0.3, human: false, band: 0.2 }
export const emptyLineStats = (): LineStats => ({ inspected: 0, tn: 0, tp: 0, fn: 0, fp: 0, reviewGood: 0, reviewDefective: 0, uninspected: 0, uninspectedDefective: 0, inferenceMsSum: 0, inferenceCount: 0, startedAt: Date.now(), activeMs: 0 })
export const DEFAULT_BUSINESS: BusinessConfig = { dailyVolume: 40000, productValue: 6, falseRejectCost: 7, complaintCost: 250, manualCost: 0.4, defectPct: 2, humanFarPct: 10, humanFrrPct: 5, source: 'test' }

const initial: State = {
  ready: false, error: null, lang: 'pl', stage: 1, mode: 'basic', samples: [], seeded: false, manual: null, train: DEFAULT_TRAIN, runs: [], currentRunId: null,
  classifier: null, predictions: new Map(), restoring: false, evalSet: 'test', threshold: DEFAULT_THRESHOLD, line: DEFAULT_LINE, lineStats: emptyLineStats(), lineLog: [], lineSession: 0, lineKept: null, lineKeptLog: [], lineMixed: false, business: DEFAULT_BUSINESS, experiment: null, experimentUndo: null, experimentEnded: null, backend: '', gpuLost: false, seedFailed: false, saveFailed: false, modelSaveFailed: false, restoreFailed: false, progress: null, training: null, lowQualityFound: 0, corrected: false, seen: [],
}
const PERSISTED = ['lang', 'stage', 'mode', 'seeded', 'manual', 'train', 'runs', 'currentRunId', 'threshold', 'line', 'lineStats', 'lineKept', 'lineMixed', 'business', 'experiment', 'experimentUndo', 'corrected', 'seen'] as const

let state = initial
const listeners = new Set<() => void>()
export const getState = () => state

const persister = createPersister<Sample>(
  () => ({ kv: Object.fromEntries(PERSISTED.map((k) => [k, state[k]])), items: state.samples }),
  dbSave,
  (ok) => { if (state.saveFailed === ok) setState({ saveFailed: !ok }) },
)
/** Writes pending changes at once (the page is being closed or hidden). */
export const flushState = () => persister.flush()

export function setState(patch: Partial<State> | ((s: State) => Partial<State>)) {
  const p = typeof patch === 'function' ? patch(state) : patch
  state = { ...state, ...p }
  listeners.forEach((l) => l())
  // after a failed start the state is empty: saving it would overwrite the student's work
  if (state.ready && !state.error) persister.schedule()
}
export function useStore<T>(selector: (s: State) => T): T {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l) }, () => selector(state))
}

const clearProgress = (key: Progress['key']) => { if (state.progress?.key === key) setState({ progress: null }) }

export function setLang(lang: Lang) { writeSharedLang(lang); setState({ lang }) }

// ---------- start-up ----------
const SEED_VERSION = 1
/** A state saved by an earlier version of the lab gets the fields added since then. */
export function fromStorage(kv: Partial<State> | undefined): Partial<State> {
  // a model that rejected nothing used to be stored with a precision of 0
  const clean = (s: EvalSummary): EvalSummary => (s.tp + s.fp ? s : { ...s, precision: undefined })
  const runs = (kv?.runs ?? []).map((r) => ({
    ...r, test: r.test && clean(r.test),
    stress: r.stress && Object.fromEntries(Object.entries(r.stress).map(([k, v]) => [k, clean(v)])),
  }))
  return {
    ...kv, runs, lineMixed: kv?.lineMixed ?? (!!kv?.experiment && kv.lineKept === undefined && !!kv.lineStats?.inspected), seen: kv?.seen ?? (runs.some((r) => r.test) ? [5] : []),
    line: { ...DEFAULT_LINE, ...kv?.line, running: true }, train: { ...DEFAULT_TRAIN, ...kv?.train }, business: { ...DEFAULT_BUSINESS, ...kv?.business },
  }
}
export async function init() {
  whenDeletedElsewhere(() => { void persister.stop(); location.reload() })
  try {
    const [kv, stored, version] = await Promise.all([dbGet<Partial<State>>('kv', 'state'), dbAll<Sample>('samples'), dbGet<number>('kv', 'seedVersion')])
    const fresh = version !== SEED_VERSION || !stored.length
    const restored: Partial<State> = fresh ? {} : fromStorage(kv)
    restored.lang = startLang(location.search, kv?.lang)
    let samples = fresh ? [] : stored
    if (fresh) { samples = await photoSamples(); await dbPut('kv', 'seedVersion', SEED_VERSION) }
    else {
      // bundled photos keep their current URL even when the site moved
      const base = import.meta.env.BASE_URL
      samples = samples.map((s) => (s.url ? { ...s, url: `${base}data/red/${s.id.replace(/^red-/, '')}.webp` } : s))
      persister.known(samples)
      const right = correctReference(samples)
      if (right !== samples) { samples = right; restored.corrected = true }
    }
    setState({ ...restored, samples, ready: true, lowQualityFound: samples.filter((s) => s.meta.lowQuality && s.removed).length })
    if (!state.seeded) void seedSynthetic()
    if (state.currentRunId) void restoreClassifier(state.currentRunId)
  } catch (e) { console.error(e); setState({ lang: startLang(location.search, null), error: String(e), ready: true }) }
}

/** Brings back the model of the last visit. */
async function restoreClassifier(runId: string) {
  setState({ restoring: true, restoreFailed: false })
  try {
    const ml = await engine()
    let c: Classifier | null = null
    // 'current' holds another run when the last model could not be stored; the student may have saved that one
    for (const slot of ['current', ...slotsOf(runId)]) if (!c) c = await ml.loadClassifier(slot, runId)
    if (state.classifier || state.currentRunId !== runId) { c?.model.dispose(); return } // a newer model is already in use
    if (c) swapClassifier(c); else setState({ currentRunId: null })
    // its test result was judged with the old reference: judge it again
    if (c && state.seeded && state.runs.some((r) => r.id === runId && oldTest(r))) evaluate().catch((e) => console.warn('old result not refreshed', e))
  } catch (e) {
    console.error('the last model could not be loaded', e)
    if (!state.classifier) setState({ restoreFailed: true })
  } finally { setState({ restoring: false }) }
}
export const retryRestore = () => { if (state.currentRunId && !state.classifier && !state.restoring) void restoreClassifier(state.currentRunId) }

/** TensorFlow.js with its backend chosen. The first call downloads the library. */
export async function engine() {
  const e = await loadEngine()
  e.onBackendFallback(() => setState({ backend: 'cpu', gpuLost: true }))
  const backend = await e.initBackend()
  if (!state.backend) setState({ backend })
  return e
}
/** Downloads the machine-learning part ahead of the stages that need it. */
export const warmUp = () => { engine().then((e) => e.warmUp()).catch((e) => console.warn('warm-up failed', e)) }

let seeding: Promise<void> | null = null
/** Renders the synthetic starter scenes in the background (once per browser). */
export function seedSynthetic(): Promise<void> {
  return (seeding ??= (async () => {
    setState({ seedFailed: false })
    let cause: 'download' | 'render' = 'download'
    try {
      await loadStudio(); cause = 'render'
      const have = new Set(state.samples.map((s) => s.id))
      await renderScenes(starterScenes().filter((s) => !have.has(s.id)))
      setState({ seeded: true })
    } catch (e) { console.error('starter images not rendered', e); setState({ seedFailed: cause }) } finally { seeding = null }
  })())
}
export async function renderScenes(scenes: Scene[]) {
  const studio = await loadStudio()
  const ready: Sample[] = []
  const flush = () => { if (ready.length) { const add = ready.splice(0); setState((s) => ({ samples: [...s.samples, ...add] })) } }
  batch.running++
  try {
    let since = performance.now()
    for (let i = 0; i < scenes.length; i++) {
      ready.push({ ...renderScene(studio, scenes[i]), addedAt: Date.now() })
      if (i % 12 === 11) { flush(); setState({ progress: { key: 'seed', done: i + 1, total: scenes.length } }) }
      if (performance.now() - since > 100) { await new Promise((r) => setTimeout(r, 0)); since = performance.now() }
    }
  } finally { batch.running--; flush(); clearProgress('seed') }
}

// ---------- dataset actions ----------
const mapSamples = (ids: Iterable<string>, f: (s: Sample) => Sample) => {
  const set = new Set(ids)
  setState((s) => ({ samples: s.samples.map((x) => (set.has(x.id) ? f(x) : x)) }))
}
export const setLabel = (ids: string[], label: Label | null) => mapSamples(ids, (s) => ({ ...s, label, by: label === null ? undefined : 'own', flipped: undefined }))
export const setSelected = (ids: string[], selected: boolean) => mapSamples(ids, (s) => ({ ...s, selected }))
export function removeSamples(ids: string[]) {
  mapSamples(ids, (s) => ({ ...s, removed: true }))
  setState((s) => ({ lowQualityFound: s.samples.filter((x) => x.meta.lowQuality && x.removed).length }))
}
/** Brings back the given pictures, or every removed one. */
export function restoreRemoved(ids: string[] = state.samples.map((s) => s.id)) {
  mapSamples(ids, (s) => (s.removed ? { ...s, removed: false } : s))
  setState((s) => ({ lowQualityFound: s.samples.filter((x) => x.meta.lowQuality && x.removed).length }))
}
/** Saved at once: a browser that is leaving the page no longer stores new image files. Resolves when they are on disk (or could not be stored). */
export function addSamples(add: Sample[]): Promise<void> { setState((s) => ({ samples: [...s.samples, ...add] })); return flushState() }
/** Copies the notes of the quality team for every training image without a class of the current mode: unlabelled, or only "defective" in the advanced one. */
export function autoLabel() {
  setState((s) => ({ samples: s.samples.map((x) => (isActive(x) && classIndex(x.label, s.mode) === null && x.truth !== null && !x.meta.lowQuality ? { ...x, label: x.truth, by: 'notes' as const, flipped: undefined } : x)) }))
}
export function restoreLabels() {
  setState((s) => ({ samples: s.samples.map((x) => (isActive(x) && x.truth !== null && x.label !== null && x.label !== x.truth ? { ...x, label: x.truth, by: 'notes' as const, flipped: undefined } : x)) }))
}
export function addNoise(fraction: number) {
  setState((s) => ({ samples: injectNoise(s.samples, fraction, Date.now() & 0xffff, s.mode) }))
}
export function setMode(mode: Mode) { setState({ mode }) }

// ---------- training ----------
export function trainingSet(s: State = state) { return s.samples.filter((x) => isUsable(x, s.mode)) }

/** Puts a new model in place of the old one, which is freed. */
function swapClassifier(c: Classifier | null) {
  const old = state.classifier
  setState({ classifier: c, predictions: new Map(), restoreFailed: false })
  if (old && old !== c) old.model.dispose()
}
/** The model is usable even when the browser refuses to store it. */
async function keepCurrent(c: Classifier, name: string) {
  let modelSaveFailed = false
  try { await (await engine()).saveClassifier(c, 'current', name) } catch (e) { console.warn('model not saved', e); modelSaveFailed = true }
  if (state.classifier === c) setState({ modelSaveFailed })
}
const nextRunName = () => `#${Math.max(0, ...state.runs.map((r) => Number(/^#(\d+)$/.exec(r.name)?.[1] ?? 0)), state.runs.length) + 1}`

/** Resolves to null when done or stopped, otherwise to 'needTwoClasses' or an error message. */
export async function runTraining(): Promise<string | null> {
  if (state.training) return null
  const mode = state.mode, cfg = state.train, classes = classesFor(mode), experiment = state.experiment ?? undefined
  const cls = (s: Sample) => classIndex(s.label, mode)!
  const pool = limitImages(trainingSet(), cfg.maxImages, cfg.seed, cls)
  const { train: tr, val } = splitByGroup(pool, cfg.valSplit, cfg.seed, cls)
  if (new Set(tr.map(cls)).size < 2) return 'needTwoClasses'
  const patch = (p: Partial<Training>) => setState((s) => ({ training: s.training && { ...s.training, ...p } }))
  const stopped = () => state.training?.stop ?? true
  setState({ training: { phase: 'prepare', epoch: 0, epochs: cfg.epochs, live: [], stop: false }, progress: { key: 'model', done: 0, total: 1 } })
  try {
    const ml = await engine()
    await ml.warmUp()
    const feats = await ml.featuresFor(pool.map(loadable), (done, total) => setState({ progress: { key: 'features', done, total } }), stopped)
    if (stopped()) return null
    const x = tr.map((s) => feats.get(s.id)!), y = tr.map(cls)
    if (cfg.augment) {
      const extra = await ml.augmentedFeatures(tr.map(loadable), 2, cfg.seed, (done, total) => setState({ progress: { key: 'augment', done, total } }), stopped)
      if (stopped()) return null
      extra.forEach((list, i) => list.forEach((f) => { x.push(f); y.push(cls(tr[i])) }))
    }
    setState({ progress: null })
    const { result, weights } = await ml.withRecovery(async () => {
      patch({ phase: 'fit', epoch: 0, live: [] })
      const result = await ml.train({ x, y }, { x: val.map((s) => feats.get(s.id)!), y: val.map(cls) }, classes.length, cfg,
        (e) => setState((s) => ({ training: s.training && { ...s.training, epoch: e.epoch, live: [...s.training.live, e] } })), stopped)
      return { result, weights: await ml.copyWeights(result.model) }
    })
    const id = `run-${Date.now().toString(36)}`, name = nextRunName()
    const classifier: Classifier = { model: result.model, mode, classes, runId: id, name, weights, generation: ml.backendGeneration() }
    const run: Run = {
      id, name, createdAt: Date.now(), mode, experiment, config: cfg,
      data: { train: x.length, val: val.length, perClass: countBy(tr, (s) => classes[cls(s)]), wrongLabels: [...tr, ...val].filter((s) => isWrong(s, mode)).length, sources: countBy(pool, (s) => s.source), reference: REFERENCE },
      history: result.history, seconds: result.seconds, backend: ml.backendName(), threshold: state.threshold,
    }
    swapClassifier(classifier)
    setState((s) => ({ runs: [...s.runs, run], currentRunId: id, ...newLineSession(s) }))
    patch({ phase: 'finish' })
    await keepCurrent(classifier, name)
    await evaluate()
    return null
  } catch (e) {
    console.error(e)
    return String(e)
  } finally { setState({ training: null }); for (const k of ['model', 'features', 'augment'] as const) clearProgress(k) }
}
export const stopTraining = () => setState((s) => ({ training: s.training && { ...s.training, stop: true } }))

// ---------- evaluation ----------
export const heldOut = (s: State = state) => s.samples.filter((x) => x.pool !== 'dev' && !x.removed && x.truth !== null)

export function summaryFor(samples: Sample[], threshold: number): EvalSummary | undefined {
  const c = state.classifier, predictions = state.predictions; if (!c) return undefined
  const rows = samples.filter((s) => predictions.has(s.id) && s.truth !== null)
  if (!rows.length) return undefined
  const p = rows.map((s) => predictions.get(s.id)!)
  const sum = summarize(p.map((q) => q.score), rows.map((s) => s.truth !== 'good'), threshold, p.map((q) => q.confidence))
  if (c.mode === 'advanced') sum.classAccuracy = rows.filter((s, i) => c.classes[p[i].top] === s.truth).length / rows.length
  return sum
}
function refreshRunSummaries() {
  const id = state.classifier?.runId; if (!id) return
  const all = heldOut(), t = state.threshold
  const stress: Partial<Record<StressKind, EvalSummary>> = {}
  for (const k of STRESS_KINDS) { const s = summaryFor(all.filter((x) => x.stress === k), t); if (s) stress[k] = s }
  const test = summaryFor(all.filter((x) => x.pool === 'test'), t)
  setState((s) => ({ runs: s.runs.map((r) => (r.id === id ? { ...r, test, stress, threshold: t, reference: REFERENCE } : r)) }))
}

let evaluating: Promise<void> | null = null, evaluateAgain = false
/** Runs the current model on every held-out image it has not seen yet. Only one evaluation runs at a time. */
export function evaluate(): Promise<void> {
  if (evaluating) { evaluateAgain = true; return evaluating }
  evaluating = (async () => {
    try { do { evaluateAgain = false; await evaluateOnce() } while (evaluateAgain) } finally { evaluating = null; clearProgress('evaluate') }
  })()
  return evaluating
}
async function evaluateOnce() {
  const c = state.classifier; if (!c) return
  const items = heldOut().filter((s) => !state.predictions.has(s.id))
  if (items.length) {
    const ml = await engine()
    const feats = await ml.featuresFor(items.map(loadable), (done, total) => setState({ progress: { key: 'evaluate', done, total } }))
    if (state.classifier !== c) { evaluateAgain = true; return }
    const probs = await ml.predict(c, items.map((s) => feats.get(s.id)!))
    if (state.classifier !== c) { evaluateAgain = true; return } // answers of a model that was replaced meanwhile
    setState({ predictions: new Map([...state.predictions, ...items.map((s, i): [string, Prediction] => [s.id, toPrediction(s.id, probs[i])])]) })
  }
  refreshRunSummaries()
}
export function setThreshold(threshold: number) { setState({ threshold }); if (state.predictions.size) refreshRunSummaries() }

/** Loads a saved or imported model. */
export async function activateClassifier(c: Classifier) {
  if (state.training) { c.model.dispose(); return }
  swapClassifier(c)
  setState((s) => ({ currentRunId: c.runId, mode: c.mode, ...newLineSession(s) }))
  await keepCurrent(c, c.name)
  await evaluate()
}

// ---------- experiments ----------
/**
 * An experiment started before the lab recorded what it changed. Settings an experiment may have left go back to the standard and
 * deselected pictures are selected again. Labels stay: nobody knows which ones it flipped, and the others are the student's work.
 */
function standardAfter(s: State): Setup {
  const reselect = s.experiment === 'imbalance' || s.experiment === 'lighting'
  return {
    train: dropExperimentValues(s.train, DEFAULT_TRAIN), line: dropExperimentValues(s.line, DEFAULT_LINE),
    samples: reselect ? s.samples.map((x) => (isActive(x) && !x.selected ? { ...x, selected: true } : x)) : s.samples,
  }
}
const unrecorded = (s: State) => !!s.experiment && !s.experimentUndo
/** The setup without what the active experiment changed. */
const withoutExperiment = (s: State): Setup => (unrecorded(s) ? standardAfter(s) : undoExperiment(s.experiment as ExperimentId | null, s, s.experimentUndo))
/** Labels flipped by an experiment without a record are still there. */
const labelsLeft = (s: State) => (s.experimentUndo?.labelsLeft || (unrecorded(s) && s.experiment === 'noise')) && s.samples.some((x) => isActive(x) && isWrong(x, s.mode))
/** Every experiment counts its own tins from zero. The normal session waits until the experiments end. */
function lineForExperiment(s: State): Partial<State> {
  const kept = s.experiment ? {} : { lineKept: s.lineStats.inspected ? { stats: s.lineStats, runId: s.currentRunId } : null, lineKeptLog: s.lineLog }
  return { ...kept, ...newLineSession(s), lineMixed: s.lineMixed }
}
function lineAfterExperiment(s: State): Partial<State> {
  const back = s.lineKept && s.lineKept.runId === s.currentRunId
  return { ...newLineSession(s), ...(back && { lineStats: s.lineKept!.stats, lineLog: s.lineKeptLog }), lineKept: null, lineKeptLog: [] }
}
/** What becomes of the normal session when the experiments end. */
const lineFate = (s: State): ExperimentEnd['line'] => (s.lineMixed ? 'mixed' : !s.lineKept ? undefined : s.lineKept.runId === s.currentRunId ? 'back' : s.runs.some((r) => r.id === s.lineKept!.runId) ? 'otherRun' : 'gone')
/** Takes back the previous experiment, then sets up this one. False = images have to be labelled first. */
export function startExperiment(id: ExperimentId): boolean {
  const r = applyExperiment(id, withoutExperiment(state), state.mode, Date.now() & 0xffff)
  if (!r) return false
  const undo: ExperimentUndo = { ...r.undo, at: Date.now(), ...(labelsLeft(state) && { labelsLeft: true }) }
  snapshotLineToRun()
  setState({ ...r.setup, ...lineForExperiment(state), experiment: id, experimentUndo: undo, experimentEnded: null, evalSet: id === 'packaging' ? 'packaging' : 'test' })
  return true
}
/** Takes back only what the experiment changed; the student's own work stays. */
export function endExperiment() {
  const { samples, train, line } = withoutExperiment(state)
  const ended: ExperimentEnd = { recorded: !unrecorded(state), reselected: unrecorded(state) && samples !== state.samples, labelsLeft: !!labelsLeft(state) }
  ended.line = lineFate(state)
  snapshotLineToRun()
  setState({ samples, train, line, ...lineAfterExperiment(state), experiment: null, experimentUndo: null, experimentEnded: ended, evalSet: 'test' })
}
/** Everything selected, labels as noted by the quality team, default settings. */
export function restoreStandard() {
  setState((s) => ({ samples: s.samples.map((x) => (isActive(x) && !x.selected ? { ...x, selected: true } : x)) }))
  restoreLabels(); snapshotLineToRun()
  const line = state.experiment ? lineFate(state) : undefined
  setState((s) => ({ ...(s.experiment && lineAfterExperiment(s)), train: DEFAULT_TRAIN, line: { ...DEFAULT_LINE, running: s.line.running }, experiment: null, experimentUndo: null, experimentEnded: line ? { recorded: true, reselected: false, labelsLeft: false, standard: true, line } : null, evalSet: 'test' }))
}

// ---------- line ----------
export const setLine = (p: Partial<LineSettings>) => setState((s) => ({ line: { ...s.line, ...p } }))
export const updateLineStats = (f: (s: LineStats) => LineStats) => setState((s) => ({ lineStats: f(s.lineStats) }))
export const newLineSession = (s: State) => ({ lineStats: emptyLineStats(), lineLog: [], lineSession: s.lineSession + 1, lineMixed: false })
/** Writes the session to the run of its model. A run trained outside the active experiment keeps its normal session. */
export function snapshotLineToRun() {
  if (!state.lineStats.inspected) return
  setState((s) => ({ runs: s.runs.map((r) => (r.id === s.currentRunId && (!s.experiment || r.experiment === s.experiment) ? { ...r, line: s.lineStats } : r)) }))
}
/** A camera frame from the line becomes an unlabelled training image (the feedback loop). */
export async function captureToDataset(canvas: HTMLCanvasElement, truth: ClassId | null): Promise<string> {
  const blob = canvasBlob(canvas, 0.92)
  const id = `line-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e4)}`
  await addSamples([{ id, source: 'line', pool: 'dev', group: id, truth, label: null, selected: true, removed: false, blob, meta: { background: 'station', lighting: state.line.lighting }, addedAt: Date.now() }])
  return id
}

// ---------- save / load / reset ----------
export async function exportDataset() {
  const dev = state.samples.filter((s) => s.pool === 'dev'), known = (s: Sample) => !!s.url || isStarterScene(s)
  const images = await Promise.all(dev.filter((s) => s.blob && !known(s)).map(async ({ blob, url: _url, ...s }) => ({ ...s, data: await blobToDataUrl(blob!) })))
  download('rybex-vision-dataset.json', datasetFile(state.mode, dev.filter(known), images))
}
export async function importDataset(file: File): Promise<{ loaded: number; skipped: number }> {
  const text = await file.text()
  await seeding // decisions about starter images need the images to be there
  const parsed = parseDataset(text, state.samples)
  const incoming: Sample[] = []
  for (const im of parsed.images) {
    try { const blob = await dataUrlToBlob(im.data); (await createImageBitmap(blob)).close(); incoming.push(...correctReference([{ ...im.sample, blob }])) } catch { parsed.skipped++ }
  }
  const ids = new Set(incoming.map((s) => s.id))
  forgetFeatures([...ids])
  state.samples.filter((s) => ids.has(s.id)).forEach(releaseUrl)
  setState((s) => ({ samples: [...s.samples.filter((x) => !ids.has(x.id)).map((x) => { const d = parsed.decisions.get(x.id); return d ? { ...x, ...d } : x }), ...incoming] }))
  return { loaded: incoming.length + parsed.decisions.size, skipped: parsed.skipped }
}
export function exportRuns(format: 'json' | 'csv') {
  if (format === 'json') download('rybex-vision-experiments.json', runsJson(state.runs, state.manual))
  else download('rybex-vision-experiments.csv', runsCsv(state.runs), 'text/csv')
}
export const renameRun = (id: string, name: string) => setState((s) => ({ runs: s.runs.map((r) => (r.id === id ? { ...r, name } : r)) }))
/** Removes a run from the table together with its saved model. The run in use stays. Rejects when the model could not be deleted. */
export async function deleteRun(id: string) {
  if (id === state.currentRunId) return
  await removeSavedModel(id)
  setState((s) => ({ runs: s.runs.filter((r) => r.id !== id) }))
}
export async function saveModel(c: Classifier, name: string) {
  const ml = await engine(), [slot, ...older] = slotsOf(c.runId)
  await ml.saveClassifier(c, slot, name)
  await deleteSavedModels((x) => older.includes(x))
  markSaved(c.runId, true)
}
export async function removeSavedModel(runId: string) {
  const slots = slotsOf(runId)
  await deleteSavedModels((x) => slots.includes(x))
  markSaved(runId, false)
}
export const markSaved = (id: string, saved: boolean) => setState((s) => ({ runs: s.runs.map((r) => (r.id === id ? { ...r, saved } : r)) }))

/** Deletes everything and starts again. Rejects, with the lab still working, when something could not be deleted. */
export async function resetLab() {
  await persister.stop() // from here on nothing may write the old state back
  try {
    await deleteSavedModels()
    await dbWipe()
  } catch (e) { persister.resume(); throw e }
  clearFeatureCache()
  location.reload()
}
