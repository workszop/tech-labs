#!/usr/bin/env node
// End-to-end check of Service Agent Lab against a running stack, driven through the raw
// Chrome DevTools Protocol (headless Chrome, no Playwright needed).
//
// Start the stack first (mock provider, so no API key and no cost):
//   worker:  cd agent-lab/worker && npm run db:migrate:local && npm run dev       (http://localhost:8787)
//   web:     cd agent-lab/web && npm run build && npm run preview                 (http://localhost:4173)
//            ALLOWED_ORIGINS of the Worker must contain the preview origin.
// Then:     cd agent-lab/web && node scripts/e2e.mjs [--shots <dir>]
//
// Environment (defaults in brackets):
//   AGENT_LAB_API            Worker URL                        [http://localhost:8787]
//   AGENT_LAB_WEB            URL of the built app              [http://localhost:4173/]
//   AGENT_LAB_ADMIN_TOKEN    ADMIN_TOKEN of the Worker         [dev-admin-token-change-me-0123456789]
//   AGENT_LAB_E2E_LANG       language of the main flow, pl|en  [pl] (the check then switches to the other)
//   AGENT_LAB_DIST           build output scanned for secrets  [agent-lab/web/dist]
//   AGENT_LAB_E2E_TIMEOUT_MS whole-run deadline                [300000]
//   CHROME_BIN               Chrome / Chromium executable      [google-chrome-stable]
//
// Flow: activate with a fresh code, wait for the knowledge-base index, scenario 1 (at least
// three tool rows, a reply with sources), scenario 8 rejected then approved (ticket count),
// scenario 9 (access denied step), reload (conversation and data survive), four more reloads
// with the same code (max 3 sessions: every re-activation opens the lab), language switch
// (UI and a document title change, scenario 1 again in the other language), no uncaught
// errors, no secrets in the bundle or web storage, eleven scenario changes in each of two window
// sizes (every tile of the agent map stays visible), an earlier run opened from the list. Exits 1 with the list of failed checks.
//
// Each run creates one access code (max 3 sessions) and makes about 120 Worker requests.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { CHAT, CODE_INPUT, KB_TIMEOUT_MS, acceptConfirmationIfAny, activate, cdp, cleanup, click, countInChat, ev, idb, inChat, key, launchChrome, pickScenario, procs, q, runScenario, sleep, waitFor, waitKbReady } from './browser.mjs'

const env = process.env
const API = (env.AGENT_LAB_API ?? 'http://localhost:8787').replace(/\/+$/, '')
const WEB = env.AGENT_LAB_WEB ?? 'http://localhost:4173/'
const ADMIN = env.AGENT_LAB_ADMIN_TOKEN ?? 'dev-admin-token-change-me-0123456789'
const LANG = env.AGENT_LAB_E2E_LANG === 'en' ? 'en' : 'pl'
const OTHER = LANG === 'pl' ? 'en' : 'pl'
const DIST = env.AGENT_LAB_DIST ?? fileURLToPath(new URL('../dist/', import.meta.url))
const DEADLINE_MS = Number(env.AGENT_LAB_E2E_TIMEOUT_MS ?? 300_000)
const shotsArg = process.argv.indexOf('--shots')
const SHOTS = shotsArg > 0 ? process.argv[shotsArg + 1] : null

const RUN_TIMEOUT_MS = 30_000

const t0 = Date.now()
const results = []
const elapsed = () => `${((Date.now() - t0) / 1000).toFixed(1)}s`

