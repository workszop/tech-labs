/**
 * Offline demo model for POST /api/agent: a deterministic, rule-based stand-in
 * for a tool-calling LLM, so the lab runs without an API key.
 *
 * Each turn it reads the customer's latest message (keyword rules in Polish and
 * English) and the tool results already in the transcript (JSON, the shapes of
 * `toolResultForModel` in web/src/sim/tools.ts), then either requests the next
 * sensible tools or writes a final answer assembled from those results.
 *
 * Rules it never breaks:
 * - only tools from the list it was given, at most 3 per turn;
 * - never a call whose identical arguments already have a result (so an error
 *   result such as forbidden or rejected_by_user is not retried); a follow-up
 *   message in the same conversation is answered from those earlier results;
 * - more than one matching appliance: it asks which one instead of guessing;
 * - it says a ticket exists only when create_service_ticket returned it, and never that
 *   it passed anything on (no tool does that);
 * - a refused and a missing record get the same words, and no tool name reaches the customer;
 * - a question the rules do not cover gets a hint which questions they do.
 *
 * This file is the only place in the project where keyword rules are allowed.
 */
import { type AgentMessage, type Lang, estimateTokens } from '../../../shared/api-types'
import { TOOL_NAMES, type ToolDef, type ToolName } from '../../../shared/tools'
import type { ChatOptions, ToolChatResult, UpstreamToolCall } from './types'

const MAX_CALLS_PER_TURN = 3

type Json = Record<string, unknown>

/** A tool call of the transcript and its result. */
interface Done {
  name: string
  args: Json
  key: string
  ok: boolean
  data: unknown
  error: { code: string; message: string } | null
  /** Answered after the customer's latest message (part of the current run). */
  inRun: boolean
}

interface Unit {
  serial: string
  productId: string
  model: string | null
  orderId: string | null
  date: string | null
}

interface Intents {
  text: string
  warranty: boolean
  fault: boolean
  repeated: boolean
  complaint: boolean
  delivery: boolean
  repair: boolean
  orders: boolean
  returns: boolean
  care: boolean
  /** The customer wants help with an appliance but does not say what is wrong. */
  help: boolean
  errorCode: string | null
  families: string[]
  orderIds: string[]
  caseIds: string[]
  shipmentIds: string[]
}

interface Planned {
  name: ToolName
  args: Json
  key: string
}

interface Plan {
  calls: Planned[]
  /** Tools the rules wanted but that are not in the tool list. */
  missing: Set<ToolName>
  /** More than one appliance matches: ask which one. */
  ambiguous: Unit[] | null
  /** The appliance the request is about, once known. */
  unit: Unit | null
  /** The orders were read but no appliance matches the request. */
  noMatch: boolean
  /** Successful results of earlier runs the rules wanted again: the answer uses them instead of a new call. */
  reused: Done[]
}

// ---------------------------------------------------------------- keyword rules (pl + en)

const RX = {
  warranty: /warrant|guarantee|\bcovered\b|\bcover(?:s|ed)?\b|gwaranc|obejmuje|objęt/,
  fault:
    /\berror\b|błąd|błęd|\bblad|\bbled|\bfault|usterk|not work|doesn'?t work|won'?t|will not|nie działa|nie dziala|broken|zepsu|leak(?!guard)|ciek|switch\w* (?:itself )?off|wyłącza|overheat|very hot|nagrzewa|battery|akumulator|sensor|czujnik(?! zalania)|stopped|przestał|noise|hałas/,
  repeated: /\bagain\b|third time|second time|once more|keeps? (?:on )?\w+ing|znowu|ponownie|kolejny raz|trzeci raz|drugi raz|po raz (?:drugi|trzeci|kolejny)/,
  complaint:
    /complain|complaint|reklamac|skarg|nobody (?:called|contacted|got back)|no one (?:called|contacted)|nikt\b[^.?!]{0,20}(?:oddzwoni|odezwa|kontakt)|service cent|w (?:waszym )?serwisie|overdue|firm date|konkretn\w* termin|unacceptable|niedopuszczaln/,
  delivery:
    /where is (?:it|my)|deliver|shipment|parcel|tracking|\barriv|replacement part|spare part|dostaw|dostarcz|dotrze|dotarł|przesyłk|paczk|kurier|wysła|gdzie jest|część zamienn|czesc zamienn/,
  repair:
    /\b(?:book|arrange|schedule|organi[sz]e|request|send)\b[^.?!]{0,40}\b(?:repair|service|technician|engineer|visit)|\b(?:need|want|would like)\b[^.?!]{0,20}\brepair\b|\brepair (?:it|please)\b|\bticket\b|(?:umów|umówić|zorganiz\w*|zgłoś|zgłosić|załóż|założyć|proszę o)[^.?!]{0,40}(?:napraw|serwis|zgłoszeni)|(?:chcę|potrzebuję) napraw|zgłoszenie serwisowe/,
  orders: /\b(?:my|recent|past) (?:orders?|purchases)\b|order history|what (?:have|did) i (?:buy|bought|order)|(?:moj\w*|moich|ostatni\w*) (?:zamówie|zakup)|historia zamówień|co (?:kupił|zamówił)/,
  returns: /\brefund|money back|\breturn (?:it|my|this|the|an?)\b|zwrócić|zwrot|(?:odzyskać|oddać) (?:moje )?pieniądze/,
  care: /descal|\bclean|limescale|vinegar|citric|\bfilter|odkamien|kamie[nń]|czyści|wyczyść|umyć|\boct(?:u|em)\b|\bocet\b|kwas(?:ek|ku|kiem)|filtr/,
  errorCode: /(?:error|błąd|błędu|kod|code|shows|pokazuje|wyświetla)\s+(?:code\s+|kod\s+)?([A-Z]{1,2}\d{1,2})\b/i,
  /** A bare code, the answer to "which code does the display show?". */
  bareCode: /^\s*([A-Z]{1,2}\d{1,2})\s*\.?\s*$/im,
}

