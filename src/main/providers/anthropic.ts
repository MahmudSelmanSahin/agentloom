import Anthropic from '@anthropic-ai/sdk'
import type {
  BetaContentBlock,
  BetaContentBlockParam,
  BetaMessageParam,
  BetaToolUnion
} from '@anthropic-ai/sdk/resources/beta/messages/messages'
import type { Source } from '@shared/ipc'
import type { ModelInfo } from '@shared/models'
import {
  AbortedError,
  ProviderError,
  RetryableTurnError,
  type Provider,
  type ServerToolEvent,
  type TurnBlock,
  type TurnCallbacks,
  type TurnMessage,
  type TurnRequest,
  type TurnResult,
  type TurnStop
} from './types'

// Models that accept server-side refusal fallbacks.
const fallbackModels = new Set([
  'claude-fable-5-2',
  'claude-fable-5-1',
  'claude-opus-5-5',
  'claude-opus-5',
  'claude-sonnet-5-5'
])

/** Searches per model turn; each one costs $0.01. */
const MAX_SEARCHES_PER_TURN = 5
const MAX_FETCHES_PER_TURN = 10

function mapError(error: unknown): Error {
  if (error instanceof Anthropic.APIUserAbortError) return new AbortedError()
  if (error instanceof Anthropic.AuthenticationError) return new ProviderError('invalid_key')
  if (error instanceof Anthropic.PermissionDeniedError) return new ProviderError('invalid_key')
  if (error instanceof Anthropic.RateLimitError) return new ProviderError('rate_limited')
  if (error instanceof Anthropic.InternalServerError) return new ProviderError('overloaded')
  if (error instanceof Anthropic.APIConnectionError) return new ProviderError('network')
  if (error instanceof Anthropic.APIError) return new ProviderError('unknown')
  // Not an API error: most likely a streamed tool input that wasn't valid JSON.
  return new RetryableTurnError(error)
}

function toStop(reason: string | null): TurnStop {
  switch (reason) {
    case 'end_turn':
    case 'stop_sequence':
      return 'end'
    case 'tool_use':
      return 'tool_use'
    case 'pause_turn':
      return 'pause'
    case 'max_tokens':
      return 'max_tokens'
    case 'refusal':
      return 'refusal'
    default:
      return 'other'
  }
}

function toParamBlock(block: TurnBlock): BetaContentBlockParam {
  switch (block.type) {
    case 'text':
      return { type: 'text', text: block.text }
    case 'tool_result':
      return {
        type: 'tool_result',
        tool_use_id: block.callId,
        content: block.content,
        is_error: block.isError
      }
    case 'native':
      return block.data as BetaContentBlockParam
  }
}

function toParam(message: TurnMessage): BetaMessageParam {
  return { role: message.role, content: message.content.map(toParamBlock) }
}

function stringInput(input: Record<string, unknown>, key: string): string {
  const value = input[key]
  return typeof value === 'string' ? value : ''
}

/** Turns finished server-tool blocks into progress events for the UI. */
function serverToolEvent(block: BetaContentBlock): ServerToolEvent | null {
  if (block.type === 'server_tool_use') {
    if (block.name === 'web_search') {
      return {
        kind: 'call',
        id: block.id,
        tool: 'web_search',
        detail: stringInput(block.input, 'query')
      }
    }
    if (block.name === 'web_fetch') {
      return {
        kind: 'call',
        id: block.id,
        tool: 'web_fetch',
        detail: stringInput(block.input, 'url')
      }
    }
    return null
  }
  if (block.type === 'web_search_tool_result') {
    const content = block.content
    if (!Array.isArray(content)) {
      return {
        kind: 'result',
        id: block.tool_use_id,
        ok: false,
        detail: content.error_code,
        sources: []
      }
    }
    const sources: Source[] = content.map((r) => ({ url: r.url, title: r.title }))
    return {
      kind: 'result',
      id: block.tool_use_id,
      ok: true,
      detail: String(sources.length),
      sources
    }
  }
  if (block.type === 'web_fetch_tool_result') {
    const content = block.content
    if (content.type !== 'web_fetch_result') {
      return {
        kind: 'result',
        id: block.tool_use_id,
        ok: false,
        detail: content.error_code,
        sources: []
      }
    }
    const title = content.content.title ?? content.url
    return {
      kind: 'result',
      id: block.tool_use_id,
      ok: true,
      detail: content.url,
      sources: [{ url: content.url, title }]
    }
  }
  return null
}

export class AnthropicProvider implements Provider {
  private readonly client: Anthropic

  constructor(apiKey: string) {
    this.client = new Anthropic({ apiKey })
  }

  async listModels(): Promise<ModelInfo[]> {
    try {
      const models: ModelInfo[] = []
      for await (const model of this.client.models.list()) {
        models.push({ id: model.id, name: model.display_name })
      }
      return models
    } catch (error) {
      throw mapError(error)
    }
  }

  async runTurn(
    request: TurnRequest,
    callbacks: TurnCallbacks,
    signal: AbortSignal
  ): Promise<TurnResult> {
    const tools: BetaToolUnion[] = [
      ...request.tools.map((tool) => ({
        name: tool.name,
        description: tool.description,
        input_schema: tool.inputSchema as Anthropic.Beta.BetaTool.InputSchema,
        // Large inputs (file contents) stream as they are written. The loop
        // validates every input before running a tool.
        eager_input_streaming: true
      })),
      ...(request.serverTools.webSearch
        ? [
            {
              type: 'web_search_20260209' as const,
              name: 'web_search' as const,
              max_uses: MAX_SEARCHES_PER_TURN
            }
          ]
        : []),
      ...(request.serverTools.webFetch
        ? [
            {
              type: 'web_fetch_20260209' as const,
              name: 'web_fetch' as const,
              max_uses: MAX_FETCHES_PER_TURN
            }
          ]
        : [])
    ]
    const useFallbacks = fallbackModels.has(request.model)

    try {
      const stream = this.client.beta.messages.stream(
        {
          model: request.model,
          max_tokens: 16000,
          system: request.system || undefined,
          messages: request.messages.map(toParam),
          output_config: { effort: request.effort },
          ...(tools.length > 0 ? { tools } : {}),
          ...(useFallbacks
            ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const }
            : {})
        },
        { signal }
      )
      stream.on('text', callbacks.onText)
      stream.on('contentBlock', (block) => {
        const event = serverToolEvent(block)
        if (event) callbacks.onServerTool(event)
      })
      const message = await stream.finalMessage()
      const usage = message.usage
      return {
        model: message.model,
        stop: toStop(message.stop_reason),
        rawStopReason: message.stop_reason,
        message: {
          role: 'assistant',
          content: message.content.map((data) => ({ type: 'native', data }))
        },
        toolCalls: message.content.flatMap((block) =>
          block.type === 'tool_use' ? [{ id: block.id, name: block.name, input: block.input }] : []
        ),
        usage: {
          inputTokens: usage.input_tokens,
          outputTokens: usage.output_tokens,
          cacheReadTokens: usage.cache_read_input_tokens ?? 0,
          cacheWriteTokens: usage.cache_creation_input_tokens ?? 0
        },
        webSearches: usage.server_tool_use?.web_search_requests ?? 0
      }
    } catch (error) {
      if (signal.aborted) throw new AbortedError()
      throw mapError(error)
    }
  }
}
