/** RAG Lab's chat calls on top of the shared OpenAI-compatible provider. */
import type { ChatMessage } from '../../../shared/api-types'
import { parseSse } from '../../../../packages/shared/sse'
import {
  ApiError,
  type ChatOptions,
  OpenAICompatibleBase,
  type TokenUsage,
  badResponse,
  deadline,
  logUpstream,
  parseUsage,
  reasoningField,
  transportError,
  upstreamHttpError,
} from '../../../../packages/worker-core'
import type { ChatResult, ChatStreamChunk, Provider } from './types'

export class OpenAICompatibleProvider extends OpenAICompatibleBase implements Provider {
  private chatBody(messages: ChatMessage[], opts: ChatOptions, stream: boolean): Record<string, unknown> {
    const body: Record<string, unknown> = {
      model: opts.model,
      messages,
      temperature: opts.temperature,
      max_tokens: opts.maxTokens,
      ...reasoningField(this.opts.baseUrl, this.opts.reasoningEffort),
    }
    if (stream) {
      body.stream = true
      body.stream_options = { include_usage: true }
    }
    return body
  }

  async chat(messages: ChatMessage[], opts: ChatOptions, signal?: AbortSignal): Promise<ChatResult> {
    const op = 'chat'
    const body = await this.postJson(op, '/chat/completions', this.chatBody(messages, opts, false), this.opts.chatTimeoutMs, signal)
    const choice = (body as { choices?: Array<{ message?: { content?: unknown }; finish_reason?: unknown }> })?.choices?.[0]
    const content = choice?.message?.content
    if (typeof content !== 'string') throw badResponse(op, 'missing content')
    return {
      text: content,
      finishReason: typeof choice?.finish_reason === 'string' ? choice.finish_reason : null,
      usage: parseUsage((body as { usage?: unknown }).usage),
    }
  }

  async *chatStream(messages: ChatMessage[], opts: ChatOptions, signal?: AbortSignal): AsyncGenerator<ChatStreamChunk> {
    const op = 'chat_stream'
    this.requireKey(op)
    const d = deadline(this.opts.chatTimeoutMs, signal)
    let res: Response
    try {
      try {
        res = await this.fetchImpl(`${this.opts.baseUrl}/chat/completions`, {
          method: 'POST',
          headers: { ...this.headers(), Accept: 'text/event-stream' },
          body: JSON.stringify(this.chatBody(messages, opts, true)),
          signal: d.signal,
        })
        if (!res.ok) throw await upstreamHttpError(op, res)
        if (!res.body) throw badResponse(op, 'no body')
      } catch (err) {
        throw transportError(op, err, d)
      }

      let finishReason: string | null = null
      let usage: TokenUsage | null = null
      let sawDone = false
      const iter = parseSse(res.body)
      try {
        for (;;) {
          let next: IteratorResult<{ event: string; data: string }>
          try {
            next = await iter.next()
          } catch (err) {
            throw transportError(op, err, d)
          }
          if (next.done) break
          const { data } = next.value
          if (data.trim() === '[DONE]') {
            sawDone = true
            break
          }
          let j: Record<string, unknown>
          try {
            j = JSON.parse(data) as Record<string, unknown>
          } catch {
            throw badResponse(op, 'invalid json chunk')
          }
          if (j.error) {
            logUpstream(op, { error: 'stream_error_event' })
            throw new ApiError('upstream_unavailable', 'The AI provider reported an error while answering.')
          }
          const u = parseUsage(j.usage)
          if (u) usage = u
          const choices = j.choices
          if (Array.isArray(choices) && choices.length) {
            const c = choices[0] as { delta?: { content?: unknown }; finish_reason?: unknown }
            const text = c?.delta?.content
            if (typeof text === 'string' && text.length) {
              yield { type: 'delta', text }
            }
            if (typeof c?.finish_reason === 'string') finishReason = c.finish_reason
          }
        }
      } finally {
        await iter.return(undefined).catch(() => {})
        if (!sawDone) await res.body.cancel().catch(() => {})
      }
      // Neither [DONE] nor a finish reason: the connection dropped and the answer is cut off.
      if (!sawDone && finishReason === null) throw badResponse(op, 'stream ended early')
      yield { type: 'finish', finishReason, usage }
    } finally {
      d.clear()
    }
  }
}
