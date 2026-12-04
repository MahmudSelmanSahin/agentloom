import { renderSystemPrompt } from '@shared/agents'
import type { Approval, ChatEvent, ChatStart } from '@shared/ipc'
import { runAgentLoop, type WriteApprovalRequest } from './agent-loop'
import type { ClaudeAccount } from './claude'
import type { OllamaAccount } from './ollama'
import { AbortedError, ProviderError } from './providers/types'
import { ToolError } from './tools/workspace'
import type { WorkspaceAccess } from './workspaces'

interface PendingApproval {
  chatId: string
  resolve(approved: boolean): void
}

/** Runs test chats through the agent loop and streams their events back. */
export class ChatService {
  private readonly running = new Map<string, AbortController>()
  private readonly approvals = new Map<string, PendingApproval>()

  constructor(
    private readonly account: ClaudeAccount,
    private readonly ollama: OllamaAccount,
    private readonly workspaces: WorkspaceAccess
  ) {}

  async start(request: ChatStart, emit: (event: ChatEvent) => void): Promise<void> {
    const { chatId, agent, messages } = request
    this.running.get(chatId)?.abort()
    const controller = new AbortController()
    this.running.set(chatId, controller)
    const startedAt = Date.now()

    try {
      if (!(await this.workspaces.isAllowed(agent.workspacePath))) {
        throw new ProviderError('workspace_not_allowed')
      }
      const provider =
        agent.provider === 'ollama' ? await this.ollama.provider() : await this.account.provider()
      // In the test chat the first user message stands in for the task.
      const task = messages.find((m) => m.role === 'user')?.content ?? ''
      const result = await runAgentLoop({
        provider,
        agent,
        system: renderSystemPrompt(agent.systemPrompt, { task }),
        messages,
        signal: controller.signal,
        emit: (event) => emit({ chatId, ...event }),
        approveWrite: (approval) => this.waitForApproval(chatId, approval, controller.signal, emit)
      })
      emit({ chatId, type: 'done', ...result, durationMs: Date.now() - startedAt })
    } catch (error) {
      if (error instanceof AbortedError || controller.signal.aborted) {
        emit({ chatId, type: 'cancelled' })
      } else {
        emit({
          chatId,
          type: 'error',
          code:
            error instanceof ProviderError
              ? error.code
              : error instanceof ToolError
                ? 'workspace_missing'
                : 'unknown'
        })
      }
    } finally {
      this.settleApprovals(chatId)
      if (this.running.get(chatId) === controller) this.running.delete(chatId)
    }
  }

  private waitForApproval(
    chatId: string,
    request: WriteApprovalRequest,
    signal: AbortSignal,
    emit: (event: ChatEvent) => void
  ): Promise<boolean> {
    if (signal.aborted) return Promise.resolve(false)
    return new Promise<boolean>((resolve) => {
      const key = `${chatId}:${request.callId}`
      const done = (approved: boolean) => {
        signal.removeEventListener('abort', onAbort)
        this.approvals.delete(key)
        resolve(approved)
      }
      const onAbort = () => done(false)
      signal.addEventListener('abort', onAbort)
      this.approvals.set(key, { chatId, resolve: done })
      emit({ chatId, type: 'approval', ...request })
    })
  }

  approve({ chatId, callId, approved }: Approval): void {
    this.approvals.get(`${chatId}:${callId}`)?.resolve(approved)
  }

  private settleApprovals(chatId: string): void {
    for (const pending of [...this.approvals.values()]) {
      if (pending.chatId === chatId) pending.resolve(false)
    }
  }

  cancel(chatId: string): void {
    this.running.get(chatId)?.abort()
  }

  cancelAll(): void {
    for (const controller of this.running.values()) controller.abort()
  }
}
