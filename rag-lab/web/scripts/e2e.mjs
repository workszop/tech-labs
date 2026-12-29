// End-to-end check of the five-part app (Case, Data, Vector database, Generator, Benchmark) and its
// Students / Tech switch, against a running stack:
//   worker:  cd rag-lab/worker && npm run dev            (PROVIDER=mock, http://localhost:8787)
//   web:     cd rag-lab/web && npm run build && npm run preview   (http://localhost:4173)
// Usage: node scripts/e2e.mjs [--shots <dir>]
// Playwright is resolved with require(), so a globally installed one (NODE_PATH) works; it is not a
// dependency of this app. Without Playwright's own browsers, point RAG_LAB_CHROME at a Chrome binary:
//   NODE_PATH=<dir with playwright> RAG_LAB_CHROME=/usr/bin/google-chrome node scripts/e2e.mjs
// Other ports: RAG_LAB_API, RAG_LAB_WEB (the Worker's ALLOWED_ORIGINS must contain the web origin).
// Each run makes failed activation attempts on purpose. After ~40 runs within 15 minutes the
// Worker's brute-force protection (100 attempts / IP / 15 min) blocks activation – that is the
// throttle working. Reset it locally with:
//   cd ../worker && npx wrangler d1 execute DB --local --command "DELETE FROM rate_limits"
// Step c asks all 20 built-in cases (40 requests), above the Worker's default 30 requests per minute per
// session: the run usually pauses for the limit and goes on, so the script takes 1-3 minutes. The Worker's
// window is minute-aligned, so a pause is not certain; when the Worker refuses a request, the countdown is checked.
import { createRequire } from 'node:module'
const { chromium } = createRequire(import.meta.url)('playwright')
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

const API = process.env.RAG_LAB_API ?? 'http://localhost:8787'
const WEB = process.env.RAG_LAB_WEB ?? 'http://localhost:4173/'
const ADMIN = process.env.RAG_LAB_ADMIN_TOKEN ?? 'dev-admin-token-change-me-0123456789'
const CHROME = process.env.RAG_LAB_CHROME
const shotsIdx = process.argv.indexOf('--shots')
const SHOTS = shotsIdx > 0 ? process.argv[shotsIdx + 1] : null
const PARTS = ['case', 'data', 'vectors', 'generator', 'benchmark']

let failures = 0
const ok = (name) => console.log(`  ✓ ${name}`)
const fail = (name, e) => {
  failures++
  console.log(`  ✗ ${name}\n    ${e?.message?.split('\n')[0] ?? e}`)
}
async function step(name, fn) {
  try {
    await fn()
    ok(name)
  } catch (e) {
    fail(name, e)
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'fail-' + name.slice(0, 12).replace(/\W+/g, '_') + '.png') }).catch(() => {})
  }
}
const assert = (c, m) => {
  if (!c) throw new Error(m)
}

