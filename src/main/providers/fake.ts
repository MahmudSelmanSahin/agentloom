import { knownModels, type ModelInfo } from '@shared/models'
import {
  AbortedError,
  ProviderError,
  type ChatRequest,
  type ChatResult,
  type Provider
} from './types'

/**
 * Offline provider for tests (AGENTLOOM_FAKE_PROVIDER=1). Accepts keys that
 * start with `sk-ant-` and streams a fixed reply in small pieces.
 */
export class FakeProvider implements Provider {
  constructor(private readonly apiKey: string) {}

  async listModels(): Promise<ModelInfo[]> {
    if (!this.apiKey.startsWith('sk-ant-')) throw new ProviderError('invalid_key')
    return knownModels
  }

  async streamChat(
    request: ChatRequest,
    onText: (text: string) => void,
    signal: AbortSignal
  ): Promise<ChatResult> {
    const last = request.messages.at(-1)?.content ?? ''
    const reply = `Fake reply from ${request.model}: ${last}`
    for (const word of reply.split(/(?<= )/)) {
      if (signal.aborted) throw new AbortedError()
      await new Promise((resolve) => setTimeout(resolve, 5))
      onText(word)
    }
    return {
      model: request.model,
      stopReason: 'end_turn',
      usage: {
        inputTokens: 100,
        outputTokens: reply.split(' ').length,
        cacheReadTokens: 0,
        cacheWriteTokens: 0
      }
    }
  }
}