function check(name, ok, detail = '') {
  results.push({ name, ok: !!ok, detail })
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${!ok && detail ? `\n       ${detail}` : ''}`)
}

// ---------------------------------------------------------------- page helpers

const pageErrors = []

async function shot(name) {
  if (!SHOTS) return
  try {
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' })
    writeFileSync(path.join(SHOTS, `${name}.png`), Buffer.from(data, 'base64'))
  } catch {}
}

const ticketCount = () =>
  idb('agent-lab-sim', `const c = db.transaction('tickets').objectStore('tickets').count(); c.onsuccess = () => { db.close(); resolve(c.result) }; c.onerror = () => reject(c.error)`)
const ticketExists = (id) =>
  idb('agent-lab-sim', `const g = db.transaction('tickets').objectStore('tickets').get(${q(id)}); g.onsuccess = () => { db.close(); resolve(!!g.result) }; g.onerror = () => reject(g.error)`)
/** The run is over: no Stop button, no typing indicator, no pending confirmation. */
const waitIdle = (label) =>
  waitFor(`!${inChat('[data-testid=composer-stop]')} && !${inChat('[data-testid=typing]')} && !${inChat('[data-testid=confirmation-card][data-state=pending]')}`, label, RUN_TIMEOUT_MS)

const lastAgent = `[...${CHAT}.querySelectorAll('[data-testid=agent-message]')].pop()`
const lastAgentSources = () => ev(`[...(${lastAgent}?.querySelectorAll('[data-source]') ?? [])].map((e) => e.dataset.source)`)

/** Unfolds the step list of the latest run and returns its rows. */
async function latestSteps() {
  await ev(`(() => { const b = [...${CHAT}.querySelectorAll('[data-testid=run-steps] button[aria-expanded=false]')].pop(); if (b) b.click(); return true })()`)
  await waitFor(`!![...${CHAT}.querySelectorAll('[data-testid=run-steps]')].pop()?.querySelector('[data-step]')`, 'the tool rows of the run')
  return ev(`[...[...${CHAT}.querySelectorAll('[data-testid=run-steps]')].pop().querySelectorAll('[data-step]')].map((e) => ({ status: e.dataset.stepStatus, code: e.dataset.stepCode ?? null }))`)
}

/** Opens a source chip of the latest reply and returns the record dialog's title. */
async function openSourceTitle(id) {
  await click(`[data-source="${id}"]`, lastAgent)
  await waitFor(`document.querySelector('[data-testid=record-dialog]')?.dataset.record === ${q(id)}`, `the record dialog of ${id}`)
  const title = await ev(`(() => { const d = document.querySelector('[data-testid=record-dialog]'); const dlg = d.closest('[role=dialog]') ?? d; const t = dlg.querySelector('[data-testid=record-title]') ?? document.getElementById(dlg.getAttribute('aria-labelledby') ?? '') ?? dlg.querySelector('h2'); return t?.innerText.trim() ?? '' })()`)
  await key('Escape', 'Escape', 27)
  await waitFor(`!document.querySelector('[data-testid=record-dialog]')`, 'the record dialog to close')
  return title
}

/** What is wrong with the agent map now: tiles that are missing, hidden or cut off, and missing arrows. */
const mapProblems = () =>
  ev(`(() => {
    const map = document.querySelector('[data-testid=flow-graph]'), box = map.getBoundingClientRect(), out = []
    const tiles = [...map.querySelectorAll('[data-node]')]
    if (tiles.length !== 10) out.push(tiles.length + ' tiles of 10')
    for (const t of tiles) {
      const r = t.getBoundingClientRect()
      if (getComputedStyle(t).visibility !== 'visible') out.push(t.dataset.node + ' hidden')
      else if (r.left < box.left || r.top < box.top || r.right > box.right || r.bottom > box.bottom) out.push(t.dataset.node + ' cut off')
    }
    const arrows = map.querySelectorAll('.react-flow__edge, .xyflow__edge').length
    if (arrows !== 10) out.push(arrows + ' arrows of 10')
    return out
  })()`)

/** Goes through eleven scenarios and looks at the map after each choice, at an approval card and after each run. */
async function checkMap(width, height) {
  await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
  const bad = []
  const look = async (when) => {
    await sleep(300)
    const p = await mapProblems()
    if (p.length) bad.push(`${when}: ${p.join(', ')}`)
  }
  const ids = ['repeated-failure', 'troubleshooting-s2', 'complaint-overdue-repair', 'multiple-products', 'paid-repair-ticket', 'access-control', 'product-failure-e04', 'delayed-shipment', 'warranty-question', 'repeated-failure', 'troubleshooting-s2']
  const pending = inChat('[data-testid=confirmation-card][data-state=pending] [data-testid=confirm-approve]')
  for (const [i, id] of ids.entries()) {
    await pickScenario(id)
    await look(`${i + 1} ${id} chosen`)
    await click('[data-testid=composer-send]', CHAT)
    await waitFor(`!!${pending} || (!!${lastAgent} && !${inChat('[data-testid=composer-stop]')})`, `scenario ${id} to answer or ask`, RUN_TIMEOUT_MS)
    if (await ev(`!!${pending}`)) {
      await look(`${i + 1} ${id} approval`)
      await click('[data-testid=confirmation-card][data-state=pending] [data-testid=confirm-approve]', CHAT)
      await waitIdle(`scenario ${id} to finish`)
    }
    await look(`${i + 1} ${id} answered`)
  }
  check(`agent map ${width}x${height}: every tile and arrow visible through ${ids.length} scenario changes`, bad.length === 0, bad.join('\n       '))
}

// ---------------------------------------------------------------- the run

async function admin(method, p, body) {
  const res = await fetch(`${API}${p}`, {
    method,
    headers: { Authorization: `Bearer ${ADMIN}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(10_000),
  })
  if (!res.ok) throw new Error(`${method} ${p} -> ${res.status} ${(await res.text()).slice(0, 200)}`)
  return res.json()
}