/** Product family (prefix of the product ID) by keyword. */
const FAMILIES: [string, RegExp][] = [
  ['PRD-COFFEE-', /coffee|espresso|barista|ekspres|\bkaw[aęy]\b/],
  ['PRD-VAC-', /vacuum|hoover|odkurzacz|aeroclean|roboclean|canistermax|robot\w* sprząt/],
  ['PRD-AIR-', /purifier|oczyszczacz|pureair|breezepure/],
  ['PRD-KITCHEN-', /\boven\b|piekarnik|fryer|frytkownic|aircrisp|mixer|chefmix|blender|quickblend|toaster|toster|toastline|\bhob\b|płyt\w* indukcyjn|inductacook|steamchef/],
  ['PRD-SMART-', /home hub|\bhub\b|smart ?plug|gniazdk|thermostat|termostat|climasense|leakguard|czujnik zalania|leak sensor/],
]

function analyze(text: string): Intents {
  const t = text.toLowerCase()
  const code = (RX.errorCode.exec(text) ?? RX.bareCode.exec(text))?.[1]?.toUpperCase() ?? null
  const intents: Intents = {
    text,
    warranty: RX.warranty.test(t),
    fault: RX.fault.test(t) || code !== null,
    repeated: RX.repeated.test(t),
    complaint: RX.complaint.test(t),
    delivery: RX.delivery.test(t),
    repair: RX.repair.test(t),
    orders: RX.orders.test(t),
    returns: RX.returns.test(t),
    care: RX.care.test(t),
    help: false,
    errorCode: code,
    families: FAMILIES.filter(([, rx]) => rx.test(t)).map(([prefix]) => prefix),
    orderIds: unique(text.toUpperCase().match(/\bORD-\d{4}-\d{4}\b/g)),
    caseIds: unique(text.toUpperCase().match(/\bCASE-\d{4}-\d{3}\b/g)),
    shipmentIds: unique(text.toUpperCase().match(/\bSHIP-\d{4}-\d{3}\b/g)),
  }
  const { warranty, fault, repeated, complaint, delivery, repair, orders, returns, care } = intents
  const understood = warranty || fault || repeated || complaint || delivery || repair || orders || returns || care
  intents.help = !understood && intents.families.length > 0 && !intents.orderIds.length && !intents.caseIds.length
  return intents
}

function unique(xs: string[] | null): string[] {
  return [...new Set(xs ?? [])]
}

// ---------------------------------------------------------------- transcript

function callKey(name: string, args: Json): string {
  const sorted = Object.keys(args)
    .sort()
    .map((k) => [k, typeof args[k] === 'string' ? (args[k] as string).trim() : args[k]])
  return `${name}:${JSON.stringify(sorted)}`
}

function asObject(v: unknown): Json | null {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Json) : null
}

function str(v: unknown): string | null {
  return typeof v === 'string' && v ? v : null
}

function lastUserIndex(messages: AgentMessage[]): number {
  for (let i = messages.length - 1; i >= 0; i--) if (messages[i]!.role === 'user') return i
  return -1
}

/** Pairs every tool message with the call it answers and parses its JSON content. */
function readResults(messages: AgentMessage[]): Done[] {
  const lastUser = lastUserIndex(messages)
  const calls = new Map<string, { name: string; args: Json }>()
  const out: Done[] = []
  messages.forEach((m, i) => {
    if (m.role === 'assistant') for (const c of m.toolCalls ?? []) calls.set(c.id, { name: c.name, args: c.arguments ?? {} })
    if (m.role !== 'tool') return
    const call = calls.get(m.toolCallId) ?? { name: m.name, args: {} }
    let parsed: unknown = null
    try {
      parsed = JSON.parse(m.content)
    } catch {
      parsed = null
    }
    const err = asObject(asObject(parsed)?.error)
    const error = err && typeof err.code === 'string' ? { code: err.code, message: typeof err.message === 'string' ? err.message : '' } : null
    out.push({ name: call.name, args: call.args, key: callKey(call.name, call.args), ok: !error, data: error ? null : parsed, error, inRun: i > lastUser })
  })
  return out
}

/**
 * The request the agent works on: the customer's latest message, joined with
 * the message before it when the agent's last answer was a question (the
 * customer is answering a clarifying question).
 */
function requestText(messages: AgentMessage[]): string {
  const i = lastUserIndex(messages)
  if (i < 0) return ''
  const latest = (messages[i] as { content: string }).content
  const prev = messages[i - 1]
  if (prev?.role === 'assistant' && !prev.toolCalls?.length && /\?\s*$/.test(prev.content.trim())) {
    for (let j = i - 2; j >= 0; j--) {
      const m = messages[j]!
      if (m.role === 'user') return `${m.content}\n${latest}`
    }
  }
  return latest
}

/** Appliances (items with a serial number) the customer owns, from a get_customer_orders result. */
function unitsFromOrders(data: unknown): Unit[] {
  const d = asObject(data)
  const units: Unit[] = []
  for (const o of Array.isArray(d?.orders) ? d.orders : []) {
    const order = asObject(o)
    for (const it of Array.isArray(order?.items) ? order.items : []) {
      const item = asObject(it)
      const serial = str(item?.serial_number)
      const productId = str(item?.product_id)
      // A note marks a unit handed over to another owner.
      if (!serial || !productId || item?.note) continue
      units.push({ serial, productId, model: str(item?.model), orderId: str(order?.order_id), date: str(order?.date) })
    }
  }
  for (const u of Array.isArray(d?.transferred_units) ? d.transferred_units : []) {
    const item = asObject(u)
    const serial = str(item?.serial_number)
    const productId = str(item?.product_id)
    if (serial && productId) units.push({ serial, productId, model: str(item?.model), orderId: null, date: str(item?.transferred_on) })
  }
  return units
}

function modelKey(model: string): string {
  return model.toLowerCase().replace(/^northstar\s+/, '')
}

/** One unit, several (ask), or none. Model names win over product families. */
function pickUnit(intents: Intents, units: Unit[]): { unit: Unit | null; ambiguous: Unit[] | null } {
  const t = intents.text.toLowerCase()
  const byModel = units.filter((u) => u.model && t.includes(modelKey(u.model)))
  const candidates = byModel.length
    ? byModel
    : intents.families.length
      ? units.filter((u) => intents.families.some((f) => u.productId.startsWith(f)))
      : units
  if (candidates.length === 1) return { unit: candidates[0]!, ambiguous: null }
  if (candidates.length > 1) return { unit: null, ambiguous: candidates }
  return { unit: null, ambiguous: null }
}

