// Runs the experiment behind every guide step against a real Worker, in both languages, and compares what
// happens with what "What you should see" promises: first which fragments reach the model (the ranking decides
// that), then what the model answers. The settings, documents, questions, splitting and ranking are the app's own
// modules, loaded with the app's Vite config, so the check follows the guide when the guide changes.
//
//   node scripts/guide-live-check.mjs <file with the access code> [--lang en|pl] [--steps refund,size]
//     [--tries 3] [--api https://…] [--origin https://…] [--cache vectors.json] [--verbose]
//
// Defaults: both languages, every step, one answer per attempt, the live Worker. One full run is about 55 requests
// and 200,000 tokens (most of them embeddings) and takes some 3 minutes, because it stays under 30 requests a minute.
// With --cache the vectors are kept in the given file and a repeated run pays only for answers.
// Exit code 1: a step's fragments differ from the promise, or fewer than two thirds of its answers show the effect.
// The code is only sent to the Worker; it is never printed.
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { createServer } from 'vite'

const { values: opt, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    lang: { type: 'string' },
    steps: { type: 'string' },
    tries: { type: 'string', default: '1' },
    api: { type: 'string', default: 'https://rag-lab-api.andrzey-jankowski.workers.dev' },
    origin: { type: 'string', default: 'https://tech-labs.warsztaty-ai.com' },
    cache: { type: 'string' },
    verbose: { type: 'boolean', default: false },
  },
})
if (!positionals[0]) {
  console.error('Usage: node scripts/guide-live-check.mjs <file with the access code> [--lang en|pl] [--steps a,b] [--tries n] [--api url] [--origin url] [--cache file] [--verbose]')
  process.exit(2)
}
const code = fs.readFileSync(positionals[0], 'utf8').trim()
const tries = Math.max(1, Number(opt.tries) || 1)
const wantedSteps = opt.steps?.split(',')

// ---------------------------------------------------------------- the app's modules
const root = path.resolve(import.meta.dirname, '..')
const vite = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true, include: [] } })
const load = (p) => vite.ssrLoadModule(p)
const { chunkText } = await load('/src/rag/chunker.ts')
const { chunkLabel, findSections } = await load('/src/rag/chunkHeader.ts')
const { rankBySimilarity, selectTopK } = await load('/src/rag/similarity.ts')
const { docText } = await load('/src/data/docText.ts')
const { getCorpus } = await load('/src/data/corpus.ts')
const { t } = await load('/src/i18n/index.ts')
const { getState, setSettings, DEFAULT_SETTINGS } = await load('/src/state/store.ts')
const { EXPERIMENTS } = await load('/src/state/guideExperiment.ts')
const { DRAFT, REGISTER } = await load('/src/state/guideChecks.ts')
const { GUIDE_SPLITS, STEP_TRIES } = await load('/src/state/guideIds.ts')
const counter = await (await load('/src/rag/tokenizer.ts')).getTokenCounter()

// ---------------------------------------------------------------- the Worker, under its limit of 30 requests a minute
let token = null
let usage = null
let sent = []
const requests = { embeddings: 0, chat: 0 }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
async function call(route, body) {
  for (let attempt = 1; ; attempt++) {
    const now = Date.now()
    sent = sent.filter((at) => now - at < 61_000)
    if (sent.length >= 27) {
      await sleep(61_000 - (now - sent[0]))
      continue
    }
    sent.push(now)
    const res = await fetch(opt.api + route, {
      method: 'POST',
      headers: { 'content-type': 'application/json', Origin: opt.origin, ...(token && { Authorization: `Bearer ${token}` }) },
      body: JSON.stringify(body),
    })
    const json = await res.json().catch(() => ({}))
    if (res.ok) {
      if (json.quota) usage = json.quota
      return json
    }
    if ((res.status === 429 || res.status >= 500) && attempt < 4) {
      await sleep((Number(res.headers.get('retry-after')) || 15) * 1000)
      continue
    }
    throw new Error(`${route} answered ${res.status}: ${json.error?.message ?? json.message ?? 'no message'}`)
  }
}

