/**
 * Tiny global store (useSyncExternalStore): session, language, preferences and
 * the agent state (customer, tools, conversation, runs, confirmation, knowledge
 * base index). Changes go through `state/actions.ts`, which also persists them.
 */
import { useSyncExternalStore } from 'react'
import type { AgentMessage, SessionInfo, UsageInfo, Lang, ValidatedToolCall } from '@shared/api-types'
import { TOOL_NAMES, type ToolName } from '@shared/tools'
import type { ChatItem, RunRecord } from '@/agent/types'
import { SCENARIOS } from '@/data/scenarios'

export interface Settings {
  lang: Lang
}

/** `mock`: the offline demo (a rule-based program); otherwise a real AI model. */
export type Provider = SessionInfo['capabilities']['provider']

export type MobileTab = 'systems' | 'workspace' | 'chat'

export interface KbIndexState {
  /** `checking`: reading the stored index; `indexing`: embedding chunks through the Worker. */
  status: 'idle' | 'checking' | 'indexing' | 'ready' | 'error'
  done: number
  total: number
  lang: Lang | null
  error: string | null
}

/** A tool call that waits for the user's decision (only `create_service_ticket`). */
export interface PendingConfirmation {
  runId: string
  call: ValidatedToolCall
}

/** The trace item shown in the details panel, e.g. `tool:<callId>` or `model:<step>`. */
export interface TraceSelection {
  runId: string
  itemId: string
}

export interface AppState {
  auth: { status: 'locked' | 'browsing' | 'active'; session: SessionInfo | null; notice: string | null }
  usage: UsageInfo | null
  /** Kind of model the server runs, asked before activation; null: not known (yet). */
  serverProvider: Provider | null
  settings: Settings
  ui: { mobileTab: MobileTab }
  /** False until the persisted conversation, runs and preferences are restored. */
  ready: boolean
  /** `unavailable`: this browser blocks IndexedDB (private window, blocked site data); the simulated systems cannot run. */
  storage: 'ok' | 'unavailable'
  /** The app was updated with new company records; this browser still has the old ones (see `refreshCompanyData`). */
  seedOutdated: boolean
  /** The lab is open in another tab of this browser. */
  otherTab: boolean
  activeCustomerId: string
  enabledTools: ToolName[]
  /** Changes on every new conversation (customer or language switch, "new conversation"). */
  conversationId: string
  conversation: ChatItem[]
  /** Model transcript of the conversation, sent (bounded) with the next message. */
  history: AgentMessage[]
  /** Chat model of the conversation; null until a session is active or when it is not known. */
  conversationModel: string | null
  /** Id of the run in progress. */
  currentRun: string | null
  /** The last runs, oldest first (the run in progress included). */
  runs: RunRecord[]
  pendingConfirmation: PendingConfirmation | null
  kbIndex: KbIndexState
  selectedTraceItem: TraceSelection | null
}

export const DEFAULT_CUSTOMER_ID = SCENARIOS[0]!.customerId
export const DEFAULT_TOOLS: readonly ToolName[] = TOOL_NAMES
export const INITIAL_KB_INDEX: KbIndexState = { status: 'idle', done: 0, total: 0, lang: null, error: null }

export function newConversationId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `conv-${Date.now()}`
}

export const DEFAULT_SETTINGS: Settings = {
  lang: 'pl',
}

/** Prefixed so that Service Agent Lab and RAG Lab never share state on one origin. */
export const PREFS_KEY = 'agent-lab-prefs-v1'
/** The language chosen on the labs index page ('pl' or 'en'), shared by the whole site: the default until this lab has its own choice. */
export const SITE_LANG_KEY = 'tech-labs-lang'

function isLang(v: unknown): v is Lang {
  return v === 'pl' || v === 'en'
}

/** The language chosen in this lab, or null when the learner never switched it here. */
function readOwnLang(): Lang | null {
  try {
    const raw = localStorage.getItem(PREFS_KEY)
    const lang = raw ? JSON.parse(raw)?.settings?.lang : null
    return isLang(lang) ? lang : null
  } catch {
    return null // storage blocked or unreadable
  }
}

function loadPrefs(): Settings {
  const own = readOwnLang()
  if (own) return { ...DEFAULT_SETTINGS, lang: own }
  try {
    const lang = localStorage.getItem(SITE_LANG_KEY)
    if (isLang(lang)) return { ...DEFAULT_SETTINGS, lang }
  } catch {
    /* storage blocked: use defaults */
  }
  return DEFAULT_SETTINGS
}

let state: AppState = {
  auth: { status: 'locked', session: null, notice: null },
  usage: null,
  serverProvider: null,
  settings: typeof window === 'undefined' ? DEFAULT_SETTINGS : loadPrefs(),
  ui: { mobileTab: 'chat' },
  ready: false,
  storage: 'ok',
  seedOutdated: false,
  otherTab: false,
  activeCustomerId: DEFAULT_CUSTOMER_ID,
  enabledTools: [...DEFAULT_TOOLS],
  conversationId: newConversationId(),
  conversation: [],
  history: [],
  conversationModel: null,
  currentRun: null,
  runs: [],
  pendingConfirmation: null,
  kbIndex: INITIAL_KB_INDEX,
  selectedTraceItem: null,
}

const listeners = new Set<() => void>()

export function getState(): AppState {
  return state
}

export function setState(update: Partial<AppState> | ((s: AppState) => Partial<AppState>)) {
  const patch = typeof update === 'function' ? update(state) : update
  const prev = state
  state = { ...state, ...patch }
  if (prev.settings !== state.settings) {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify({ settings: state.settings }))
      if (prev.settings.lang !== state.settings.lang) localStorage.setItem(SITE_LANG_KEY, state.settings.lang)
    } catch {
      /* ignore */
    }
  }
  listeners.forEach((l) => l())
}

export function setUi(patch: Partial<AppState['ui']>) {
  setState((s) => ({ ui: { ...s.ui, ...patch } }))
}
export function setSettings(patch: Partial<Settings>) {
  setState((s) => ({ settings: { ...s.settings, ...patch } }))
}

/**
 * A saved conversation decides the language while the lab has no choice of its own: a language
 * picked elsewhere on the site must not throw the conversation away. The site choice is kept.
 */
export function adoptConversationLang(lang: Lang): void {
  if (readOwnLang() || state.settings.lang === lang) return
  state = { ...state, settings: { ...state.settings, lang } }
  if (typeof document !== 'undefined') document.documentElement.lang = lang
  listeners.forEach((l) => l())
}

function subscribe(l: () => void) {
  listeners.add(l)
  return () => listeners.delete(l)
}

export function useStore<T>(selector: (s: AppState) => T): T {
  return useSyncExternalStore(subscribe, () => selector(state), () => selector(state))
}

/** The active provider: from the session, before activation from the server's public health check; null when not known. */
export function useProvider(): Provider | null {
  return useStore((s) => s.auth.session?.capabilities.provider ?? s.serverProvider)
}