// ---------------------------------------------------------------- planning

function plan(lang: Lang, intents: Intents, done: Done[], customerId: string, available: Set<string>): Plan {
  const result: Plan = { calls: [], missing: new Set(), ambiguous: null, unit: null, noMatch: false, reused: [] }
  const doneKeys = new Set(done.map((d) => d.key))
  // Calls the Worker rejected come back with `arguments: {}`, so their key never matches a
  // planned call: a tool that got such an error in this run is not requested again.
  const rejectedNames = new Set(done.filter((d) => d.inRun && !d.ok && !Object.keys(d.args).length).map((d) => d.name))
  const find = (name: ToolName, args: Json) => {
    const key = callKey(name, args)
    for (let i = done.length - 1; i >= 0; i--) if (done[i]!.key === key) return done[i]!
    return null
  }
  const add = (name: ToolName, args: Json): void => {
    const key = callKey(name, args)
    if (doneKeys.has(key)) {
      const prev = find(name, args)
      if (prev && prev.ok && !prev.inRun && !result.reused.includes(prev)) result.reused.push(prev)
      return
    }
    if (rejectedNames.has(name) || result.calls.some((c) => c.key === key)) return
    if (!available.has(name)) {
      result.missing.add(name)
      return
    }
    if (result.calls.length < MAX_CALLS_PER_TURN) result.calls.push({ name, args, key })
  }
  const me = { customer_id: customerId }

  // 1. Records the customer named explicitly.
  for (const id of intents.orderIds) add('get_shipments', { order_id: id })
  for (const id of intents.caseIds) add('get_service_case', { case_id: id })
  for (const id of intents.shipmentIds) add('track_shipment', { shipment_id: id })

  // 2. Delivery questions: find the shipment, then track the one still on its way.
  if (intents.delivery && !intents.orderIds.length && !intents.shipmentIds.length) {
    const r = find('get_shipments', me)
    if (!r) add('get_shipments', me)
    else if (r.ok) {
      const rows = (asObject(r.data)?.shipments as unknown[] | undefined) ?? []
      const list = rows.map(asObject).filter((s): s is Json => !!s && !!str(s.shipment_id))
      const pick = list.find((s) => s.status !== 'delivered' && s.status !== 'returned') ?? list[0]
      if (pick) add('track_shipment', { shipment_id: pick.shipment_id as string })
    }
  }

  // 3. Questions about one appliance: orders first, then warranty and knowledge.
  const named = intents.orderIds.length > 0 || intents.caseIds.length > 0
  const needsUnit =
    !named &&
    (intents.warranty || intents.repair || intents.repeated || intents.help || (intents.fault && intents.families.length > 0 && !intents.complaint))
  let knowledgeWithModel = false
  if (needsUnit) {
    const r = find('get_customer_orders', me)
    if (!r) add('get_customer_orders', me)
    else if (r.ok) {
      const { unit, ambiguous } = pickUnit(intents, unitsFromOrders(r.data))
      if (ambiguous) return { ...result, calls: [], ambiguous }
      result.unit = unit
      result.noMatch = !unit
      if (unit) {
        if (intents.warranty || intents.fault || intents.repair || intents.repeated) {
          add('check_warranty', { customer_id: customerId, serial_number: unit.serial })
        }
        if (intents.fault && !intents.repeated) {
          knowledgeWithModel = true
          add('search_service_knowledge', knowledgeArgs(intents, unit.model))
        }
      }
    }
  }
  const unitPending = needsUnit && !result.unit && !result.noMatch && available.has('get_customer_orders') && !find('get_customer_orders', me)?.error
  if (intents.fault && !intents.repeated && !knowledgeWithModel && !unitPending) {
    add('search_service_knowledge', knowledgeArgs(intents, null))
  }

  // Questions about the orders themselves, returns and care.
  if (intents.orders) add('get_customer_orders', me)
  if (intents.returns) add('search_service_knowledge', { query: RETURNS_QUERY[lang] })
  else if (intents.care && !intents.fault) add('search_service_knowledge', { query: HOUSEHOLD_ACID.test(intents.text) ? ACID_QUERY[lang] : knowledgeArgs(intents, null).query })

  // 4. Complaints and repeated faults: the CRM history, then the case it points to.
  if (intents.complaint || intents.repeated) {
    const r = find('get_crm_history', me)
    if (!r) add('get_crm_history', me)
    else if (r.ok) {
      const rows = ((asObject(r.data)?.interactions as unknown[] | undefined) ?? []).map(asObject).filter((x): x is Json => !!x)
      const withCase = rows.filter((x) => str(x.case_id))
      const pick = withCase.find((x) => x.type === 'complaint') ?? withCase[0]
      if (pick && !intents.caseIds.length) add('get_service_case', { case_id: pick.case_id as string })
    }
  }

  // 5. A ticket, alone in its turn, once everything else is known and the warranty was checked.
  const ticketTried = done.some((d) => d.inRun && d.name === 'create_service_ticket')
  if ((intents.repair || intents.repeated) && result.unit && !result.calls.length && !ticketTried) {
    const warrantyKnown =
      !!find('check_warranty', { customer_id: customerId, serial_number: result.unit.serial }) || !available.has('check_warranty')
    if (warrantyKnown) {
      add('create_service_ticket', {
        customer_id: customerId,
        product_id: result.unit.productId,
        issue_description: intents.text.replace(/\s+/g, ' ').trim().slice(0, 500),
        priority: intents.repeated ? 'high' : 'normal',
      })
    }
  }

  return result
}

/** The word-matching demo search needs the words of the documents, not those of the customer. */
const RETURNS_QUERY = { en: 'returns refund right of withdrawal online orders', pl: 'zwrot towaru zwrot pieniędzy prawo odstąpienia od umowy' }
const HOUSEHOLD_ACID = /vinegar|citric|\boct(?:u|em)\b|\bocet\b|kwas(?:ek|ku|kiem)/i
const ACID_QUERY = { en: 'descaling vinegar citric acid seals descaler', pl: 'odkamienianie octu kwasku cytrynowego uszczelki odkamieniacz' }

