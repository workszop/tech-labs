/** SSE for the browser: the shared parser, with the signature the API client uses. */
import { parseSse as parse, type SseMessage } from '../../../../packages/shared/sse'

export type SseEvent = SseMessage

export function parseSse(body: ReadableStream<Uint8Array>, signal?: AbortSignal): AsyncGenerator<SseEvent> {
  return parse(body, { signal })
}
