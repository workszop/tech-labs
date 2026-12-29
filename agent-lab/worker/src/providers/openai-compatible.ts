/** Service Agent Lab's tool-calling turn on top of the shared OpenAI-compatible provider. */
import type { AgentMessage } from '../../../shared/api-types'
import type { ToolDef } from '../../../shared/tools'
import { OpenAICompatibleBase, badResponse, parseUsage } from '../../../../packages/worker-core'
import type { ChatOptions, Provider, ToolChatResult, UpstreamToolCall } from './types'

export class OpenAICompatibleProvider extends OpenAICompatibleBase implements Provider {
  async chatWithTools(
    system: string,
    messages: AgentMessage[],
    tools: ToolDef[],
    opts: ChatOptions & { toolChoice: 'auto' | 'none' },
    signal?: AbortSignal,
  ): Promise<ToolChatResult> {
    const op = 'chat_tools'
    const body = await this.postJson(op, '/chat/completions', toolChatBody(system, messages, tools, opts), this.opts.chatTimeoutMs, signal)
    const choice = (body as { choices?: Array<{ message?: unknown; finish_reason?: unknown }> })?.choices?.[0]
    const message = choice?.message as { content?: unknown; tool_calls?: unknown } | undefined
    if (!message || typeof message !== 'object') throw badResponse(op, 'missing message')
    const content = message.content
    if (content !== undefined && content !== null && typeof content !== 'string') throw badResponse(op, 'bad content')
    const rawCalls = message.tool_calls
    if (rawCalls !== undefined && rawCalls !== null && !Array.isArray(rawCalls)) throw badResponse(op, 'bad tool_calls')
    return {
      text: typeof content === 'string' ? content : '',
      toolCalls: parseToolCalls(Array.isArray(rawCalls) ? rawCalls : []),
      finishReason: typeof choice?.finish_reason === 'string' ? choice.finish_reason : null,
      usage: parseUsage((body as { usage?: unknown }).usage),
    }
  }
}

/** OpenAI chat-completions body. A forced-final turn sends no tools, tool_choice or parallel_tool_calls at all. */
export function toolChatBody(
  system: string,
  messages: AgentMessage[],
  tools: ToolDef[],
  opts: ChatOptions & { toolChoice: 'auto' | 'none' },
): Record<string, unknown> {
  const upstream: Record<string, unknown>[] = [{ role: 'system', content: system }]
  for (const m of messages) {
    if (m.role === 'user') upstream.push({ role: 'user', content: m.content })
    else if (m.role === 'tool') upstream.push({ role: 'tool', tool_call_id: m.toolCallId, content: m.content })
    else if (m.toolCalls?.length) {
      upstream.push({
        role: 'assistant',
        content: m.content === '' ? null : m.content,
        tool_calls: m.toolCalls.map((c) => ({
          id: c.id,
          type: 'function',
          function: { name: c.name, arguments: JSON.stringify(c.arguments) },
        })),
      })
    } else upstream.push({ role: 'assistant', content: m.content })
  }
  const body: Record<string, unknown> = {
    model: opts.model,
    messages: upstream,
    temperature: opts.temperature,
    max_tokens: opts.maxTokens,
  }
  if (opts.toolChoice === 'auto' && tools.length) {
    body.tools = tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.parameters } }))
    body.tool_choice = 'auto'
    body.parallel_tool_calls = true
  }
  return body
}

/**
 * Normalises upstream tool calls. Arguments stay a raw string (they may be
 * malformed; the route reports that to the model). Missing or repeated IDs are
 * replaced, because some compatible servers omit them.
 */
function parseToolCalls(raw: unknown[]): UpstreamToolCall[] {
  const seen = new Set<string>()
  return raw.map((item) => {
    const c = (item && typeof item === 'object' ? item : {}) as { id?: unknown; function?: { name?: unknown; arguments?: unknown } }
    const fn = c.function && typeof c.function === 'object' ? c.function : {}
    let id = typeof c.id === 'string' && /^[\w.:-]{1,100}$/.test(c.id) ? c.id : ''
    if (!id || seen.has(id)) id = `call_${crypto.randomUUID().replace(/-/g, '').slice(0, 24)}`
    seen.add(id)
    const args = fn.arguments
    return {
      id,
      name: typeof fn.name === 'string' ? fn.name.slice(0, 100) : '',
      rawArguments: typeof args === 'string' ? args : args && typeof args === 'object' ? JSON.stringify(args) : '',
    }
  })
}