function knowledgeArgs(intents: Intents, model: string | null): Json {
  return {
    query: intents.text.replace(/\s+/g, ' ').trim().slice(0, 300),
    ...(model ? { product_model: model } : {}),
    ...(intents.errorCode ? { error_code: intents.errorCode } : {}),
  }
}

// ---------------------------------------------------------------- the final answer

const T = {
  en: {
    intro: 'I am the offline demo model of Service Agent Lab: this answer is put together by fixed rules from the tool results.',
    unit: (u: Unit) =>
      `Your orders show the ${u.model ?? u.productId} with serial number ${u.serial}${u.orderId ? ` (order ${u.orderId}${u.date ? ` of ${u.date}` : ''})` : ''}.`,
    clarify: (list: string) => `I can see more than one matching appliance on your account: ${list}. Which one do you mean?`,
    noMatch: 'I could not find an appliance in your orders that matches your request.',
    noOrders: 'Your account has no orders I could use.',
    warranty: {
      active: (id: string, end: string, days: number) => `Warranty ${id} is active until ${end} (${days} days left). Until then the repair of a defect is free, unless the inspection finds damage the warranty excludes.`,
      expired: (id: string, end: string) => `Warranty ${id} expired on ${end}, so a repair would be paid.`,
      void: (id: string, reason: string) => `Warranty ${id} is void: ${reason}`,
    },
    soon: 'The warranty ends soon, so please contact service before that date.',
    kb: (title: string, text: string) => `From "${title}": ${text}`,
    steps: (title: string, list: string) => `What to do (from "${title}"):\n${list}`,
    ownSteps: (code: string | null) => `You can do these steps yourself. If ${code ? `error ${code}` : 'the problem'} comes back afterwards, the appliance needs a repair by our service.`,
    askFault: 'Which error code does the display show, or what exactly goes wrong?',
    orders: (list: string) => `Your orders:\n${list}`,
    returnsHelp: 'I cannot register a return or a refund myself. Please contact our customer service team and give your order number.',
    superseded: (title: string) => `I did not rely on "${title}" because a newer document replaced it.`,
    kbTitle: (title: string) => `The service document "${title}" matches your question.`,
    kbEmpty: 'The service knowledge base had no matching passage.',
    shipments: (n: number) => (n ? `I found ${n} shipment${n === 1 ? '' : 's'} on your account.` : 'I found no shipments for your account.'),
    shipmentRow: (s: Json) =>
      `Shipment ${s.shipment_id} (${s.contents ?? s.type}) is ${statusText('en', s.status)}${s.delivered_date ? `, delivered on ${s.delivered_date}` : s.estimated_delivery ? `, estimated delivery ${s.estimated_delivery}` : ''}.`,
    lastEvent: (at: string, where: string, what: string) => `Last tracking event: ${at}, ${where}: ${what}`,
    crm: (n: number, date: string | null) => (n ? `Your service history has ${n} contact${n === 1 ? '' : 's'}, the latest on ${date}.` : 'Your service history is empty.'),
    earlier: (ids: string) => `Earlier service cases for this problem: ${ids}.`,
    case: (c: Json) =>
      `Service case ${c.case_id} (${c.model ?? c.product_id}) is ${statusText('en', c.status)}${c.promised_date ? `; the promised date was ${c.promised_date}` : ''}.`,
    overdue: 'That date has passed, and I am sorry for the delay. I cannot promise a new date.',
    notPassedOn: (id: string) => `I have not passed your complaint on to anyone either, because I have no tool for that. Please contact our customer service team and give the case number ${id}.`,
    ticket: (id: string, prio: string) => `Service ticket ${id} was created with ${prio} priority. Our service team will contact you about it.`,
    ticketRejected: 'You did not approve the service ticket, so nothing was created.',
    escalate: 'The same fault keeps coming back, so a specialist should look at it. I have not passed the case on to anyone: please contact our customer service team and give the numbers of the earlier cases.',
    notSeen: (what: string) => `I do not see ${what} on your account. Please check the number or contact our customer service team.`,
    notReady: 'The service knowledge base is not ready (it has not been indexed for this language and model yet), so I could not search the service documents.',
    duplicate: 'A repeated check was blocked, so I used the results I already had.',
    failed: (what: string) => `I could not check ${what} just now, because the company system did not give an answer.`,
    ticketFailed: 'The service ticket was not created, because the company system did not accept it.',
    limit: 'I reached the limit of this request before finishing all checks, so this answer may be incomplete.',
    nothing: 'This demo understands only some questions: about a fault with an error code, the warranty, a delivery, your orders, a return, a complaint or a repair. For example: "How long is my Barista Pro 500 under warranty?"',
    human: 'You can also contact our customer service team.',
    record: { get_shipments: 'such an order', get_service_case: 'such a service case', track_shipment: 'such a shipment', check_warranty: 'such an appliance', other: 'such a record' },
    info: {
      get_customer_profile: 'your customer details', get_customer_orders: 'your orders', get_product_details: 'the product details', check_warranty: 'the warranty', get_shipments: 'your shipments',
      track_shipment: 'the shipment tracking', get_crm_history: 'your contact history', get_service_case: 'the service case', search_service_knowledge: 'the service documents', create_service_ticket: 'the service ticket',
    },
    missing: {
      get_customer_profile: 'I have no access to your customer details.',
      get_customer_orders: 'I have no access to your orders, so I do not know which appliance you have.',
      get_product_details: 'I have no access to the product details.',
      check_warranty: 'I have no access to warranty information, so I do not know whether the repair would be free.',
      get_shipments: 'I have no access to shipment information, so I do not know where your parcel is.',
      track_shipment: 'I have no access to shipment tracking, so I do not know where your parcel is now.',
      get_crm_history: 'I have no access to your contact history, so I do not know what was agreed earlier.',
      get_service_case: 'I have no access to the service cases, so I do not know how far the repair is.',
      search_service_knowledge: 'I have no access to the service documents, so I cannot give you checked steps.',
      create_service_ticket: 'I cannot create a service ticket. To arrange the repair, please contact our customer service team.',
    } as Record<ToolName, string>,
  },
  pl: {
    intro: 'Jestem demonstracyjnym modelem offline Service Agent Lab: tę odpowiedź składają stałe reguły z wyników narzędzi.',
    unit: (u: Unit) =>
      `W Twoich zamówieniach jest ${u.model ?? u.productId} o numerze seryjnym ${u.serial}${u.orderId ? ` (zamówienie ${u.orderId}${u.date ? ` z ${u.date}` : ''})` : ''}.`,
    clarify: (list: string) => `Na Twoim koncie widzę więcej niż jedno pasujące urządzenie: ${list}. O które chodzi?`,
    noMatch: 'W Twoich zamówieniach nie znalazłem urządzenia, którego dotyczy pytanie.',
    noOrders: 'Na Twoim koncie nie ma zamówień, z których mógłbym skorzystać.',
    warranty: {
      active: (id: string, end: string, days: number) => `Gwarancja ${id} jest ważna do ${end} (zostało ${days} dni). Do tego czasu naprawa wady jest bezpłatna, chyba że oględziny wykażą uszkodzenie wyłączone z gwarancji.`,
      expired: (id: string, end: string) => `Gwarancja ${id} wygasła ${end}, więc naprawa byłaby odpłatna.`,
      void: (id: string, reason: string) => `Gwarancja ${id} jest nieważna: ${reason}`,
    },
    soon: 'Gwarancja niedługo się kończy, więc warto zgłosić się do serwisu przed tą datą.',
    kb: (title: string, text: string) => `Według dokumentu „${title}”: ${text}`,
    steps: (title: string, list: string) => `Co zrobić (według dokumentu „${title}”):\n${list}`,
    ownSteps: (code: string | null) => `Te kroki wykonujesz samodzielnie. Jeśli ${code ? `błąd ${code}` : 'problem'} potem wróci, potrzebna będzie naprawa w serwisie.`,
    askFault: 'Jaki kod błędu pokazuje wyświetlacz albo co dokładnie się dzieje?',
    orders: (list: string) => `Twoje zamówienia:\n${list}`,
    returnsHelp: 'Sam nie mogę zarejestrować zwrotu towaru ani pieniędzy. Skontaktuj się z zespołem obsługi klienta i podaj numer zamówienia.',
    superseded: (title: string) => `Nie opieram się na dokumencie „${title}”, bo zastąpił go nowszy.`,
    kbTitle: (title: string) => `Pasuje do tego dokument serwisowy „${title}”.`,
    kbEmpty: 'W bazie wiedzy serwisowej nie znalazłem pasującego fragmentu.',
    shipments: (n: number) => (n ? `Na Twoim koncie znalazłem przesyłki: ${n}.` : 'Na Twoim koncie nie znalazłem żadnych przesyłek.'),
    shipmentRow: (s: Json) =>
      `Przesyłka ${s.shipment_id} (${s.contents ?? s.type}) jest ${statusText('pl', s.status)}${s.delivered_date ? `, doręczona ${s.delivered_date}` : s.estimated_delivery ? `, przewidywana dostawa ${s.estimated_delivery}` : ''}.`,
    lastEvent: (at: string, where: string, what: string) => `Ostatnie zdarzenie: ${at}, ${where}: ${what}`,
    crm: (n: number, date: string | null) => (n ? `W historii obsługi masz kontakty: ${n}, ostatni ${date}.` : 'Historia obsługi jest pusta.'),
    earlier: (ids: string) => `Wcześniejsze sprawy serwisowe z tym problemem: ${ids}.`,
    case: (c: Json) =>
      `Sprawa serwisowa ${c.case_id} (${c.model ?? c.product_id}) ma status: ${statusText('pl', c.status)}${c.promised_date ? `; obiecany termin to ${c.promised_date}` : ''}.`,
    overdue: 'Ten termin minął i bardzo przepraszam za opóźnienie. Nie mogę obiecać nowej daty.',
    notPassedOn: (id: string) => `Reklamacji też jeszcze nikomu nie przekazałem, bo nie mam do tego narzędzia. Skontaktuj się z zespołem obsługi klienta i podaj numer sprawy ${id}.`,
    ticket: (id: string, prio: string) => `Zgłoszenie serwisowe ${id} zostało utworzone z priorytetem ${prio}. Zespół serwisu skontaktuje się z Tobą w tej sprawie.`,
    ticketRejected: 'Zgłoszenie serwisowe nie zostało zatwierdzone, więc nic nie zostało utworzone.',
    escalate: 'Ta sama usterka wraca, więc powinien się nią zająć specjalista. Nikomu jeszcze nie przekazałem tej sprawy: skontaktuj się z zespołem obsługi klienta i podaj numery wcześniejszych spraw.',
    notSeen: (what: string) => `Nie widzę ${what} na Twoim koncie. Sprawdź numer albo skontaktuj się z zespołem obsługi klienta.`,
    notReady: 'Baza wiedzy serwisowej nie jest gotowa (nie została jeszcze zindeksowana dla tego języka i modelu), więc nie mogłem przeszukać dokumentów serwisowych.',
    duplicate: 'Powtórzone sprawdzenie zostało zablokowane, więc korzystam z wyników, które już mam.',
    failed: (what: string) => `Nie udało mi się teraz sprawdzić ${what}, bo system firmy nie dał odpowiedzi.`,
    ticketFailed: 'Zgłoszenie serwisowe nie powstało, bo system firmy go nie przyjął.',
    limit: 'Osiągnąłem limit tego zapytania, zanim sprawdziłem wszystko, więc odpowiedź może być niepełna.',
    nothing: 'To demo rozumie tylko niektóre pytania: o usterkę z kodem błędu, gwarancję, przesyłkę, Twoje zamówienia, zwrot, reklamację i naprawę. Przykład: „Do kiedy mam gwarancję na ekspres Barista Pro 500?”.',
    human: 'Możesz też skontaktować się z zespołem obsługi klienta.',
    record: { get_shipments: 'takiego zamówienia', get_service_case: 'takiej sprawy serwisowej', track_shipment: 'takiej przesyłki', check_warranty: 'takiego urządzenia', other: 'takiego rekordu' },
    info: {
      get_customer_profile: 'Twoich danych', get_customer_orders: 'Twoich zamówień', get_product_details: 'danych produktu', check_warranty: 'gwarancji', get_shipments: 'Twoich przesyłek',
      track_shipment: 'drogi przesyłki', get_crm_history: 'historii kontaktów', get_service_case: 'sprawy serwisowej', search_service_knowledge: 'dokumentów serwisowych', create_service_ticket: 'zgłoszenia serwisowego',
    },
    missing: {
      get_customer_profile: 'Nie mam dostępu do Twoich danych klienta.',
      get_customer_orders: 'Nie mam dostępu do Twoich zamówień, więc nie wiem, które urządzenie masz.',
      get_product_details: 'Nie mam dostępu do danych produktu.',
      check_warranty: 'Nie mam dostępu do informacji o gwarancji, więc nie wiem, czy naprawa będzie bezpłatna.',
      get_shipments: 'Nie mam dostępu do informacji o przesyłkach, więc nie wiem, gdzie jest Twoja paczka.',
      track_shipment: 'Nie mam dostępu do śledzenia przesyłek, więc nie wiem, gdzie teraz jest Twoja paczka.',
      get_crm_history: 'Nie mam dostępu do historii kontaktów, więc nie wiem, co ustalono wcześniej.',
      get_service_case: 'Nie mam dostępu do spraw serwisowych, więc nie wiem, na jakim etapie jest naprawa.',
      search_service_knowledge: 'Nie mam dostępu do dokumentów serwisowych, więc nie podam sprawdzonych kroków.',
      create_service_ticket: 'Nie mogę utworzyć zgłoszenia serwisowego. Aby umówić naprawę, skontaktuj się z zespołem obsługi klienta.',
    } as Record<ToolName, string>,
  },
}

