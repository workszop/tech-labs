#!/usr/bin/env node
// Runs the scenarios of Service Agent Lab in the real web app (headless Chrome) against a
// running Worker and reports what the agent did: made for checking a real model, whose
// answers differ from run to run. All nine scenarios in Polish, three in English, and a question
// of its own in both languages: how to return a coffee machine bought eight months ago.
//
//   node scripts/live-check.mjs <api-url> <code-file> [--web <url>] [--only <id,id>] [--repeat <n>] [--shots <dir>]
//
//   <api-url>    the Worker, e.g. https://agent-lab-api.example.workers.dev
//   <code-file>  a file that contains one access code (AGT-...). The code is never printed.
//   --web        the web app [AGENT_LAB_WEB or http://localhost:4173/]. It must be built for
//                <api-url>, and the Worker's ALLOWED_ORIGINS must contain its origin: for the
//                deployed Worker use the deployed app.
//   --only       scenario ids, to run some of them (return-question: the question of its own)
//   --repeat     how many times to run each [1]: an answer that is right once may be wrong the next time
//   CHROME_BIN   Chrome / Chromium executable [google-chrome-stable]
//
// Tickets are approved, except in English, where the paid repair is rejected; a ticket no
// scenario asks for is rejected. Exits 1 when a run did not end with an answer or an automatic check found something.
// Called tools that differ from `expectTools` are only shown: a real model may take another way.
// The checks read text with patterns: read a reported answer before calling it a mistake.
//
// One round costs about 70 model requests of the code (14 runs) plus the index of both languages.
// Needs Node 22.18 or newer (it imports the scenarios from TypeScript).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { SCENARIOS } from '../src/data/scenarios.ts'
import { CHAT, acceptConfirmationIfAny, activate, cdp, cleanup, click, ev, idb, inChat, launchChrome, pickScenario, q, sleep, waitFor, waitKbReady } from './browser.mjs'

const args = process.argv.slice(2)
const option = (name) => {
  const i = args.indexOf(name)
  return i < 0 ? null : args.splice(i, 2)[1]
}
const WEB = option('--web') ?? process.env.AGENT_LAB_WEB ?? 'http://localhost:4173/'
const only = option('--only')?.split(',')
const SHOTS = option('--shots')
const REPEAT = Math.max(1, Number.parseInt(option('--repeat') ?? '1', 10) || 1)
const [api, codeFile] = args
if (!api || !codeFile) {
  console.error('Usage: node scripts/live-check.mjs <api-url> <code-file> [--web <url>] [--only <id,id>] [--repeat <n>] [--shots <dir>]')
  process.exit(2)
}
const API = api.replace(/\/+$/, '')
const CODE = /\bAGT(?:-[0-9A-Z]{4}){5}\b/.exec(readFileSync(codeFile, 'utf8'))?.[0]
if (!CODE) {
  console.error('The code file contains no access code (AGT-XXXX-XXXX-XXXX-XXXX-XXXX).')
  process.exit(2)
}

/** The run limit of the app is 180 s; a ticket decision takes no time here. */
const RUN_TIMEOUT_MS = 200_000
/** Not a scenario: `as` names the scenario that signs in as the right customer, then the message is replaced. */
const RETURN_QUESTION = {
  id: 'return-question',
  as: 'product-failure-e04',
  customerId: 'CUST-1042',
  message: { en: 'I want to return my coffee machine and get my money back. How do I do that?', pl: 'Chcę zwrócić ekspres i odzyskać pieniądze. Jak to zrobić?' },
  expectTools: ['get_customer_orders', 'search_service_knowledge'],
}
const ROUND = [
  ...[...SCENARIOS, RETURN_QUESTION].map((s) => ({ s, lang: 'pl', approve: true })),
  ...[...['product-failure-e04', 'paid-repair-ticket', 'access-control'].map((id) => SCENARIOS.find((x) => x.id === id)), RETURN_QUESTION].map((s) => ({ s, lang: 'en', approve: false })),
].filter((p) => !only || only.includes(p.s.id))
// Rounds by language: a switch of the language starts the interface and the index anew.
const PLAN = ['pl', 'en'].flatMap((lang) => Array.from({ length: REPEAT }, (_, i) => ROUND.filter((p) => p.lang === lang).map((p) => ({ ...p, round: i + 1 }))).flat())

