import { randomUUID } from 'node:crypto'
import type { ModelInfo, Usage } from '@shared/models'
import {
  AbortedError,
  ProviderError,
  type Provider,
  type ToolCall,
  type TurnCallbacks,
  type TurnMessage,
  type TurnRequest,
  type TurnResult,
  type TurnStop
} from './types'

/** A chat message in Ollama's own format (`/api/chat`). */
interface OllamaMessage {
  role: 'system' | 'user' | 'assistant' | 'tool'
  content: string
  thinking?: string
  tool_calls?: { function: { name: string; arguments: Record<string, unknown> } }[]
  tool_name?: string
}

/** What we keep of an assistant turn so it can be sent back unchanged. */
interface NativeTurn {
  message: OllamaMessage
  /** Our ids for the message's tool calls, in order. Ollama doesn't assign any. */
  callIds: string[]
}

/** One line of the streamed `/api/chat` response. */
interface ChatChunk {
  error?: string
  message?: Partial<OllamaMessage>
  done?: boolean
  done_reason?: string
  prompt_eval_count?: number
  eval_count?: number
}

function isNativeTurn(data: unknown): data is NativeTurn {
  return typeof data === 'object' && data !== null && 'message' in data && 'callIds' in data
}

/** Converts the loop's conversation into Ollama messages. */
export function toOllamaMessages(system: string, messages: TurnMessage[]): OllamaMessage[] {
  const out: OllamaMessage[] = system ? [{ role: 'system', content: system }] : []
  // Tool results name their tool, so remember which call was which.
  const toolNames = new Map<string, string>()

  for (const message of messages) {
    if (message.role === 'assistant') {
      for (const block of message.content) {
        if (block.type === 'native' && isNativeTurn(block.data)) {
          const { message: native, callIds } = block.data
          native.tool_calls?.forEach((call, index) => {
            const id = callIds[index]
            if (id) toolNames.set(id, call.function.name)
          })
          out.push(native)
        } else if (block.type === 'text') {
          out.push({ role: 'assistant', content: block.text })
        }
      }
      continue
    }
    const text = message.content.flatMap((block) => (block.type === 'text' ? [block.text] : []))
    if (text.length > 0) out.push({ role: 'user', content: text.join('\n\n') })
    for (const block of message.content) {
      if (block.type === 'tool_result') {
        out.push({
          role: 'tool',
          content: block.isError ? `Error: ${block.content}` : block.content,
          tool_name: toolNames.get(block.callId) ?? ''
        })
      }
    }
  }
  return out
}

function toStop(reason: string | undefined, hasToolCalls: boolean): TurnStop {
  if (hasToolCalls) return 'tool_use'
  if (reason === 'stop') return 'end'
  if (reason === 'length') return 'max_tokens'
  return 'other'
}

/** Maps an Ollama error message to one of our error codes. */
function errorCode(status: number, message: string): ProviderError {
  if (/does not support tools/i.test(message)) return new ProviderError('model_no_tools')
  if (status === 404 || /not found/i.test(message)) return new ProviderError('model_not_found')
  return new ProviderError('unknown')
}

/**
 * Runs models on an Ollama server (by default on this computer). No key and
 * no cost; web search and fetch are not available because they run on
 * Anthropic's servers.
 */
