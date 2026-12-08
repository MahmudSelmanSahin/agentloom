import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { defaultAgentInput, type AgentInput } from '@shared/agents'
import { AgentsRepository } from '../agents'
import { openDatabase, type Database } from '../db/client'
import { createMcpServer } from './server'

let database: Database
let repo: AgentsRepository
let root: string
let client: Client

beforeEach(async () => {
  database = openDatabase(':memory:')
  repo = new AgentsRepository(database.db)
  root = await mkdtemp(path.join(tmpdir(), 'agentloom-mcp-'))
  await writeFile(path.join(root, 'notes.md'), 'hello')
})

afterEach(async () => {
  await client?.close()
  database.close()
  await rm(root, { recursive: true, force: true })
})

const agent = (overrides: Partial<AgentInput>): AgentInput => ({
  ...defaultAgentInput('claude-sonnet-5-5'),
  name: 'Researcher',
  role: 'Finds sources',
  systemPrompt: 'Research {{task}} carefully.',
  ...overrides
})

async function connect() {
  const server = await createMcpServer({ agents: repo, version: 'test' })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  await server.connect(serverSide)
  client = new Client({ name: 'test', version: '1' })
  await client.connect(clientSide)
  return client
}

const text = (result: unknown) =>
  (result as { content: { text: string }[] }).content.map((c) => c.text).join('')

describe('Agentloom MCP server', () => {
  it('lists agents and gives their instructions', async () => {
    await repo.create(agent({ tools: ['read_files'], workspacePath: root }))
    const c = await connect()
    expect((await c.listTools()).tools.map((t) => t.name)).toEqual([
      'list_agents',
      'get_agent',
      'agent_list_files',
      'agent_read_file',
      'agent_write_file'
    ])
    const list = JSON.parse(text(await c.callTool({ name: 'list_agents', arguments: {} })))
    expect(list).toEqual([
      expect.objectContaining({
        agent: 'researcher',
        name: 'Researcher',
        fileTools: ['read_files']
      })
    ])
    const got = text(
      await c.callTool({ name: 'get_agent', arguments: { agent: 'researcher', task: 'MCP' } })
    )
    expect(got).toContain('Research MCP carefully.')
    expect(got).toContain('agent_read_file')
  })

  it('offers each agent as a prompt', async () => {
    await repo.create(agent({}))
    const c = await connect()
    expect((await c.listPrompts()).prompts).toEqual([
      expect.objectContaining({ name: 'researcher', title: 'Researcher' })
    ])
    const prompt = await c.getPrompt({ name: 'researcher', arguments: { task: 'agents' } })
    expect(JSON.stringify(prompt.messages)).toContain('Research agents carefully.')
  })

  it('reads and writes only inside the agent folder, and only with the tool on', async () => {
    await repo.create(agent({ tools: ['read_files'], workspacePath: root }))
    const c = await connect()
    const read = await c.callTool({
      name: 'agent_read_file',
      arguments: { agent: 'researcher', path: 'notes.md' }
    })
    expect(text(read)).toBe('hello')

    const outside = await c.callTool({
      name: 'agent_read_file',
      arguments: { agent: 'researcher', path: '../secret.txt' }
    })
    expect(outside.isError).toBe(true)

    const write = await c.callTool({
      name: 'agent_write_file',
      arguments: { agent: 'researcher', path: 'out.md', content: 'x' }
    })
    expect(write.isError).toBe(true)
    expect(text(write)).toContain('turned off')
    await expect(readFile(path.join(root, 'out.md'))).rejects.toThrow()
  })

  it('writes files for agents that may write', async () => {
    await repo.create(agent({ tools: ['write_files'], workspacePath: root, confirmWrites: true }))
    const c = await connect()
    const got = text(await c.callTool({ name: 'get_agent', arguments: { agent: 'Researcher' } }))
    expect(got).toContain('wait for a clear yes')
    const write = await c.callTool({
      name: 'agent_write_file',
      arguments: { agent: 'researcher', path: 'out/summary.md', content: 'done' }
    })
    expect(write.isError).toBeFalsy()
    expect(await readFile(path.join(root, 'out', 'summary.md'), 'utf8')).toBe('done')
  })

  it('explains unknown agents', async () => {
    const c = await connect()
    const result = await c.callTool({ name: 'get_agent', arguments: { agent: 'nobody' } })
    expect(result.isError).toBe(true)
    expect(text(result)).toContain('list_agents')
  })
})