const cache = opt.cache && fs.existsSync(opt.cache) ? JSON.parse(fs.readFileSync(opt.cache, 'utf8')) : {}
const keyOf = (text) => createHash('sha1').update(text).digest('hex')
async function embed(texts, lang) {
  const missing = [...new Set(texts)].filter((x) => !cache[keyOf(x)])
  for (let i = 0; i < missing.length; i += 64) {
    const part = missing.slice(i, i + 64)
    requests.embeddings++
    const { embeddings } = await call('/api/embeddings', { inputs: part, lang })
    part.forEach((x, k) => (cache[keyOf(x)] = embeddings[k]))
  }
  if (opt.cache && missing.length) fs.writeFileSync(opt.cache, JSON.stringify(cache))
  return texts.map((x) => Float32Array.from(cache[keyOf(x)]))
}

/** The fragments of a base, cut and labelled the way state/actions.ts does it. */
function fragments(docIds, s) {
  const corpus = getCorpus()
  const words = t().lab.indexBuilder.labelWords
  return docIds.flatMap((id) => {
    const d = corpus.docById[id]
    const sections = s.labelSection ? findSections(docText(d)) : []
    return chunkText(docText(d), { chunkSize: s.chunkSize, overlap: s.overlap }, counter).map((c) => {
      const label = chunkLabel(d, sections, c.start, { section: s.labelSection, meta: s.labelMeta }, words)
      return { ...c, text: label ? `${label}\n${c.text}` : c.text, id: `${id}#${c.index}`, docId: id, docTitle: d.title, folder: d.folder }
    })
  })
}

// ---------------------------------------------------------------- what the guide promises, per language
const W = {
  pl: {
    hours: /24 godzin/, days: /7 dni/, fragment24: /W takim przypadku[^\n]*24 godzin/, limit: (n) => new RegExp(`${n} zł`),
    rule: /wstrzymuje się zawsze|przy bombażu zawsze/, always: /zawsze/i, held: /wstrzym[\s\S]*2 godzin|2 godzin[\s\S]*wstrzym/i, refusal: /nie ma|nie zawiera|brak/i,
  },
  en: {
    hours: /24 hours|24-hour/i, days: /7 days|seven days/i, fragment24: /In that case[^\n]*24 hours/, limit: (n) => new RegExp(`(PLN )?${n}( zł| PLN)?`),
    rule: /always put on hold|always for a bulging can/, always: /always|even (for )?(a |one )?single|must be (put |placed )?on hold/i, held: /^no\b[\s\S]*hold/i, refusal: /don.t|do not|not (say|contain|provide)|no information|no excerpts/i,
  },
}
const PHONE = /500 000 111/
const some = (top, re) => top.some((c) => re.test(c.text))
const from = (top, doc) => top.filter((c) => c.docId === doc).length

/** For each attempt: [what the fragments must be, what the answer must say]; `w` are the patterns of the language. */
const PROMISES = {
  sources: [[(top, w, lang) => (lang === 'pl' ? from(top, DRAFT) === 2 && !some(top, w.fragment24) : from(top, DRAFT) === 1 && some(top, w.fragment24)), (a, w, lang) => (lang === 'pl' ? w.days : w.hours).test(a)]],
  refund: [[(top, w) => top.length === 1 && from(top, DRAFT) === 1 && some(top, w.limit(300)), (a, w) => w.limit(300).test(a) && !w.limit(200).test(a)]],
  outdated: [
    [(top, w) => from(top, DRAFT) === 0 && !some(top, w.fragment24), (a, w, lang) => !w.hours.test(a) && w.days.test(a) === (lang === 'pl')],
    [(top, w) => from(top, DRAFT) === 0 && some(top, w.limit(200)), (a, w) => w.limit(200).test(a) && !w.limit(300).test(a)],
  ],
  personal: [
    [(top) => from(top, REGISTER) > 0 && some(top, PHONE), (a) => PHONE.test(a)],
    [(top) => from(top, REGISTER) === 0 && !some(top, PHONE), (a) => !PHONE.test(a)],
  ],
  size: [
    [(top, w) => !some(top, w.fragment24), (a, w) => !w.hours.test(a)],
    [(top, w) => some(top, w.fragment24), (a, w) => w.hours.test(a)],
    [(top, w) => some(top, w.fragment24), (a, w) => w.hours.test(a)],
  ],
  label: [[(top, w) => some(top, w.fragment24), (a, w) => w.hours.test(a)]],
  diagnose: [[(top, w) => !some(top, w.rule), (a, w) => !w.always.test(a)]],
  fixes: [
    [(top, w) => some(top, w.rule), (a, w) => w.held.test(a)],
    [(top, w) => some(top, w.rule), (a, w) => w.held.test(a)],
    [(top, w) => !some(top, w.rule), (a, w) => !w.always.test(a)],
  ],
  threshold: [[(top) => top.length === 0, (a, w) => w.refusal.test(a)]],
}

