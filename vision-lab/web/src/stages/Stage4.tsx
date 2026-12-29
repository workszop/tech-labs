import { useEffect, useRef, useState } from 'react'
import { useT } from '../i18n'
import { activateClassifier, DEFAULT_TRAIN, engine, removeSavedModel, runTraining, saveModel, setState, stopTraining, trainingSet, useStore } from '../store'
import { Check, Explain, Field, NextStage, Notice, Panel, ProgressBar, Range, Stat, Toast, pct, useToast } from '../ui/common'
import { Bars, LineChart } from '../ui/charts'
import { classIndex, classesFor, countBy, isActive, limitImages } from '../data/dataset'
import { loadable, sampleUrl } from '../data/images'
import type { Sample, TrainConfig } from '../types'

/** Image -> feature extraction -> classifier -> prediction, drawn with the real numbers of one image. */
function Pipeline({ sample }: { sample: Sample | undefined }) {
  const t = useT()
  const strip = useRef<HTMLCanvasElement>(null)
  const [probs, setProbs] = useState<number[] | null>(null)
  const c = useStore((s) => s.classifier)
  useEffect(() => {
    let alive = true
    setProbs(null)
    if (!sample) return
    engine().then(async (ml) => {
      const f = (await ml.featuresFor([loadable(sample)])).get(sample.id)!; if (!alive) return
      const cv = strip.current; if (cv) {
        const x = cv.getContext('2d')!, cols = 64, rows = 4, max = Math.max(...f.slice(0, cols * rows)) || 1
        for (let i = 0; i < cols * rows; i++) { const v = Math.sqrt(f[i] / max); x.fillStyle = `rgba(23,122,168,${(0.06 + v * 0.94).toFixed(3)})`; x.fillRect((i % cols) * 5, Math.floor(i / cols) * 9, 4, 8) }
      }
      if (c) { const p = await ml.predict(c, [f]); if (alive) setProbs(p[0]) }
    }).catch((e) => console.warn('no example prediction', e))
    return () => { alive = false }
  }, [sample, c])
  return (
    <div className="pipeline">
      <div className="pipe-step"><span className="pipe-n">1</span><b>{t.s4.pipeImage}</b>{sample && <img src={sampleUrl(sample)} alt="" />}<small>224 × 224 × 3 = 150 528 {t.s4.numbers}</small></div>
      <div className="pipe-arrow">→</div>
      <div className="pipe-step"><span className="pipe-n">2</span><b>{t.s4.pipeFeatures}</b><span className="tag">{t.s4.frozen}</span><canvas ref={strip} width={320} height={36} /><small>{t.s4.pipeFeaturesNote}</small></div>
      <div className="pipe-arrow">→</div>
      <div className="pipe-step"><span className="pipe-n">3</span><b>{t.s4.pipeHead}</b><span className="tag on">{t.s4.trainable}</span><div className="net"><i /><i /><i /><i /><i /></div><small>{t.s4.pipeHeadNote}</small></div>
      <div className="pipe-arrow">→</div>
      <div className="pipe-step"><span className="pipe-n">4</span><b>{t.s4.pipePrediction}</b>
        {c && probs ? <Bars max={1} rows={c.classes.map((k, i) => ({ label: t.clsShort[k], value: probs[i], note: pct(probs[i], 0), tone: k === 'good' ? 'good' as const : 'bad' as const }))} /> : <small>{t.s4.pipeNoModel}</small>}
      </div>
    </div>
  )
}

function Models() {
  const t = useT()
  const runs = useStore((s) => s.runs)
  const currentId = useStore((s) => s.currentRunId)
  const training = useStore((s) => !!s.training)
  const c = useStore((s) => s.classifier)
  const [saved, setSaved] = useState<{ slot: string; runId: string; date: Date }[]>([])
  const [toast, say] = useToast()
  const file = useRef<HTMLInputElement>(null)
  const refresh = () => { engine().then((ml) => ml.listSaved()).then(setSaved, (e) => console.warn('saved models not listed', e)) }
  useEffect(refresh, [currentId])
  const nameOf = (runId: string) => runs.find((r) => r.id === runId)?.name ?? (c?.runId === runId && c.name ? c.name : runId)
  const save = async () => { try { await saveModel(c!, nameOf(c!.runId)); say(t.s4.saved) } catch (e) { console.error(e); say(t.s4.saveError) } refresh() }
  const load = async (slot: string) => { try { const m = await (await engine()).loadClassifier(slot); if (m) { await activateClassifier(m); say(t.s4.loaded) } else say(t.s4.loadError) } catch (e) { console.error(e); say(t.s4.loadError) } }
  const importFiles = async (files: File[]) => { try { const m = await (await engine()).importClassifier(files); await activateClassifier(m); say(t.s4.loaded) } catch (e) { console.warn(e); say(t.s4.importFailed) } }
  return (
    <Panel title={t.s4.modelsTitle}>
      <div className="toolbar">
        <button className="btn" disabled={!c || training} onClick={() => void save()}>{t.s4.save}</button>
        <button className="btn" disabled={!c || training} onClick={() => void engine().then((ml) => ml.exportClassifier(c!, `rybex-qc-${nameOf(c!.runId).replace(/\W+/g, '') || 'model'}`))}>{t.s4.export}</button>
        <button className="btn" disabled={training} onClick={() => file.current?.click()}>{t.s4.import}</button>
        <input ref={file} type="file" accept=".json,.bin" multiple hidden onChange={(e) => { const f = Array.from(e.target.files ?? []); e.target.value = ''; if (f.length) void importFiles(f) }} />
      </div>
      <p className="muted">{t.s4.modelsNote}</p>
      {saved.length > 0 && (
        <table className="table"><tbody>{saved.map((m) => (
          <tr key={m.slot}><td><b>{nameOf(m.runId)}</b></td><td className="muted">{m.date.toLocaleString()}</td>
            <td className="right"><button className="btn small" disabled={training} onClick={() => void load(m.slot)}>{t.s4.load}</button>{' '}
              <button className="btn small ghost" onClick={async () => { try { await removeSavedModel(m.runId) } catch (e) { console.error(e); say(t.s8.deleteFailed) } refresh() }}>{t.common.delete}</button></td></tr>
        ))}</tbody></table>
      )}
      <Toast msg={toast} />
    </Panel>
  )
}

