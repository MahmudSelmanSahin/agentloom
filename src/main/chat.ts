import { renderSystemPrompt } from '@shared/agents'
import type { ChatEvent, ChatStart } from '@shared/ipc'
import type { ClaudeAccount } from './claude'
import { AbortedError, ProviderError } from './providers/types'

/** Runs test-chat requests and streams their events back to the renderer. */
export class ChatService {
  private readonly running = new Map<string, AbortController>()

  constructor(private readonly account: ClaudeAccount) {}

  async start(request: ChatStart, emit: (event: ChatEvent) => void): Promise<void> {
    const { chatId, agent, messages } = request
    this.running.get(chatId)?.abort()
    const controller = new AbortController()
    this.running.set(chatId, controller)
    const startedAt = Date.now()

    try {
      const provider = await this.account.provider()
      // In the test chat the first user message stands in for the task.
      const task = messages.find((m) => m.role === 'user')?.content ?? ''
      const result = await provider.streamChat(
        {
          model: agent.model,
          effort: agent.effort,
          system: renderSystemPrompt(agent.systemPrompt, { task }),
          messages
        },
        (text) => emit({ chatId, type: 'text', text }),
        controller.signal
      )
      emit({ chatId, type: 'done', ...result, durationMs: Date.now() - startedAt })
    } catch (error) {
      if (error instanceof AbortedError || controller.signal.aborted) {
        emit({ chatId, type: 'cancelled' })
      } else {
        emit({
          chatId,
          type: 'error',
          code: error instanceof ProviderError ? error.code : 'unknown'
        })
      }
    } finally {
      if (this.running.get(chatId) === controller) this.running.delete(chatId)
    }
  }

  cancel(chatId: string): void {
    this.running.get(chatId)?.abort()
  }

  cancelAll(): void {
    for (const controller of this.running.values()) controller.abort()
  }
}