async function admin(method, p, body) {
  const res = await fetch(`${API}${p}`, { method, headers: { Authorization: `Bearer ${ADMIN}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })
  if (!res.ok) throw new Error(`${method} ${p} → ${res.status} ${await res.text()}`)
  return res.json()
}

const { codes } = await admin('POST', '/api/admin/codes', { count: 2, label: 'e2e', requestLimit: 300, tokenLimit: 500000 })
const code = codes[0].code
const revoked = codes[1]
await admin('DELETE', `/api/admin/codes/${revoked.id}`)

const browser = await chromium.launch(CHROME ? { executablePath: CHROME } : {})
// The app opens in Polish by default; these checks use the English labels.
const useEnglish = () => {
  if (!localStorage.getItem('rag-lab-prefs-v1')) localStorage.setItem('rag-lab-prefs-v1', JSON.stringify({ settings: { lang: 'en' }, selection: [] }))
}
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true })
await ctx.addInitScript(useEnglish)
const page = await ctx.newPage()
page.setDefaultTimeout(15000)
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('crash', () => errors.push('the page crashed'))
const shot = async (n) => SHOTS && page.screenshot({ path: path.join(SHOTS, `${n}.png`) })

// ---------------------------------------------------------------- helpers
const nav = (part) => page.getByTestId(`nav-${part}`).click()
const face = (v) => page.getByTestId(`view-${v}`).click()
const viewOf = (part) => page.getByTestId(`part-${part}`).getAttribute('data-view')
const guideButton = () => page.locator('header').getByRole('button', { name: /guide/i })

async function activateWith(c) {
  await page.getByLabel('Access code').fill(c)
  await page.getByRole('button', { name: 'Activate' }).click()
}
async function build() {
  await nav('vectors')
  await page.getByTestId('rebuild-index').click()
  // Done when the button says the database matches the decisions (disabled) and no build is in progress.
  await page.waitForFunction(() => {
    const b = document.querySelector('[data-testid=rebuild-index]')
    return b?.disabled && !document.querySelector('[data-testid=build-progress]')
  }, null, { timeout: 30000 })
}
async function ask(q) {
  await nav('case')
  const n = await page.getByTestId('answer').count()
  await page.getByTestId('chat-input').fill(q)
  await page.getByTestId('chat-input').press('Enter')
  await page.getByTestId('answer').nth(n).locator('text=/\\d+ in \\/ \\d+ out tokens/').waitFor({ timeout: 30000 })
}
/** Click a document's checkbox in Data · Students; opens each folder that is still closed (folders keep their open state). */
async function tick(titles) {
  await nav('data')
  for (const f of ['complaints', 'quality', 'production']) {
    const t = page.locator(`[data-folder-toggle=${f}]`)
    if ((await t.getAttribute('aria-label'))?.startsWith('Expand')) await t.click()
  }
  for (const d of titles) await page.getByLabel(`Select ${d}`, { exact: true }).click({ timeout: 3000 })
}

console.log('RAG Lab e2e')
await page.goto(WEB)

await step('B: invalid and revoked codes are refused', async () => {
  await activateWith('RAG-0000-0000-0000-0000-0000')
  await page.getByRole('alert').filter({ hasText: /not recognised/ }).waitFor({ timeout: 5000 })
  await activateWith(revoked.code)
  await page.getByRole('alert').filter({ hasText: /revoked/ }).waitFor({ timeout: 5000 })
  const r = await fetch(`${API}/api/embeddings`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ inputs: ['x'] }) })
  assert(r.status === 401, `unauthenticated embeddings returned ${r.status}`)
})

await step('A: valid code activates the app in the Students face', async () => {
  await shot('01-activation')
  await activateWith(code)
  await page.getByTestId('parts-bar').waitFor({ timeout: 5000 })
  for (const p of PARTS) await page.getByTestId(`nav-${p}`).waitFor()
  assert((await page.getByTestId('view-students').getAttribute('aria-checked')) === 'true', 'the app should open in the Students face')
})

await step('guide: one step at a time, leading into its part; parts bar without numbers', async () => {
  // The parts are parts of the stack, not steps: no leading numbers.
  for (const p of PARTS) {
    const label = await page.getByTestId(`nav-${p}`).innerText()
    assert(!/^\s*\d/.test(label), `nav-${p} starts with a number: ${label}`)
  }
  // The Case part shows exactly one step card (no list of all steps); the strip is one line there.
  assert((await page.locator('[data-testid=part-case] [data-testid=guide-step-card]').count()) === 1, 'the Case part should show exactly one step card')
  assert((await page.locator('[data-testid=part-case] [data-guide-step]').count()) === 1, 'no other step on the Case page')
  assert((await page.getByTestId('step-strip').getAttribute('data-compact')) === 'true', 'the strip is one line on the Case part')
  // The quiet marker in the parts bar shows where step 1 works.
  await page.getByTestId('step-here-data').waitFor()
  await page.getByTestId('step-go').click()
  assert((await page.getByTestId('nav-data').getAttribute('aria-current')) === 'page', 'Start should open Data')
  const strip = page.getByTestId('step-strip')
  assert(/Step 1 of 11/i.test(await strip.getByTestId('step-count').innerText()), 'the strip shows step 1 of 11 on Data')
  // On a wide screen the strip opens by itself the first time a step reaches its part (on a phone it does not: see below).
  assert((await strip.getAttribute('data-expanded')) === 'true', 'the strip should arrive open at 1440 px')
  assert((await strip.getAttribute('data-guide-step')) === 'sources', 'step 1 is "sources"')
  await strip.getByTestId('step-next').click()
  assert((await strip.getAttribute('data-guide-step')) === 'refund', 'Next moves to step 2')
  assert((await page.getByTestId('nav-vectors').getAttribute('aria-current')) === 'page', 'step 2 lands on Vector database')
  await strip.getByTestId('step-next').click()
  assert((await strip.getAttribute('data-guide-step')) === 'outdated', 'Next moves to step 3')
  assert((await page.getByTestId('nav-data').getAttribute('aria-current')) === 'page', 'step 3 lands on Data')
  // The step asks for a prediction; the expected result is hidden until the step is done or someone opens it.
  await strip.getByTestId('step-predict').waitFor()
  assert((await strip.getByTestId('step-expected').count()) === 0, 'the expected result should be hidden before the answers')
  assert(/Try 1 of 2/.test(await strip.getByTestId('step-action').innerText()), 'step 3 starts with try 1 of 2')
  await strip.getByTestId('step-show-expected').click()
  await strip.getByTestId('step-expected').waitFor()
  await page.waitForFunction(() => document.activeElement?.getAttribute('data-testid') === 'step-expected', null, { timeout: 3000 })
  assert((await strip.getAttribute('data-done')) === 'false', 'opening the expected result does not complete the step')
  // Back to the first step for the rest of the run; nothing was done, so nothing is ticked.
  await strip.getByTestId('step-prev').click()
  await strip.getByTestId('step-prev').click()
  assert((await strip.getAttribute('data-guide-step')) === 'sources' && (await strip.getAttribute('data-done')) === 'false', 'back at step 1, not ticked')
  // The Tech face is for looking under the hood: no strip; its Guide tab shows the same single card.
  await face('tech')
  assert((await page.getByTestId('step-strip').count()) === 0, 'no strip in the Tech face')
  await nav('case')
  await page.getByTestId('tab-guide').click()
  assert((await page.locator('[data-testid=part-case] [data-testid=guide-step-card]').count()) === 1, 'the Guide tab shows one step card')
  await face('students')
})

await step('C: select three documents and build a real vector index', async () => {
  await tick(['Complaint handling', 'Batch hold and release', 'Can seam inspection'])
  await build()
  await page.getByTestId('vectors-result').filter({ hasText: /from 3 documents/ }).waitFor()
  await shot('02-build')
})

await step('D+E: ask → fragments under the answer (Students), real cosine ranking via Full details (Tech)', async () => {
  await ask('Up to what amount can I approve a refund myself?')
  const answer = page.getByTestId('answer').last()
  assert(/\b1\b/.test(await answer.innerText()), 'answer should cite a source')
  await page.locator('[data-panel=chat] [data-testid=context-list]').last().waitFor()
  await face('tech')
  assert((await viewOf('case')) === 'tech', 'the Case part should stay open in the Tech face')
  // Leave Retrieval first (it is the default tab), so the check below proves that "Full details" selects it.
  await page.getByTestId('tab-pipeline').click()
  assert((await page.getByTestId('tab-retrieval').getAttribute('data-state')) === 'inactive', 'Retrieval should be left before "Full details"')
  await page.locator('[data-panel=chat] button[aria-expanded]').last().click()
  await page.getByTestId('full-details').last().click()
  assert((await page.getByTestId('tab-retrieval').getAttribute('data-state')) === 'active', '"Full details" should open the Retrieval tab')
  const ranked = page.getByTestId('ranked-results')
  await ranked.waitFor()
  const first = await ranked.locator('li').first().innerText()
  assert(/Complaint handling/.test(first), `top result should be Complaint handling, got: ${first.slice(0, 80)}`)
  assert(/0\.\d{3}/.test(first), 'scores visible')
  await shot('03-retrieval')
})

await step('E: citation opens the source document with the chunk highlighted', async () => {
  await page.getByTestId('answer').last().getByRole('button', { name: /\[1\]|^1$/ }).first().click()
  await page.locator('mark.mark-hit, .mark-hit').first().waitFor({ timeout: 5000 })
  await shot('04-citation')
  await page.keyboard.press('Escape')
})

await step('F: vector map (Vector database · Tech) and pipeline (Case · Tech) show the real run', async () => {
  await nav('vectors')
  await page.locator('[data-testid=embedding-plot] .main-svg').first().waitFor({ timeout: 20000 })
  const legend = await page.locator('[data-testid=embedding-plot]').innerText()
  assert(/Your question/.test(legend), 'question in the centre of the question view')
  assert(/top-\d+ cut-off/.test(legend), 'top-k ring in the question view')
  await page.getByRole('tab', { name: '2D', exact: true }).click()
  await page.waitForFunction(() => /Questions/.test(document.querySelector('[data-testid=embedding-plot]')?.innerText ?? ''), null, { timeout: 10000 })
  await shot('05-map')
  await nav('case')
  await page.getByTestId('tab-pipeline').click()
  await page.locator('.react-flow__node').first().waitFor()
  const completed = await page.locator('.react-flow__node', { hasText: 'Completed' }).count()
  assert(completed >= 9, `expected ≥ 9 completed stages, got ${completed}`)
  await shot('06-pipeline')
})

await step('a: the switch keeps the part and changes its face', async () => {
  await nav('vectors')
  const before = await viewOf('vectors')
  await face(before === 'tech' ? 'students' : 'tech')
  await page.getByTestId('part-vectors').waitFor()
  const after = await viewOf('vectors')
  assert(after && after !== before, `data-view should change, stayed ${after}`)
  assert((await page.getByTestId('nav-vectors').getAttribute('aria-current')) === 'page', 'still on Vector database')
  await face('students')
})

await step('guide button shows the guide in both faces without changing the face', async () => {
  for (const v of ['students', 'tech']) {
    await face(v)
    await nav('generator')
    await guideButton().click()
    assert((await viewOf('case')) === v, `the face changed from ${v}`)
    await page.locator('[data-testid=part-case] [data-testid=guide-step-card]').waitFor()
    assert((await page.locator('[data-testid=part-case] [data-testid=guide-step-card]').count()) === 1, 'one step card')
    if (v === 'tech') assert((await page.getByTestId('tab-guide').getAttribute('data-state')) === 'active', 'Guide tab not selected')
  }
  await face('students')
})

await step('Compare mode (Generator · Students): answers with and without documents', async () => {
  await nav('generator')
  await page.getByTestId('answer-mode').getByRole('button').nth(2).click()
  assert((await page.getByTestId('answer-mode').getAttribute('data-mode')) === 'both', 'answer mode "both"')
  await nav('case')
  await page.getByTestId('chat-input').fill('How often is the can seam inspected?')
  await page.getByTestId('chat-input').press('Enter')
  await page.getByTestId('baseline-answer').last().locator('text=/out tokens/').waitFor({ timeout: 30000 })
  await shot('07-compare')
  await nav('generator')
  await page.getByTestId('answer-mode').getByRole('button').nth(0).click()
})

await step('b: untick a document → stale alert (also in Data · Tech); the Tech face of Vector database builds it away', async () => {
  await tick(['Can seam inspection'])
  await page.getByTestId('data-stale').waitFor()
  // The Tech face is where the run bar, the chat and the guide send a participant to build: it must be able to.
  await face('tech')
  await page.getByTestId('data-stale').waitFor({ timeout: 3000 })
  await build()
  assert((await viewOf('vectors')) === 'tech', 'the build happened in the Tech face')
  await page.getByTestId('vectors-result').filter({ hasText: /from 2 documents/ }).waitFor()
  await face('students')
  await nav('data')
  assert((await page.getByTestId('data-stale').count()) === 0, 'stale alert should be gone after the build')
  // The folders opened by tick() are still open after leaving Data and coming back.
  assert((await page.locator('[data-folder-toggle=production]').getAttribute('aria-label'))?.startsWith('Collapse'), 'folders should keep their open state')
})

await step('c: a benchmark run gives every built-in case a verdict mark (pass, fail, or waiting for the participant); the build waits; the CSV downloads', async () => {
  await nav('benchmark')
  // Two documents in the base: the bar says, from the cases, which questions cannot pass.
  const lacking = Number(await page.getByTestId('bench-missing').getAttribute('data-cases'))
  assert(lacking > 0 && lacking < 20, `questions without their document before the run: ${lacking}`)
  await page.getByTestId('bench-cost').filter({ hasText: /questions = \d+ requests, you have \d+ left/ }).waitFor()
  // The mock answers in milliseconds: slow each answer down so the run is still going while we look.
  const slow = (route) => setTimeout(() => route.continue().catch(() => {}), 2500)
  await page.route('**/api/chat', slow)
  try {
    assert(/pause for the requests-per-minute limit/.test(await page.getByTestId('bench-rate-note').innerText()), 'the cost line should say a full run will pause')
    await page.getByTestId('bench-run').click()
    await page.getByTestId('bench-progress').waitFor()
    // The build is held back, with its reason, while the run lasts. (Changing a decision now would end the
    // run: a benchmark never scores a database that differs from the decisions on screen.)
    await nav('vectors')
    await page.getByTestId('build-blocked-bench').waitFor({ timeout: 3000 })
    // The chat is not held by the benchmark: its send button is no Stop, and a question gets its answer.
    await nav('case')
    assert((await page.locator('[data-panel=chat]').getByRole('button', { name: 'Stop' }).count()) === 0, 'the chat shows Stop during a benchmark')
    await ask('What does the complaint procedure say about refunds?')
    await nav('benchmark')
    assert((await page.getByTestId('bench-progress').count()) === 1, 'the chat answer should arrive while the benchmark still runs')
  } finally {
    await page.unroute('**/api/chat', slow)
  }
  await nav('benchmark')
  // 40 requests are above the Worker's 30 per minute, but its window is aligned to the wall-clock minute
  // (worker/src/db.ts, hitCounter): a burst that straddles a minute boundary can stay under the limit in
  // both windows. So the check is conditional and deterministic: the run ends done with every case, and IF
  // the Worker refused a request for the limit (a 429), THEN the run showed its countdown, with a number
  // the Worker's window allows (1 to 60 s).
  const refusals = []
  const on429 = (res) => {
    if (res.status() === 429 && /\/api\/(chat|embeddings)/.test(res.url())) refusals.push(res.url())
  }
  page.on('response', on429)
  const countdowns = []
  try {
    const deadline = Date.now() + 240000
    while ((await page.getByTestId('bench-progress').count()) > 0) {
      assert(Date.now() < deadline, 'the full run did not finish within 4 minutes')
      const wait = page.getByTestId('bench-rate-wait')
      if (await wait.count()) {
        const m = /Requests-per-minute limit: waiting (\d+) s/.exec(await wait.innerText().catch(() => ''))
        if (m) countdowns.push(Number(m[1]))
      }
      await page.waitForTimeout(250)
    }
  } finally {
    page.off('response', on429)
  }
  assert((await page.getByTestId('bench-runs').locator('tbody tr').first().getAttribute('data-status')) === 'done', 'the full run should finish done (after its pauses, if any)')
  if (refusals.length) {
    assert(countdowns.length > 0, `the Worker refused ${refusals.length} request(s) for the limit, but no countdown was shown`)
    assert(countdowns.every((n) => n >= 1 && n <= 60), `countdown outside 1-60 s: ${[...new Set(countdowns)].join(', ')}`)
  }
  console.log(`    (rate limit: ${refusals.length} refusal(s), countdown seen: ${countdowns.length ? Math.max(...countdowns) + ' s at most' : 'no'})`)
  const verdicts = await page.locator('[data-testid=bench-cases] [data-case]').evaluateAll((rows) => rows.map((r) => r.getAttribute('data-verdict')))
  assert(verdicts.length >= 20, `expected the 20 built-in cases, got ${verdicts.length}`)
  // 'waiting' is a verdict mark too: the case waits for the participant's own verdict.
  assert(verdicts.every((v) => v === 'pass' || v === 'fail' || v === 'waiting'), `every case needs a verdict mark: ${verdicts.join(',')}`)
  // The failures are counted apart, and the missing documents are the ones announced before the run.
  const causes = await page.getByTestId('bench-causes').evaluate((el) => ({ ...el.dataset }))
  assert(Number(causes.missing) === lacking, `missing after the run ${causes.missing}, before it ${lacking}`)
  assert(Number(causes.missing) + Number(causes.retrieval) + Number(causes.answer) === verdicts.filter((v) => v === 'fail').length, `the causes should add up to the failures: ${JSON.stringify(causes)}`)
  assert((await page.getByTestId('bench-not-in-base').count()) === lacking, 'each of those rows says that a document is not in the base')
  await nav('vectors')
  assert((await page.getByTestId('build-blocked-bench').count()) === 0, 'the build-blocked note should go away when the run ends')
  await nav('benchmark')
  await page.getByTestId('bench-runs').locator('tbody tr').first().waitFor()
  // An override flips the row's verdict; undo brings the automatic one back.
  const row = page.locator('[data-testid=bench-cases] [data-case]').filter({ has: page.getByTestId('bench-override-pass') }).first()
  const caseId = await row.getAttribute('data-case')
  const auto = await row.getAttribute('data-verdict')
  const target = auto === 'pass' ? 'fail' : 'pass'
  await row.getByTestId(`bench-override-${target}`).click()
  const same = page.locator(`[data-testid=bench-cases] [data-case="${caseId}"]`)
  await page.waitForFunction(([id, v]) => document.querySelector(`[data-testid=bench-cases] [data-case="${id}"]`)?.getAttribute('data-verdict') === v, [caseId, target], { timeout: 5000 })
  await same.getByTestId('bench-undo').click()
  await page.waitForFunction(([id, v]) => document.querySelector(`[data-testid=bench-cases] [data-case="${id}"]`)?.getAttribute('data-verdict') === v, [caseId, auto], { timeout: 5000 })
  await same.getByTestId(`bench-override-${target}`).click() // kept for the reload check
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('bench-export').click()])
  assert(/\.csv$/.test(download.suggestedFilename()), `CSV expected, got ${download.suggestedFilename()}`)
  const csv = readFileSync(await download.path(), 'utf8')
  assert(csv.split('\r\n').length >= 6 && /Run time;/.test(csv), 'CSV header and one row per case')
  await shot('08-benchmark')
})

await step('G: the local vector index, the benchmark runs (with an override), the guide position and its ticks survive a reload', async () => {
  // The guide at step 5, with the ticks earned so far (the full run, the CSV): a reload keeps both.
  await face('students')
  await nav('case')
  const ticked = async () => (await page.locator('[data-testid=part-case] [data-dot][data-done=true]').evaluateAll((els) => els.map((e) => e.getAttribute('data-dot')))).join(',')
  const before = await ticked()
  assert(before.includes('log'), `the CSV download should have ticked step 11 before the reload: ${before}`)
  await page.locator('[data-testid=part-case] [data-dot=split]').click()
  assert((await page.getByTestId('step-strip').getAttribute('data-guide-step')) === 'split', 'the strip shows step 5 before the reload')
  await page.reload()
  await activateWith(code)
  await page.getByTestId('parts-bar').waitFor({ timeout: 5000 })
  assert((await page.getByTestId('step-strip').getAttribute('data-guide-step')) === 'split', 'the strip should still show step 5 after the reload')
  assert(/Step 5 of 11/i.test(await page.getByTestId('step-strip').getByTestId('step-count').innerText()), 'the strip says step 5 of 11 after the reload')
  await nav('case')
  assert((await ticked()) === before, `the same dots should be ticked after the reload: ${before} / ${await ticked()}`)
  await nav('vectors')
  await page.getByTestId('vectors-result').filter({ hasText: /from 2 documents/ }).waitFor({ timeout: 10000 })
  await nav('benchmark')
  await page.getByTestId('bench-runs').locator('tbody tr').first().waitFor({ timeout: 10000 })
  await page.getByTestId('bench-overridden').first().waitFor({ timeout: 3000 })
})

await step('I: no provider secrets in the bundle or browser storage', async () => {
  const dist = new URL('../dist/assets/', import.meta.url)
  const needles = [/sk-[A-Za-z0-9]{20,}/, /PROVIDER_API_KEY/, /CODE_PEPPER/, /ADMIN_TOKEN/]
  for (const f of readdirSync(dist)) {
    const s = readFileSync(new URL(f, dist), 'utf8')
    for (const n of needles) assert(!n.test(s), `${f} matches ${n}`)
  }
  const ls = await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }) + document.cookie)
  assert(!/token|RAG-[0-9A-Z]{4}/.test(ls.replace(/"rag-lab-(theme|prefs-v1)"/g, '')), 'session token or code found in web storage')
})

// Before the language switch, which clears the work: the sweep must see ticked documents, a built
// database, chat answers and a benchmark run, not an empty app.
await step('d: at 390 px nothing overflows sideways, in any part or face, with the work on screen', async () => {
  // The reload in G emptied the chat: one answer puts its fragment list back on the Case part.
  await ask('Up to what amount can I approve a refund myself?')
  await page.locator('[data-panel=chat] [data-testid=context-list]').last().waitFor()
  await nav('benchmark')
  assert((await page.getByTestId('bench-runs').locator('tbody tr').count()) > 0 && (await page.getByTestId('mark-vectors').count()) === 1, 'the sweep needs a run and a database to look at')
  await page.setViewportSize({ width: 390, height: 844 })
  const over = []
  for (const v of ['students', 'tech']) {
    await face(v)
    for (const p of PARTS) {
      await nav(p)
      await page.getByTestId(`part-${p}`).waitFor()
      await page.waitForTimeout(p === 'vectors' && v === 'tech' ? 1500 : 200)
      const { sw, iw } = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth }))
      if (sw > iw) over.push(`${v}/${p}: ${sw} > ${iw}`)
    }
  }
  await face('students')
  await nav('benchmark')
  await shot('09-mobile-benchmark')
  await page.setViewportSize({ width: 1440, height: 900 })
  assert(over.length === 0, over.join('; '))
})

await step('a language switch clears the benchmark runs (they measured the other language)', async () => {
  await nav('benchmark')
  assert((await page.getByTestId('bench-runs').locator('tbody tr').count()) > 0, 'a run to clear')
  await page.getByTestId('lang-switch').getByRole('button', { name: 'pl', exact: true }).click()
  await page.getByRole('button', { name: 'Switch and clear' }).click()
  await page.waitForFunction(() => document.documentElement.lang === 'pl', null, { timeout: 5000 })
  await page.getByTestId('bench-runs').locator('tbody tr').waitFor({ state: 'detached', timeout: 5000 }).catch(() => {})
  assert((await page.getByTestId('bench-runs').locator('tbody tr').count()) === 0, 'runs should be cleared by the language switch')
})

await step('R: Reset (header) erases the work and starts the exercise again; a reload brings nothing back', async () => {
  // Back to English (the switch above cleared everything, so it asks nothing), then work to erase:
  // ticks, a built database, a finished benchmark run, a changed setting, the Tech face of Case.
  await page.getByTestId('lang-switch').getByRole('button', { name: 'en', exact: true }).click()
  await page.waitForFunction(() => document.documentElement.lang === 'en', null, { timeout: 5000 })
  // The ticks survived the switch; tick() toggles, so only the documents not ticked yet.
  await tick([])
  // With the unapproved draft too, so the benchmark rows can show the warning badge.
  for (const d of ['Complaint handling', 'Batch hold and release', 'Can seam inspection', 'Complaint handling – draft version 6']) {
    const box = page.getByLabel(`Select ${d}`, { exact: true })
    if (!(await box.isChecked())) await box.click()
  }
  await build()
  await nav('benchmark')
  // One kind is enough to have a run to erase (a full run is checked in step c).
  await page.locator('[data-scope-option=kind]').click()
  await page.locator('[data-kind-option=ordinary]').click()
  await page.getByTestId('bench-run').click()
  await page.waitForFunction(() => !document.querySelector('[data-testid=bench-progress]'), null, { timeout: 200000 })
  await page.getByTestId('mark-benchmark').waitFor()
  await page.getByTestId('mark-vectors').waitFor()
  // The run's row records the temperature and answer length it asked with (the defaults, untouched here). Students
  // see these two columns only when they tell runs apart; the table then fits without scrolling sideways.
  const row = page.getByTestId('bench-runs').locator('tbody tr').first().locator('td')
  assert(!(await row.allInnerTexts()).includes('500'), 'Students: no generation columns while all runs share them')
  await face('tech')
  const cells = await row.allInnerTexts()
  await face('students')
  assert(cells.includes('0.2') && cells.includes('500'), `the run row should show temperature 0.2 and answer length 500: ${cells.join(' | ')}`)
  // The draft reached the model in at least one case: that row carries the warning badge, naming the flag.
  const badges = page.locator('[data-testid=bench-cases] [data-testid=bench-row-warning]')
  assert((await badges.count()) > 0, 'a row with the draft in its context should carry the warning badge')
  assert(/draft/.test((await badges.first().getAttribute('data-flags')) ?? ''), 'the badge names the draft flag')
  assert(/draft/i.test(await badges.first().innerText()), 'the badge says which flag, as text')
  await face('tech')
  // The guide is moved off step 1, so "back at the first step" below can fail.
  await nav('case')
  await page.getByTestId('tab-guide').click()
  await page.locator('[data-dot=outdated]').click()
  await page.locator('[data-testid=guide-step-card][data-guide-step=outdated]').waitFor({ timeout: 3000 })
  // Cancel keeps everything.
  await page.getByTestId('reset-app').click()
  await page.getByTestId('reset-dialog').waitFor()
  assert((await page.evaluate(() => document.activeElement?.getAttribute('data-testid'))) === 'reset-cancel', 'Cancel should have the focus')
  await page.keyboard.press('Escape')
  await page.getByTestId('reset-dialog').waitFor({ state: 'detached' })
  assert((await page.getByTestId('mark-data').count()) === 1, 'Cancel must not erase anything')
  await page.getByTestId('reset-app').click()
  await page.getByTestId('reset-confirm').click()
  await page.getByTestId('reset-dialog').waitFor({ state: 'detached', timeout: 10000 })
  const check = async (when) => {
    assert((await page.getByTestId('nav-case').getAttribute('aria-current')) === 'page', `${when}: the Case part should be open`)
    for (const p of ['data', 'vectors', 'benchmark']) assert((await page.getByTestId(`mark-${p}`).count()) === 0, `${when}: the ${p} mark should be gone`)
    // The view is the participant's: still Tech; its Guide tab shows the guide back at step 1.
    assert((await viewOf('case')) === 'tech', `${when}: the view changed`)
    await page.getByTestId('tab-guide').click()
    await page.locator('[data-testid=guide-step-card][data-guide-step=sources]').waitFor({ timeout: 5000 })
    assert((await page.locator('[data-dot][data-done=true]').count()) === 0, `${when}: no guide step should be ticked`)
    assert((await page.locator('[data-testid=guide-step-card]').getAttribute('data-done')) === 'false', `${when}: step 1 should not be ticked`)
    await nav('benchmark')
    assert((await page.getByTestId('bench-runs').locator('tbody tr').count()) === 0, `${when}: benchmark runs should be gone`)
    await nav('case')
  }
  await check('after the reset')
  assert((await page.getByTestId('account-button').count()) === 1 && (await page.getByTestId('lang-switch').getByRole('button', { name: 'en', exact: true }).getAttribute('aria-pressed')) === 'true', 'the language stays')
  assert((await page.getByRole('button', { name: 'Activate' }).count()) === 0, 'the session stays active')
  await shot('09-reset')
  await page.reload()
  await activateWith(code)
  await page.getByTestId('parts-bar').waitFor({ timeout: 5000 })
  await check('after a reload')
})

await step('A2: at 390 px the strip arrives closed and the part\'s main control is in view', async () => {
  await page.setViewportSize({ width: 390, height: 844 })
  try {
    // After the reset the strip starts fresh: step 1 has not been shown on its part yet.
    await face('students')
    await nav('case')
    await page.getByTestId('step-go').click()
    assert((await page.getByTestId('nav-data').getAttribute('aria-current')) === 'page', 'Start should open Data')
    const strip = page.getByTestId('step-strip')
    assert((await strip.getAttribute('data-guide-step')) === 'sources', 'step 1 in the strip')
    assert((await strip.getAttribute('data-expanded')) === 'false', 'the strip should arrive closed on a phone')
    const box = await page.locator('[data-folder-toggle=complaints]').boundingBox()
    assert(box && box.y >= 0 && box.y + box.height <= 844, `the first folder should be in view, at ${box && Math.round(box.y)}`)
    await shot('10-mobile-strip')
  } finally {
    await page.setViewportSize({ width: 1440, height: 900 })
  }
})

await step('S: step 5 is done by answering its question about the split on screen', async () => {
  await face('students')
  await nav('case')
  await page.locator('[data-testid=part-case] [data-dot=split]').click()
  const strip = page.getByTestId('step-strip')
  assert((await strip.getByTestId('split-question').count()) === 0, 'no question before the split is shown')
  await strip.getByTestId('step-action').click()
  await strip.getByTestId('split-question').waitFor()
  assert((await strip.getAttribute('data-done')) === 'false', 'showing the split does not complete the step')
  assert((await page.locator('[data-testid=split-preview-chunks] [data-hit]').count()) >= 2, 'both sentences are highlighted')
  await page.waitForFunction(() => {
    const r = document.querySelector('[data-hit]').getBoundingClientRect()
    return r.top >= 0 && r.bottom <= innerHeight
  }, null, { timeout: 3000 })
  // English at 400/60 keeps both in one fragment: "No" gets the explanation, and still completes the step.
  assert((await strip.getByTestId('split-question').getAttribute('data-same')) === 'true', 'English: one fragment')
  await strip.getByTestId('split-no').click()
  assert(/Check the highlighted.*Both sentences are in chunk 6/.test(await strip.getByTestId('split-result').innerText()), await strip.getByTestId('split-result').innerText())
  await page.waitForFunction(() => document.querySelector('[data-testid=step-strip]').dataset.done === 'true')
})

await step('S2: the same question in the Tech face, in view under the sentences; the page itself does not scroll', async () => {
  await face('tech')
  await nav('case')
  await page.getByTestId('tab-guide').click()
  await page.locator('[data-testid=guide-step-card]').getByTestId('step-action').click()
  await page.locator('[data-testid=split-preview-chunks]').getByTestId('split-question').waitFor()
  await page.waitForTimeout(500)
  const r = await page.evaluate(() => {
    const q = document.querySelector('[data-testid=split-question]').getBoundingClientRect()
    return { top: q.top, bottom: q.bottom, h: innerHeight, header: document.querySelector('header').getBoundingClientRect().top, over: document.documentElement.scrollHeight - innerHeight }
  })
  assert(r.top >= 0 && r.bottom <= r.h, `the question should be in view: ${JSON.stringify(r)}`)
  assert(r.header === 0 && r.over <= 0, `the page scrolled under the header: ${JSON.stringify(r)}`)
  await face('students')
})

await step('T: a step with three tries counts them; a failed answer and a reload lose nothing', async () => {
  const strip = page.getByTestId('step-strip')
  await nav('vectors')
  // The chat is on the Case part: there the step's card carries the button and the texts, the strip is one line.
  const card = page.locator('[data-testid=part-case] [data-testid=guide-step-card]')
  const action = () => page.getByTestId('step-action')
  const tryNo = (n) => page.waitForFunction((k) => new RegExp(`Try ${k} of 3`).test(document.querySelector('[data-testid=step-action]:not([disabled])')?.innerText ?? ''), n, { timeout: 60000 })
  await strip.getByTestId('step-next').click()
  assert((await strip.getAttribute('data-guide-step')) === 'size', 'step 6')
  await tryNo(1)
  await action().click()
  await tryNo(2)
  // The answer fails: still try 2, and its button works again.
  const broken = (route) => route.fulfill({ status: 502, contentType: 'application/json', body: JSON.stringify({ error: { code: 'upstream_unavailable', message: 'Model down.' } }) })
  await page.route('**/api/chat', broken)
  await action().click()
  await page.getByTestId('answer').last().getByText('Model down.').waitFor({ timeout: 30000 }).catch(() => page.waitForTimeout(3000))
  await page.unroute('**/api/chat', broken)
  await tryNo(2)
  await action().click()
  await tryNo(3)
  assert((await strip.getAttribute('data-done')) === 'false' && (await card.getByTestId('step-expected').count()) === 0, 'two of three: not done, nothing revealed')
  await page.reload()
  await activateWith(code)
  await page.getByTestId('parts-bar').waitFor({ timeout: 5000 })
  await nav('case')
  await tryNo(3)
  await action().click()
  await page.waitForFunction(() => document.querySelector('[data-testid=step-strip]').dataset.done === 'true', null, { timeout: 60000 })
  await card.getByTestId('step-expected').waitFor()
  assert((await action().count()) === 0 && (await card.getByTestId('step-tries').getAttribute('data-made')) === '3', 'all three tries made, each can be repeated')
})

await step('N: step 4 from an empty base with "Without documents" chosen: both tries are asked with documents and count', async () => {
  await nav('data')
  await page.getByTestId('reset-app').click()
  await page.getByTestId('reset-confirm').click()
  await page.getByTestId('reset-dialog').waitFor({ state: 'detached', timeout: 10000 })
  await nav('generator')
  await page.getByTestId('answer-mode').getByRole('button').nth(1).click()
  assert((await page.getByTestId('answer-mode').getAttribute('data-mode')) === 'without', 'answers without documents')
  await nav('case')
  await page.locator('[data-testid=part-case] [data-dot=personal]').click()
  await nav('case')
  for (const n of [1, 2]) {
    await page.waitForFunction((k) => new RegExp(`Try ${k} of 2`).test(document.querySelector('[data-testid=step-action]:not([disabled])')?.innerText ?? ''), n, { timeout: 60000 })
    // The first try from the card; the second from the one-line strip, which now offers it instead of the way out.
    if (n === 1) assert((await page.getByTestId('strip-try').count()) === 0, 'the strip offers no try before the first one is made')
    if (n === 1) await page.getByTestId('step-action').click()
    else {
      assert(/Try 2 of 2: the same question without the register/.test(await page.getByTestId('strip-try').innerText()), 'the strip names the next try')
      await page.getByTestId('strip-try').click()
    }
  }
  await page.waitForFunction(() => document.querySelector('[data-testid=step-strip]').dataset.done === 'true', null, { timeout: 60000 })
  // The finished answer is read from its beginning: its question is at the top of the chat (or the chat is at its end).
  await page.waitForFunction(() => {
    const box = document.querySelector('[data-testid=chat-scroll]')
    const q = [...box.querySelectorAll('[data-testid=user-message]')].at(-1)
    const top = q.getBoundingClientRect().top - box.getBoundingClientRect().top
    return Math.abs(top - 12) < 3 || (top > 0 && top < box.clientHeight && box.scrollTop + box.clientHeight >= box.scrollHeight - 2)
  }, null, { timeout: 5000 })
  await nav('generator')
  assert((await page.getByTestId('answer-mode').getAttribute('data-mode')) === 'with', 'the guide turned the documents on')
})

await step('M: the benchmark adds its missing documents with one button', async () => {
  await nav('benchmark')
  await page.getByTestId('bench-add-missing').click()
  await page.waitForFunction(() => document.querySelector('[data-testid=nav-benchmark]').getAttribute('aria-current') === 'page' && !document.querySelector('[data-testid=bench-missing]'), null, { timeout: 60000 })
  await page.getByTestId('bench-run').waitFor()
})

await step('no uncaught page errors', async () => assert(errors.length === 0, errors.join('\n')))
await browser.close()
console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed')
process.exit(failures ? 1 : 0)
