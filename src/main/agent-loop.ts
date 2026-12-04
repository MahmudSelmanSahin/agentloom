import { z } from 'zod'
import type { ChatAgent, ChatMessage, Source, ToolName } from '@shared/ipc'
import { addUsage, emptyUsage, runCostUsd, type Usage } from '@shared/models'
import {
  AbortedError,
  RetryableTurnError,
  type Provider,
  type ToolCall,
  type ToolSpec,
  type TurnBlock,
  type TurnMessage
} from './providers/types'
import {
  fileToolSpecs,
  listFiles,
  listFilesInput,
  readFileInput,
  readTextFile,
  writeFileInput,
  writeTextFile
} from './tools/files'
import { ToolError, Workspace } from './tools/workspace'

/** Stop reasons the loop adds on top of the model's own. */
export const LIMIT_STEPS = 'max_steps'
export const LIMIT_COST = 'max_cost'

const MAX_TURN_RETRIES = 2
const PREVIEW_CHARS = 2000

export type LoopEvent =
  | { type: 'text'; text: string }
  | { type: 'tool_call'; callId: string; tool: ToolName; detail: string }
  | { type: 'tool_result'; callId: string; ok: boolean; detail: string }

export interface WriteApprovalRequest {
  callId: string
  path: string
  preview: string
  lines: number
}

export interface LoopOptions {
  provider: Provider
  agent: ChatAgent
  system: string
  messages: ChatMessage[]
  signal: AbortSignal
  emit(event: LoopEvent): void
  /** Asks the user before a write. Resolves false when declined or cancelled. */
  approveWrite(request: WriteApprovalRequest): Promise<boolean>
}

export interface LoopResult {
  model: string
  stopReason: string | null
  usage: Usage
  steps: number
  webSearches: number
  costUsd: number | null
  sources: Source[]
}

interface ToolOutcome {
  content: string
  isError: boolean
  /** What the UI shows next to the tool call. */
  detail: string
}

const fail = (message: string): ToolOutcome => ({
  content: message,
  isError: true,
  detail: message
})

function lineCount(text: string): number {
  return text === '' ? 0 : text.split('\n').length
}

/**
 * Runs an agent until it answers or hits a limit: one model turn at a time,
 * running the file tools it asks for in between. Web search and fetch run on
 * the provider's servers and only report progress here.
 */