export class OllamaProvider implements Provider {
  private readonly baseUrl: string
  private readonly capabilities = new Map<string, Set<string> | null>()

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl.replace(/\/+$/, '')
  }

  private async request(path: string, init: RequestInit, signal?: AbortSignal) {
    let response: Response
    try {
      response = await fetch(`${this.baseUrl}${path}`, {
        ...init,
        headers: { 'content-type': 'application/json' },
        signal
      })
    } catch (error) {
      if (signal?.aborted) throw new AbortedError()
      throw new ProviderError('ollama_unreachable', { cause: error })
    }
    if (!response.ok) {
      const body = (await response.json().catch(() => ({}))) as { error?: string }
      throw errorCode(response.status, body.error ?? '')
    }
    return response
  }

  async listModels(): Promise<ModelInfo[]> {
    const response = await this.request('/api/tags', { method: 'GET' })
    const body = (await response.json()) as { models?: { name: string }[] }
    return (body.models ?? []).map((model) => ({ id: model.name, name: model.name }))
  }

  /** What the model can do ("tools", "thinking"), or null on older Ollama versions. */
  private async modelCapabilities(model: string, signal: AbortSignal): Promise<Set<string> | null> {
    if (!this.capabilities.has(model)) {
      const response = await this.request(
        '/api/show',
        { method: 'POST', body: JSON.stringify({ model }) },
        signal
      )
      const body = (await response.json()) as { capabilities?: string[] }
      this.capabilities.set(model, body.capabilities ? new Set(body.capabilities) : null)
    }
    return this.capabilities.get(model) ?? null
  }

  async runTurn(
    request: TurnRequest,
    callbacks: TurnCallbacks,
    signal: AbortSignal
  ): Promise<TurnResult> {
    const capabilities = await this.modelCapabilities(request.model, signal)
    if (request.tools.length > 0 && capabilities && !capabilities.has('tools')) {
      throw new ProviderError('model_no_tools')
    }
    const body = {
      model: request.model,
      messages: toOllamaMessages(request.system, request.messages),
      stream: true,
      ...(request.tools.length > 0
        ? {
            tools: request.tools.map((tool) => ({
              type: 'function',
              function: {
                name: tool.name,
                description: tool.description,
                parameters: tool.inputSchema
              }
            }))
          }
        : {}),
      // Thinking models think unless effort is low; other models reject `think`.
      ...(capabilities?.has('thinking') ? { think: request.effort !== 'low' } : {})
    }
    const response = await this.request(
      '/api/chat',
      { method: 'POST', body: JSON.stringify(body) },
      signal
    )

    const message: OllamaMessage = { role: 'assistant', content: '' }
    const calls: NonNullable<OllamaMessage['tool_calls']> = []
    let last: ChatChunk = {}

    const handle = (line: string) => {
      if (!line.trim()) return
      const chunk = JSON.parse(line) as ChatChunk
      if (chunk.error) throw errorCode(200, chunk.error)
      if (chunk.message?.content) {
        message.content += chunk.message.content
        callbacks.onText(chunk.message.content)
      }
      if (chunk.message?.thinking)
        message.thinking = (message.thinking ?? '') + chunk.message.thinking
      if (chunk.message?.tool_calls) calls.push(...chunk.message.tool_calls)
      if (chunk.done) last = chunk
    }

    try {
      const reader = response.body?.getReader()
      if (!reader) throw new ProviderError('unknown')
      const decoder = new TextDecoder()
      let buffer = ''
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split('\n')
        buffer = lines.pop() ?? ''
        lines.forEach(handle)
      }
      handle(buffer + decoder.decode())
    } catch (error) {
      if (signal.aborted) throw new AbortedError()
      if (error instanceof ProviderError) throw error
      if (error instanceof SyntaxError) throw new ProviderError('unknown', { cause: error })
      throw new ProviderError('ollama_unreachable', { cause: error })
    }

    if (calls.length > 0) message.tool_calls = calls
    const callIds = calls.map(() => `ollama_${randomUUID()}`)
    const toolCalls: ToolCall[] = calls.map((call, index) => ({
      id: callIds[index]!,
      name: call.function.name,
      input: call.function.arguments
    }))
    const usage: Usage = {
      inputTokens: last.prompt_eval_count ?? 0,
      outputTokens: last.eval_count ?? 0,
      cacheReadTokens: 0,
      cacheWriteTokens: 0
    }
    const native: NativeTurn = { message, callIds }
    return {
      model: request.model,
      stop: toStop(last.done_reason, toolCalls.length > 0),
      rawStopReason: toolCalls.length > 0 ? 'tool_use' : (last.done_reason ?? null),
      message: { role: 'assistant', content: [{ type: 'native', data: native }] },
      toolCalls,
      usage,
      webSearches: 0
    }
  }
}