const STATUS: Record<string, { en: string; pl: string }> = {
  delivered: { en: 'delivered', pl: 'doręczona' },
  in_transit: { en: 'in transit', pl: 'w drodze' },
  delayed: { en: 'delayed', pl: 'opóźniona' },
  awaiting_pickup: { en: 'waiting for pickup', pl: 'do odbioru' },
  returned: { en: 'returned', pl: 'zwrócona' },
  open: { en: 'open', pl: 'otwarta' },
  waiting_for_part: { en: 'waiting for a part', pl: 'czeka na część' },
  in_repair: { en: 'in repair', pl: 'w naprawie' },
  resolved: { en: 'resolved', pl: 'zamknięta' },
  escalated: { en: 'escalated', pl: 'przekazana wyżej' },
}
const PRIORITY: Record<string, string> = { low: 'niskim', normal: 'normalnym', high: 'wysokim', urgent: 'pilnym' }

function statusText(lang: Lang, s: unknown): string {
  return typeof s === 'string' ? (STATUS[s]?.[lang] ?? s) : '?'
}

/** Model-specific documents and service bulletins beat general documents of the same search. */
const PREFERRED_AUTHORITY = new Set(['model_specific', 'service_bulletin'])

// Intended: a current model-specific or bulletin hit wins over a higher-ranked current general document.
/** The hit to quote: never a superseded one; a model-specific or bulletin hit first, else the best-ranked current hit. */
function topCurrentHit(hits: Json[]): Json | null {
  const current = hits.filter((h) => h.status !== 'superseded')
  return current.find((h) => PREFERRED_AUTHORITY.has(String(h.authority))) ?? current[0] ?? null
}

