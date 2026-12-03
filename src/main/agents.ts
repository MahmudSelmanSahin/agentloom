import { asc, eq } from 'drizzle-orm'
import { nanoid } from 'nanoid'
import { agentSchema, toAgentInput, type Agent, type AgentInput } from '@shared/agents'
import type { Db } from './db/client'
import { agents } from './db/schema'

function toAgent(row: typeof agents.$inferSelect): Agent {
  return agentSchema.parse(row)
}

export class AgentsRepository {
  constructor(
    private readonly db: Db,
    private readonly now: () => number = Date.now
  ) {}

  async list(): Promise<Agent[]> {
    const rows = await this.db.select().from(agents).orderBy(asc(agents.createdAt))
    return rows.map(toAgent)
  }

  async get(id: string): Promise<Agent | null> {
    const row = await this.db.select().from(agents).where(eq(agents.id, id)).get()
    return row ? toAgent(row) : null
  }

  async create(input: AgentInput): Promise<Agent> {
    const time = this.now()
    const row = { ...input, id: nanoid(12), createdAt: time, updatedAt: time }
    await this.db.insert(agents).values(row)
    return toAgent(row)
  }

  async update(id: string, input: AgentInput): Promise<Agent> {
    const existing = await this.get(id)
    if (!existing) throw new Error(`Agent ${id} not found`)
    const row = { ...existing, ...input, updatedAt: this.now() }
    await this.db.update(agents).set(row).where(eq(agents.id, id))
    return toAgent(row)
  }

  async duplicate(id: string, copySuffix: string): Promise<Agent> {
    const existing = await this.get(id)
    if (!existing) throw new Error(`Agent ${id} not found`)
    const input = toAgentInput(existing)
    const name = `${input.name} ${copySuffix}`.slice(0, 60)
    return this.create({ ...input, name })
  }

  async remove(id: string): Promise<void> {
    await this.db.delete(agents).where(eq(agents.id, id))
  }
}
