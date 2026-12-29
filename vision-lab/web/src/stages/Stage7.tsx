import { useT } from '../i18n'
import { heldOut, setState, summaryFor, useStore } from '../store'
import { useEvaluation } from '../ui/evaluation'
import { Explain, Field, NextStage, Notice, Num, Panel, ScrollX, Seg, Stat, pct } from '../ui/common'
import { Bars } from '../ui/charts'
import { RATES_MANUAL, RATES_NONE, cheaperOf, humanOf, lineIsMeasured, ratesFromLine, ratesFromScores, scenario } from '../business'
import { oldManual } from '../data/reference'
import type { BusinessConfig } from '../types'

export default function Stage7() {
  const t = useT()
  const cfg = useStore((s) => s.business)
  const stats = useStore((s) => s.lineStats)
  const manual = useStore((s) => s.manual)
  const threshold = useStore((s) => s.threshold)
  const line = useStore((s) => s.line)
  const c = useStore((s) => s.classifier)
  const predictions = useStore((s) => s.predictions)
  useEvaluation()
  const set = (p: Partial<BusinessConfig>) => setState((s) => ({ business: { ...s.business, ...p } }))
  const test = heldOut().filter((s) => s.pool === 'test' && predictions.has(s.id))
  const testSum = summaryFor(test, threshold)
  const lineEnough = lineIsMeasured(stats)
  const source = cfg.source === 'line' && lineEnough ? 'line' : 'test'
  const scores = test.map((s) => predictions.get(s.id)!.score), bad = test.map((s) => s.truth !== 'good')
  const reviewed = stats.reviewGood + stats.reviewDefective
  // A line session with the human station on says nothing about "AI alone", so that column is then left out.
  const rAi = source === 'line' ? (reviewed ? { ...RATES_NONE, n: 0 } : ratesFromLine(stats)) : ratesFromScores(scores, bad, threshold, 0, false)
  const rHuman = source === 'line' ? ratesFromLine(stats) : ratesFromScores(scores, bad, threshold, line.band, true)
  const human = humanOf(cfg)
  const rows = [
    { key: 'none', name: t.s7.scNone, s: scenario(cfg, RATES_NONE, human) },
    { key: 'manual', name: t.s7.scManual, s: scenario(cfg, RATES_MANUAL, human) },
    ...(c && rAi.n ? [{ key: 'ai', name: t.s7.scAi, s: scenario(cfg, rAi, human) }] : []),
    ...(c && rHuman.n && (source === 'test' || reviewed > 0) ? [{ key: 'hybrid', name: t.s7.scHybrid, s: scenario(cfg, rHuman, human) }] : []),
  ]
  const money = (v: number) => `${Math.round(v).toLocaleString(t.locale)} zł`
  // unit prices keep their grosze (0,40 zł), daily totals are whole złoty
  const unit = (v: number) => `${v.toLocaleString(t.locale, { minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2 })} zł`
  const n0 = (v: number) => Math.round(v).toLocaleString(t.locale)
  const manualRow = rows.find((r) => r.key === 'manual')!, ai = rows.find((r) => r.key === 'ai'), hybrid = rows.find((r) => r.key === 'hybrid')
  const defects = cfg.dailyVolume * (cfg.defectPct / 100)
  const hybridShare = hybrid ? pct(hybrid.s.manual / Math.max(1, cfg.dailyVolume)) : ''
  // Who decides about a tin in each scenario.
  const colNote: Record<string, string> = { none: t.s7.colNone, manual: t.s7.colManual, ai: t.s7.colAi, hybrid: t.s7.colHybrid(hybridShare) }
  // In the AI + person column both make mistakes, so the count is split between them.
  const split = (key: string, model: number, person: number) => key === 'hybrid' && model + person >= 0.5
    ? <small>{t.s7.byModel} {n0(model)} + {t.s7.byHuman} {n0(person)}</small> : null
  const cheaper = cheaperOf(ai?.s.total ?? NaN, manualRow.s.total)
  const best = rows.reduce((a, b) => (b.s.total < a.s.total ? b : a))
  const inspectors = manual ? (cfg.dailyVolume * (manual.avgMs / 1000)) / (7 * 3600) : null
  const escaped = stats.fn + stats.uninspectedDefective
  const num = (k: keyof BusinessConfig, label: string, step = 1, unit = '', max?: number) => <Field label={label}><div className="unit"><Num value={cfg[k] as number} step={step} max={max} onChange={(v) => set({ [k]: v })} />{unit && <span>{unit}</span>}</div></Field>
  return (
    <>
      <Explain {...t.s7.explain} />
      <Panel title={t.s7.measuredTitle} meta={<span className="tag on">{t.s7.tagMeasured}</span>}>
        <h4>{t.s7.fromLine}</h4>
        <div className="stats">
          <Stat label={t.s6.inspected} value={stats.inspected} />
          <Stat label={t.terms.correctAccept} value={stats.tn} tone="good" />
          <Stat label={t.terms.correctReject} value={stats.tp} tone="good" />
          <Stat label={t.s6.escaped} value={escaped} tone={escaped ? 'bad' : undefined} />
          <Stat label={t.s6.wasted} value={stats.fp} tone={stats.fp ? 'warn' : undefined} />
          <Stat label={t.s6.manual} value={stats.reviewGood + stats.reviewDefective} />
          <Stat label={t.s6.inference} value={stats.inferenceCount ? `${(stats.inferenceMsSum / stats.inferenceCount).toFixed(0)} ms` : '–'} />
          <Stat label={t.s6.throughput} value={stats.activeMs > 3000 ? t.s6.perMin(Math.round(stats.inspected / (stats.activeMs / 60000))) : '–'} />
        </div>
        <h4>{t.s7.fromTest}</h4>
        <div className="stats">
          <Stat label={t.terms.accuracy} value={pct(testSum?.accuracy)} />
          <Stat label={t.terms.far} value={pct(testSum?.far)} />
          <Stat label={t.terms.frr} value={pct(testSum?.frr)} />
          <Stat label={t.s7.yourManual} value={manual ? `${manual.correct} / ${manual.total}` : '–'} hint={manual ? `${(manual.avgMs / 1000).toFixed(1)} s ${t.s1.perTin}` : t.s7.noManual} />
        </div>
        {!c && <Notice tone="warn">{t.s7.noModel}</Notice>}
      </Panel>
      <div className="grid side-left">
        <Panel title={t.s7.assumptionsTitle} meta={<span className="tag">{t.s7.tagAssumption}</span>}>
          {num('dailyVolume', t.s7.volume, 1000, t.s7.unitTins)}
          {num('defectPct', t.s7.defectPct, 0.5, '%', 100)}
          {num('humanFarPct', t.s7.humanFar, 1, '%', 100)}
          {num('humanFrrPct', t.s7.humanFrr, 1, '%', 100)}
          {num('productValue', t.s7.value, 0.5, 'zł')}
          {num('falseRejectCost', t.s7.rejectCost, 0.5, 'zł')}
          {num('complaintCost', t.s7.complaintCost, 10, 'zł')}
          {num('manualCost', t.s7.manualCost, 0.05, 'zł')}
          <Field group label={t.s7.source} hint={!lineEnough ? t.s7.sourceHint : undefined}>
            <Seg label={t.s7.source} value={source} onChange={(v) => set({ source: v })} options={[{ value: 'test', label: t.s7.sourceTest }, { value: 'line', label: t.s7.sourceLine, disabled: !lineEnough }]} />
          </Field>
        </Panel>
        <div className="stack">
          <Panel title={t.s7.estimateTitle} meta={<span className="tag">{t.s7.tagEstimate}</span>}>
            <ScrollX label={t.s7.estimateTitle}><table className="table num biz">
              <thead><tr><th>{t.s7.perDay}</th>{rows.map((r) => <th key={r.key} className={r === best ? 'best' : ''}>{r.name}</th>)}</tr></thead>
              <tbody>
                <tr className="section"><th colSpan={rows.length + 1}>{t.s7.secTins}</th></tr>
                <tr><th>{t.s7.rowEscaped}</th>{rows.map((r) => <td key={r.key}>{n0(r.s.escaped)}{split(r.key, r.s.escapedModel, r.s.escapedHuman)}</td>)}</tr>
                <tr><th>{t.s7.rowFalseRejects}</th>{rows.map((r) => <td key={r.key}>{n0(r.s.falseRejects)}{split(r.key, r.s.falseRejectsModel, r.s.falseRejectsHuman)}</td>)}</tr>
                <tr><th>{t.s7.rowManual}</th>{rows.map((r) => <td key={r.key}>{n0(r.s.manual)}</td>)}</tr>
                <tr className="section"><th colSpan={rows.length + 1}>{t.s7.secCost}</th></tr>
                <tr><th>{t.s7.rowComplaints}<small>{t.s7.subComplaints(unit(cfg.complaintCost + cfg.productValue))}</small></th>{rows.map((r) => <td key={r.key}>{money(r.s.complaints)}</td>)}</tr>
                <tr><th>{t.s7.rowRejectCost}<small>{t.s7.subRejectCost(unit(cfg.falseRejectCost))}</small></th>{rows.map((r) => <td key={r.key}>{money(r.s.rejectCost)}</td>)}</tr>
                <tr><th>{t.s7.rowManualCost}<small>{t.s7.subManualCost(unit(cfg.manualCost))}</small></th>{rows.map((r) => <td key={r.key}>{money(r.s.manualCost)}</td>)}</tr>
                <tr className="total"><th>{t.s7.rowTotal}</th>{rows.map((r) => <td key={r.key} className={r === best ? 'best' : ''}>{money(r.s.total)}</td>)}</tr>
              </tbody>
            </table></ScrollX>
            <div className="biz-cards">{rows.map((r) => (
              <article key={r.key} className="biz-card">
                <h4 className={r === best ? 'best' : ''}>{r.name}</h4>
                <dl>
                  <dt>{t.s7.rowEscaped}</dt><dd>{n0(r.s.escaped)}{split(r.key, r.s.escapedModel, r.s.escapedHuman)}</dd>
                  <dt>{t.s7.rowFalseRejects}</dt><dd>{n0(r.s.falseRejects)}{split(r.key, r.s.falseRejectsModel, r.s.falseRejectsHuman)}</dd>
                  <dt>{t.s7.rowManual}</dt><dd>{n0(r.s.manual)}</dd>
                  <dt>{t.s7.rowComplaints}</dt><dd>{money(r.s.complaints)}</dd>
                  <dt>{t.s7.rowRejectCost}</dt><dd>{money(r.s.rejectCost)}</dd>
                  <dt>{t.s7.rowManualCost}</dt><dd>{money(r.s.manualCost)}</dd>
                  <dt className="total">{t.s7.rowTotal}</dt><dd className="total">{money(r.s.total)}</dd>
                </dl>
              </article>
            ))}</div>
            <div className="how">
              <h4>{t.s7.whoTitle}</h4>
              <ul className="list">{rows.map((r) => <li key={r.key}><b>{r.name}</b>: {colNote[r.key]}</li>)}</ul>
            </div>
            <div className="how">
              <h4>{t.s7.howTitle}</h4>
              <ul className="list">
                <li>{t.s7.howVolume(n0(cfg.dailyVolume), n0(defects), `${cfg.defectPct}%`, n0(cfg.dailyVolume - defects))}</li>
                <li>{t.s7.howHuman(`${cfg.humanFarPct}%`, `${cfg.humanFrrPct}%`)} {manual ? `${t.s7.ownResult(manual.falseAccept + manual.falseReject, manual.total)}${oldManual(manual) ? ` ${t.s1.manualOld}` : ''}` : t.s7.noOwnResult}</li>
                {ai && <li>{t.s7.howModel(pct(rAi.def.accept), pct(rAi.good.reject), source === 'line' ? t.s7.srcLine : t.s7.srcTest(threshold.toFixed(2)))}</li>}
                {hybrid && <li>{source === 'line' ? t.s7.howHybridLine(hybridShare) : t.s7.howHybrid(Math.max(0, threshold - line.band).toFixed(2), Math.min(1, threshold + line.band).toFixed(2), hybridShare)}</li>}
              </ul>
            </div>
            <h4>{t.s7.chartTitle}</h4>
            <Bars rows={rows.map((r) => ({ label: r.name, value: r.s.total, note: money(r.s.total), tone: r === best ? 'good' as const : 'b' as const }))} />
            {ai && <div className="stats">
              <Stat label={t.s7.vsManual} value={money((manualRow.s.total - ai.s.total) * 250)} tone={manualRow.s.total >= ai.s.total ? 'good' : 'bad'} hint={t.s7.perYear} />
              <Stat label={t.s7.escapedYear} value={n0(ai.s.escaped * 250)} hint={t.s7.perYear} />
              {inspectors !== null && <Stat label={t.s7.inspectors} value={inspectors.toFixed(1)} hint={t.s7.inspectorsHint} />}
            </div>}
            {ai && <p data-cheaper={cheaper}>{t.s7.dependsOn} <b>{t.s7.cheaper[cheaper]}</b> {t.s7.tryIt[cheaper]}{cheaper !== 'ai' && (source === 'line' ? ` ${t.s7.thresholdLine}` : ` ${t.s7.thresholdTest}`)}</p>}
            <Notice>{t.s7.disclaimer}</Notice>
          </Panel>
        </div>
      </div>
      <Notice tone="warn"><b>{t.s1.limitTitle}</b> {t.s1.limitText}</Notice>
      <NextStage to={8} label={t.nav.next(t.nav.stages[7])} />
    </>
  )
}
