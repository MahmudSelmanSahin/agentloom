import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { defaultAgentInput } from '@shared/agents'
import { addNode, connect, emptyGraph, START_ID, validateFlow } from '@shared/flows'
import { AgentsRepository } from './agents'
import { openDatabase, type Database } from './db/client'
import { FlowsRepository } from './flows'

let database: Database
let repo: FlowsRepository

beforeEach(() => {
  let clock = 1000
  database = openDatabase(':memory:')
  repo = new FlowsRepository(database.db, () => clock++)
})
afterEach(() => database.close())

const graph = connect(addNode(emptyGraph(), 'agent-1', { x: 300, y: 10 }, 'n1'), {
  source: START_ID,
  target: 'n1',
  kind: 'next'
})
const input = { name: 'News digest', description: '', graph }

describe('FlowsRepository', () => {
  it('creates, updates in part and removes flows', async () => {
    const created = await repo.create(input)
    expect(await repo.get(created.id)).toEqual(created)
    expect(created.graph).toEqual(graph)

    const renamed = await repo.update(created.id, { name: 'Weekly digest' })
    expect(renamed).toMatchObject({ name: 'Weekly digest', graph, createdAt: 1000 })
    const emptied = await repo.update(created.id, { graph: emptyGraph() })
    expect(emptied).toMatchObject({ name: 'Weekly digest', graph: emptyGraph() })

    await repo.remove(created.id)
    expect(await repo.list()).toEqual([])
    await expect(repo.update(created.id, {})).rejects.toThrow('not found')
  })

  it('lists the last edited flow first', async () => {
    const first = await repo.create(input)
    await repo.create({ ...input, name: 'Second' })
    await repo.update(first.id, { description: 'Edited' })
    expect((await repo.list()).map((f) => f.name)).toEqual(['News digest', 'Second'])
  })

  it('duplicates a flow with its graph', async () => {
    const original = await repo.create(input)
    const copy = await repo.duplicate(original.id, '(copy)')
    expect(copy).toMatchObject({ name: 'News digest (copy)', graph })
    expect(copy.id).not.toBe(original.id)
  })

  it('keeps the node of a deleted agent and reports it', async () => {
    const agents = new AgentsRepository(database.db)
    const agent = await agents.create({ ...defaultAgentInput('m'), name: 'Writer' })
    const flow = await repo.create({
      ...input,
      graph: { ...graph, nodes: [{ ...graph.nodes[0]!, agentId: agent.id }] }
    })
    const issues = async () =>
      validateFlow(
        (await repo.get(flow.id))!.graph,
        new Set((await agents.list()).map((a) => a.id))
      )
    expect(await issues()).toEqual([])
    await agents.remove(agent.id)
    expect(await issues()).toEqual([{ code: 'agent_missing', severity: 'error', nodeId: 'n1' }])
  })
})
