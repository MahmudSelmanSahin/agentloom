import type { Effort } from '@shared/agents'
import type { ErrorCode, Source } from '@shared/ipc'
import type { ModelInfo, Usage } from '@shared/models'

/** A tool the app runs itself (file tools). */
export interface ToolSpec {
  name: string
  description: string
  /** JSON Schema of the input object. */
  inputSchema: Record<string, unknown>
}

/** Tools the provider runs on its own servers. */
export interface ServerTools {
  webSearch: boolean
  webFetch: boolean
}

export interface ToolCall {
  id: string
  name: string
  input: unknown
}

/**
 * One block of a conversation. Assistant turns are kept in the provider's own
 * format (`native`) so they can be sent back unchanged; the loop only adds
 * plain text and the results of the tools it ran.
 */
export type TurnBlock =
  | { type: 'text'; text: string }
  | { type: 'tool_result'; callId: string; content: string; isError: boolean }
  | { type: 'native'; data: unknown }

export interface TurnMessage {
  role: 'user' | 'assistant'
  content: TurnBlock[]
}

export interface TurnRequest {
  model: string
  system: string
  effort: Effort
  messages: TurnMessage[]
  tools: ToolSpec[]
  serverTools: ServerTools
}

/** A provider-neutral stop reason. */
export type TurnStop = 'end' | 'tool_use' | 'pause' | 'max_tokens' | 'refusal' | 'other'

export interface TurnResult {
  model: string
  stop: TurnStop
  /** The provider's own stop reason, shown to the user. */
  rawStopReason: string | null
  /** The assistant message to append to the conversation. */
  message: TurnMessage
  toolCalls: ToolCall[]
  usage: Usage
  webSearches: number
}

/** Progress of tools the provider runs itself, reported as they happen. */
export type ServerToolEvent =
  | { kind: 'call'; id: string; tool: 'web_search' | 'web_fetch'; detail: string }
  | { kind: 'result'; id: string; ok: boolean; detail: string; sources: Source[] }

export interface TurnCallbacks {
  onText(text: string): void
  onServerTool(event: ServerToolEvent): void
}

/** A model provider: Anthropic's API or a local Ollama server. */
export interface Provider {
  listModels(): Promise<ModelInfo[]>
  /** Runs one model turn. The agent loop decides whether to run another. */
  runTurn(request: TurnRequest, callbacks: TurnCallbacks, signal: AbortSignal): Promise<TurnResult>
}

/** Errors a provider throws, mapped to codes the UI can translate. */
export class ProviderError extends Error {
  constructor(
    readonly code: ErrorCode,
    options?: ErrorOptions
  ) {
    super(code, options)
    this.name = 'ProviderError'
  }
}

export class AbortedError extends Error {
  constructor() {
    super('aborted')
    this.name = 'AbortedError'
  }
}

/** The turn failed in a way worth one more try (e.g. a tool input that wasn't valid JSON). */
export class RetryableTurnError extends Error {
  constructor(cause: unknown) {
    super('retryable turn error', { cause })
    this.name = 'RetryableTurnError'
  }
}