export default function Stage4() {
  const t = useT()
  const cfg = useStore((s) => s.train)
  const mode = useStore((s) => s.mode)
  const samples = useStore((s) => s.samples)
  const training = useStore((s) => s.training)
  const progress = useStore((s) => s.progress)
  const runs = useStore((s) => s.runs)
  const currentId = useStore((s) => s.currentRunId)
  const backend = useStore((s) => s.backend)
  const [error, setError] = useState<string | null>(null)
  const classes = classesFor(mode)
  const usable = trainingSet()
  const cls = (s: Sample) => classIndex(s.label, mode)!
  const used = limitImages(usable, cfg.maxImages, cfg.seed, cls)
  const counts = countBy(used, (s) => classes[cls(s)])
  const unlabelled = samples.filter((s) => isActive(s) && s.selected && classIndex(s.label, mode) === null && !s.meta.lowQuality).length
  const run = runs.find((r) => r.id === currentId)
  const set = (p: Partial<TrainConfig>) => setState((s) => ({ train: { ...s.train, ...p } }))
  const live = training?.live ?? []
  const hist = training ? { acc: live.map((e) => e.acc), valAcc: live.map((e) => e.valAcc), loss: live.map((e) => e.loss), valLoss: live.map((e) => e.valLoss) } : run?.history
  const last = training ? live.at(-1) : run ? { acc: run.history.acc.at(-1)!, valAcc: run.history.valAcc.at(-1)!, loss: run.history.loss.at(-1)!, valLoss: run.history.valLoss.at(-1)!, seconds: run.seconds, epoch: run.history.acc.length } : undefined
  const bestVal = hist && hist.valLoss.length ? hist.valLoss.indexOf(Math.min(...hist.valLoss.filter(Number.isFinite))) : -1
  const overfit = !training && hist && bestVal >= 0 && hist.valLoss.length - bestVal > 8 && hist.valLoss.at(-1)! > hist.valLoss[bestVal] * 1.15
  const start = async () => { setError(null); const e = await runTraining(); if (e) setError(e === 'needTwoClasses' ? t.s4.needTwo : e) }
  const example = samples.find((s) => s.id === 'red-train_010') ?? usable[0]
  const loss = (v: number | undefined) => (v !== undefined && Number.isFinite(v) ? v.toFixed(3) : '–')
  const trainPct = Math.round((1 - cfg.valSplit) * 100)
  return (
    <>
      <Explain {...t.s4.explain} />
      <Panel title={t.s4.pipeTitle} meta={backend ? t.s4.backend(backend) : undefined}><Pipeline sample={example} /></Panel>
      <div className="grid side-left">
        <div className="stack">
          <Panel title={t.s4.configTitle}>
            <Field label={t.s4.epochs} value={cfg.epochs} hint={t.s4.epochsHint}><Range value={cfg.epochs} min={5} max={300} step={5} onChange={(epochs) => set({ epochs })} disabled={!!training} /></Field>
            <Field label={t.s4.lr} hint={t.s4.lrHint}><select value={cfg.learningRate} disabled={!!training} onChange={(e) => set({ learningRate: Number(e.target.value) })}>{[0.0001, 0.0003, 0.001, 0.003, 0.01, 0.05].map((v) => <option key={v} value={v}>{v}</option>)}</select></Field>
            <Field label={t.s4.batch} hint={t.s4.batchHint}><select value={cfg.batchSize} disabled={!!training} onChange={(e) => set({ batchSize: Number(e.target.value) })}>{[4, 8, 16, 32, 64].map((v) => <option key={v} value={v}>{v}</option>)}</select></Field>
            <Field label={t.s4.split} value={`${trainPct} / ${100 - trainPct}`} hint={t.s4.splitHint}>
              {/* The whole track is the full data set; the handle marks the training share (kept between 60 and 90%). */}
              <Range value={trainPct / 100} min={0} max={1} step={0.05} onChange={(v) => set({ valSplit: Math.round((1 - Math.min(0.9, Math.max(0.6, v))) * 100) / 100 })} disabled={!!training} />
              <span className="splitbar" aria-hidden="true"><span className="train" style={{ width: `${trainPct}%` }} /><span className="val" /></span>
              <span className="splitlegend" aria-hidden="true"><span><i className="train" />{t.s4.splitTrain} {trainPct}%</span><span><i className="val" />{t.s4.splitVal} {100 - trainPct}%</span></span>
            </Field>
            <Field label={t.s4.maxImages} value={cfg.maxImages === 0 || cfg.maxImages >= usable.length ? t.s4.allImages(usable.length) : cfg.maxImages} hint={t.s4.maxImagesHint}>
              <Range value={cfg.maxImages === 0 ? usable.length : Math.min(cfg.maxImages, usable.length)} min={Math.min(10, usable.length)} max={Math.max(10, usable.length)} step={1} onChange={(v) => set({ maxImages: v >= usable.length ? 0 : v })} disabled={!!training || usable.length < 11} />
            </Field>
            <Check checked={cfg.augment} onChange={(augment) => set({ augment })} disabled={!!training}>{t.s4.augment}<small>{t.s4.augmentHint}</small></Check>
            <Check checked={cfg.balance} onChange={(balance) => set({ balance })} disabled={!!training}>{t.s4.balance}<small>{t.s4.balanceHint}</small></Check>
            <button className="btn ghost" disabled={!!training} onClick={() => setState({ train: DEFAULT_TRAIN })}>{t.s4.defaults}</button>
          </Panel>
          <Panel title={t.s4.dataTitle} meta={t.s4.dataMeta(used.length)}>
            <Bars rows={classes.map((c) => ({ label: t.cls[c], value: counts[c] ?? 0, tone: c === 'good' ? 'good' as const : 'bad' as const }))} />
            {unlabelled > 0 && <Notice tone="warn">{t.s4.unlabelled(unlabelled)} <button className="link" onClick={() => setState({ stage: 3 })}>{t.nav.stages[2]}</button></Notice>}
          </Panel>
        </div>
        <div className="stack">
          <Panel title={t.s4.trainTitle} meta={last ? t.s4.elapsed((last.seconds ?? 0).toFixed(1)) : undefined}>
            <div className="toolbar">
              {!training ? <button className="btn primary big" onClick={() => void start()} disabled={used.length < 4}>{run ? t.s4.retrain : t.s4.start}</button>
                : <button className="btn bad big" onClick={stopTraining} disabled={training.stop || training.phase === 'finish'}>{training.stop ? t.s4.stopping : t.s4.stop}</button>}
              {training && <span className="muted">{training.phase === 'finish' ? t.s4.finishing : t.s4.epochOf(training.epoch, training.epochs)}</span>}
            </div>
            {error && <Notice tone="bad">{error}</Notice>}
            {progress && progress.key !== 'seed' && <ProgressBar done={progress.done} total={progress.total} label={t.s4.progress[progress.key](progress.done, progress.total)} />}
            {training && !progress && <ProgressBar done={training.epoch} total={training.epochs} />}
            <div className="stats">
              <Stat label={t.s4.trainAcc} value={pct(last?.acc)} />
              <Stat label={t.s4.valAcc} value={pct(last?.valAcc)} />
              <Stat label={t.s4.trainLoss} value={loss(last?.loss)} />
              <Stat label={t.s4.valLoss} value={loss(last?.valLoss)} />
            </div>
            <h4>{t.s4.accChart}</h4>
            <LineChart label={t.s4.accChart} series={[{ name: t.s4.seriesTrain, values: hist?.acc ?? [] }, { name: t.s4.seriesVal, values: hist?.valAcc ?? [] }]} yMax={1} percent xLabel={t.s4.epoch} empty={t.s4.chartEmpty} />
            <h4>{t.s4.lossChart}</h4>
            <LineChart label={t.s4.lossChart} series={[{ name: t.s4.seriesTrain, values: hist?.loss ?? [] }, { name: t.s4.seriesVal, values: hist?.valLoss ?? [] }]} xLabel={t.s4.epoch} marker={overfit ? bestVal : undefined} empty={t.s4.chartEmpty} />
            {overfit && <Notice tone="warn">{t.s4.overfit(bestVal + 1)}</Notice>}
            {run && !training && <p className="muted">{t.s4.runNote(run.name, run.data.train, run.data.val, run.history.acc.length)}</p>}
          </Panel>
          <Models />
        </div>
      </div>
      <NextStage to={5} label={t.nav.next(t.nav.stages[4])} />
    </>
  )
}
