import { useEffect, useRef, useState } from 'react'
import { useT } from './i18n'
import { resetLab, retryRestore, setLang, setState, useStore, warmUp, type StageId } from './store'
import { ErrorBoundary } from './ui/ErrorBoundary'
import { Notice } from './ui/common'
import { ExperimentStrip } from './ui/ExperimentStrip'
import { StageArt } from './ui/StageArt'
import { classIndex, isActive, isWrong } from './data/dataset'
import { CORRECTED } from './data/reference'
import Stage1 from './stages/Stage1'
import Stage2 from './stages/Stage2'
import Stage3 from './stages/Stage3'
import Stage4 from './stages/Stage4'
import Stage5 from './stages/Stage5'
import Stage6 from './stages/Stage6'
import Stage7 from './stages/Stage7'
import Stage8 from './stages/Stage8'

const STAGES = [Stage1, Stage2, Stage3, Stage4, Stage5, Stage6, Stage7, Stage8]

// edulab ink mark (black horse) from web/public; BASE_URL keeps it working under the /vision-lab/ sub-path.
const MARK_SRC = `${import.meta.env.BASE_URL}edulab-mark-ink.png`

/** Native dialog: the browser keeps the focus inside, closes it on Escape and gives the focus back. */
function ResetDialog({ onClose }: { onClose: () => void }) {
  const t = useT()
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current?.showModal() }, [])
  const [failed, setFailed] = useState(false), [busy, setBusy] = useState(false)
  const reset = () => { setBusy(true); setFailed(false); resetLab().catch((e) => { console.error(e); setFailed(true); setBusy(false) }) }
  return (
    <dialog ref={ref} className="modal" aria-labelledby="reset-title" aria-describedby="reset-text" onClose={onClose} onClick={(e) => { if (e.target === e.currentTarget) ref.current?.close() }}>
      <div className="modal-box">
        <h3 id="reset-title">{t.app.resetTitle}</h3><p id="reset-text">{t.app.resetText}</p>
        {failed && <Notice tone="bad">{t.app.resetFailed}</Notice>}
        <div className="toolbar"><button className="btn" autoFocus onClick={() => ref.current?.close()}>{t.app.cancel}</button><button className="btn bad" disabled={busy} onClick={reset}>{t.app.resetYes}</button></div>
      </div>
    </dialog>
  )
}