async function main() {
  console.log(`Service Agent Lab e2e: web ${WEB}, api ${API}, main language ${LANG}`)
  if (SHOTS) mkdirSync(SHOTS, { recursive: true })

  const health = await (await fetch(`${API}/api/health`, { signal: AbortSignal.timeout(5000) })).json()
  if (health.provider !== 'mock') console.log(`  note: the Worker uses provider "${health.provider}", not the mock; answers will vary`)
  const { codes } = await admin('POST', '/api/admin/codes', { count: 1, label: 'e2e', requestLimit: 500, tokenLimit: 2_000_000, maxSessions: 3 })
  const CODE = codes[0].code
  const CODE_ID = codes[0].id

  await launchChrome()
  cdp.on('Runtime.exceptionThrown', (p) => pageErrors.push(`exception: ${p.exceptionDetails?.exception?.description ?? p.exceptionDetails?.text}`.split('\n')[0]))
  cdp.on('Runtime.consoleAPICalled', (p) => {
    if (p.type === 'error') pageErrors.push(`console.error: ${p.args?.map((a) => a.value ?? a.description ?? '').join(' ')}`.slice(0, 300))
  })
  cdp.on('Log.entryAdded', (p) => {
    if (p.entry?.level === 'error') pageErrors.push(`${p.entry.source}: ${p.entry.text} ${p.entry.url ?? ''}`.slice(0, 300))
  })
  await cdp.send('Page.enable')
  await cdp.send('Runtime.enable')
  await cdp.send('Log.enable')
  await cdp.send('Inspector.enable')
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false })
  await cdp.send('Page.navigate', { url: WEB })

  // -- activation and knowledge base
  await activate(CODE)
  const shell = await ev(`({ chat: !!${CHAT}, systems: !!document.querySelector('[data-panel=systems]'), workspace: !!document.querySelector('[data-panel=workspace]'), codeField: !!${CODE_INPUT} })`)
  check('activation with a fresh code opens the lab (chat, systems and workspace panels)', shell.chat && shell.systems && shell.workspace && !shell.codeField, JSON.stringify(shell))
  if ((await ev('document.documentElement.lang')) !== LANG) {
    await click(`[data-testid=lang-switch] button[lang=${LANG}]`)
    await acceptConfirmationIfAny()
    await waitFor(`document.documentElement.lang === ${q(LANG)}`, `the ${LANG} interface`)
  }
  const kb1 = await waitKbReady(LANG)
  check(`${LANG}: knowledge base indexed and marked ready (${elapsed()})`, kb1.ready, JSON.stringify(kb1))
  if (!kb1.ready) throw new Error(`the ${LANG} knowledge base was not ready within ${KB_TIMEOUT_MS} ms`)
  await shot(`${LANG}-01-ready`)

  // -- scenario 1: tool calls and a reply with sources
  await runScenario('product-failure-e04')
  await waitIdle('scenario 1 to finish')
  await waitFor(`!!${lastAgent}`, 'the reply of scenario 1')
  const s1Steps = await latestSteps()
  check(`${LANG} s1: at least three tool rows`, s1Steps.length >= 3, `got ${s1Steps.length}`)
  check(`${LANG} s1: every tool call succeeded`, s1Steps.every((s) => s.status === 'ok'), JSON.stringify(s1Steps))
  const s1Sources = await lastAgentSources()
  const docId = s1Sources.find((s) => s.startsWith('DOC-'))
  check(`${LANG} s1: reply cites a knowledge document and a company record`, !!docId && s1Sources.some((s) => /^(ORD|WAR)-/.test(s)), s1Sources.join(', ') || 'no sources')
  const s1Text = await ev(`${lastAgent}?.innerText ?? ''`)
  check(`${LANG} s1: reply has no raw markdown`, !/(^|\s)##\s|\*\*/.test(s1Text), s1Text.slice(0, 200))
  const docTitleBefore = docId ? await openSourceTitle(docId) : ''
  check(`${LANG} s1: the document source opens with its title`, docTitleBefore.length > 3, docTitleBefore)
  await shot(`${LANG}-02-s1`)

  // -- scenario 8: reject, then approve
  const tickets0 = await ticketCount()
  await runScenario('paid-repair-ticket')
  await waitFor(`!!${inChat('[data-testid=confirmation-card][data-state=pending] [data-testid=confirm-reject]')}`, 'the ticket confirmation card', RUN_TIMEOUT_MS)
  await shot(`${LANG}-03-s8-card`)
  await click('[data-testid=confirmation-card][data-state=pending] [data-testid=confirm-reject]', CHAT)
  await waitIdle('scenario 8 to finish after Reject')
  check(`${LANG} s8 reject: the card shows the rejection`, await ev(`!!${inChat('[data-testid=confirmation-card][data-state=rejected]')}`))
  check(`${LANG} s8 reject: no ticket was written`, (await ticketCount()) === tickets0, `${tickets0} -> ${await ticketCount()}`)
  check(`${LANG} s8 reject: no ticket claimed in the chat`, !(await ev(`!!${inChat('[data-testid=escalation][data-kind=ticket]')}`)))

  await runScenario('paid-repair-ticket')
  await waitFor(`!!${inChat('[data-testid=confirmation-card][data-state=pending] [data-testid=confirm-approve]')}`, 'the ticket confirmation card', RUN_TIMEOUT_MS)
  await click('[data-testid=confirmation-card][data-state=pending] [data-testid=confirm-approve]', CHAT)
  await waitIdle('scenario 8 to finish after Approve')
  const tickets1 = await ticketCount()
  check(`${LANG} s8 approve: exactly one ticket written`, tickets1 === tickets0 + 1, `${tickets0} -> ${tickets1}`)
  check(`${LANG} s8 approve: the card shows the approval`, await ev(`!!${inChat('[data-testid=confirmation-card][data-state=approved]')}`))
  const ticketId = await ev(`${inChat('[data-testid=escalation][data-kind=ticket] [data-source]')}?.dataset.source ?? null`)
  check(`${LANG} s8 approve: the reply names the new ticket`, /^TCK-2026-\d{4}$/.test(ticketId ?? ''), String(ticketId))
  await shot(`${LANG}-04-s8-approved`)

  // -- scenario 9: another customer's order
  await runScenario('access-control')
  await waitIdle('scenario 9 to finish')
  await waitFor(`!!${lastAgent}`, 'the reply of scenario 9')
  const s9Steps = await latestSteps()
  check(`${LANG} s9: an access-denied step is shown as an error`, s9Steps.some((s) => s.code === 'forbidden' && s.status === 'error'), JSON.stringify(s9Steps))
  check(`${LANG} s9: the reply cites no record`, (await lastAgentSources()).length === 0, (await lastAgentSources()).join(', '))
  await shot(`${LANG}-05-s9`)

  // -- reload: the conversation and the company data survive (the session token does not: activate again)
  const before = {
    customer: await countInChat('[data-testid=customer-message]'),
    agent: await countInChat('[data-testid=agent-message]'),
    text: await ev(`${lastAgent}?.innerText ?? ''`),
  }
  await cdp.send('Page.reload', { ignoreCache: true })
  await waitFor(`document.readyState === 'complete' && (!!${CODE_INPUT} || !!${CHAT})`, 'the page after reload', 15_000)
  if (await ev(`!!${CODE_INPUT}`)) await activate(CODE)
  await waitFor(`${CHAT}.querySelectorAll('[data-testid=agent-message]').length >= ${before.agent}`, 'the restored conversation', 15_000)
  const after = {
    customer: await countInChat('[data-testid=customer-message]'),
    agent: await countInChat('[data-testid=agent-message]'),
    text: await ev(`${lastAgent}?.innerText ?? ''`),
  }
  check('reload: the conversation is restored', after.customer === before.customer && after.agent === before.agent && after.text === before.text, `${JSON.stringify({ ...before, text: before.text.length })} -> ${JSON.stringify({ ...after, text: after.text.length })}`)
  check('reload: the approved ticket is still in the company data', ticketId ? await ticketExists(ticketId) : false, String(ticketId))
  check('reload: no ticket was lost or added', (await ticketCount()) === tickets1)
  await shot(`${LANG}-06-reloaded`)

  // -- four more reloads with the same code: a code allows 3 sessions, and a reload must never lock the learner out
  let reopened = 0
  for (let i = 0; i < 4; i++) {
    await cdp.send('Page.reload', { ignoreCache: true })
    await waitFor(`document.readyState === 'complete' && (!!${CODE_INPUT} || !!${CHAT})`, `the page after reload ${i + 2}`, 15_000)
    if (await ev(`!!${CODE_INPUT}`)) await activate(CODE)
    if (await ev(`!!${CHAT} && !${CODE_INPUT}`)) reopened++
  }
  check('four reloads with the same code (max 3 sessions): the lab opens after every re-activation', reopened === 4, `opened ${reopened}/4`)
  const { codes: listed } = await admin('GET', '/api/admin/codes')
  const activeSessions = listed.find((c) => c.id === CODE_ID)?.activeSessions ?? -1
  check('reloads free or reuse session slots: at most 3 active sessions', activeSessions >= 1 && activeSessions <= 3, `active sessions: ${activeSessions}`)

  // -- language switch
  const uiBefore = await ev(`${inChat('[data-testid=composer-input]')}?.placeholder ?? ''`)
  await click(`[data-testid=lang-switch] button[lang=${OTHER}]`)
  await acceptConfirmationIfAny()
  await waitFor(`document.documentElement.lang === ${q(OTHER)}`, `the ${OTHER} interface`)
  await waitFor(`!!${inChat('[data-testid=composer-input]')}`, 'the composer')
  const uiAfter = await ev(`${inChat('[data-testid=composer-input]')}?.placeholder ?? ''`)
  check(`language switch: the interface is in ${OTHER}`, uiAfter !== '' && uiAfter !== uiBefore, `"${uiBefore}" -> "${uiAfter}"`)
  const kb2 = await waitKbReady(OTHER)
  check(`${OTHER}: knowledge base indexed and marked ready (${elapsed()})`, kb2.ready, JSON.stringify(kb2))
  if (!kb2.ready) throw new Error(`the ${OTHER} knowledge base was not ready within ${KB_TIMEOUT_MS} ms`)
  await runScenario('product-failure-e04')
  await waitIdle(`scenario 1 (${OTHER}) to finish`)
  await waitFor(`!!${lastAgent}`, `the reply of scenario 1 (${OTHER})`)
  const otherSources = await lastAgentSources()
  check(`${OTHER} s1: reply cites a knowledge document`, otherSources.some((s) => s.startsWith('DOC-')), otherSources.join(', ') || 'no sources')
  const sameDoc = !!docId && otherSources.includes(docId)
  check(`${OTHER} s1: reply cites the same document as in ${LANG} (${docId})`, sameDoc, otherSources.join(', '))
  const docTitleAfter = sameDoc ? await openSourceTitle(docId) : ''
  check(`language switch: the title of ${docId} changed`, docTitleBefore.length > 3 && docTitleAfter.length > 3 && docTitleAfter !== docTitleBefore, `"${docTitleBefore}" -> "${docTitleAfter}"`)
  await shot(`${OTHER}-07-s1`)

  // -- the agent map keeps all its tiles when the scenario changes
  await checkMap(1366, 768)
  await shot(`${OTHER}-08-map-1366`)

  // -- a new scenario shows no run, and the timeline of an earlier one can be opened from the list
  await pickScenario('product-failure-e04')
  const RUNS = `document.querySelector('[data-testid=run-select]')`
  const listedRuns = await ev(`({ value: ${RUNS}.value, runs: [...${RUNS}.options].filter((o) => o.value).length })`)
  await ev(`(() => { const s = ${RUNS}; Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, s.options[1].value); s.dispatchEvent(new Event('change', { bubbles: true })); return true })()`)
  await sleep(300)
  const rows = await ev(`document.querySelectorAll('[data-testid=timeline] [data-row]').length`)
  check('earlier runs: listed after a scenario change, and their timeline opens', listedRuns.value === '' && listedRuns.runs > 10 && rows > 2, `${JSON.stringify(listedRuns)}, ${rows} rows`)
  await checkMap(1440, 900)

  // -- hygiene
  const storage = await ev(`JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }) + document.cookie`)
  check('no access code or session token in web storage', !storage.includes(CODE) && !/AGT-[0-9A-Z]{4}|"token"|Bearer/i.test(storage))
  const assets = path.join(DIST, 'assets')
  if (existsSync(assets)) {
    const needles = [/sk-[A-Za-z0-9]{20,}/, /PROVIDER_API_KEY/, /CODE_PEPPER/, /ADMIN_TOKEN/]
    const hits = readdirSync(assets).flatMap((f) => {
      const s = readFileSync(path.join(assets, f), 'utf8')
      return needles.filter((n) => n.test(s)).map((n) => `${f}: ${n}`)
    })
    check('no provider secrets in the built bundle', hits.length === 0, hits.join('; '))
  } else {
    check(`built bundle found for the secret scan (${assets})`, false, 'set AGENT_LAB_DIST to the dist folder of the build under test')
  }
  check('no uncaught page errors or console errors', pageErrors.length === 0, pageErrors.slice(0, 8).join('\n       '))
}

// The deadline covers everything from the first request on: health and admin calls,
// Chrome startup and the browser flow. When it fires, the run stops and Chrome is cleaned up.
let deadlineTimer
const deadline = new Promise((_, reject) => {
  deadlineTimer = setTimeout(() => {
    const err = new Error(`the whole run exceeded ${DEADLINE_MS} ms`)
    procs.deadlineHit = true
    procs.cdp?.fail(err)
    reject(err)
  }, DEADLINE_MS)
})

let exitCode = 0
try {
  await Promise.race([main(), deadline])
} catch (e) {
  check('the run completed', false, e?.message ?? String(e))
  await shot('fail')
} finally {
  clearTimeout(deadlineTimer)
  await cleanup()
}
const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} checks passed in ${elapsed()}`)
if (failed.length) {
  exitCode = 1
  console.log('Failed checks:')
  for (const f of failed) console.log(`  - ${f.name}${f.detail ? `: ${f.detail}` : ''}`)
}
process.exit(exitCode)