export async function runAgentLoop(options: LoopOptions): Promise<LoopResult> {
  const { provider, agent, signal, emit } = options
  const workspace = agent.workspacePath ? await Workspace.open(agent.workspacePath) : null
  const canRead = workspace !== null && agent.tools.includes('read_files')
  const canWrite = workspace !== null && agent.tools.includes('write_files')

  const tools: ToolSpec[] = []
  if (canRead || canWrite) tools.push(fileToolSpecs.list_files)
  if (canRead) tools.push(fileToolSpecs.read_file)
  if (canWrite) tools.push(fileToolSpecs.write_file)
  // Web search and fetch run on Anthropic's servers; local models don't get them.
  const onAnthropic = agent.provider === 'anthropic'
  const serverTools = {
    webSearch: onAnthropic && agent.tools.includes('web_search'),
    webFetch: onAnthropic && agent.tools.includes('web_fetch')
  }
  // Local models are free; Claude models are priced per token and search.
  const cost = () => (onAnthropic ? runCostUsd(model, usage, webSearches) : 0)

  const messages: TurnMessage[] = options.messages.map((m) => ({
    role: m.role,
    content: [{ type: 'text', text: m.content }]
  }))

  let usage = emptyUsage
  let model = agent.model
  let steps = 0
  let webSearches = 0
  let retries = 0
  const sources = new Map<string, Source>()

  const finish = (stopReason: string | null): LoopResult => ({
    model,
    stopReason,
    usage,
    steps,
    webSearches,
    costUsd: cost(),
    sources: [...sources.values()]
  })

  const overLimit = (): string | null => {
    const spent = cost()
    if (onAnthropic && spent !== null && spent >= agent.maxCostUsd) return LIMIT_COST
    if (steps >= agent.maxSteps) return LIMIT_STEPS
    return null
  }

  async function runFileTool(call: ToolCall): Promise<ToolOutcome> {
    if (!workspace) return fail('No working folder is set.')
    switch (call.name) {
      case 'list_files': {
        const input = listFilesInput.safeParse(call.input)
        if (!input.success) return invalidInput(call)
        const listing = await listFiles(workspace, input.data)
        const entries = listing.startsWith('The folder is empty') ? 0 : lineCount(listing)
        return { content: listing, isError: false, detail: String(entries) }
      }
      case 'read_file': {
        if (!canRead) return fail('Reading files is not enabled for this agent.')
        const input = readFileInput.safeParse(call.input)
        if (!input.success) return invalidInput(call)
        const text = await readTextFile(workspace, input.data)
        return { content: text, isError: false, detail: String(lineCount(text)) }
      }
      case 'write_file': {
        if (!canWrite) return fail('Writing files is not enabled for this agent.')
        const input = writeFileInput.safeParse(call.input)
        if (!input.success) return invalidInput(call)
        const target = await workspace.resolve(input.data.path, { forWrite: true })
        if (agent.confirmWrites) {
          const approved = await options.approveWrite({
            callId: call.id,
            path: workspace.display(target),
            preview: input.data.content.slice(0, PREVIEW_CHARS),
            lines: lineCount(input.data.content)
          })
          if (signal.aborted) throw new AbortedError()
          if (!approved) {
            return { content: 'The user declined this write.', isError: true, detail: 'declined' }
          }
        }
        const summary = await writeTextFile(workspace, input.data)
        return {
          content: summary,
          isError: false,
          detail: summary.startsWith('Created') ? 'created' : 'replaced'
        }
      }
      default:
        return fail(`Unknown tool: ${call.name}`)
    }
  }

  async function runTool(call: ToolCall): Promise<TurnBlock> {
    const known = ['list_files', 'read_file', 'write_file'].includes(call.name)
    const pathInput = z.object({ path: z.string() }).safeParse(call.input)
    if (known) {
      emit({
        type: 'tool_call',
        callId: call.id,
        tool: call.name as ToolName,
        detail: pathInput.success ? pathInput.data.path : ''
      })
    }
    let outcome: ToolOutcome
    try {
      outcome = await runFileTool(call)
    } catch (error) {
      if (error instanceof AbortedError) throw error
      if (error instanceof ToolError) outcome = fail(error.message)
      else {
        const code = (error as NodeJS.ErrnoException)?.code
        outcome = fail(code ? `The file system refused this (${code}).` : 'The tool failed.')
      }
    }
    if (known) {
      emit({ type: 'tool_result', callId: call.id, ok: !outcome.isError, detail: outcome.detail })
    }
    return {
      type: 'tool_result',
      callId: call.id,
      content: outcome.content,
      isError: outcome.isError
    }
  }

  for (;;) {
    if (signal.aborted) throw new AbortedError()
    let turn
    try {
      turn = await provider.runTurn(
        {
          model: agent.model,
          system: options.system,
          effort: agent.effort,
          messages,
          tools,
          serverTools
        },
        {
          onText: (text) => emit({ type: 'text', text }),
          onServerTool: (event) => {
            if (event.kind === 'call') {
              emit({ type: 'tool_call', callId: event.id, tool: event.tool, detail: event.detail })
            } else {
              for (const source of event.sources) sources.set(source.url, source)
              emit({ type: 'tool_result', callId: event.id, ok: event.ok, detail: event.detail })
            }
          }
        },
        signal
      )
      retries = 0
    } catch (error) {
      if (error instanceof RetryableTurnError && retries < MAX_TURN_RETRIES) {
        retries++
        continue
      }
      throw error
    }

    steps++
    model = turn.model
    usage = addUsage(usage, turn.usage)
    webSearches += turn.webSearches
    messages.push(turn.message)

    if (turn.stop === 'pause') {
      // A long server-tool turn; sending the conversation back resumes it.
      const limit = overLimit()
      if (limit) return finish(limit)
      continue
    }
    // Never run tools from a turn that was cut off or refused.
    if (turn.stop !== 'tool_use' || turn.toolCalls.length === 0) return finish(turn.rawStopReason)

    const limit = overLimit()
    if (limit) return finish(limit)

    const results: TurnBlock[] = []
    for (const call of turn.toolCalls) results.push(await runTool(call))
    messages.push({ role: 'user', content: results })
  }
}

function invalidInput(call: ToolCall): ToolOutcome {
  return {
    content: JSON.stringify({ INVALID_JSON: JSON.stringify(call.input) }),
    isError: true,
    detail: 'invalid input'
  }
}
