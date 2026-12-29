import { useEffect } from 'react'
import { useT } from '../i18n'
import { endExperiment, setState, trainingSet, useStore, type StageId } from '../store'
import { EXPERIMENT_IDS, baselineOf, nextStep, type ExperimentId } from '../data/experiments'
import { pct } from './common'

/** Keeps the task of the active experiment in view on the stages it runs through. */
export function ExperimentStrip() {
  const t = useT()
  const id = useStore((s) => s.experiment) as ExperimentId | null
  const undo = useStore((s) => s.experimentUndo)
  const stage = useStore((s) => s.stage)
  const mode = useStore((s) => s.mode)
  const runs = useStore((s) => s.runs)
  const run = useStore((s) => s.runs.find((r) => r.id === s.currentRunId))
  const model = useStore((s) => !!s.classifier || s.restoring)
  const labelled = useStore((s) => trainingSet(s).length > 0)
  const training = useStore((s) => !!s.training)
  const ended = useStore((s) => s.experimentEnded)
  /** The model in use, when it was trained in an experiment. */
  const leftover = useStore((s) => s.runs.find((r) => r.id === s.classifier?.runId && r.experiment)?.name)
  const kept = useStore((s) => s.lineKept), currentId = useStore((s) => s.currentRunId)
  const mixed = useStore((s) => s.lineMixed), line = useStore((s) => s.lineStats)
  useEffect(() => () => setState({ experimentEnded: null }), [stage])
  if (!id) return ended && (
    <div className="strip" role="status">
      <p><b>{ended.standard ? t.s8.standardBack : ended.recorded ? t.s8.ended : t.s8.endedOld}</b>{!ended.recorded && ended.reselected && ` ${t.s8.reselected}`}{ended.labelsLeft && ` ${t.s8.labelsLeft}`}{ended.line && ` ${ended.line === 'back' ? t.s8.lineBack : ended.line === 'mixed' ? t.s8.lineMixed : t.s8.lineOther(ended.line === 'otherRun')}`}{leftover && ` ${t.s8.endedModel(leftover)}`}</p>
      <div className="toolbar"><button className="btn small" onClick={() => setState({ experimentEnded: null })}>{t.app.close}</button></div>
    </div>
  )
  const e = t.s8.exp[id]; if (!e || stage < 2 || stage > 7) return null
  const trained = run?.experiment === id && run.createdAt >= (undo?.at ?? 0)
  const { step, go } = nextStep(id, stage, { trained, model, labelled })
  const base = baselineOf(id, runs, mode)
  const names = { accuracy: t.s8.mAccuracy, recall: t.terms.recall, lighting: `${t.terms.accuracy}, ${t.stress.lighting}` }
  const open = (to: StageId) => { setState(id === 'lighting' && to === 5 ? { stage: to, evalSet: 'lighting' } : { stage: to }); window.scrollTo(0, 0) }
  return (
    <section className="strip" aria-label={t.s8.strip(EXPERIMENT_IDS.indexOf(id) + 1, e.name)}>
      <p><b>{t.s8.strip(EXPERIMENT_IDS.indexOf(id) + 1, e.name)}.</b> {e.changed(undo ? undo.labels.length + undo.deselected.length : 0)}</p>
      <p><b>{t.s8.now}</b> {step === 'label' ? t.s8.labelFirst : step === 'train' ? (stage === 4 ? t.s8.trainHere : t.s8.trainNow) : e.after}</p>
      <p>{e.watch}{base && ` ${base.value === undefined ? (base.old ? t.s8.oldBaseline(base.name) : t.s8.noBaseline) : t.s8.baseline(base.name, names[base.metric].toLowerCase(), pct(base.value))}`}</p>
      {id === 'speed' && line.inspected >= 30 && line.inferenceCount > 0 && <p data-late={line.uninspected}><b>{t.s8.speedResult(line.uninspected, line.inspected, Math.round(line.inferenceMsSum / line.inferenceCount))}</b></p>}
      {mixed && stage >= 6 && <p>{t.s8.lineMixed}</p>}
      {kept && stage >= 6 && <p>{kept.runId === currentId ? t.s8.lineWaits(kept.stats.inspected) : t.s8.lineOther(runs.some((r) => r.id === kept.runId))}</p>}
      {undo?.labelsLeft && <p>{t.s8.labelsLeft}</p>}
      <div className="toolbar">
        {go && <button className="btn primary small" onClick={() => open(go)}>{t.nav.goTo(go, t.nav.stages[go - 1])}</button>}
        <button className="btn small" disabled={training} onClick={endExperiment}>{t.s8.end}</button>
      </div>
    </section>
  )
}
