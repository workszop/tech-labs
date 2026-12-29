// Shared by e2e.mjs and live-check.mjs: headless Chrome through the raw DevTools Protocol
// (no Playwright needed) and the steps both take in Service Agent Lab.
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

const CHROME = process.env.CHROME_BIN ?? 'google-chrome-stable'
const CMD_TIMEOUT_MS = 15_000
export const KB_TIMEOUT_MS = 60_000

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/** The DevTools connection of the page, set by launchChrome. */
export let cdp

// ---------------------------------------------------------------- Chrome process and DevTools connection

export const procs = { chrome: null, profile: null, cdp: null, cleaning: false, deadlineHit: false }

/** One DevTools WebSocket: every command has a timeout; close, error, crash and detach reject everything pending. */
class Cdp {
  constructor(ws) {
    this.ws = ws
    this.nextId = 1
    this.pending = new Map()
    this.listeners = new Map()
    this.fatal = null
    ws.addEventListener('message', (m) => this.onMessage(m))
    ws.addEventListener('close', () => this.fail(new Error('the DevTools connection closed')))
    ws.addEventListener('error', () => this.fail(new Error('the DevTools connection failed')))
    this.on('Inspector.targetCrashed', () => this.fail(new Error('the page crashed (Inspector.targetCrashed)')))
    this.on('Inspector.detached', (p) => this.fail(new Error(`the debugger was detached (${p?.reason ?? 'unknown reason'})`)))
  }

  static connect(url, timeoutMs = CMD_TIMEOUT_MS) {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(url)
      const timer = setTimeout(() => {
        ws.close()
        reject(new Error(`DevTools WebSocket did not open within ${timeoutMs} ms`))
      }, timeoutMs)
      ws.addEventListener('open', () => {
        clearTimeout(timer)
        resolve(new Cdp(ws))
      }, { once: true })
      ws.addEventListener('error', () => {
        clearTimeout(timer)
        reject(new Error(`DevTools WebSocket error (${url})`))
      }, { once: true })
    })
  }

  onMessage(m) {
    let msg
    try {
      msg = JSON.parse(typeof m.data === 'string' ? m.data : m.data.toString())
    } catch {
      return
    }
    if (msg.id !== undefined) {
      const p = this.pending.get(msg.id)
      if (!p) return
      this.pending.delete(msg.id)
      clearTimeout(p.timer)
      if (msg.error) p.reject(new Error(`${p.method}: ${msg.error.message}`))
      else p.resolve(msg.result ?? {})
      return
    }
    for (const fn of this.listeners.get(msg.method) ?? []) fn(msg.params)
  }

  on(method, fn) {
    if (!this.listeners.has(method)) this.listeners.set(method, [])
    this.listeners.get(method).push(fn)
  }

  send(method, params = {}, timeoutMs = CMD_TIMEOUT_MS) {
    if (this.fatal) return Promise.reject(this.fatal)
    const id = this.nextId++
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(new Error(`${method} got no answer within ${timeoutMs} ms`))
      }, timeoutMs)
      this.pending.set(id, { method, resolve, reject, timer })
      try {
        this.ws.send(JSON.stringify({ id, method, params }))
      } catch (e) {
        this.pending.delete(id)
        clearTimeout(timer)
        reject(e)
      }
    })
  }

  fail(err) {
    if (this.fatal) return
    this.fatal = err
    for (const p of this.pending.values()) {
      clearTimeout(p.timer)
      p.reject(err)
    }
    this.pending.clear()
  }

  close() {
    this.fatal ??= new Error('closed')
    try {
      this.ws.close()
    } catch {}
  }
}