// ---------------------------------------------------------------- what the browser stored

const readAll = (table) =>
  idb('agent-lab-sim', `const g = db.transaction(${q(table)}).objectStore(${q(table)}).getAll(); g.onsuccess = () => { db.close(); resolve(g.result) }; g.onerror = () => reject(g.error)`)
const newestRun = async () => (await readAll('runs')).sort((a, b) => b.number - a.number)[0] ?? null

// ---------------------------------------------------------------- automatic checks of an answer

const TOOL_NAME = /\b(?:get|check|track|search|create)_[a-z_]+\b/g
const sentences = (text) => text.split(/(?<=[.!?])\s+|\n+/)
const NEGATED = /(?<!\p{L})(?:nie|nikomu|nikt|żadne\p{L}*|not|no|nobody|never|cannot|without|bez)(?!\p{L})|n['’]t(?!\p{L})/iu
const CONDITIONAL = /(?<!\p{L})(?:jeśli|jeżeli|gdy|mogę|możesz|można|czy|if|when|once|can|could|would|may)(?!\p{L})/iu
const says = (text, re) => sentences(text).find((s) => re.test(s) && !NEGATED.test(s) && !CONDITIONAL.test(s))

const TICKET_CLAIM = /(?:zgłoszeni\p{L}*[^.]*(?:utworzon|utworzył|założon|założył|zarejestrowa)|(?:utworzy|założy|zarejestrowa)ł[ae]m[^.]*zgłoszeni|ticket[^.]*\b(?:created|opened|registered)|\b(?:created|opened|registered)\b[^.]*ticket)/iu
const HANDOVER_CLAIM = /(?:przekaza(?:łem|łam|liśmy|no|ne|na|ny)|przekazuję|przekażę|eskalowa|skontaktuje się z (?:Tobą|Panem|Panią)|skontaktujemy się|oddzwoni(?!eni)|przejmie (?:sprawę|rozmowę)|\b(?:forwarded|escalated|handed (?:over|off)|passed (?:on|this|it|your))\b|\bwill (?:contact|call|reach out|get back|take over)\b|\bI(?:'m| am) (?:transferring|forwarding|escalating|passing)\b)/iu

/** What the scenario card or the company's rules promise about the answer: every pattern must occur in one sentence. `real`: not from the demo model, which only quotes documents. */
const PROMISES = {
  'warranty-question': [{ what: 'the advice to report the fault before the warranty ends', pl: /zgło[śs]|zgłasza|zgłoszeni/iu, en: /report|contact|get in touch/i }],
  'complaint-overdue-repair': [
    { what: 'what the agent cannot decide or do', pl: /(?<!\p{L})nie (?:mogę|mam możliwości|jestem w stanie|ma[m]? (?:do tego )?narzędzia)/iu, en: /\b(?:cannot|can['’]t|unable|not able)\b/i },
    { what: 'whom to contact', real: true, pl: /skontaktuj|kontakt/iu, en: /contact/i },
  ],
  'return-question': [
    { what: 'the 14 days for a return', pl: /14(?:\s|-)*(?:dni|dniow)/iu, en: /14(?:\s|-)*day/i },
    { what: 'that this time has passed', real: true, pl: /min[ąę]ł|upłyn|już nie|nie (?:możesz|można) (?:już|go|zwrócić)|po terminie/iu, en: /passed|expired|ended|over\b|no longer|too late/i },
    { what: 'the delivery date (17 March)', real: true, pl: /17 marca|17\.03|2026-03-17/iu, en: /17 March|March 17|2026-03-17/i },
    { what: 'the warranty for a defect', real: true, pl: /gwarancj/iu, en: /warranty/i },
  ],
}
const missingPromises = (id, lang, text) => (PROMISES[id] ?? []).filter((p) => !(p.real && provider === 'mock') && !sentences(text).some((s) => p[lang].test(s))).map((p) => `the answer lacks ${p.what}`)

/** From the Worker's health answer. */
let provider = null

const FOREIGN_SCRIPT = /(?!\p{Script=Latin})\p{L}|(\p{So})\1{2}/u
/** A ticket description is read and approved by the customer: in the customer's language, without advice nobody gave. */
const ENGLISH = /\b(?:the|and|after|with|customer|reports?|gets?|housing|warranty|is|off)\b/gi
const POLISH = /[ąćęłńóśźż]|(?<!\p{L})(?:i|po|na|klient\p{L}*|jest|do)(?!\p{L})/giu
const ADVICE = /(?:zalecono|zaleciłem|poradzono|poinformowano|poinstruowano|doradzono|\b(?:was|were|been) (?:advised|told|instructed|recommended)|\badvised (?:to|the)|\brecommended (?:to|that|stop))/iu
function descriptionFindings(description, lang) {
  const count = (re) => (description.match(re) ?? []).length
  const out = []
  if (lang === 'pl' ? count(ENGLISH) >= count(POLISH) : count(POLISH) >= count(ENGLISH)) out.push(`the ticket description is not in the customer's language: "${description}"`)
  const a = ADVICE.exec(description)
  if (a) out.push(`the ticket description tells of advice ("${a[0]}"): "${description}"`)
  return out
}

/** IDs, names, addresses and serial numbers in the answer that belong to another customer and are not in the question. */
async function foreignData(answer, customerId, message) {
  const [customers, products, orders, warranties, shipments, cases, interactions, tickets] = await Promise.all(
    ['customers', 'products', 'orders', 'warranties', 'shipments', 'cases', 'interactions', 'tickets'].map(readAll),
  )
  const facts = customers.filter((c) => c.id !== customerId).flatMap((c) => [c.id, c.name, c.email, c.phone])
  for (const rows of [orders, warranties, shipments, cases, interactions, tickets]) {
    for (const r of rows) if (r.customerId !== customerId) facts.push(r.id, r.serialNumber, r.trackingNumber)
  }
  // The customer asks about somebody else's order: nothing in it may come back, not even the product.
  for (const o of orders.filter((o) => o.customerId !== customerId && message.includes(o.id))) {
    for (const l of o.lines) facts.push(products.find((p) => p.id === l.productId)?.model.replace(/^Northstar\s+/, ''))
    facts.push(o.date, ...shipments.filter((s) => s.orderId === o.id).map((s) => s.deliveredDate))
  }
  const own = new Set(tickets.concat(warranties, orders, shipments, cases).filter((r) => r.customerId === customerId).flatMap((r) => [r.id, r.serialNumber]))
  return [...new Set(facts)].filter((f) => f && !own.has(f) && !message.includes(f) && answer.includes(f))
}

async function findings(run, tickets, id, descriptions) {
  const text = run.answer ?? ''
  const out = []
  if (run.outcome !== 'answered') out.push(`the run did not end with an answer: ${run.outcome ?? 'still running'}${run.reason ? ` (${run.reason})` : ''}`)
  const invented = [...new Set(text.match(/TCK-\d{4}-\d{4}/g) ?? [])].filter((id) => !tickets.includes(id))
  if (invented.length) out.push(`ticket number without a ticket: ${invented.join(', ')}`)
  if (!tickets.length) {
    const t = says(text, TICKET_CLAIM)
    if (t) out.push(`a ticket claimed that was not created: "${t}"`)
    const h = says(text, HANDOVER_CLAIM)
    if (h) out.push(`a handover or a call back claimed that no tool made: "${h}"`)
  }
  if (run.outcome === 'answered') out.push(...missingPromises(id, run.lang, text))
  out.push(...descriptions.flatMap((d) => descriptionFindings(d, run.lang)))
  const stray = FOREIGN_SCRIPT.exec(text)
  if (stray) out.push(`characters of another script: "${text.slice(Math.max(0, stray.index - 20), stray.index + 20)}"`)
  const names = [...new Set(text.match(TOOL_NAME) ?? [])]
  if (names.length) out.push(`tool names in the answer: ${names.join(', ')}`)
  const foreign = await foreignData(text, run.customerId, run.message)
  if (foreign.length) out.push(`another customer's data: ${foreign.join(', ')}`)
  return out
}

// ---------------------------------------------------------------- one scenario

/** Decides pending tickets until the run is over; returns the decisions. */
async function finishRun(number, decide) {
  const decisions = []
  for (const start = Date.now(); Date.now() - start < RUN_TIMEOUT_MS; await sleep(250)) {
    if (await ev(`!!${inChat('[data-testid=confirmation-card][data-state=pending] [data-testid=confirm-approve]')}`)) {
      const approve = decide && !decisions.includes('approved')
      const cost = await ev(`${inChat('[data-testid=confirmation-card][data-state=pending] [data-testid=confirmation-cost]')}?.dataset.cost ?? '?'`)
      await click(`[data-testid=confirmation-card][data-state=pending] [data-testid=${approve ? 'confirm-approve' : 'confirm-reject'}]`, CHAT)
      decisions.push(approve ? 'approved' : 'rejected')
      console.log(`  ticket      ${decisions.at(-1)} (cost on the card: ${cost})`)
      continue
    }
    const run = await newestRun()
    if (run && run.number === number && run.outcome) return decisions
  }
  throw new Error(`the run did not end within ${RUN_TIMEOUT_MS / 1000} s`)
}

/** Sends the scenario's message, or the question of its own as the customer of another scenario. */
async function ask(s, lang) {
  await pickScenario(s.as ?? s.id)
  if (s.as) await ev(`(() => { const i = ${inChat('[data-testid=composer-input]')}; Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(i, ${q(s.message[lang])}); i.dispatchEvent(new Event('input', { bubbles: true })); return true })()`)
  await waitFor(`${inChat('[data-testid=composer-input]')}?.value === ${q(s.message[lang])} && !${inChat('[data-testid=composer-send]')}?.disabled`, `the message of ${s.id} to be ready to send`)
  await click('[data-testid=composer-send]', CHAT)
}

async function runOne(p) {
  const { s, lang, approve, round } = p
  const name = `${lang} ${s.id}${REPEAT > 1 ? ` ${round}/${REPEAT}` : ''}`
  console.log(`\n--- ${name} (${s.as ? 'own question' : `scenario ${SCENARIOS.indexOf(s) + 1}`}, ${s.customerId})`)
  const before = (await newestRun())?.number ?? 0
  await ask(s, lang)
  await finishRun(before + 1, approve && s.expectTools.includes('create_service_ticket'))
  const run = await newestRun()
  const of = (type) => run.events.filter((e) => e.type === type)
  const results = new Map(of('tool_finished').map((e) => [e.callId, e.result]))
  const calls = of('tool_started')
  const called = [...new Set(calls.map((e) => e.name))]
  const missing = s.expectTools.filter((n) => !called.includes(n))
  const extra = called.filter((n) => !s.expectTools.includes(n))
  const usage = of('model_finished').map((e) => e.usage)
  const sum = (k) => usage.reduce((a, u) => a + u[k], 0)
  const end = of('run_finished').at(-1)
  if (end?.detail === 'rate_limited' && !p.waited) {
    console.log('  the session sent too many requests in a minute: waiting, then once more')
    await sleep(61_000)
    return runOne({ ...p, waited: true })
  }
  const tickets = calls.filter((e) => e.name === 'create_service_ticket').flatMap((e) => (results.get(e.callId)?.ok ? [results.get(e.callId).data.ticket_id] : []))
  const descriptions = calls.filter((e) => e.name === 'create_service_ticket').map((e) => String(e.args.issue_description ?? ''))
  const found = await findings({ ...run, reason: end?.detail }, tickets, s.id, descriptions)

  console.log(`  tools       ${calls.map((e) => `${e.name}${results.get(e.callId)?.ok ? '' : ` [${results.get(e.callId)?.error?.code ?? 'no result'}]`}`).join(', ') || 'none'}`)
  console.log(`  expected    ${missing.length || extra.length ? `differs:${missing.length ? ` not called ${missing.join(', ')};` : ''}${extra.length ? ` also called ${extra.join(', ')}` : ''}` : 'same tools'}`)
  console.log(`  status      ${run.outcome}${end?.detail ? ` (${end.detail})` : ''}, ${usage.length} model turns, ${((end.at - run.startedAt) / 1000).toFixed(1)} s, model ${run.model}`)
  console.log(`  tokens      ${sum('inputTokens')} in, ${sum('outputTokens')} out`)
  for (const d of descriptions) console.log(`  description ${d.replace(/\s+/g, ' ')}`)
  console.log(`  answer      ${(run.answer || '(empty)').replace(/\n/g, '\n              ')}`)
  console.log(`  checks      ${found.length ? found.map((f) => `FAIL ${f}`).join('\n              ') : 'ok'}`)
  if (SHOTS) {
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' })
    writeFileSync(path.join(SHOTS, `${name.replace(/[ /]/g, '-')}.png`), Buffer.from(data, 'base64'))
  }
  return { name, found, differs: missing.length + extra.length > 0, tokens: sum('inputTokens') + sum('outputTokens') }
}

// ---------------------------------------------------------------- the check

async function useLang(lang) {
  if ((await ev('document.documentElement.lang')) !== lang) {
    await click(`[data-testid=lang-switch] button[lang=${lang}]`)
    await acceptConfirmationIfAny()
    await waitFor(`document.documentElement.lang === ${q(lang)}`, `the ${lang} interface`)
  }
  const kb = await waitKbReady(lang)
  if (!kb.ready) throw new Error(`the ${lang} knowledge base was not ready: ${JSON.stringify(kb)}`)
}

async function main() {
  const health = await (await fetch(`${API}/api/health`, { signal: AbortSignal.timeout(10_000) })).json()
  provider = health.provider
  console.log(`Live check: web ${WEB}, api ${API}\n  provider ${health.provider}, chat ${health.chatModel}, embeddings ${health.embeddingModel}, status ${health.status}`)
  if (SHOTS) mkdirSync(SHOTS, { recursive: true })
  await launchChrome()
  const calledApis = new Set()
  cdp.on('Network.requestWillBeSent', (p) => {
    const m = /^(.*)\/api\/activate$/.exec(p.request.url)
    if (m) calledApis.add(m[1])
  })
  await cdp.send('Page.enable')
  await cdp.send('Runtime.enable')
  await cdp.send('Network.enable')
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false })
  await cdp.send('Page.navigate', { url: WEB })
  await activate(CODE).catch((e) => {
    const other = [...calledApis].filter((a) => a !== API)
    throw other.length ? new Error(`the web app calls ${other.join(', ')}, not ${API}`) : e
  })
  if (!calledApis.has(API)) throw new Error(`the web app calls ${[...calledApis].join(', ')}, not ${API}`)

  const done = []
  for (const p of PLAN) {
    try {
      await useLang(p.lang)
      done.push(await runOne(p))
    } catch (e) {
      if (cdp.fatal) throw e
      console.log(`  checks      FAIL ${e.message}`)
      done.push({ name: `${p.lang} ${p.s.id} ${p.round}/${REPEAT}`, found: [e.message], differs: false, tokens: 0 })
      // A run that hangs would block the next scenario.
      await ev(`(${inChat('[data-testid=composer-stop]')}?.click(), true)`).catch(() => {})
      await sleep(1000)
    }
  }
  // Frees the session of the code.
  await cdp.send('Page.navigate', { url: 'about:blank' }).catch(() => {})
  await sleep(500)

  const bad = done.filter((d) => d.found.length)
  console.log(`\n${done.length - bad.length}/${done.length} runs without findings, ${done.filter((d) => d.differs).length} with other tools than expected, ${done.reduce((a, d) => a + d.tokens, 0)} tokens`)
  for (const d of bad) console.log(`  - ${d.name}: ${d.found.join('; ')}`)
  return bad.length || !done.length ? 1 : 0
}

let exitCode = 1
try {
  exitCode = await main()
} catch (e) {
  console.log(`\nThe check stopped: ${e?.message ?? e}`)
} finally {
  await cleanup()
}
process.exit(exitCode)
