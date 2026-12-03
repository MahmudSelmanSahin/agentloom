import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { defaultAgentInput } from '@shared/agents'
import { AgentsRepository } from './agents'
import { openDatabase, type Database } from './db/client'
import { SettingsStore } from './settings'

let database: Database
let clock = 1000

beforeEach(() => {
  database = openDatabase(':memory:')
  clock = 1000
})
afterEach(() => database.close())

const input = { ...defaultAgentInput('claude-sonnet-5-5'), name: 'Researcher' }

describe('AgentsRepository', () => {
  it('creates, lists, updates and removes agents', async () => {
    const repo = new AgentsRepository(database.db, () => clock++)
    const created = await repo.create(input)
    expect(created).toMatchObject({ name: 'Researcher', createdAt: 1000, updatedAt: 1000 })

    const updated = await repo.update(created.id, { ...input, name: 'Writer', effort: 'high' })
    expect(updated).toMatchObject({ name: 'Writer', effort: 'high', createdAt: 1000 })
    expect(updated.updatedAt).toBeGreaterThan(1000)

    expect(await repo.list()).toEqual([updated])
    expect(await repo.get(created.id)).toEqual(updated)

    await repo.remove(created.id)
    expect(await repo.list()).toEqual([])
    expect(await repo.get(created.id)).toBeNull()
  })

  it('stores tools, working folder and write confirmation', async () => {
    const repo = new AgentsRepository(database.db)
    const created = await repo.create({
      ...input,
      tools: ['web_search', 'read_files'],
      workspacePath: '/tmp/research',
      confirmWrites: false
    })
    expect(await repo.get(created.id)).toMatchObject({
      tools: ['web_search', 'read_files'],
      workspacePath: '/tmp/research',
      confirmWrites: false
    })
    expect(await repo.create(input)).toMatchObject({
      tools: [],
      workspacePath: null,
      confirmWrites: true
    })
  })

  it('duplicates an agent under a new id', async () => {
    const repo = new AgentsRepository(database.db, () => clock++)
    const original = await repo.create(input)
    const copy = await repo.duplicate(original.id, '(copy)')
    expect(copy.id).not.toBe(original.id)
    expect(copy.name).toBe('Researcher (copy)')
    expect((await repo.list()).map((a) => a.name)).toEqual(['Researcher', 'Researcher (copy)'])
  })

  it('rejects updates to a missing agent', async () => {
    const repo = new AgentsRepository(database.db)
    await expect(repo.update('missing', input)).rejects.toThrow('not found')
  })
})

describe('SettingsStore', () => {
  it('stores and overwrites JSON values', async () => {
    const store = new SettingsStore(database.db)
    expect(await store.get('a')).toBeUndefined()
    await store.set('a', { x: 1 })
    await store.set('a', { x: 2 })
    expect(await store.get('a')).toEqual({ x: 2 })
    await store.delete('a')
    expect(await store.get('a')).toBeUndefined()
  })
})
