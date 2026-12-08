import { desc, eq } from 'drizzle-orm'
import { nanoid } from 'nanoid'
import { FLOW_NAME_MAX, flowSchema, type Flow, type FlowInput, type FlowPatch } from '@shared/flows'
import type { Db } from './db/client'
import { flows } from './db/schema'

export class FlowsRepository {
  constructor(
    private readonly db: Db,
    private readonly now: () => number = Date.now
  ) {}

  /** All flows, the last edited one first. */
  async list(): Promise<Flow[]> {
    const rows = await this.db.select().from(flows).orderBy(desc(flows.updatedAt))
    return rows.map((row) => flowSchema.parse(row))
  }

  async get(id: string): Promise<Flow | null> {
    const row = await this.db.select().from(flows).where(eq(flows.id, id)).get()
    return row ? flowSchema.parse(row) : null
  }

  async create(input: FlowInput): Promise<Flow> {
    const time = this.now()
    const flow = flowSchema.parse({ ...input, id: nanoid(12), createdAt: time, updatedAt: time })
    await this.db.insert(flows).values(flow)
    return flow
  }

  async update(id: string, patch: FlowPatch): Promise<Flow> {
    // Only the changed columns are written, so a rename never undoes a newer graph.
    const row = await this.db
      .update(flows)
      .set({ ...patch, updatedAt: this.now() })
      .where(eq(flows.id, id))
      .returning()
      .get()
    if (!row) throw new Error(`Flow ${id} not found`)
    return flowSchema.parse(row)
  }

  async duplicate(id: string, copySuffix: string): Promise<Flow> {
    const existing = await this.get(id)
    if (!existing) throw new Error(`Flow ${id} not found`)
    const { description, graph } = existing
    const name = `${existing.name} ${copySuffix}`.slice(0, FLOW_NAME_MAX)
    return this.create({ name, description, graph })
  }

  async remove(id: string): Promise<void> {
    await this.db.delete(flows).where(eq(flows.id, id))
  }
}