/** The hits that fit the product family the customer names: the word search also finds documents of other products. */
function fittingHits(hits: Json[], families: string[]): Json[] {
  const rx = FAMILIES.filter(([prefix]) => families.includes(prefix)).map(([, r]) => r)
  return hits.filter((h) => {
    const models = Array.isArray(h.appliesTo) ? h.appliesTo.map((m) => String(m).toLowerCase()) : []
    if (!rx.length || (models.length && !models.some((m) => rx.some((r) => r.test(m))))) return !rx.length
    // A passage of a document for many products can still be about another one.
    const text = String(h.text ?? '').toLowerCase()
    return rx.some((r) => r.test(text)) || !FAMILIES.some(([, r]) => r.test(text))
  })
}

/** Longest quote; a first sentence longer than this is not quoted (it would have to be cut). */
const MAX_QUOTE_CHARS = 360

/**
 * Splits plain text into sentences, only where a sentence really ends: after
 * `.`, `!` or `?` (and closing quotes or brackets) followed by whitespace and a
 * word that does not start with a lowercase letter or a digit. A dot after a
 * short lowercase token (np., ok., e.g., itp.) is an abbreviation, not an end.
 * Dots inside numbers, versions and dates (3.5, v2.1, 14.11.2026) are never
 * followed by whitespace, so they never split. The trailing text without an
 * end mark is returned separately as `rest`.
 */