export async function launchChrome() {
  if (procs.cleaning || procs.deadlineHit) throw new Error('not starting Chrome: the run is already over')
  procs.profile = mkdtempSync(path.join(tmpdir(), 'agent-lab-e2e-'))
  const args = [
    '--headless=new', '--disable-gpu', '--no-sandbox', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--disable-background-networking', '--disable-sync', '--hide-scrollbars', '--mute-audio',
    '--remote-debugging-port=0', `--user-data-dir=${procs.profile}`, '--window-size=1440,900', 'about:blank',
  ]
  const chrome = spawn(CHROME, args, { stdio: ['ignore', 'ignore', 'pipe'] })
  procs.chrome = chrome
  let stderr = ''
  chrome.stderr.on('data', (d) => (stderr = (stderr + d).slice(-2000)))
  let exited = null
  chrome.on('error', (e) => (exited = e))
  chrome.on('exit', (code, signal) => {
    exited ??= new Error(`Chrome exited (code ${code}, signal ${signal})`)
    if (!procs.cleaning) procs.cdp?.fail(exited)
  })
  // Chrome picks a free port itself and writes it to DevToolsActivePort in the profile.
  const portFile = path.join(procs.profile, 'DevToolsActivePort')
  let port = null
  for (const start = Date.now(); Date.now() - start < 20_000; await sleep(100)) {
    if (exited) throw new Error(`${exited.message}\n${stderr.trim()}`)
    if (procs.deadlineHit) throw new Error('run deadline exceeded while Chrome was starting')
    if (existsSync(portFile)) {
      const [p] = readFileSync(portFile, 'utf8').split('\n')
      if (/^\d+$/.test(p ?? '')) {
        port = Number(p)
        break
      }
    }
  }
  if (!port) throw new Error(`Chrome did not open a debugging port within 20 s (pid ${chrome.pid})\n${stderr.trim()}`)
  let page = null
  for (const start = Date.now(); !page && Date.now() - start < 10_000; await sleep(100)) {
    if (exited) throw exited
    if (procs.deadlineHit) throw new Error('run deadline exceeded while Chrome was starting')
    try {
      const ctl = AbortSignal.timeout(2000)
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`, { signal: ctl })).json()
      page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl)
    } catch {}
  }
  if (!page) throw new Error('Chrome has no page target to attach to')
  cdp = procs.cdp = await Cdp.connect(page.webSocketDebuggerUrl)
  console.log(`  Chrome pid ${chrome.pid}, DevTools port ${port}`)
}

export async function cleanup() {
  if (procs.cleaning) return
  procs.cleaning = true
  procs.cdp?.close()
  const chrome = procs.chrome
  if (chrome && chrome.exitCode === null && chrome.signalCode === null) {
    const gone = new Promise((r) => chrome.once('exit', r))
    chrome.kill('SIGTERM')
    const timedOut = await Promise.race([gone.then(() => false), sleep(3000).then(() => true)])
    if (timedOut) {
      chrome.kill('SIGKILL')
      await Promise.race([gone, sleep(2000)])
    }
  }
  if (procs.profile) {
    for (let i = 0; i < 5; i++) {
      try {
        rmSync(procs.profile, { recursive: true, force: true })
        break
      } catch {
        await sleep(200)
      }
    }
  }
}

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    console.log(`\n${sig}: stopping Chrome`)
    cleanup().finally(() => process.exit(130))
  })
}

// ---------------------------------------------------------------- page helpers

export async function ev(expression, timeoutMs = CMD_TIMEOUT_MS) {
  const r = await cdp.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, timeoutMs)
  if (r.exceptionDetails) {
    const d = r.exceptionDetails
    throw new Error(`page script failed: ${d.exception?.description ?? d.text}`.split('\n')[0])
  }
  return r.result?.value
}

export async function waitFor(expression, label, timeoutMs = 10_000) {
  const start = Date.now()
  let lastError = null
  while (Date.now() - start < timeoutMs) {
    try {
      if (await ev(expression)) return
      lastError = null
    } catch (e) {
      if (cdp.fatal) throw e
      lastError = e
    }
    await sleep(100)
  }
  throw new Error(`timed out after ${timeoutMs} ms waiting for ${label}${lastError ? ` (${lastError.message})` : ''}`)
}

export const q = (sel) => JSON.stringify(sel)
/** Clicks the first element matching `sel` (inside `scope` when given). */
export const click = (sel, scope = 'document') =>
  ev(`(() => { const e = ${scope}.querySelector(${q(sel)}); if (!e) throw new Error('no element ' + ${q(sel)}); e.click(); return true })()`)
export const CHAT = `document.querySelector('[data-panel=chat]')`
export const inChat = (sel) => `${CHAT}?.querySelector(${q(sel)})`
export const countInChat = (sel) => ev(`${CHAT}?.querySelectorAll(${q(sel)}).length ?? 0`)

export async function key(k, code, vk) {
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, windowsVirtualKeyCode: vk })
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk })
}

/** Reads from the browser's IndexedDB without knowing its schema version. */
export const idb = (db, body) =>
  ev(`new Promise((resolve, reject) => { const r = indexedDB.open(${q(db)}); r.onerror = () => reject(r.error); r.onsuccess = () => { const db = r.result; try { ${body} } catch (e) { db.close(); reject(e) } } })`)
const kbIndexed = (lang) =>
  idb('agent-lab-kb', `if (!db.objectStoreNames.contains('meta')) { db.close(); return resolve(false) } const g = db.transaction('meta').objectStore('meta').get(${q(lang)}); g.onsuccess = () => { db.close(); resolve(!!g.result) }; g.onerror = () => reject(g.error)`)

// Stable hooks first (data-testid), then the selectors that worked before they existed.
export const CODE_INPUT = `(document.querySelector('[data-testid=activation-code]') ?? document.querySelector('#code'))`
const CODE_SUBMIT = `(document.querySelector('[data-testid=activation-submit]') ?? ${CODE_INPUT}?.form?.querySelector('button[type=submit]'))`

export async function activate(code) {
  await waitFor(`!!${CODE_INPUT}`, 'the access-code field')
  await ev(`(() => { const i = ${CODE_INPUT}; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, ${q(code)}); i.dispatchEvent(new Event('input', { bubbles: true })); return true })()`)
  await waitFor(`!!${CODE_SUBMIT} && !${CODE_SUBMIT}.disabled`, 'the activation button to be enabled')
  await ev(`(() => { ${CODE_SUBMIT}.click(); return true })()`)
  await waitFor(`!${CODE_INPUT} && !!${CHAT}`, 'the lab to open after activation', 15_000)
}

/**
 * Waits until the knowledge base of `lang` is indexed (meta row in IndexedDB), the
 * header's readiness marker says ready (when the build has `data-kb-status`) and the
 * composer is not waiting for it. Returns the last observed state either way.
 */
export async function waitKbReady(lang) {
  const start = Date.now()
  let state = null
  while (Date.now() - start < KB_TIMEOUT_MS) {
    const ui = await ev(`(() => { const r = ${inChat('[data-testid=composer-reason]')}; const m = document.querySelector('[data-kb-status]'); return { composer: !!${inChat('[data-testid=composer-input]')}, reason: r?.dataset.reason ?? null, marker: m ? m.dataset.kbStatus : null } })()`)
    state = { ...ui, indexed: await kbIndexed(lang) }
    state.ready = state.indexed && state.composer && !/^(kb|loading)/.test(state.reason ?? '') && (state.marker === null || state.marker === 'ready')
    if (state.ready) return state
    await sleep(200)
  }
  return state ?? { ready: false }
}

/** Accepts a confirmation dialog when one opened (new conversation, language switch). */
export async function acceptConfirmationIfAny(waitMs = 800) {
  const start = Date.now()
  while (Date.now() - start < waitMs) {
    const done = await ev(`(() => { const d = [...document.querySelectorAll('[role=dialog],[role=alertdialog]')].find((x) => !x.matches('[data-testid=record-dialog]')); if (!d) return false; const b = d.querySelector('[data-testid^=confirm]') ?? [...d.querySelectorAll('button')].filter((x) => !x.disabled).pop(); if (!b) return false; b.click(); return true })()`)
    if (done) return true
    await sleep(100)
  }
  return false
}

/** Picks a predefined scenario (empty-state card or the scenario dialog): its message waits in the composer. */
export async function pickScenario(id) {
  if (await ev(`!!${inChat(`[data-testid=chat-empty] [data-scenario="${id}"]`)}`)) {
    await click(`[data-testid=chat-empty] [data-scenario="${id}"]`, CHAT)
  } else {
    await click('[data-testid=open-scenarios]')
    await waitFor(`!!document.querySelector('[role=dialog] [data-scenario="${id}"]')`, `scenario ${id} in the scenario dialog`)
    await click(`[role=dialog] [data-scenario="${id}"]`)
    await waitFor(`!document.querySelector('[role=dialog] [data-scenario]')`, 'the scenario dialog to close')
    await acceptConfirmationIfAny()
  }
  await waitFor(`(${inChat('[data-testid=composer-input]')}?.value ?? '').trim().length > 10`, `the message of scenario ${id} in the composer`)
}

/** Picks a predefined scenario and sends its message. */
export async function runScenario(id) {
  const before = await countInChat('[data-testid=customer-message]')
  await pickScenario(id)
  await waitFor(`!${inChat('[data-testid=composer-send]')}?.disabled`, 'the send button to be enabled')
  const sent = await countInChat('[data-testid=customer-message]')
  await click('[data-testid=composer-send]', CHAT)
  // Picking a scenario of another customer starts a new conversation, so compare with the count after picking.
  await waitFor(`${CHAT}.querySelectorAll('[data-testid=customer-message]').length > ${Math.min(before, sent)}`, `the customer message of scenario ${id}`)
}
