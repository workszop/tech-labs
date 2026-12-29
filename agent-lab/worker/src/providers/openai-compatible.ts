/** Service Agent Lab's tool-calling turn on top of the shared OpenAI-compatible provider. */
import type { AgentMessage } from '../../../shared/api-types'
import type { ToolDef } from '../../../shared/tools'
import { ApiError, OpenAICompatibleBase, badResponse, logUpstream, parseUsage, reasoningField } from '../../../../packages/worker-core'
import { usableReasoningDetails } from '../reasoning'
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
    const body = await this.postJson(op, '/chat/completions', toolChatBody(system, messages, tools, opts, reasoningField(this.opts.baseUrl, this.opts.reasoningEffort)), this.opts.chatTimeoutMs, signal)
    const choice = (body as { choices?: Array<{ message?: unknown; finish_reason?: unknown; error?: unknown }> })?.choices?.[0]
    // OpenRouter reports a failure of the model behind it with HTTP 200, in the body or in the choice.
    if ((body as { error?: unknown })?.error || choice?.error || choice?.finish_reason === 'error') {
      logUpstream(op, { error: 'error_in_body' })
      throw new ApiError('upstream_unavailable', 'The AI provider reported an error while answering. Please try again.')
    }
    const message = choice?.message as { content?: unknown; refusal?: unknown; tool_calls?: unknown; reasoning_details?: unknown } | undefined
    if (!message || typeof message !== 'object') throw badResponse(op, 'missing message')
    const content = message.content
    if (content !== undefined && content !== null && typeof content !== 'string') throw badResponse(op, 'bad content')
    const rawCalls = message.tool_calls
    if (rawCalls !== undefined && rawCalls !== null && !Array.isArray(rawCalls)) throw badResponse(op, 'bad tool_calls')
    const reasoningDetails = usableReasoningDetails(message.reasoning_details)
    return {
      // A model that declines says so in `refusal` and leaves the content empty.
      text: content || (typeof message.refusal === 'string' ? message.refusal : ''),
      toolCalls: parseToolCalls(Array.isArray(rawCalls) ? rawCalls : []),
      finishReason: typeof choice?.finish_reason === 'string' ? choice.finish_reason : null,
      usage: parseUsage((body as { usage?: unknown }).usage),
      ...(reasoningDetails ? { reasoningDetails } : {}),
    }
  }
}

/**
 * OpenAI chat-completions body. A forced-final turn sends no tools, tool_choice or
 * parallel_tool_calls at all. With a reasoning effort (`reasoning`, see `reasoningField`)
 * `temperature` and `parallel_tool_calls` are left out: reasoning models refuse or do not
 * list them, and parallel calls are on by default.
 */
export function toolChatBody(
  system: string,
  messages: AgentMessage[],
  tools: ToolDef[],
  opts: ChatOptions & { toolChoice: 'auto' | 'none' },
  reasoning: Record<string, unknown> = {},
): Record<string, unknown> {
  const reasons = Object.keys(reasoning).length > 0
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
        // The model continues its reasoning after the tool results only when it gets it back unchanged.
        ...(m.reasoningDetails ? { reasoning_details: m.reasoningDetails } : {}),
      })
    } else upstream.push({ role: 'assistant', content: m.content })
  }
  const body: Record<string, unknown> = {
    model: opts.model,
    messages: upstream,
    ...(reasons ? reasoning : { temperature: opts.temperature }),
    max_tokens: opts.maxTokens,
  }
  if (opts.toolChoice === 'auto' && tools.length) {
    body.tools = tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.parameters } }))
    body.tool_choice = 'auto'
    if (!reasons) body.parallel_tool_calls = true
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
