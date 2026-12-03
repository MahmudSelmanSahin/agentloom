import path from 'node:path'
import type { AgentsRepository } from './agents'

/**
 * Which folders file tools may use. A folder is allowed once the user picked
 * it in the system dialog, or when a saved agent already uses it. This keeps a
 * misbehaving renderer from pointing an agent at any folder on disk.
 */
export class WorkspaceAccess {
  private readonly picked = new Set<string>()

  constructor(private readonly agents: AgentsRepository) {}

  grant(folder: string): void {
    this.picked.add(path.resolve(folder))
  }

  async isAllowed(folder: string | null): Promise<boolean> {
    if (folder === null) return true
    const target = path.resolve(folder)
    if (this.picked.has(target)) return true
    const saved = await this.agents.list()
    return saved.some(
      (agent) => agent.workspacePath && path.resolve(agent.workspacePath) === target
    )
  }
}
