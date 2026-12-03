import Anthropic from '@anthropic-ai/sdk'
import type { ModelInfo } from '@shared/models'
import {
  AbortedError,
  ProviderError,
  type ChatRequest,
  type ChatResult,
  type Provider
} from './types'

// Models that accept server-side refusal fallbacks.
const fallbackModels = new Set([
  'claude-fable-5-2',
  'claude-fable-5-1',
  'claude-opus-5-5',
  'claude-opus-5',
  'claude-sonnet-5-5'
])

function mapError(error: unknown): Error {
  if (error instanceof Anthropic.APIUserAbortError) return new AbortedError()
  if (error instanceof Anthropic.AuthenticationError) return new ProviderError('invalid_key')
  if (error instanceof Anthropic.PermissionDeniedError) return new ProviderError('invalid_key')
  if (error instanceof Anthropic.RateLimitError) return new ProviderError('rate_limited')
  if (error instanceof Anthropic.InternalServerError) return new ProviderError('overloaded')
  if (error instanceof Anthropic.APIConnectionError) return new ProviderError('network')
  return new ProviderError('unknown')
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

  async streamChat(
    request: ChatRequest,
    onText: (text: string) => void,
    signal: AbortSignal
  ): Promise<ChatResult> {
    const useFallbacks = fallbackModels.has(request.model)
    try {
      const stream = this.client.beta.messages.stream(
        {
          model: request.model,
          max_tokens: 16000,
          system: request.system || undefined,
          messages: request.messages,
          output_config: { effort: request.effort },
          ...(useFallbacks
            ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const }
            : {})
        },
        { signal }
      )
      stream.on('text', onText)
      const message = await stream.finalMessage()
      const usage = message.usage
      return {
        model: message.model,
        stopReason: message.stop_reason,
        usage: {
          inputTokens: usage.input_tokens,
          outputTokens: usage.output_tokens,
          cacheReadTokens: usage.cache_read_input_tokens ?? 0,
          cacheWriteTokens: usage.cache_creation_input_tokens ?? 0
        }
      }
    } catch (error) {
      throw mapError(error)
    }
  }
}