export default function App() {
  const t = useT()
  const s = useStore((x) => x)
  const [confirm, setConfirm] = useState(false)
  useEffect(() => { document.documentElement.lang = s.lang; document.title = t.app.title }, [s.lang, t])
  // the training part of the lab downloads the machine-learning library: start one stage early
  useEffect(() => { if (s.ready && !s.error && s.stage >= 3) warmUp() }, [s.ready, s.error, s.stage])
  const hasModel = !!s.classifier
  useEffect(() => { if (hasModel && (s.stage === 5 || s.stage === 7)) setState((x) => (x.seen.includes(s.stage) ? {} : { seen: [...x.seen, s.stage] })) }, [hasModel, s.stage])
  if (!s.ready) return <div className="boot">{t.app.loading}</div>
  if (s.error) return <div className="boot"><p>{t.app.error}</p><pre>{s.error}</pre><p>{t.app.startFailed}</p><div className="toolbar"><button className="btn primary" onClick={() => location.reload()}>{t.app.retry}</button><button className="btn ghost" onClick={() => setConfirm(true)}>{t.app.reset}</button></div>{confirm && <ResetDialog onClose={() => setConfirm(false)} />}</div>
  const Stage = STAGES[s.stage - 1]
  // The model really in memory. It may have no training run here (imported), or be missing although the last run is known.
  const model = s.classifier && { name: s.runs.find((r) => r.id === s.classifier!.runId)?.name ?? (s.classifier.name || t.app.imported), mode: s.classifier.mode }
  const labelPool = s.samples.filter((x) => x.pool === 'dev' && !x.removed && x.selected)
  const done: Record<number, boolean> = {
    1: !!s.manual, 2: s.seeded && s.lowQualityFound > 0, 3: labelPool.length > 0 && labelPool.filter((x) => !x.meta.lowQuality && x.truth !== null).every((x) => classIndex(x.label, s.mode) !== null),
    4: !!model, 5: !!model && s.seen.includes(5), 6: (s.lineStats.inspected > 0 || !!s.lineKept) && !!model, 7: !!model && s.seen.includes(7), 8: s.runs.some((r) => r.experiment),
  }
  const go = (stage: StageId) => { setState({ stage }); window.scrollTo(0, 0) }
  return (
    <div className="app">
      <header className="top">
        <div className="brand">
          <img className="edu-mark" src={MARK_SRC} alt="edulab" width={60} height={60} draggable={false} />
          <span className="edu-word">edulab</span>
          <span className="brand-rule" aria-hidden="true" />
          <span className="brand-app">RYBEX Vision Lab</span>
        </div>
        <div className="status">
          <span className="chip-status" title={t.app.statusData}>{t.app.images(labelPool.filter((x) => classIndex(x.label, s.mode) !== null).length, labelPool.length)}</span>
          <span className={`chip-status model ${model ? 'ok' : ''}`} title={t.app.statusModel}><span className="wide">{model ? t.app.model(model.name, model.mode === 'basic' ? t.s3.basic : t.s3.advanced) : s.restoring ? t.s5.restoring : t.app.noModel}</span><span className="narrow" role="img" aria-label={model ? `${t.app.statusModel}: ${model.name}` : t.app.noModel}>{model ? `✓ ${model.name}` : t.app.noModel}</span></span>
          {s.backend && <span className="chip-status" title={t.app.statusBackend}>{s.backend === 'webgl' ? 'GPU (WebGL)' : 'CPU'}</span>}
        </div>
        <div className="top-actions">
          <div className="seg small" role="group" aria-label={t.app.language}>
            {(['pl', 'en'] as const).map((l) => <button key={l} className={s.lang === l ? 'on' : ''} aria-pressed={s.lang === l} onClick={() => setLang(l)}>{l.toUpperCase()}</button>)}
          </div>
          <button className="btn ghost small reset" aria-label={t.app.reset} title={t.app.reset} onClick={() => setConfirm(true)}><span className="wide">{t.app.reset}</span><span className="narrow" aria-hidden="true">↺</span></button>
        </div>
      </header>
      <div className="shell">
        <nav className="side" aria-label={t.app.stages}>
          {t.nav.stages.map((name, i) => (
            <button key={i} className={`side-item ${s.stage === i + 1 ? 'on' : ''}`} aria-current={s.stage === i + 1 ? 'step' : undefined} onClick={() => go((i + 1) as StageId)}>
              <span className={`side-n ${done[i + 1] ? 'done' : ''}`}>{done[i + 1] ? '✓' : i === 7 ? '⚗' : i + 1}</span>
              <span className="side-text"><b>{name}</b><small>{t.nav.subtitles[i]}</small></span>
            </button>
          ))}
          <p className="side-foot">{t.app.local}</p>
        </nav>
        <main className="main">
          <div className="stage-head">
            <h1>{t.nav.stages[s.stage - 1]}</h1>
            <p>{t.nav.leads[s.stage - 1]}</p>
            <StageArt stage={s.stage} />
          </div>
          {s.saveFailed && <Notice tone="bad">{t.app.saveFailed}</Notice>}
          {s.modelSaveFailed && <Notice tone="bad">{t.app.modelSaveFailed}</Notice>}
          {s.restoreFailed && <Notice tone="bad">{t.app.restoreFailed} <button className="link" onClick={retryRestore}>{t.app.retry}</button></Notice>}
          {s.gpuLost && <Notice tone="warn">{t.app.gpuLost}</Notice>}
          {s.corrected && <Notice>{t.app.corrected(s.samples.filter((x) => CORRECTED.has(x.id) && isActive(x) && x.selected && isWrong(x, s.mode)).length)} <button className="link" onClick={() => setState({ corrected: false })}>{t.app.close}</button></Notice>}
          <ExperimentStrip />
          <ErrorBoundary key={s.stage}><Stage /></ErrorBoundary>
        </main>
      </div>
      {confirm && <ResetDialog onClose={() => setConfirm(false)} />}
    </div>
  )
}
