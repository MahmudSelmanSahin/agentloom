import type { Effort } from '@shared/agents'
import type { ErrorCode, ChatMessage } from '@shared/ipc'
import type { ModelInfo, Usage } from '@shared/models'

export interface ChatRequest {
  model: string
  system: string
  effort: Effort
  messages: ChatMessage[]
}

export interface ChatResult {
  model: string
  stopReason: string | null
  usage: Usage
}

/** A model provider. Claude today; OpenAI or Ollama can implement this later. */
export interface Provider {
  listModels(): Promise<ModelInfo[]>
  streamChat(
    request: ChatRequest,
    onText: (text: string) => void,
    signal: AbortSignal
  ): Promise<ChatResult>
}

/** Errors a provider throws, mapped to codes the UI can translate. */
export class ProviderError extends Error {
  constructor(readonly code: ErrorCode) {
    super(code)
    this.name = 'ProviderError'
  }
}

export class AbortedError extends Error {
  constructor() {
    super('aborted')
    this.name = 'AbortedError'
  }
}
