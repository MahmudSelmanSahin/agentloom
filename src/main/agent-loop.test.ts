import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { ChatAgent } from '@shared/ipc'
import { runAgentLoop, type LoopEvent, type LoopOptions } from './agent-loop'
import {
  RetryableTurnError,
  type Provider,
  type ToolCall,
  type TurnBlock,
  type TurnRequest,
  type TurnResult
} from './providers/types'

let root: string
beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'agentloom-loop-'))
  await writeFile(path.join(root, 'notes.md'), 'line 1\nline 2')
})
afterEach(() => rm(root, { recursive: true, force: true }))

const baseAgent = (): ChatAgent => ({
  name: 'Tester',
  systemPrompt: '',
  provider: 'anthropic',
  model: 'claude-sonnet-5-5',
  effort: 'medium',
  maxSteps: 10,
  maxCostUsd: 1,
  tools: ['read_files', 'write_files'],
  workspacePath: root,
  confirmWrites: false
})

type Step = Partial<TurnResult> & { toolCalls?: ToolCall[] }

/** A provider that plays back scripted turns and records what it was sent. */
function scripted(steps: (Step | Error)[]) {
  const requests: TurnRequest[] = []
  const provider: Provider = {
    listModels: async () => [],
    runTurn: async (request) => {
      requests.push(structuredClone(request))
      const step = steps.shift()
      if (!step) throw new Error('no more turns')
      if (step instanceof Error) throw step
      const toolCalls = step.toolCalls ?? []
      return {
        model: request.model,
        stop: toolCalls.length > 0 ? 'tool_use' : 'end',
        rawStopReason: toolCalls.length > 0 ? 'tool_use' : 'end_turn',
        message: { role: 'assistant', content: [{ type: 'native', data: { toolCalls } }] },
        usage: { inputTokens: 1000, outputTokens: 100, cacheReadTokens: 0, cacheWriteTokens: 0 },
        webSearches: 0,
        ...step,
        toolCalls
      }
    }
  }
  return { provider, requests }
}

function run(provider: Provider, overrides: Partial<LoopOptions> = {}) {
  const events: LoopEvent[] = []
  const result = runAgentLoop({
    provider,
    agent: baseAgent(),
    system: '',
    messages: [{ role: 'user', content: 'go' }],
    signal: new AbortController().signal,
    emit: (event) => events.push(event),
    approveWrite: async () => true,
    ...overrides
  })
  return { events, result }
}

const lastResults = (request: TurnRequest): TurnBlock[] => request.messages.at(-1)?.content ?? []

