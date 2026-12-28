/**
 * The labs' one Server-Sent Events parser (WHATWG event-stream rules), used by
 * the browser (answers from the Worker) and by the Worker (answers from the AI
 * provider). Handles CRLF / CR / LF line endings, multi-line `data:`, comments
 * and chunk boundaries anywhere: inside a CRLF pair or a multi-byte character.
 */
export interface SseMessage {
  event: string
  data: string
}

/** Longest event accepted, in characters (a stream without line ends must not fill the memory). */
export const MAX_SSE_EVENT_CHARS = 1024 * 1024

export async function* parseSse(
  body: ReadableStream<Uint8Array>,
  opts: { signal?: AbortSignal; maxEventChars?: number } = {},
): AsyncGenerator<SseMessage> {
  const max = opts.maxEventChars ?? MAX_SSE_EVENT_CHARS
  const reader = body.getReader()
  const decoder = new TextDecoder('utf-8')
  let buf = ''
  let event = ''
  let data: string[] = []
  let size = 0
  /** The previous chunk ended in CR: a LF that starts the next one belongs to the same line end. */
  let pendingCR = false

  const flushLine = function* (line: string): Generator<SseMessage> {
    if (line === '') {
      if (data.length) yield { event: event || 'message', data: data.join('\n') }
      event = ''
      data = []
      size = 0
      return
    }
    if (line.startsWith(':')) return
    const idx = line.indexOf(':')
    const field = idx === -1 ? line : line.slice(0, idx)
    let value = idx === -1 ? '' : line.slice(idx + 1)
    if (value.startsWith(' ')) value = value.slice(1)
    if (field === 'data') {
      data.push(value)
      size += value.length
      if (size > max) throw new Error('SSE event too long')
    } else if (field === 'event') event = value
  }

  try {
    for (;;) {
      if (opts.signal?.aborted) throw new DOMException('Aborted', 'AbortError')
      const { done, value } = await reader.read()
      let text = done ? decoder.decode() : decoder.decode(value, { stream: true })
      // An empty decode (half a character) says nothing about the character after the CR yet.
      if (text !== '') {
        if (pendingCR && text.startsWith('\n')) text = text.slice(1)
        pendingCR = false
      }
      const from = buf.length
      buf += text
      let start = 0
      // Everything before `from` was searched already and holds no line end.
      for (let i = from; i < buf.length; i++) {
        const ch = buf[i]
        if (ch !== '\n' && ch !== '\r') continue
        const line = buf.slice(start, i)
        if (ch === '\r') {
          if (i + 1 === buf.length) pendingCR = true
          else if (buf[i + 1] === '\n') i++
        }
        start = i + 1
        yield* flushLine(line)
      }
      buf = buf.slice(start)
      if (buf.length > max) throw new Error('SSE event too long')
      if (done) {
        if (buf.length) yield* flushLine(buf)
        yield* flushLine('')
        return
      }
    }
  } finally {
    reader.releaseLock()
  }
}

/** Formats one of our own SSE events. */
export function sseEvent(type: string, data: unknown): string {
  return `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`
}