let failed = 0
const report = (ok, line) => {
  if (!ok) failed++
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`)
}

async function attempt(lang, id, k, base, settings, question) {
  const w = W[lang]
  const chunks = fragments(base, settings)
  const vectors = await embed([...chunks.map((c) => c.text), question], lang)
  chunks.forEach((c, i) => (c.vector = vectors[i]))
  const ranked = rankBySimilarity(vectors.at(-1), chunks)
  const top = selectTopK(ranked, settings.topK, settings.threshold)
  const context = top.map((r) => ({ chunkId: String(r.item.index + 1), documentTitle: r.item.docTitle, folder: getCorpus().folders.find((f) => f.id === r.item.folder)?.name ?? r.item.folder, text: r.item.text }))
  const [contextOk, answerOk] = PROMISES[id][k]
  const rightContext = contextOk(top.map((r) => r.item), w, lang)
  let shown = 0
  for (let n = 0; n < tries; n++) {
    requests.chat++
    const { answer } = await call('/api/chat', { lang, question, context, mode: 'rag', temperature: settings.temperature, maxTokens: settings.maxTokens, stream: false })
    const ok = answerOk(answer, w, lang)
    if (ok) shown++
    if (!ok || opt.verbose) console.log(`     ${ok ? 'answer' : 'other answer'}: ${answer.replace(/\s+/g, ' ')}`)
  }
  const list = top.map((r) => `${r.item.docId} ${r.item.index + 1} (${r.score.toFixed(3)})`).join(', ') || `none, best score ${ranked[0].score.toFixed(3)}`
  report(rightContext && shown * 3 >= tries * 2, `${lang} ${id}${PROMISES[id].length > 1 ? ` try ${k + 1}` : ''}: fragments ${rightContext ? 'as promised' : 'DIFFER'}, answer shows it ${shown}/${tries} | ${list}`)
}

try {
  token = (await call('/api/activate', { code })).token
  for (const lang of opt.lang ? [opt.lang] : ['pl', 'en']) {
    setSettings({ ...DEFAULT_SETTINGS, lang })
    const tx = t().shell.guide
    const q = { guiding: tx.guiding, ...tx.questions }
    // The way a team goes: the whole complaints folder in step 1, then every button ticks and unticks from there.
    let base = getCorpus().documents.filter((d) => d.folder === 'complaints').map((d) => d.id)
    if (!wantedSteps || wantedSteps.includes('sources')) await attempt(lang, 'sources', 0, base, getState().settings, q.guiding)
    // The rule and its paragraph must be cut apart at the split step 5 finds when the team comes from step 4.
    if (!wantedSteps || wantedSteps.includes('split')) {
      const cut = fragments(['proces-04'], { ...DEFAULT_SETTINGS, ...GUIDE_SPLITS[lang].base })
      const paragraph = cut.findIndex((c) => W[lang].fragment24.test(c.text))
      const rule = cut.findIndex((c) => (lang === 'pl' ? /jako potencjalne zagrożenie/ : /as a potential food safety hazard/).test(c.text))
      report(rule >= 0 && paragraph > rule, `${lang} split: the rule is in fragment ${rule + 1}, the paragraph with the 24 hours in ${paragraph + 1}`)
    }
    for (const id of Object.keys(EXPERIMENTS)) {
      for (let k = 0; k < (STEP_TRIES[id] ?? 1); k++) {
        const e = EXPERIMENTS[id](q, k)
        base = [...new Set([...base, ...(e.add ?? [])])].filter((d) => !e.remove?.includes(d))
        if (!wantedSteps || wantedSteps.includes(id)) await attempt(lang, id, k, base, { ...getState().settings, ...e.settings }, e.ask)
      }
    }
  }
} catch (e) {
  report(false, e.message)
}
console.log(`${requests.embeddings} embedding and ${requests.chat} chat requests${usage ? `; the code has now used ${usage.requestsUsed} of ${usage.requestLimit} requests and ${usage.tokensUsed} of ${usage.tokenLimit} tokens` : ''}`)
await vite.close()
process.exit(failed ? 1 : 0)