function splitSentences(text: string): { sentences: string[]; rest: string } {
  const sentences: string[] = []
  const boundary = /[.!?]["'”’)\]]*(?=\s+(\S))/g
  let from = 0
  let m: RegExpExecArray | null
  while ((m = boundary.exec(text))) {
    const end = m.index + m[0].length
    const next = text.slice(end).trimStart()
    if (/^[\p{Ll}\d]/u.test(next)) continue
    if (text[m.index] === '.' && /(?:^|[\s(„"])[\p{Ll}]{1,3}(?:\.[\p{Ll}]{1,3})*$/u.test(text.slice(from, m.index))) continue
    sentences.push(text.slice(from, end).trim())
    from = end
  }
  const tail = text.slice(from).trim()
  if (/[.!?]["'”’)\]]*$/.test(tail)) return { sentences: [...sentences, tail], rest: '' }
  return { sentences, rest: tail }
}

/**
 * The whole sentences of a knowledge chunk, as plain text: markdown headings are
 * dropped, list markers and emphasis removed, and a list item without an end mark
 * becomes its own sentence. A chunk can start or end in the middle of a sentence
 * (chunk boundaries and overlap); such fragments are left out.
 */
function wholeSentences(markdown: string): string[] {
  const lines = markdown
    .split('\n')
    .filter((l) => !/^\s*#/.test(l))
    .map((l) => {
      const item = /^\s*(?:[-*+]|\d+[.)])\s+/.test(l)
      const plain = l
        .replace(/^\s*(?:[-*+]|\d+[.)])\s+/, '')
        .replace(/(\*\*|__|\*|`)/g, '')
        .replace(/\s+/g, ' ')
        .trim()
      // A list item is complete in itself; a paragraph line without an end mark may be cut off.
      return item && plain && !/[.!?:;,]$/.test(plain) ? `${plain}.` : plain
    })
    .filter(Boolean)
  const { sentences } = splitSentences(lines.join(' '))
  // A first "sentence" that starts in lowercase is the end of a sentence cut off by the chunk boundary.
  return sentences.filter((x, i) => i > 0 || /^[\p{Lu}\d„"'(]/u.test(x))
}

/** One or two whole sentences of a chunk, starting with the first one that matches `about` (else the first). '' when there is none. */
export function quoteSentences(markdown: string, about?: RegExp): string {
  const all = wholeSentences(markdown)
  const whole = all.slice(Math.max(0, about ? all.findIndex((x) => about.test(x)) : 0))
  if (!whole.length || whole[0]!.length > MAX_QUOTE_CHARS) return ''
  const two = whole.slice(0, 2).join(' ')
  return two.length <= MAX_QUOTE_CHARS ? two : whole[0]!
}

const SAFETY_SECTION = /safety|bezpiecze/i
const STEP_SECTION = /^(?:step|krok) \d|procedure for customers|procedura dla klient/i
const MAX_STEPS = 8

/** The steps of the document the hit belongs to: how to make the appliance safe, then the customer's steps in order. */
function guideSteps(hits: Json[], top: Json | null): string[] {
  const position = (h: Json) => Number(/#(\d+)$/.exec(String(h.chunkId))?.[1] ?? 0)
  const chunks = hits.filter((h) => top && h.docTitle === top.docTitle).sort((a, b) => position(a) - position(b))
  // A long section is cut into several chunks: read it as one.
  const sections = new Map<string, string[]>()
  for (const c of chunks) sections.set(String(c.section), [...(sections.get(String(c.section)) ?? []), String(c.text ?? '')])
  const steps: string[] = []
  for (const [name, texts] of sections) {
    if (!SAFETY_SECTION.test(name) && !STEP_SECTION.test(name)) continue
    // An item cut off at a chunk boundary is repeated whole in the next chunk: the longest text of a number wins.
    const items = new Map<number, string>()
    for (const line of texts.join('\n').split('\n')) {
      const m = /^\s*(\d+)\.\s+(.*\S)\s*$/.exec(line)
      if (m && m[2]!.length > (items.get(Number(m[1])) ?? '').length) items.set(Number(m[1]), m[2]!)
    }
    if (items.size) steps.push(...items.values())
    else steps.push(wholeSentences(texts[0]!).slice(0, 2).join(' '))
  }
  const found = steps.filter(Boolean).slice(0, MAX_STEPS)
  return found.length > 1 ? found : []
}

function errorLine(lang: Lang, d: Done): string {
  const t = T[lang]
  const name = d.name as ToolName
  switch (d.error?.code) {
    // The same words for both: a different answer would tell which numbers exist.
    case 'forbidden':
    case 'not_found':
      return t.notSeen(t.record[name as keyof typeof t.record] ?? t.record.other)
    case 'tool_disabled':
    case 'unknown_tool':
      return t.missing[name] ?? t.limit
    case 'index_not_ready':
      return t.notReady
    case 'duplicate_call':
      return t.duplicate
    case 'rejected_by_user':
      return t.ticketRejected
    default:
      return name === 'create_service_ticket' ? t.ticketFailed : t.failed(t.info[name] ?? t.record.other)
  }
}

function answer(lang: Lang, intents: Intents, done: Done[], p: Plan, limitReached: boolean): string {
  const t = T[lang]
  const out: string[] = [t.intro]
  if (p.ambiguous) {
    const list = p.ambiguous
      .map((u) => `${u.model ?? u.productId} (${u.serial}${u.date ? `, ${u.date}` : ''})`)
      .join(lang === 'pl' ? ' oraz ' : ' and ')
    out.push(t.clarify(list))
    return out.join('\n\n')
  }
  if (p.unit) out.push(t.unit(p.unit))
  else if (p.noMatch) out.push(t.noMatch)

  const run = done.filter((d) => d.inRun)
  // Facts for this answer: earlier results the request needs again, then this run's results.
  const facts = [...p.reused, ...run]
  let useful = !!p.unit && !intents.help
  // With steps to give, the warranty follows them: it matters only if the steps do not help.
  const guide = facts
    .filter((d) => d.ok && d.name === 'search_service_knowledge' && (intents.fault || intents.errorCode))
    .map((d) => {
      const hits = (Array.isArray(d.data) ? d.data : []).map(asObject).filter((h): h is Json => !!h)
      return guideSteps(hits, topCurrentHit(hits))
    })
    .find((x) => x.length)
  const warranty: string[] = []
  for (const d of facts) {
    if (!d.ok) {
      out.push(errorLine(lang, d))
      continue
    }
    const data = asObject(d.data)
    switch (d.name) {
      case 'get_customer_orders':
        if (!unitsFromOrders(d.data).length && !(data?.orders as unknown[] | undefined)?.length) out.push(t.noOrders)
        else if (intents.orders) {
          useful = true
          out.push(t.orders(orderRows(data).join('\n')))
        }
        break
      case 'check_warranty': {
        if (!data) break
        useful = true
        const id = String(data.warranty_id)
        if (data.status === 'active') {
          warranty.push(t.warranty.active(id, String(data.end_date), Number(data.days_remaining)))
          if (Number(data.days_remaining) <= 30) warranty.push(t.soon)
        } else if (data.status === 'void') {
          warranty.push(t.warranty.void(id, String(asObject(data.exclusion)?.reason ?? '')))
        } else warranty.push(t.warranty.expired(id, String(data.end_date)))
        if (!guide) out.push(...warranty.splice(0))
        break
      }
      case 'search_service_knowledge': {
        const hits = (Array.isArray(d.data) ? d.data : []).map(asObject).filter((h): h is Json => !!h)
        const top = topCurrentHit(fittingHits(hits, intents.returns ? [] : intents.families))
        const quote = top ? quoteOf(top, hits, intents) : ''
        if (top && guide) {
          out.push(t.steps(String(top.docTitle), guide.map((x, i) => `${i + 1}. ${x}`).join('\n')))
          out.push(t.ownSteps(intents.errorCode))
        } else if (top && quote) out.push(t.kb(String(top.docTitle), quote))
        else if (top) out.push(t.kbTitle(String(top.docTitle)))
        else out.push(t.kbEmpty)
        for (const h of hits.filter((x) => x.status === 'superseded').slice(0, 1)) out.push(t.superseded(String(h.docTitle)))
        if (top && intents.returns) out.push(t.returnsHelp)
        useful = useful || !!top
        break
      }
      case 'get_shipments': {
        const rows = ((data?.shipments as unknown[] | undefined) ?? []).map(asObject).filter((x): x is Json => !!x)
        useful = true
        const tracked = facts.some((x) => x.ok && x.name === 'track_shipment')
        if (!tracked) {
          out.push(t.shipments(rows.length))
          for (const s of rows.slice(0, 3)) out.push(t.shipmentRow(s))
        }
        break
      }
      case 'track_shipment': {
        if (!data) break
        useful = true
        out.push(t.shipmentRow(data))
        const events = (data.events as unknown[] | undefined)?.map(asObject).filter((x): x is Json => !!x) ?? []
        const last = events[events.length - 1]
        if (last) out.push(t.lastEvent(String(last.at), String(last.location), String(last.description)))
        break
      }
      case 'get_crm_history': {
        const rows = ((data?.interactions as unknown[] | undefined) ?? []).map(asObject).filter((x): x is Json => !!x)
        useful = true
        out.push(t.crm(rows.length, str(rows[0]?.date)))
        if (intents.repeated) {
          const ids = unique(rows.filter((r) => r.type === 'service_request').map((r) => str(r.case_id)).filter((x): x is string => !!x))
          if (ids.length) out.push(t.earlier(ids.join(', ')))
        }
        break
      }
      case 'get_service_case': {
        if (!data) break
        useful = true
        out.push(t.case(data))
        if (data.promised_date_passed === true) out.push(`${t.overdue} ${t.notPassedOn(String(data.case_id))}`)
        break
      }
      case 'create_service_ticket': {
        if (!data) break
        useful = true
        const prio = String(data.priority)
        out.push(t.ticket(String(data.ticket_id), lang === 'pl' ? (PRIORITY[prio] ?? prio) : prio))
        break
      }
      default:
        useful = useful || !!d.data
    }
  }
  out.push(...warranty)
  if (intents.help && p.unit) out.push(t.askFault)
  const ticketDone = run.some((d) => d.name === 'create_service_ticket')
  if (intents.repeated && !ticketDone) out.push(t.escalate)
  for (const name of p.missing) out.push(t.missing[name])
  if (limitReached) out.push(t.limit)
  const failed = run.some((d) => !d.ok) || p.missing.size > 0
  if (!useful && !failed && !(intents.help && p.unit)) out.push(t.nothing)
  // Several lines already say whom to contact.
  else if (failed && !/customer service team|zespołem obsługi klienta/.test(out.join())) out.push(t.human)
  return [...new Set(out)].join('\n\n')
}

/** One line per order: number, date and what was in it. */
function orderRows(data: Json | null): string[] {
  const orders = (Array.isArray(data?.orders) ? data.orders : []).map(asObject).filter((o): o is Json => !!o)
  return orders.map((o) => {
    const models = (Array.isArray(o.items) ? o.items : []).map((i) => str(asObject(i)?.model)).filter(Boolean)
    return `- ${o.order_id} (${o.date}): ${models.join(', ')}`
  })
}

/** What to quote: for returns the first section of the policy found, for vinegar the sentence about it, else the start of the hit. */
function quoteOf(top: Json, hits: Json[], intents: Intents): string {
  if (intents.returns) {
    const policy = hits.filter((h) => h.docTitle === top.docTitle).sort((a, b) => String(a.chunkId).localeCompare(String(b.chunkId), 'en', { numeric: true }))
    return quoteSentences(String(policy[0]?.text ?? ''))
  }
  return quoteSentences(String(top.text ?? ''), HOUSEHOLD_ACID.test(intents.text) ? /vinegar|\boct|\bocet/i : undefined)
}

// ---------------------------------------------------------------- entry point

/**
 * One turn of the rule-based agent. `toolChoice: 'none'` means the Worker took
 * the tools away (run limit): the agent then answers with what it has and says
 * that the answer may be incomplete.
 */
export function mockAgentTurn(
  system: string,
  messages: AgentMessage[],
  tools: ToolDef[],
  opts: ChatOptions & { toolChoice: 'auto' | 'none' },
): ToolChatResult {
  const lang: Lang = opts.lang ?? (/^Jesteś/.test(system) ? 'pl' : 'en')
  // The customer ID is in the system prompt, as it is for a real model.
  const customerId = /\b(CUST-\d{4})\b/.exec(system)?.[1] ?? 'CUST-0000'
  const forced = opts.toolChoice === 'none'
  // A forced final turn sends no tools; a tool that was switched off is still missing, not cut off by the limit.
  const available = new Set<string>(forced ? (opts.enabledTools ?? TOOL_NAMES) : tools.map((t) => t.name))
  const intents = analyze(requestText(messages))
  const done = readResults(messages)
  const p = plan(lang, intents, done, customerId, available)

  const inputTokens = estimateTokens(system) + estimateTokens(JSON.stringify(messages)) + estimateTokens(JSON.stringify(tools))
  if (!forced && p.calls.length && !p.ambiguous) {
    const turn = messages.filter((m) => m.role === 'assistant').length + 1
    const toolCalls: UpstreamToolCall[] = p.calls.map((c, i) => ({ id: `mock_${turn}_${i + 1}`, name: c.name, rawArguments: JSON.stringify(c.args) }))
    return {
      text: '',
      toolCalls,
      finishReason: 'tool_calls',
      usage: { inputTokens, outputTokens: estimateTokens(JSON.stringify(toolCalls)) },
    }
  }
  const limitReached = forced && p.calls.length > 0
  const text = answer(lang, intents, done, p, limitReached)
  return { text, toolCalls: [], finishReason: 'stop', usage: { inputTokens, outputTokens: estimateTokens(text) } }
}
