/**
 * Notices other open tabs of the lab. All tabs of a browser share one IndexedDB
 * database, and the last write wins for the conversation and the preferences, so
 * the learner should know when the lab is open twice.
 */
const CHANNEL = 'agent-lab-tabs'

interface TabMessage {
  type: 'hello' | 'here' | 'bye'
  id: string
}

/**
 * Reports whether another tab is open, now and on every change. Returns the
 * functions the page calls when it goes away (`leave`) and comes back from the
 * back/forward cache (`enter`). Without BroadcastChannel nothing is reported.
 */
export function watchTabs(onChange: (others: boolean) => void): { enter: () => void; leave: () => void; close: () => void } {
  if (typeof BroadcastChannel === 'undefined') return { enter: () => undefined, leave: () => undefined, close: () => undefined }
  const id = crypto.randomUUID()
  const others = new Set<string>()
  const channel = new BroadcastChannel(CHANNEL)
  const post = (type: TabMessage['type']) => channel.postMessage({ type, id } satisfies TabMessage)
  channel.onmessage = (e: MessageEvent<TabMessage>) => {
    const before = others.size > 0
    if (e.data.type === 'bye') others.delete(e.data.id)
    else others.add(e.data.id)
    if (e.data.type === 'hello') post('here')
    if (others.size > 0 !== before) onChange(others.size > 0)
  }
  const enter = () => {
    if (others.size) onChange(false)
    others.clear()
    post('hello')
  }
  enter()
  return { enter, leave: () => post('bye'), close: () => channel.close() }
}
