import { knownModels, type ModelInfo } from '@shared/models'
import {
  AbortedError,
  ProviderError,
  type Provider,
  type TurnBlock,
  type TurnCallbacks,
  type TurnRequest,
  type TurnResult
} from './types'

const usage = (outputTokens: number) => ({
  inputTokens: 100,
  outputTokens,
  cacheReadTokens: 0,
  cacheWriteTokens: 0
})

/**
 * Offline provider for tests (AGENTLOOM_FAKE_PROVIDER=1). Accepts keys that
 * start with `sk-ant-` and streams a fixed reply in small pieces.
 *
 * It also fakes tool use: "read <path>" calls read_file and "write <path> <text>"
 * calls write_file when those tools are enabled; the next turn reports the result.
 * It also stands in for Ollama, with a fixed list of local models.
 */
export class FakeProvider implements Provider {
  private calls = 0

  constructor(
    private readonly apiKey: string,
    private readonly models: ModelInfo[] = knownModels
  ) {}

  async listModels(): Promise<ModelInfo[]> {
    if (!this.apiKey.startsWith('sk-ant-')) throw new ProviderError('invalid_key')
    return this.models
  }

  private async stream(text: string, callbacks: TurnCallbacks, signal: AbortSignal) {
    for (const word of text.split(/(?<= )/)) {
      if (signal.aborted) throw new AbortedError()
      await new Promise((resolve) => setTimeout(resolve, 5))
      callbacks.onText(word)
    }
  }

  async runTurn(
    request: TurnRequest,
    callbacks: TurnCallbacks,
    signal: AbortSignal
  ): Promise<TurnResult> {
    const last = request.messages.at(-1)
    const lastBlock: TurnBlock | undefined = last?.content.at(-1)
    const hasTool = (name: string) => request.tools.some((tool) => tool.name === name)

    if (lastBlock?.type === 'tool_result') {
      const reply = `Tool said: ${lastBlock.content.slice(0, 200)}`
      await this.stream(reply, callbacks, signal)
      return this.result(request, reply, 'end_turn', [])
    }

    const text = lastBlock?.type === 'text' ? lastBlock.text : ''
    const read = /^read (\S+)$/.exec(text)
    const write = /^write (\S+) (.+)$/s.exec(text)
    const id = `fake_call_${++this.calls}`
    if (read && hasTool('read_file')) {
      return this.result(request, '', 'tool_use', [
        { id, name: 'read_file', input: { path: read[1] } }
      ])
    }
    if (write && hasTool('write_file')) {
      const input = { path: write[1], content: write[2] }
      return this.result(request, '', 'tool_use', [{ id, name: 'write_file', input }])
    }

    const reply = `Fake reply from ${request.model}: ${text}`
    await this.stream(reply, callbacks, signal)
    return this.result(request, reply, 'end_turn', [])
  }

  private result(
    request: TurnRequest,
    text: string,
    stopReason: 'end_turn' | 'tool_use',
    toolCalls: TurnResult['toolCalls']
  ): TurnResult {
    return {
      model: request.model,
      stop: stopReason === 'end_turn' ? 'end' : 'tool_use',
      rawStopReason: stopReason,
      message: { role: 'assistant', content: [{ type: 'native', data: { text, toolCalls } }] },
      toolCalls,
      usage: usage(text.split(' ').length),
      webSearches: 0
    }
  }
}
