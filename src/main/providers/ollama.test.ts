import { createServer, type IncomingMessage, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { OllamaProvider, toOllamaMessages } from './ollama'
import type { TurnRequest } from './types'

interface Route {
  status?: number
  body?: unknown
  /** NDJSON lines, sent one by one. */
  lines?: unknown[]
  hang?: boolean
}

let server: Server
let url: string
let routes: Record<string, Route>
let received: Record<string, unknown[]>

async function readBody(req: IncomingMessage): Promise<unknown> {
  let data = ''
  for await (const chunk of req) data += chunk
  return data ? JSON.parse(data) : null
}

beforeEach(async () => {
  routes = {}
  received = {}
  server = createServer(async (req, res) => {
    const path = req.url ?? ''
    ;(received[path] ??= []).push(await readBody(req))
    const route = routes[path]
    if (!route) {
      res.writeHead(404).end(JSON.stringify({ error: 'not found' }))
      return
    }
    if (route.hang) return
    res.writeHead(route.status ?? 200, { 'content-type': 'application/json' })
    if (route.lines) {
      for (const line of route.lines) res.write(JSON.stringify(line) + '\n')
      res.end()
    } else res.end(JSON.stringify(route.body ?? {}))
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`
})

afterEach(() => {
  server.closeAllConnections()
  return new Promise<void>((resolve) => server.close(() => resolve()))
})

const request = (overrides: Partial<TurnRequest> = {}): TurnRequest => ({
  model: 'llama3.2',
  system: 'Be brief.',
  effort: 'medium',
  messages: [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }],
  tools: [],
  serverTools: { webSearch: false, webFetch: false },
  ...overrides
})

const noop = { onText: () => {}, onServerTool: () => {} }
const readTool = {
  name: 'read_file',
  description: 'Read a file',
  inputSchema: { type: 'object', properties: { path: { type: 'string' } } }
}

describe('OllamaProvider', () => {
  it('lists installed models', async () => {
    routes['/api/tags'] = { body: { models: [{ name: 'llama3.2:latest' }, { name: 'qwen3' }] } }
    const models = await new OllamaProvider(url).listModels()
    expect(models.map((m) => m.id)).toEqual(['llama3.2:latest', 'qwen3'])
  })

  it('reports a server that is not running', async () => {
    await expect(new OllamaProvider('http://127.0.0.1:1').listModels()).rejects.toMatchObject({
      code: 'ollama_unreachable'
    })
  })

  it('streams text and reports usage', async () => {
    routes['/api/show'] = { body: { capabilities: ['completion'] } }
    routes['/api/chat'] = {
      lines: [
        { message: { role: 'assistant', content: 'Hel' }, done: false },
        { message: { role: 'assistant', content: 'lo' }, done: false },
        {
          message: { role: 'assistant', content: '' },
          done: true,
          done_reason: 'stop',
          prompt_eval_count: 12,
          eval_count: 3
        }
      ]
    }
    const text: string[] = []
    const result = await new OllamaProvider(url).runTurn(
      request(),
      { ...noop, onText: (t) => text.push(t) },
      new AbortController().signal
    )
    expect(text.join('')).toBe('Hello')
    expect(result).toMatchObject({
      stop: 'end',
      rawStopReason: 'stop',
      usage: { inputTokens: 12, outputTokens: 3 }
    })
    const sent = received['/api/chat']?.[0] as Record<string, unknown>
    expect(sent['messages']).toEqual([
      { role: 'system', content: 'Be brief.' },
      { role: 'user', content: 'hi' }
    ])
    // A model without the "thinking" capability must not get `think`.
    expect(sent).not.toHaveProperty('think')
    expect(sent).not.toHaveProperty('tools')
  })

  it('returns tool calls with ids and sends their results back by name', async () => {
    routes['/api/show'] = { body: { capabilities: ['completion', 'tools', 'thinking'] } }
    routes['/api/chat'] = {
      lines: [
        {
          message: {
            role: 'assistant',
            content: '',
            tool_calls: [{ function: { name: 'read_file', arguments: { path: 'a.md' } } }]
          },
          done: false
        },
        { message: { role: 'assistant', content: '' }, done: true, done_reason: 'stop' }
      ]
    }
    const provider = new OllamaProvider(url)
    const turn = await provider.runTurn(
      request({ tools: [readTool], effort: 'low' }),
      noop,
      new AbortController().signal
    )
    expect(turn.stop).toBe('tool_use')
    expect(turn.toolCalls).toHaveLength(1)
    const call = turn.toolCalls[0]!
    expect(call).toMatchObject({ name: 'read_file', input: { path: 'a.md' } })

    const sent = received['/api/chat']?.[0] as Record<string, unknown>
    expect(sent['think']).toBe(false)
    expect(sent['tools']).toEqual([
      {
        type: 'function',
        function: {
          name: 'read_file',
          description: 'Read a file',
          parameters: readTool.inputSchema
        }
      }
    ])

    const history = toOllamaMessages('', [
      ...request().messages,
      turn.message,
      {
        role: 'user',
        content: [{ type: 'tool_result', callId: call.id, content: 'text', isError: false }]
      }
    ])
    expect(history.at(-1)).toEqual({ role: 'tool', content: 'text', tool_name: 'read_file' })
    expect(history.at(-2)).toMatchObject({
      role: 'assistant',
      tool_calls: [{ function: { name: 'read_file' } }]
    })
  })

  it('refuses tools for models that cannot use them', async () => {
    routes['/api/show'] = { body: { capabilities: ['completion'] } }
    await expect(
      new OllamaProvider(url).runTurn(
        request({ tools: [readTool] }),
        noop,
        new AbortController().signal
      )
    ).rejects.toMatchObject({ code: 'model_no_tools' })
  })

  it('reports a missing model', async () => {
    routes['/api/show'] = { status: 404, body: { error: "model 'nope' not found" } }
    await expect(
      new OllamaProvider(url).runTurn(
        request({ model: 'nope' }),
        noop,
        new AbortController().signal
      )
    ).rejects.toMatchObject({ code: 'model_not_found' })
  })

  it('stops when cancelled', async () => {
    routes['/api/show'] = { body: { capabilities: ['completion'] } }
    routes['/api/chat'] = { hang: true }
    const controller = new AbortController()
    const turn = new OllamaProvider(url).runTurn(request(), noop, controller.signal)
    setTimeout(() => controller.abort(), 20)
    await expect(turn).rejects.toMatchObject({ name: 'AbortedError' })
  })
})