describe('runAgentLoop', () => {
  it('runs a tool and sends the result back', async () => {
    const { provider, requests } = scripted([
      { toolCalls: [{ id: 't1', name: 'read_file', input: { path: 'notes.md' } }] },
      {}
    ])
    const { events, result } = run(provider)
    expect(await result).toMatchObject({ steps: 2, stopReason: 'end_turn' })
    expect(requests[0]?.tools.map((t) => t.name)).toEqual(['list_files', 'read_file', 'write_file'])
    expect(lastResults(requests[1]!)).toEqual([
      { type: 'tool_result', callId: 't1', content: 'line 1\nline 2', isError: false }
    ])
    expect(events).toEqual([
      { type: 'tool_call', callId: 't1', tool: 'read_file', detail: 'notes.md' },
      { type: 'tool_result', callId: 't1', ok: true, detail: '2' }
    ])
  })

  it('returns invalid input to the model instead of running the tool', async () => {
    const { provider, requests } = scripted([
      { toolCalls: [{ id: 't1', name: 'write_file', input: { path: 'x.md' } }] },
      {}
    ])
    await run(provider).result
    const [block] = lastResults(requests[1]!)
    expect(block).toMatchObject({ isError: true, content: expect.stringContaining('INVALID_JSON') })
  })

  it('reports tool errors such as paths outside the folder', async () => {
    const { provider, requests } = scripted([
      { toolCalls: [{ id: 't1', name: 'read_file', input: { path: '../etc/passwd' } }] },
      {}
    ])
    await run(provider).result
    expect(lastResults(requests[1]!)[0]).toMatchObject({
      isError: true,
      content: 'That path is outside the working folder.'
    })
  })

  it('asks before writing and respects a decline', async () => {
    const call = { id: 't1', name: 'write_file', input: { path: 'out.md', content: 'a\nb\nc' } }
    const asked: unknown[] = []
    const { provider, requests } = scripted([{ toolCalls: [call] }, {}])
    await run(provider, {
      agent: { ...baseAgent(), confirmWrites: true },
      approveWrite: async (request) => {
        asked.push(request)
        return false
      }
    }).result
    expect(asked).toEqual([{ callId: 't1', path: 'out.md', preview: 'a\nb\nc', lines: 3 }])
    expect(lastResults(requests[1]!)[0]).toMatchObject({
      isError: true,
      content: 'The user declined this write.'
    })
    await expect(readFile(path.join(root, 'out.md'))).rejects.toThrow()
  })

  it('writes after approval', async () => {
    const call = { id: 't1', name: 'write_file', input: { path: 'out.md', content: 'done' } }
    const { provider } = scripted([{ toolCalls: [call] }, {}])
    await run(provider, { agent: { ...baseAgent(), confirmWrites: true } }).result
    expect(await readFile(path.join(root, 'out.md'), 'utf8')).toBe('done')
  })

  it('stops at maxSteps', async () => {
    const call = { id: 't', name: 'list_files', input: {} }
    const { provider, requests } = scripted([{ toolCalls: [call] }, { toolCalls: [call] }, {}])
    const result = await run(provider, { agent: { ...baseAgent(), maxSteps: 2 } }).result
    expect(result).toMatchObject({ stopReason: 'max_steps', steps: 2 })
    expect(requests).toHaveLength(2)
  })

  it('stops at maxCostUsd, counting web searches', async () => {
    const call = { id: 't', name: 'list_files', input: {} }
    const { provider } = scripted([{ toolCalls: [call], webSearches: 5 }, {}])
    const result = await run(provider, { agent: { ...baseAgent(), maxCostUsd: 0.05 } }).result
    expect(result.stopReason).toBe('max_cost')
    // 1000 in × $2/M + 100 out × $10/M + 5 searches × $0.01
    expect(result.costUsd).toBeCloseTo(0.002 + 0.001 + 0.05)
  })

  it('runs local models without web tools, cost or a cost limit', async () => {
    const call = { id: 't', name: 'list_files', input: {} }
    const { provider, requests } = scripted([{ toolCalls: [call] }, {}])
    const agent: ChatAgent = {
      ...baseAgent(),
      provider: 'ollama',
      model: 'llama3.2',
      tools: ['web_search', 'web_fetch', 'read_files'],
      maxCostUsd: 0.01
    }
    const result = await run(provider, { agent }).result
    expect(requests[0]?.serverTools).toEqual({ webSearch: false, webFetch: false })
    expect(result).toMatchObject({ stopReason: 'end_turn', steps: 2, costUsd: 0 })
  })

  it('does not offer file tools without a working folder', async () => {
    const { provider, requests } = scripted([{}])
    await run(provider, { agent: { ...baseAgent(), workspacePath: null, tools: ['web_search'] } })
      .result
    expect(requests[0]?.tools).toEqual([])
    expect(requests[0]?.serverTools).toEqual({ webSearch: true, webFetch: false })
  })

  it('never runs tools from a turn cut off at max_tokens', async () => {
    const call = { id: 't1', name: 'write_file', input: { path: 'out.md', content: 'trunc' } }
    const { provider } = scripted([
      { toolCalls: [call], stop: 'max_tokens', rawStopReason: 'max_tokens' }
    ])
    const result = await run(provider).result
    expect(result.stopReason).toBe('max_tokens')
    await expect(readFile(path.join(root, 'out.md'))).rejects.toThrow()
  })

  it('resumes paused server-tool turns', async () => {
    const { provider, requests } = scripted([{ stop: 'pause', rawStopReason: 'pause_turn' }, {}])
    const result = await run(provider).result
    expect(result).toMatchObject({ steps: 2, stopReason: 'end_turn' })
    expect(requests[1]?.messages.at(-1)?.role).toBe('assistant')
  })

  it('retries a turn whose tool input could not be parsed', async () => {
    const { provider, requests } = scripted([
      new RetryableTurnError(new SyntaxError('bad json')),
      {}
    ])
    expect((await run(provider).result).stopReason).toBe('end_turn')
    expect(requests).toHaveLength(2)
  })

  it('collects sources from web tools', async () => {
    const provider: Provider = {
      listModels: async () => [],
      runTurn: async (request, callbacks) => {
        callbacks.onServerTool({ kind: 'call', id: 's1', tool: 'web_search', detail: 'news' })
        callbacks.onServerTool({
          kind: 'result',
          id: 's1',
          ok: true,
          detail: '1',
          sources: [{ url: 'https://example.com', title: 'Example' }]
        })
        return {
          model: request.model,
          stop: 'end',
          rawStopReason: 'end_turn',
          message: { role: 'assistant', content: [] },
          toolCalls: [],
          usage: { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 },
          webSearches: 1
        }
      }
    }
    const { events, result } = run(provider)
    expect(await result).toMatchObject({
      webSearches: 1,
      sources: [{ url: 'https://example.com', title: 'Example' }]
    })
    expect(events.map((e) => e.type)).toEqual(['tool_call', 'tool_result'])
  })
})
